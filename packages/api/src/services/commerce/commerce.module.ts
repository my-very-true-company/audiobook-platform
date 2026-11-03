import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AdminCommerceController, CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';

@Injectable()
export class OrderExpiry {
  private readonly logger = new Logger('OrderExpiry');
  constructor(private readonly commerce: CommerceService) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick() {
    const n = await this.commerce.expirePending();
    if (n) this.logger.log(`expired ${n} unpaid order(s)`);
  }
}

@Global()
@Module({
  controllers: [CommerceController, AdminCommerceController],
  providers: [CommerceService, OrderExpiry],
  exports: [CommerceService],
})
export class CommerceModule {}
