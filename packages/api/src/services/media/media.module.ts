import { Global, Module, OnModuleInit } from '@nestjs/common';
import { Permission, requirePermission } from '@nava/domain';
import { AdminMediaController, PlaybackController, UploadsController } from './media.controller';
import { ImagesController } from './images.controller';
import { UploadsService } from './uploads.service';
import { ImagesService } from './images.service';
import { PlaybackService } from './playback.service';
import { ProcessingRunner } from './processing.runner';
import { MediaRegistry } from './media.registry';
import { ProcessingJobKind, UploadPurpose } from './entities/media.entities';

@Global()
@Module({
  controllers: [UploadsController, PlaybackController, AdminMediaController, ImagesController],
  providers: [UploadsService, ImagesService, PlaybackService, ProcessingRunner, MediaRegistry],
  exports: [UploadsService, ImagesService, PlaybackService, ProcessingRunner, MediaRegistry],
})
export class MediaModule implements OnModuleInit {
  constructor(private readonly registry: MediaRegistry) {}

  /** Generic sample uploads; episode & audition handlers are registered by their modules. */
  onModuleInit() {
    const sample = {
      authorize: () => Promise.resolve(),
      completed: () => Promise.resolve({ kind: ProcessingJobKind.SAMPLE, subjectId: null }),
    };
    this.registry.onUpload(UploadPurpose.VOICE_SAMPLE, sample);
    this.registry.onUpload(UploadPurpose.PROPOSAL_SAMPLE, sample);
    this.registry.onUpload(UploadPurpose.REFERENCE_SAMPLE, {
      authorize: (actor) => {
        requirePermission(actor, Permission.DIRECTION_MANAGE);
        return Promise.resolve();
      },
      completed: sample.completed,
    });
    this.registry.onProcessed(ProcessingJobKind.SAMPLE, {
      succeeded: () => Promise.resolve(),
      failed: () => Promise.resolve(),
    });
  }
}
