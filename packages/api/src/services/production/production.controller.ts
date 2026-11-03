import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { ProductionService } from './production.service';
import { ProductionQuery } from './production.query';
import { EpisodeAdminDto, EpisodeInfoDto, MessageDto, PlanEpisodesDto, ReviewDto } from './dto/production.dto';

/** Narrator workspace. Every endpoint re-checks edition membership in the domain. */
@ApiTags('studio')
@Controller('studio')
export class StudioController {
  constructor(
    private readonly production: ProductionService,
    private readonly query: ProductionQuery,
  ) {}

  @Get('overview')
  overview(@CurrentUser() user: AuthUser) {
    return this.query.overview(user);
  }

  @Get('editions/:id')
  dashboard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.query.dashboard(user, id);
  }

  @Post('editions/:id/messages')
  message(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MessageDto) {
    return this.production.postMessage(user, id, dto.body, dto.episodeId);
  }

  @Get('episodes/:id/upload')
  uploadContext(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.query.uploadContext(user, id);
  }

  @Patch('episodes/:id')
  info(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EpisodeInfoDto) {
    return this.production.updateInfo(user, id, dto);
  }

  @Post('episodes/:id/submit')
  submit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.production.submitForReview(user, id);
  }

  @Post('episodes/:id/retry-processing')
  retry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.production.retryProcessing(user, id);
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminProductionController {
  constructor(
    private readonly production: ProductionService,
    private readonly query: ProductionQuery,
  ) {}

  @Post('editions/:id/episodes')
  @RequirePermissions(Permission.EDITION_MANAGE)
  plan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanEpisodesDto) {
    return this.production.planEpisodes(id, dto);
  }

  @Get('editions/:id/production')
  @RequirePermissions(Permission.EPISODE_REVIEW)
  dashboard(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.query.dashboard(user, id);
  }

  @Patch('episodes/:id')
  @RequirePermissions(Permission.EDITION_MANAGE)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EpisodeAdminDto) {
    return this.production.adminUpdateEpisode(id, dto);
  }

  @Get('review-queue')
  @RequirePermissions(Permission.EPISODE_REVIEW)
  queue(@CurrentUser() user: AuthUser, @Query('mine') mine?: string) {
    return this.production.reviewQueue(mine === 'true' ? user.id : undefined);
  }

  @Post('episodes/:id/review')
  @RequirePermissions(Permission.EPISODE_REVIEW)
  review(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) {
    return this.production.review(user, id, dto.decision, dto.feedback, dto.scheduledPublishAt);
  }

  @Post('episodes/:id/publish')
  @RequirePermissions(Permission.EPISODE_PUBLISH)
  publish(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.production.publish(user, id);
  }
}
