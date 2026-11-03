import { Column, Entity, Index } from 'typeorm';
import { AudioAssetKind, AudioAssetStatus, ModerationStatus, ProcessingJobStatus } from '@nava/domain';
import type { ProcessingFinding } from '@nava/domain';
import { BaseEntity } from 'src/shared/entities/base.entity';
import { enumColumn, floatColumn, jsonColumn, textColumn, timestampColumn } from 'src/core/database/columns';

/**
 * An audio file known to the platform. `storageKey` is internal and never
 * serialized to clients.
 */
@Entity('audio_assets')
export class AudioAsset extends BaseEntity {
  @Column(enumColumn(AudioAssetKind))
  kind: AudioAssetKind;

  @Column(enumColumn(AudioAssetStatus, AudioAssetStatus.PENDING_UPLOAD))
  status: AudioAssetStatus;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  /** the asset this rendition was derived from */
  @Column({ type: 'uuid', nullable: true })
  sourceAssetId: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true, select: false })
  storageKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  originalFilename: string | null;

  @Column({ type: 'varchar', length: 80, default: 'application/octet-stream' })
  contentType: string;

  @Column({ type: 'bigint', default: 0, transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) } })
  sizeBytes: number;

  @Column({ type: 'integer', default: 0 })
  durationSec: number;

  @Column({ type: 'integer', nullable: true })
  sampleRate: number | null;

  @Column({ type: 'integer', nullable: true })
  bitDepth: number | null;

  @Column(floatColumn({ nullable: true, default: null }))
  loudnessLufs: number | null;

  @Column(enumColumn(ModerationStatus, ModerationStatus.VISIBLE))
  moderationStatus: ModerationStatus;
}

export enum UploadPurpose {
  EPISODE = 'episode',
  AUDITION = 'audition',
  VOICE_SAMPLE = 'voice_sample',
  PROPOSAL_SAMPLE = 'proposal_sample',
  REFERENCE_SAMPLE = 'reference_sample',
}

export enum UploadSessionStatus {
  OPEN = 'open',
  COMPLETED = 'completed',
  ABORTED = 'aborted',
}

/** Resumable chunked upload: the client can continue from `receivedBytes` after a disconnect. */
@Entity('upload_sessions')
export class UploadSession extends BaseEntity {
  @Index()
  @Column('uuid')
  ownerId: string;

  @Column('uuid')
  assetId: string;

  @Column(enumColumn(UploadPurpose))
  purpose: UploadPurpose;

  /** e.g. episode id for EPISODE uploads */
  @Column({ type: 'uuid', nullable: true })
  contextId: string | null;

  @Column({ type: 'varchar', length: 255 })
  filename: string;

  @Column({ type: 'bigint', transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) } })
  totalBytes: number;

  @Column({ type: 'bigint', default: 0, transformer: { to: (v: number) => v, from: (v: string | number) => Number(v) } })
  receivedBytes: number;

  @Column(enumColumn(UploadSessionStatus, UploadSessionStatus.OPEN))
  status: UploadSessionStatus;

  @Column(jsonColumn({ nullable: true }))
  context: Record<string, unknown> | null;

  @Column(timestampColumn())
  expiresAt: Date;
}

export enum ProcessingJobKind {
  EPISODE_MASTER = 'episode_master',
  AUDITION = 'audition',
  SAMPLE = 'sample',
}

/** Persistent async processing job (survives restarts). */
@Entity('processing_jobs')
export class ProcessingJob extends BaseEntity {
  @Index()
  @Column('uuid')
  assetId: string;

  @Column(enumColumn(ProcessingJobKind))
  kind: ProcessingJobKind;

  /** e.g. revision id for episode jobs, application id for auditions */
  @Column({ type: 'uuid', nullable: true })
  subjectId: string | null;

  @Index()
  @Column(enumColumn(ProcessingJobStatus, ProcessingJobStatus.QUEUED))
  status: ProcessingJobStatus;

  @Column({ type: 'integer', default: 0 })
  attempts: number;

  @Column(textColumn({ nullable: true }))
  error: string | null;

  /** findings + loudness, kept for audit and for the reviewer */
  @Column(jsonColumn({ nullable: true }))
  result: {
    findings: ProcessingFinding[];
    loudnessBefore: number | null;
    loudnessAfter: number | null;
    durationSec: number;
  } | null;

  @Column(timestampColumn({ nullable: true }))
  startedAt: Date | null;

  @Column(timestampColumn({ nullable: true }))
  finishedAt: Date | null;
}
