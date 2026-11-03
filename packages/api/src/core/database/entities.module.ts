import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from 'src/services/users/entities/user.entity';
import { NarratorProfile } from 'src/services/users/entities/narrator-profile.entity';
import { UserPreferences } from 'src/services/users/entities/user-preferences.entity';
import { AuthSession, OtpChallenge } from 'src/services/auth/auth.entities';
import { Book } from 'src/services/books/entities/book.entity';
import { RightsAgreement, RightsHolder, RightsStatusChange } from 'src/services/books/entities/rights.entities';
import { BookRequest, DemandMilestone, RequestSupport } from 'src/services/requests/entities/request.entities';
import { CreativeDirection, DirectionVote, ReferenceSample } from 'src/services/directions/entities/direction.entities';
import { CreativeProposal, ProposalVote } from 'src/services/proposals/entities/proposal.entities';
import { Edition, EditionNarrator, EditionStatusChange } from 'src/services/editions/entities/edition.entities';
import {
  ApplicationSupport,
  EditorialEvaluation,
  NarratorApplication,
  NarratorCall,
  SelectionDecision,
} from 'src/services/casting/entities/casting.entities';
import {
  Episode,
  EpisodeRevision,
  EpisodeStatusChange,
  ProductionMessage,
} from 'src/services/production/entities/production.entities';
import { AudioAsset, ProcessingJob, UploadSession } from 'src/services/media/entities/media.entities';
import { ImageAsset } from 'src/services/media/entities/image.entities';
import { Entitlement, PaymentEvent, Purchase } from 'src/services/commerce/entities/commerce.entities';
import { LedgerEntry, Payout, RevenueAgreement } from 'src/services/finance/entities/finance.entities';
import {
  Bookmark,
  Comment,
  CommentLike,
  Follow,
  LibraryItem,
  ListeningDay,
  ListeningProgress,
  Rating,
} from 'src/services/engagement/entities/engagement.entities';
import { Notification, NotificationPreference } from 'src/services/notifications/entities/notification.entities';
import { ContentReport, ModerationAction } from 'src/services/moderation/entities/moderation.entities';
import { ReputationSnapshot } from 'src/services/reputation/entities/reputation-snapshot.entity';
import { DomainEventRecord } from 'src/core/events/domain-event.entity';

export const ENTITIES = [
  User,
  NarratorProfile,
  UserPreferences,
  OtpChallenge,
  AuthSession,
  Book,
  RightsHolder,
  RightsAgreement,
  RightsStatusChange,
  BookRequest,
  RequestSupport,
  DemandMilestone,
  CreativeDirection,
  DirectionVote,
  ReferenceSample,
  CreativeProposal,
  ProposalVote,
  Edition,
  EditionNarrator,
  EditionStatusChange,
  NarratorCall,
  NarratorApplication,
  ApplicationSupport,
  EditorialEvaluation,
  SelectionDecision,
  Episode,
  EpisodeRevision,
  EpisodeStatusChange,
  ProductionMessage,
  AudioAsset,
  ImageAsset,
  UploadSession,
  ProcessingJob,
  Purchase,
  PaymentEvent,
  Entitlement,
  RevenueAgreement,
  LedgerEntry,
  Payout,
  Rating,
  Comment,
  CommentLike,
  ListeningProgress,
  ListeningDay,
  Bookmark,
  LibraryItem,
  Follow,
  Notification,
  NotificationPreference,
  ModerationAction,
  ContentReport,
  ReputationSnapshot,
  DomainEventRecord,
];

/**
 * Registers every entity repository once. Feature modules own their use cases;
 * repositories are shared so cross-feature use cases (e.g. finalizing a
 * selection touches casting, editions and requests) run in one transaction
 * without circular module imports.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature(ENTITIES)],
  exports: [TypeOrmModule],
})
export class EntitiesModule {}
