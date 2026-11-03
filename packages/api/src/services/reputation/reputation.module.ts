import { Controller, Get, Global, Injectable, Logger, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ApiTags } from '@nestjs/swagger';
import { Repository } from 'typeorm';
import {
  DomainEvent,
  EditionNarratorStatus,
  NarratorProfileStatus,
  Permission,
} from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { User } from '../users/entities/user.entity';
import { EditionNarrator } from '../editions/entities/edition.entities';
import { NarratorStatsService } from './narrator-stats.service';
import { NarratorsQuery } from './narrators.query';

/** Keeps reputation snapshots fresh when meaningful activity happens. */
@Injectable()
export class ReputationUpdater {
  private readonly logger = new Logger('Reputation');

  constructor(
    private readonly stats: NarratorStatsService,
    @InjectRepository(EditionNarrator) private readonly members: Repository<EditionNarrator>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  private async forEdition(editionId: string) {
    const rows = await this.members.find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } });
    for (const r of rows) await this.stats.recompute(r.userId);
  }

  @OnEvent('RatingSubmitted')
  onRating(e: DomainEvent<'RatingSubmitted'>) {
    return this.forEdition(e.payload.editionId);
  }

  @OnEvent('EditionCompleted')
  onCompleted(e: DomainEvent<'EditionCompleted'>) {
    return this.forEdition(e.payload.editionId);
  }

  @OnEvent('EpisodePublished')
  onEpisode(e: DomainEvent<'EpisodePublished'>) {
    return this.forEdition(e.payload.editionId);
  }

  @OnEvent('NarratorSelectionFinalized')
  async onSelection(e: DomainEvent<'NarratorSelectionFinalized'>) {
    for (const id of e.payload.narratorIds) await this.stats.recompute(id);
  }

  @OnEvent('NarratorNotSelected')
  onNotSelected(e: DomainEvent<'NarratorNotSelected'>) {
    return this.stats.recompute(e.payload.narratorId);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async nightly() {
    const narrators = await this.users.find({ where: { narratorStatus: NarratorProfileStatus.ACTIVE }, select: { id: true } });
    for (const n of narrators) await this.stats.recompute(n.id);
    this.logger.log(`recomputed ${narrators.length} narrator reputations`);
  }
}

@ApiTags('narrators')
@Controller()
export class NarratorsController {
  constructor(
    private readonly query: NarratorsQuery,
    private readonly stats: NarratorStatsService,
  ) {}

  @Public()
  @Get('narrators')
  list() {
    return this.query.list();
  }

  @Public()
  @Get('narrators/:id')
  profile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.query.profile(id, user?.id ?? null);
  }

  @Get('admin/narrators/:id/reputation')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  async reputation(@Param('id', ParseUUIDPipe) id: string) {
    const [signals, latest] = await Promise.all([this.stats.signals(id), this.stats.latest([id])]);
    return { signals, latest: latest.get(id) ?? null };
  }

  @Post('admin/narrators/:id/reputation/recompute')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  recompute(@Param('id', ParseUUIDPipe) id: string) {
    return this.stats.recompute(id);
  }
}

@Global()
@Module({
  controllers: [NarratorsController],
  providers: [NarratorStatsService, NarratorsQuery, ReputationUpdater],
  exports: [NarratorStatsService, NarratorsQuery],
})
export class ReputationModule {}
