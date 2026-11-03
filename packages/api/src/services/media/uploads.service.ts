import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createReadStream, promises as fs } from 'fs';
import { join, resolve } from 'path';
import { Repository } from 'typeorm';
import {
  AUDITION_REQUIREMENTS,
  AudioAssetKind,
  AudioAssetStatus,
  DomainError,
  PRODUCTION_MASTER_REQUIREMENTS,
  invariant,
  precheckUpload,
  requireOwner,
} from '@nava/domain';
import { UnitOfWork } from 'src/core/events/unit-of-work';
import { appConfig } from 'src/core/config/app-config';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { AudioAsset, UploadPurpose, UploadSession, UploadSessionStatus } from './entities/media.entities';
import { MediaRegistry } from './media.registry';
import { ProcessingRunner } from './processing.runner';

const KIND_BY_PURPOSE: Record<UploadPurpose, AudioAssetKind> = {
  [UploadPurpose.EPISODE]: AudioAssetKind.ORIGINAL_UPLOAD,
  [UploadPurpose.AUDITION]: AudioAssetKind.AUDITION,
  [UploadPurpose.VOICE_SAMPLE]: AudioAssetKind.VOICE_SAMPLE,
  [UploadPurpose.PROPOSAL_SAMPLE]: AudioAssetKind.PROPOSAL_SAMPLE,
  [UploadPurpose.REFERENCE_SAMPLE]: AudioAssetKind.REFERENCE_SAMPLE,
};

const SESSION_TTL_MS = 48 * 3600 * 1000;

export const originalKey = (asset: Pick<AudioAsset, 'id' | 'kind'>) => `assets/${asset.kind}/${asset.id}/original`;

/**
 * Resumable uploads. Bytes are appended to a staging file; if the connection
 * drops, the client asks for `receivedBytes` and continues from there.
 * Completing an upload stores the file and hands over to the purpose handler
 * (e.g. production creates an episode revision) — nothing is ever published
 * by uploading.
 */
@Injectable()
export class UploadsService {
  private readonly staging = resolve(process.cwd(), appConfig().storage.stagingDir);

  constructor(
    private readonly uow: UnitOfWork,
    private readonly storage: ObjectStorage,
    private readonly registry: MediaRegistry,
    private readonly runner: ProcessingRunner,
    @InjectRepository(UploadSession) private readonly sessions: Repository<UploadSession>,
    @InjectRepository(AudioAsset) private readonly assets: Repository<AudioAsset>,
  ) {}

  private stagingPath(sessionId: string) {
    return join(this.staging, `${sessionId}.part`);
  }

  async create(
    actor: AuthUser,
    input: { purpose: UploadPurpose; contextId?: string; filename: string; totalBytes: number; context?: Record<string, unknown> },
  ) {
    const handler = this.registry.upload(input.purpose);
    if (!handler) throw new DomainError('VALIDATION', 'upload.purpose_unsupported', 'unsupported upload purpose');
    const req = input.purpose === UploadPurpose.EPISODE ? PRODUCTION_MASTER_REQUIREMENTS : AUDITION_REQUIREMENTS;
    const issues = precheckUpload({ name: input.filename, sizeBytes: input.totalBytes }, req);
    invariant(issues.length === 0, `upload.${issues[0]}`, `file rejected: ${issues.join(', ')}`, { issues, requirements: req });
    await handler.authorize(actor, input.contextId ?? null, input.context ?? null);

    const asset = await this.assets.save(
      this.assets.create({
        kind: KIND_BY_PURPOSE[input.purpose],
        status: AudioAssetStatus.PENDING_UPLOAD,
        ownerId: actor.id,
        originalFilename: input.filename,
        sizeBytes: input.totalBytes,
      }),
    );
    const session = await this.sessions.save(
      this.sessions.create({
        ownerId: actor.id,
        assetId: asset.id,
        purpose: input.purpose,
        contextId: input.contextId ?? null,
        filename: input.filename,
        totalBytes: input.totalBytes,
        receivedBytes: 0,
        context: input.context ?? null,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      }),
    );
    await fs.mkdir(this.staging, { recursive: true });
    await fs.writeFile(this.stagingPath(session.id), Buffer.alloc(0));
    return this.view(session);
  }

