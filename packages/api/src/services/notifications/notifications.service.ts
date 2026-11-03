import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { NotificationCategory } from '@nava/domain';
import { SmsSender } from 'src/infrastructure/sms/sms.port';
import { User } from '../users/entities/user.entity';
import {
  Notification,
  NotificationLink,
  NotificationPreference,
} from './entities/notification.entities';

export interface NotifyInput {
  userIds: Iterable<string>;
  category: NotificationCategory;
  title: string;
  body?: string;
  link?: NotificationLink | null;
  dedupeKey?: string;
  excludeUserId?: string | null;
}

/** In-app inbox + optional SMS, honoring per-category preferences. */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly sms: SmsSender,
    @InjectRepository(Notification) private readonly notifications: Repository<Notification>,
    @InjectRepository(NotificationPreference)
    private readonly prefs: Repository<NotificationPreference>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async notify(input: NotifyInput) {
    const ids = [...new Set(input.userIds)].filter((id) => id !== input.excludeUserId);
    if (!ids.length) return 0;
    const prefs = await this.prefs.find({ where: { userId: In(ids), category: input.category } });
    const inApp = ids.filter((id) => prefs.find((p) => p.userId === id)?.inApp ?? true);
    if (input.dedupeKey) {
      const already = await this.notifications.find({
        where: { userId: In(inApp), dedupeKey: input.dedupeKey },
        select: { userId: true },
      });
      const skip = new Set(already.map((a) => a.userId));
      inApp.splice(0, inApp.length, ...inApp.filter((id) => !skip.has(id)));
    }
    if (inApp.length) {
      await this.notifications.save(
        inApp.map((userId) =>
          this.notifications.create({
            userId,
            category: input.category,
            title: input.title,
            body: input.body ?? '',
            link: input.link ?? null,
            dedupeKey: input.dedupeKey ?? null,
          }),
        ),
      );
    }
    const smsIds = ids.filter((id) => prefs.find((p) => p.userId === id)?.sms);
    if (smsIds.length) {
      const users = await this.users.find({
        where: { id: In(smsIds) },
        select: { id: true, phone: true },
      });
      for (const u of users) {
        await this.sms
          .send(u.phone, `نوا: ${input.title}`)
          .catch((e: Error) => this.logger.warn(e.message));
      }
    }
    return inApp.length;
  }

  async inbox(userId: string, category?: NotificationCategory, limit = 50) {
    const items = await this.notifications.find({
      where: { userId, ...(category ? { category } : {}) },
      order: { createdAt: 'DESC' },
      take: limit,
    });
    const unread = await this.notifications
      .createQueryBuilder('n')
      .select('n.category', 'category')
      .addSelect('COUNT(*)', 'n')
      .where('n.userId = :userId AND n.readAt IS NULL', { userId })
      .groupBy('n.category')
      .getRawMany<{ category: NotificationCategory; n: string }>();
    const totals = await this.notifications
      .createQueryBuilder('n')
      .select('n.category', 'category')
      .addSelect('COUNT(*)', 'n')
      .where('n.userId = :userId', { userId })
      .groupBy('n.category')
      .getRawMany<{ category: NotificationCategory; n: string }>();
    return {
      items,
      unread: Object.fromEntries(unread.map((u) => [u.category, Number(u.n)])),
      unreadTotal: unread.reduce((a, u) => a + Number(u.n), 0),
      totals: Object.fromEntries(totals.map((t) => [t.category, Number(t.n)])),
    };
  }

  async markRead(userId: string, id?: string) {
    await this.notifications.update(id ? { id, userId } : { userId, readAt: IsNull() }, {
      readAt: new Date(),
    });
    return { ok: true };
  }

  async preferences(userId: string) {
    const rows = await this.prefs.find({ where: { userId } });
    return Object.values(NotificationCategory).map(
      (category) =>
        rows.find((r) => r.category === category) ?? {
          userId,
          category,
          inApp: true,
          sms: false,
          email: false,
        },
    );
  }

  async setPreference(
    userId: string,
    category: NotificationCategory,
    value: { inApp?: boolean; sms?: boolean; email?: boolean },
  ) {
    const existing = await this.prefs.findOne({ where: { userId, category } });
    await this.prefs.save(
      Object.assign(existing ?? this.prefs.create({ userId, category }), value),
    );
    return this.preferences(userId);
  }
}
