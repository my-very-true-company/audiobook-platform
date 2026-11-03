import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AdminProductionController, StudioController } from './production.controller';
import { ProductionService } from './production.service';
import { ProductionQuery } from './production.query';

/** Releases approved episodes on their scheduled date ("انتشار هفتگی، سه‌شنبه‌ها"). */
@Injectable()
export class ReleaseScheduler {
  private readonly logger = new Logger('ReleaseScheduler');
  constructor(private readonly production: ProductionService) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async tick() {
    const n = await this.production.releaseDue();
    if (n) this.logger.log(`released ${n} episode(s)`);
  }
}

@Global()
@Module({
  controllers: [StudioController, AdminProductionController],
  providers: [ProductionService, ProductionQuery, ReleaseScheduler],
  exports: [ProductionService, ProductionQuery],
})
export class ProductionModule {}