  view(s: UploadSession) {
    return {
      id: s.id,
      assetId: s.assetId,
      purpose: s.purpose,
      filename: s.filename,
      totalBytes: s.totalBytes,
      receivedBytes: s.receivedBytes,
      status: s.status,
      expiresAt: s.expiresAt,
    };
  }

  async status(actor: AuthUser, sessionId: string) {
    const s = await must(this.sessions.findOne({ where: { id: sessionId } }), 'upload');
    requireOwner(actor, s.ownerId, 'upload');
    return this.view(s);
  }

  /** Appends a chunk at `offset`, which must equal the bytes already received. */
  async append(actor: AuthUser, sessionId: string, offset: number, chunk: Buffer) {
    const s = await must(this.sessions.findOne({ where: { id: sessionId } }), 'upload');
    requireOwner(actor, s.ownerId, 'upload');
    invariant(s.status === UploadSessionStatus.OPEN, 'upload.closed', 'this upload is closed');
    invariant(s.expiresAt > new Date(), 'upload.expired', 'this upload expired');
    if (offset !== s.receivedBytes) {
      throw new DomainError('CONFLICT', 'upload.offset_mismatch', 'resume from the server offset', {
        receivedBytes: s.receivedBytes,
      });
    }
    invariant(s.receivedBytes + chunk.length <= s.totalBytes, 'upload.too_large', 'more bytes than declared');
    await fs.appendFile(this.stagingPath(s.id), chunk);
    s.receivedBytes += chunk.length;
    await this.sessions.update(s.id, { receivedBytes: s.receivedBytes });
    return this.view(s);
  }

  async complete(actor: AuthUser, sessionId: string) {
    const s = await must(this.sessions.findOne({ where: { id: sessionId } }), 'upload');
    requireOwner(actor, s.ownerId, 'upload');
    invariant(s.status === UploadSessionStatus.OPEN, 'upload.closed', 'this upload is closed');
    invariant(s.receivedBytes === s.totalBytes, 'upload.incomplete', 'upload is not complete', {
      receivedBytes: s.receivedBytes,
      totalBytes: s.totalBytes,
    });
    const handler = this.registry.upload(s.purpose)!;
    // re-check business rules at completion: things may have changed meanwhile
    await handler.authorize(actor, s.contextId, s.context);

    const asset = await this.assets.findOneOrFail({ where: { id: s.assetId } });
    const key = originalKey(asset);
    const path = this.stagingPath(s.id);
    const contentType = s.filename.toLowerCase().endsWith('.flac') ? 'audio/flac' : s.filename.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
    await this.storage.put(key, createReadStream(path), s.totalBytes, contentType);
    await fs.rm(path, { force: true });

    const job = await this.uow.run(async (tx) => {
      await tx.repo(AudioAsset).update(asset.id, { storageKey: key, status: AudioAssetStatus.STORED, contentType });
      await tx.repo(UploadSession).update(s.id, { status: UploadSessionStatus.COMPLETED });
      const stored = await tx.repo(AudioAsset).findOneByOrFail({ id: asset.id });
      const next = await handler.completed(tx, actor, s, stored);
      return next ? this.runner.createJobInTx(tx, stored.id, next.kind, next.subjectId) : null;
    });
    if (job) this.runner.enqueue(job.id);
    return { session: this.view({ ...s, status: UploadSessionStatus.COMPLETED }), assetId: s.assetId, jobId: job?.id ?? null };
  }

  async abort(actor: AuthUser, sessionId: string) {
    const s = await must(this.sessions.findOne({ where: { id: sessionId } }), 'upload');
    requireOwner(actor, s.ownerId, 'upload');
    await this.sessions.update(s.id, { status: UploadSessionStatus.ABORTED });
    await fs.rm(this.stagingPath(s.id), { force: true });
    return { ok: true };
  }

  /** Owner-only status for client polling after `complete`. */
  async assetStatus(actor: AuthUser, assetId: string) {
    const asset = await must(this.assets.findOne({ where: { id: assetId } }), 'asset');
    requireOwner(actor, asset.ownerId ?? '', 'asset');
    return {
      id: asset.id,
      kind: asset.kind,
      status: asset.status,
      durationSec: asset.durationSec,
    };
  }
}
