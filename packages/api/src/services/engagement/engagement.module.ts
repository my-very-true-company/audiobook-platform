import { Global, Module } from '@nestjs/common';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';
import { LibraryQuery } from './library.query';

@Global()
@Module({
  controllers: [EngagementController],
  providers: [EngagementService, LibraryQuery],
  exports: [EngagementService, LibraryQuery],
})
export class EngagementModule {}
