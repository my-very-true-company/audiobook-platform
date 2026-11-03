import { Global, Module } from '@nestjs/common';
import { AdminEditionsController, EditionsController } from './editions.controller';
import { EditionsService } from './editions.service';
import { EditionsQuery } from './editions.query';
import { EpisodeReleaseService } from '../production/episode-release.service';

@Global()
@Module({
  controllers: [EditionsController, AdminEditionsController],
  providers: [EditionsService, EditionsQuery, EpisodeReleaseService],
  exports: [EditionsService, EditionsQuery, EpisodeReleaseService],
})
export class EditionsModule {}
