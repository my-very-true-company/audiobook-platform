import { Controller, Get, Global, Injectable, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import {
  ApplicationStatus,
  BookRequestStatus,
  EpisodeStatus,
  NarratorProfileStatus,
  Permission,
  ProcessingJobStatus,
  applicationMachine,
  bookRequestMachine,
  directionMachine,
  editionMachine,
  episodeMachine,
  moderationMachine,
  narratorCallMachine,
  narratorProfileMachine,
  paymentMachine,
  publicationMachine,
  rightsMachine,
} from '@nava/domain';
import { RequirePermissions, RequireStaff } from 'src/shared/decorators/permissions.decorator';
import { DomainEventRecord } from 'src/core/events/domain-event.entity';
import { Book } from '../books/entities/book.entity';
import { BookRequest } from '../requests/entities/request.entities';
import { Edition } from '../editions/entities/edition.entities';
import { NarratorApplication } from '../casting/entities/casting.entities';
import { Episode } from '../production/entities/production.entities';
import { ProcessingJob } from '../media/entities/media.entities';
import { User } from '../users/entities/user.entity';
import { ContentReport, ReportStatus } from '../moderation/entities/moderation.entities';
import { FinanceService } from '../finance/finance.service';
import { DiscoveryService } from '../discovery/discovery.service';

const MACHINES = {
  rights: rightsMachine,
  book_request: bookRequestMachine,
  creative_direction: directionMachine,
  edition: editionMachine,
  edition_publication: publicationMachine,
  narrator_call: narratorCallMachine,
  narrator_application: applicationMachine,
  episode: episodeMachine,
  payment: paymentMachine,
  moderation: moderationMachine,
  narrator_profile: narratorProfileMachine,
};

@Injectable()
export class AdminDashboardService {
  constructor(
    private readonly finance: FinanceService,
    private readonly discovery: DiscoveryService,
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(BookRequest) private readonly requests: Repository<BookRequest>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(ProcessingJob) private readonly jobs: Repository<ProcessingJob>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(ContentReport) private readonly reports: Repository<ContentReport>,
    @InjectRepository(DomainEventRecord) private readonly events: Repository<DomainEventRecord>,
  ) {}

  /** What needs attention, per team. */
  async dashboard() {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const [stats, revenue, editionRows, requestRows, recentEventTimes, recentEvents] = await Promise.all([
      this.discovery.stats(),
      this.finance.summary({}),
      this.editions
        .createQueryBuilder('e')
        .select('e.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('e.status')
        .getRawMany<{ status: string; count: string }>(),
      this.requests
        .createQueryBuilder('r')
        .select('r.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .groupBy('r.status')
        .getRawMany<{ status: string; count: string }>(),
      this.events.find({
        where: { occurredAt: MoreThan(since) },
        select: ['occurredAt'],
        order: { occurredAt: 'ASC' },
        take: 5000,
      }),
      this.events.find({ order: { occurredAt: 'DESC' }, take: 20 }),
    ]);

    const eventsByDay = (() => {
      const days: { day: string; count: number }[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        days.push({ day: key, count: 0 });
      }
      const index = new Map(days.map((x, i) => [x.day, i]));
      for (const e of recentEventTimes) {
        const key = new Date(e.occurredAt).toISOString().slice(0, 10);
        const i = index.get(key);
        if (i !== undefined) days[i].count += 1;
      }
      return days;
    })();

    const queues = {
      requestsAtTarget: (await this.requests.find({ where: { status: BookRequestStatus.GATHERING_DEMAND } })).filter(
        (r) => r.supporterCount >= r.demandTarget,
      ).length,
      pendingTechnicalChecks: await this.applications.count({ where: { status: ApplicationStatus.SUBMITTED } }),
      episodesToReview: await this.episodes.count({ where: { status: EpisodeStatus.READY_FOR_REVIEW } }),
      approvedNotPublished: await this.episodes.count({ where: { status: EpisodeStatus.APPROVED } }),
      failedProcessing: await this.jobs.count({ where: { status: ProcessingJobStatus.FAILED } }),
      narratorsToVerify: await this.users.count({
        where: { narratorStatus: NarratorProfileStatus.PENDING_VERIFICATION },
      }),
      openReports: await this.reports.count({ where: { status: ReportStatus.OPEN } }),
    };

    return {
      stats,
      revenue,
      counts: {
        users: await this.users.count(),
        books: await this.books.count(),
        editions: await this.editions.count(),
      },
      queues,
      recentEvents,
      charts: {
        editionsByStatus: editionRows.map((r) => ({ status: r.status, count: Number(r.count) })),
        requestsByStatus: requestRows.map((r) => ({ status: r.status, count: Number(r.count) })),
        revenueShares: [
          { key: 'platform', label: 'پلتفرم', amount: revenue.platform ?? 0 },
          { key: 'narrators', label: 'گویندگان', amount: revenue.narrators ?? 0 },
          { key: 'rightsHolder', label: 'حقوق‌دار', amount: revenue.rightsHolder ?? 0 },
          { key: 'fees', label: 'کارمزد', amount: revenue.fees ?? 0 },
        ],
        queues: Object.entries(queues).map(([key, count]) => ({ key, count })),
        eventsByDay,
      },
    };
  }

  eventLog(type?: string, limit = 200) {
    return this.events.find({
      where: type ? { type: In(type.split(',')) } : {},
      order: { occurredAt: 'DESC' },
      take: Math.min(limit, 1000),
    });
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminDashboardService) {}

  @Get('dashboard')
  @RequireStaff()
  dashboard() {
    return this.admin.dashboard();
  }

  @Get('events')
  @RequirePermissions(Permission.AUDIT_READ)
  events(@Query('type') type?: string, @Query('limit') limit?: string) {
    return this.admin.eventLog(type, Number(limit) || 200);
  }

  /** The domain state machines, so the panel can show allowed transitions. */
  @Get('state-machines')
  @RequireStaff()
  machines() {
    return Object.fromEntries(Object.entries(MACHINES).map(([name, m]) => [name, m.describe()]));
  }
}

@Global()
@Module({
  controllers: [AdminController],
  providers: [AdminDashboardService],
})
export class AdminModule {}
