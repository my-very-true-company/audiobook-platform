import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmConfigModule } from './core/database/typeorm.module';
import { EntitiesModule } from './core/database/entities.module';
import { EventsModule } from './core/events/events.module';
import { SeedModule } from './core/database/seed/seed.module';
import { LoggerMiddleware } from './core/middlewares/logger.middleware';
import { StorageModule } from './infrastructure/storage/storage.module';
import { PaymentModule } from './infrastructure/payment/payment.module';
import { AudioProcessingModule } from './infrastructure/audio-processing/audio-processing.module';
import { SmsModule } from './infrastructure/sms/sms.module';
import { AuthModule } from './services/auth/auth.module';
import { UsersModule } from './services/users/users.module';
import { BooksModule } from './services/books/books.module';
import { RequestsModule } from './services/requests/requests.module';
import { DirectionsModule } from './services/directions/directions.module';
import { ProposalsModule } from './services/proposals/proposals.module';
import { EditionsModule } from './services/editions/editions.module';
import { CastingModule } from './services/casting/casting.module';
import { MediaModule } from './services/media/media.module';
import { ProductionModule } from './services/production/production.module';
import { CommerceModule } from './services/commerce/commerce.module';
import { FinanceModule } from './services/finance/finance.module';
import { EngagementModule } from './services/engagement/engagement.module';
import { NotificationsModule } from './services/notifications/notifications.module';
import { ModerationModule } from './services/moderation/moderation.module';
import { ReputationModule } from './services/reputation/reputation.module';
import { DiscoveryModule } from './services/discovery/discovery.module';
import { AdminModule } from './services/admin/admin.module';

@Module({
  imports: [
    // core
    TypeOrmConfigModule,
    EntitiesModule,
    EventsModule,
    ScheduleModule.forRoot(),
    // infrastructure adapters (mock or live, chosen by env)
    StorageModule,
    PaymentModule,
    AudioProcessingModule,
    SmsModule,
    // features
    AuthModule,
    UsersModule,
    BooksModule,
    RequestsModule,
    DirectionsModule,
    ProposalsModule,
    EditionsModule,
    CastingModule,
    MediaModule,
    ProductionModule,
    CommerceModule,
    FinanceModule,
    EngagementModule,
    NotificationsModule,
    ModerationModule,
    ReputationModule,
    DiscoveryModule,
    AdminModule,
    // mock data (only active when DATA_SOURCE=mock)
    SeedModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*path');
  }
}
