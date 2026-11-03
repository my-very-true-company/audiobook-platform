import { Injectable } from '@nestjs/common';
import { Tx } from 'src/core/events/unit-of-work';
import { AuthUser } from 'src/shared/types/auth-user';
import { AudioAsset, ProcessingJobKind, UploadPurpose, UploadSession } from './entities/media.entities';
import { ProcessAudioOutput } from 'src/infrastructure/audio-processing/audio-processor.port';

export interface UploadPurposeHandler {
  /** fail fast when the upload is created (authorization + business rules) */
  authorize(actor: AuthUser, contextId: string | null, context: Record<string, unknown> | null): Promise<void>;
  /** the bytes are stored; create the business records and return the job to run */
  completed(
    tx: Tx,
    actor: AuthUser,
    session: UploadSession,
    asset: AudioAsset,
  ): Promise<{ kind: ProcessingJobKind; subjectId: string | null } | null>;
}

export interface ProcessingResultHandler {
  succeeded(tx: Tx, subjectId: string | null, original: AudioAsset, out: ProcessAudioOutput, renditions: Record<string, string>): Promise<void>;
  failed(tx: Tx, subjectId: string | null, original: AudioAsset, reason: string): Promise<void>;
  started?(tx: Tx, subjectId: string | null): Promise<void>;
}

/**
 * Feature modules (production, casting, users…) register what happens around
 * an upload. Media stays generic and has no dependency on them.
 */
@Injectable()
export class MediaRegistry {
  private readonly uploads = new Map<UploadPurpose, UploadPurposeHandler>();
  private readonly results = new Map<ProcessingJobKind, ProcessingResultHandler>();

  onUpload(purpose: UploadPurpose, handler: UploadPurposeHandler) {
    this.uploads.set(purpose, handler);
  }

  onProcessed(kind: ProcessingJobKind, handler: ProcessingResultHandler) {
    this.results.set(kind, handler);
  }

  upload(purpose: UploadPurpose) {
    return this.uploads.get(purpose) ?? null;
  }

  result(kind: ProcessingJobKind) {
    return this.results.get(kind) ?? null;
  }
}
