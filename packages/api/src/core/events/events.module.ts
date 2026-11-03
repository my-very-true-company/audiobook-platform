import { Global, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DomainEventRecord } from './domain-event.entity';
import { UnitOfWork } from './unit-of-work';

@Global()
@Module({
  imports: [EventEmitterModule.forRoot(), TypeOrmModule.forFeature([DomainEventRecord])],
  providers: [UnitOfWork],
  exports: [UnitOfWork],
})
export class EventsModule {}
