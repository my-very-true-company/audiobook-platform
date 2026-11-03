import { Global, Module } from '@nestjs/common';
import { AdminRequestsController, RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

@Global()
@Module({
  controllers: [RequestsController, AdminRequestsController],
  providers: [RequestsService],
  exports: [RequestsService],
})
export class RequestsModule {}
