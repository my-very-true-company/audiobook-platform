import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { NarratorCallStatus } from '@nava/domain';
import { AdminCastingController, CastingController } from './casting.controller';
import { CastingService } from './casting.service';
import { CastingQuery } from './casting.query';
import { NarratorCall } from './entities/casting.entities';

/** Opens scheduled calls and moves expired ones to evaluation. */
@Injectable()
export class CallScheduler {
  private readonly logger = new Logger('CallScheduler');

  constructor(
    private readonly casting: CastingService,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    const now = new Date();
    for (const c of await this.calls.find({
      where: { status: NarratorCallStatus.SCHEDULED, opensAt: LessThanOrEqual(now) },
    })) {
      await this.casting.openScheduled(c.id).catch((e: Error) => this.logger.warn(e.message));
    }
    for (const c of await this.calls.find({
      where: { status: NarratorCallStatus.OPEN, closesAt: LessThanOrEqual(now) },
    })) {
      await this.casting.closeCall(c.id).catch((e: Error) => this.logger.warn(e.message));
    }
  }
}

@Global()
@Module({
  controllers: [CastingController, AdminCastingController],
  providers: [CastingService, CastingQuery, CallScheduler],
  exports: [CastingService, CastingQuery],
})
export class CastingModule {}
