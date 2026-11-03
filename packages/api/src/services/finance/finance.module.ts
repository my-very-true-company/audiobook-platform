import { Global, Module } from '@nestjs/common';
import { AdminFinanceController, StudioFinanceController } from './finance.controller';
import { FinanceService } from './finance.service';

@Global()
@Module({
  controllers: [StudioFinanceController, AdminFinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
