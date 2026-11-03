import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createReadStream, promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { In, Repository } from 'typeorm';
import {
  AudioAssetKind,
  AudioAssetStatus,
  ProcessingJobStatus,
  PRODUCTION_MASTER_REQUIREMENTS,
  AUDITION_REQUIREMENTS,
  validateProbe,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { AudioProcessor } from 'src/infrastructure/audio-processing/audio-processor.port';
import { AudioAsset, ProcessingJob, ProcessingJobKind } from './entities/media.entities';
import { MediaRegistry } from './media.registry';

const RENDITIONS: Record<ProcessingJobKind, ('master' | 'stream_hq' | 'stream_lq')[]> = {
  [ProcessingJobKind.EPISODE_MASTER]: ['master', 'stream_hq', 'stream_lq'],
  [ProcessingJobKind.AUDITION]: ['stream_hq'],
  [ProcessingJobKind.SAMPLE]: ['stream_hq'],
};

const KIND_OF: Record<string, AudioAssetKind> = {
  master: AudioAssetKind.PROCESSED_MASTER,
  stream_hq: AudioAssetKind.STREAM_HQ,
  stream_lq: AudioAssetKind.STREAM_LQ,
};

const MAX_ATTEMPTS = 3;

/**
 * Asynchronous audio processing. Jobs are persisted, so a restart resumes
 * them. Processing never touches business state directly: results are handed
 * to the handler registered for the job kind, inside a transaction.
 */
@Injectable()
export class ProcessingRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger('AudioProcessing');
  private readonly queue: string[] = [];
  private running = 0;
  private readonly concurrency = 2;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly storage: ObjectStorage,
    private readonly processor: AudioProcessor,
    private readonly registry: MediaRegistry,
    @InjectRepository(ProcessingJob) private readonly jobs: Repository<ProcessingJob>,
    @InjectRepository(AudioAsset) private readonly assets: Repository<AudioAsset>,
  ) {}

  async onApplicationBootstrap() {
    const pending = await this.jobs.find({
      where: { status: In([ProcessingJobStatus.QUEUED, ProcessingJobStatus.RUNNING]) },
      order: { createdAt: 'ASC' },
    });
    for (const job of pending) this.enqueue(job.id);
  }

  async createJobInTx(tx: Tx, assetId: string, kind: ProcessingJobKind, subjectId: string | null) {
    return tx.repo(ProcessingJob).save(tx.repo(ProcessingJob).create({ assetId, kind, subjectId }));
  }

  enqueue(jobId: string) {
    this.queue.push(jobId);
    setImmediate(() => this.pump());
  }

  private pump() {
    while (this.running < this.concurrency && this.queue.length) {
      const id = this.queue.shift()!;
      this.running++;
      this.run(id)
        .catch((err: Error) => this.logger.error(`job ${id} crashed: ${err.message}`, err.stack))
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  private async run(jobId: string) {
    const job = await this.jobs.findOne({ where: { id: jobId } });
    if (!job || job.status === ProcessingJobStatus.SUCCEEDED || job.status === ProcessingJobStatus.FAILED) return;
    const handler = this.registry.result(job.kind);
    const original = await this.assets.findOneOrFail({
      where: { id: job.assetId },
      select: {
        id: true, kind: true, storageKey: true, originalFilename: true, ownerId: true, status: true,
        contentType: true, sizeBytes: true, durationSec: true, sampleRate: true, bitDepth: true,
        loudnessLufs: true, moderationStatus: true, sourceAssetId: true, createdAt: true, updatedAt: true,
      },
    });

    await this.uow.run(async (tx) => {
      await tx.repo(ProcessingJob).update(job.id, {
        status: ProcessingJobStatus.RUNNING,
        attempts: job.attempts + 1,
        startedAt: new Date(),
      });
      await tx.repo(AudioAsset).update(original.id, { status: AudioAssetStatus.PROCESSING });
      await handler?.started?.(tx, job.subjectId);
    });

    const workDir = join(tmpdir(), 'nava-processing', job.id);
    try {
      const input = join(workDir, 'input');
      await this.storage.download(original.storageKey!, input);
      const out = await this.processor.process({
        inputPath: input,
        originalName: original.originalFilename ?? 'audio.wav',
        workDir: join(workDir, 'out'),
        targetLufs: PRODUCTION_MASTER_REQUIREMENTS.targetLufs,
        renditions: RENDITIONS[job.kind],
      });
      const req = job.kind === ProcessingJobKind.EPISODE_MASTER ? PRODUCTION_MASTER_REQUIREMENTS : AUDITION_REQUIREMENTS;
      const errors = [...validateProbe(out.probe, req), ...out.findings].filter((f) => f.severity === 'error');
      if (errors.length) throw new ValidationFailure(errors.map((e) => e.code).join(', '));

      // store renditions as new protected assets
      const renditionIds: Record<string, string> = {};
      for (const r of out.outputs) {
        const stat = await fs.stat(r.path);
        const asset = await this.assets.save(
          this.assets.create({
            kind: KIND_OF[r.rendition],
            status: AudioAssetStatus.READY,
            ownerId: original.ownerId,
            sourceAssetId: original.id,
            contentType: r.contentType,
            sizeBytes: stat.size,
            durationSec: out.probe.durationSeconds,
            sampleRate: out.probe.sampleRate,
            bitDepth: out.probe.bitDepth,
            loudnessLufs: out.loudnessAfter,
          }),
        );
        const key = `assets/${asset.kind}/${asset.id}/${r.rendition}`;
        await this.storage.put(key, createReadStream(r.path), stat.size, r.contentType);
        await this.assets.update(asset.id, { storageKey: key });
        renditionIds[r.rendition] = asset.id;
      }

      await this.uow.run(async (tx) => {
        await tx.repo(AudioAsset).update(original.id, {
          status: AudioAssetStatus.READY,
          durationSec: out.probe.durationSeconds,
          sampleRate: out.probe.sampleRate,
          bitDepth: out.probe.bitDepth,
          loudnessLufs: out.loudnessBefore,
        });
        await tx.repo(ProcessingJob).update(job.id, {
          status: ProcessingJobStatus.SUCCEEDED,
          finishedAt: new Date(),
          error: null,
          result: {
            findings: out.findings,
            loudnessBefore: out.loudnessBefore,
            loudnessAfter: out.loudnessAfter,
            durationSec: out.probe.durationSeconds,
          },
        });
        await handler?.succeeded(tx, job.subjectId, original, out, renditionIds);
        tx.emit('AudioProcessingCompleted', {
          episodeId: null,
          assetId: original.id,
          revisionId: job.kind === ProcessingJobKind.EPISODE_MASTER ? job.subjectId : null,
          warnings: out.findings.filter((f) => f.severity === 'warning').length,
        });
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const permanent = err instanceof ValidationFailure || job.attempts + 1 >= MAX_ATTEMPTS;
      this.logger.warn(`job ${job.id} failed (${permanent ? 'permanent' : 'will retry'}): ${reason}`);
      if (!permanent) {
        await this.jobs.update(job.id, { status: ProcessingJobStatus.QUEUED, error: reason });
        setTimeout(() => this.enqueue(job.id), 5_000 * (job.attempts + 1));
        return;
      }
      await this.uow.run(async (tx) => {
        await tx.repo(AudioAsset).update(original.id, { status: AudioAssetStatus.FAILED });
        await tx.repo(ProcessingJob).update(job.id, { status: ProcessingJobStatus.FAILED, finishedAt: new Date(), error: reason });
        await handler?.failed(tx, job.subjectId, original, reason);
        tx.emit('AudioProcessingFailed', {
          episodeId: null,
          assetId: original.id,
          revisionId: job.kind === ProcessingJobKind.EPISODE_MASTER ? job.subjectId : null,
          reason,
        });
      });
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** manual retry from the admin panel / by the narrator */
  async retry(jobId: string) {
    const job = await this.jobs.findOneOrFail({ where: { id: jobId } });
    await this.jobs.update(job.id, { status: ProcessingJobStatus.QUEUED, attempts: 0, error: null });
    this.enqueue(job.id);
    return { ok: true };
  }

  latestForAsset(assetId: string) {
    return this.jobs.findOne({ where: { assetId }, order: { createdAt: 'DESC' } });
  }
}

class ValidationFailure extends Error {}
