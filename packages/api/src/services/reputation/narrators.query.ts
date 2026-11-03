import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  COMPETING_STATUSES,
  EditionStatus,
  FollowTarget,
  ModerationStatus,
  NarratorProfileStatus,
  RATING_CRITERIA,
} from '@nava/domain';
import { must } from 'src/shared/utils/text';
import { initialsOf, mediaImageUrl } from 'src/shared/utils/presenters';
import { User } from '../users/entities/user.entity';
import { NarratorProfile } from '../users/entities/narrator-profile.entity';
import { Follow, Rating } from '../engagement/entities/engagement.entities';
import { NarratorApplication, NarratorCall } from '../casting/entities/casting.entities';
import { Edition } from '../editions/entities/edition.entities';
import { EditionsQuery } from '../editions/editions.query';
import { UsersDirectory } from '../users/users-directory.service';
import { NarratorStatsService } from './narrator-stats.service';

/** Public narrator profile ("پروفایل گوینده"). */
@Injectable()
export class NarratorsQuery {
  constructor(
    private readonly stats: NarratorStatsService,
    private readonly editionsQuery: EditionsQuery,
    private readonly directory: UsersDirectory,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(NarratorProfile) private readonly profiles: Repository<NarratorProfile>,
    @InjectRepository(Follow) private readonly follows: Repository<Follow>,
    @InjectRepository(Rating) private readonly ratings: Repository<Rating>,
    @InjectRepository(NarratorApplication) private readonly applications: Repository<NarratorApplication>,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
  ) {}

  async card(userIds: string[]) {
    const [users, profiles, stats] = await Promise.all([
      this.users.find({ where: { id: In(userIds) } }),
      this.profiles.find({ where: { userId: In(userIds) } }),
      this.stats.many(userIds),
    ]);
    return users.map((u) => {
      const p = profiles.find((x) => x.userId === u.id);
      const s = stats.get(u.id)!;
      return {
        id: u.id,
        displayName: u.displayName,
        initials: initialsOf(u.displayName),
        avatarUrl: mediaImageUrl(u.avatarAssetId),
        headline: p?.headline ?? null,
        tags: p?.tags ?? [],
        platformVerified: p?.platformVerified ?? false,
        isNew: s.completedEditions === 0 && s.publishedEditions === 0,
        stats: s,
      };
    });
  }

  async profile(narratorId: string, viewerId: string | null) {
    const user = await must(this.users.findOne({ where: { id: narratorId } }), 'narrator');
    if (user.narratorStatus !== NarratorProfileStatus.ACTIVE || user.moderationStatus !== ModerationStatus.VISIBLE) {
      await must(Promise.resolve(null), 'narrator');
    }
    const profile = await this.profiles.findOne({ where: { userId: narratorId } });
    const [card] = await this.card([narratorId]);
    const editions = await this.stats.editionsOf(narratorId);
    const publicEditions = editions.filter((e) => this.editionsQuery.isPublicEdition(e) && e.status !== EditionStatus.DRAFT);
    const works = await this.editionsQuery.cards(publicEditions, viewerId);

    const ratings = publicEditions.length
      ? await this.ratings.find({
          where: { editionId: In(publicEditions.map((e) => e.id)), moderationStatus: ModerationStatus.VISIBLE },
          order: { createdAt: 'DESC' },
        })
      : [];
    const criteria = Object.fromEntries(
      RATING_CRITERIA.map((c) => {
        const vals = ratings.map((r) => r.criteria?.[c]).filter((v): v is number => typeof v === 'number');
        return [c, vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null];
      }),
    );
    const reviewers = await this.directory.map(ratings.slice(0, 10).map((r) => r.userId));
    const reviews = ratings
      .filter((r) => r.review)
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        score: r.score,
        review: r.review,
        createdAt: r.createdAt,
        author: reviewers.get(r.userId) ?? null,
        edition: works.find((w) => w.id === r.editionId)
          ? { id: r.editionId, title: works.find((w) => w.id === r.editionId)!.title, bookTitle: works.find((w) => w.id === r.editionId)!.book.title }
          : null,
      }));

    const competing = await this.applications.find({
      where: { narratorId, status: In([...COMPETING_STATUSES]), moderationStatus: ModerationStatus.VISIBLE },
    });
    const competingCalls = competing.length ? await this.calls.find({ where: { id: In(competing.map((a) => a.callId)) } }) : [];
    const competingEditions = competing.length
      ? await this.editionsQuery.cards(await this.editions.find({ where: { id: In(competing.map((a) => a.editionId)) } }))
      : [];

    const followers = await this.follows.count({ where: { targetType: FollowTarget.NARRATOR, targetId: narratorId } });
    const following = viewerId
      ? await this.follows.exist({ where: { userId: viewerId, targetType: FollowTarget.NARRATOR, targetId: narratorId } })
      : false;

    return {
      ...card,
      bio: profile?.bio ?? null,
      city: profile?.city ?? null,
      samples: profile?.samples ?? [],
      voiceSampleAssetId: profile?.voiceSampleAssetId ?? null,
      followers,
      criteria,
      activeProjects: [
        ...competing.map((a) => ({
          kind: 'competing' as const,
          applicationId: a.id,
          supportCount: a.supportCount,
          call: competingCalls.find((c) => c.id === a.callId) ?? null,
          edition: competingEditions.find((e) => e.id === a.editionId) ?? null,
        })),
        ...works
          .filter((w) => [EditionStatus.IN_PRODUCTION, EditionStatus.READY_FOR_PRODUCTION, EditionStatus.UNDER_REVIEW].includes(w.status))
          .map((w) => ({ kind: 'producing' as const, edition: w })),
      ],
      works,
      reviews,
      viewer: viewerId ? { following, isSelf: viewerId === narratorId } : null,
    };
  }

  async list(limit = 20) {
    const users = await this.users.find({
      where: { narratorStatus: NarratorProfileStatus.ACTIVE, moderationStatus: ModerationStatus.VISIBLE },
      take: limit,
    });
    const cards = await this.card(users.map((u) => u.id));
    return cards.sort((a, b) => b.stats.reputation - a.stats.reputation);
  }
}
