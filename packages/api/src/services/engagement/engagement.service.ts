import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  CommentTarget,
  DomainError,
  EditionNarratorStatus,
  EditionStatus,
  EntitlementStatus,
  FollowTarget,
  ModerationStatus,
  NarratorProfileStatus,
  aggregateRatings,
  assertCanRate,
  assertValidComment,
  assertValidRating,
  decideStreamAccess,
  isCompeting,
  isPubliclyAvailable,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import {
  Bookmark,
  Comment,
  CommentLike,
  Follow,
  LibraryItem,
  ListeningDay,
  ListeningProgress,
  Rating,
} from './entities/engagement.entities';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { Episode } from '../production/entities/production.entities';
import { Entitlement } from '../commerce/entities/commerce.entities';
import { CreativeProposal } from '../proposals/entities/proposal.entities';
import { NarratorApplication } from '../casting/entities/casting.entities';
import { User } from '../users/entities/user.entity';
import { BookRequest } from '../requests/entities/request.entities';
import { UsersDirectory } from '../users/users-directory.service';
import { RateDto } from './dto/engagement.dto';

const today = () => new Date().toISOString().slice(0, 10);
const MAX_LISTEN_REPORT_SEC = 300;

@Injectable()
export class EngagementService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly directory: UsersDirectory,
    @InjectRepository(Rating) private readonly ratings: Repository<Rating>,
    @InjectRepository(Comment) private readonly comments: Repository<Comment>,
    @InjectRepository(CommentLike) private readonly likes: Repository<CommentLike>,
    @InjectRepository(ListeningProgress) private readonly progress: Repository<ListeningProgress>,
    @InjectRepository(ListeningDay) private readonly days: Repository<ListeningDay>,
    @InjectRepository(Bookmark) private readonly bookmarks: Repository<Bookmark>,
    @InjectRepository(LibraryItem) private readonly library: Repository<LibraryItem>,
    @InjectRepository(Follow) private readonly follows: Repository<Follow>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
  ) {}

  // ---------------- ratings ----------------

  private async listeningOf(userId: string, editionId: string) {
    const sum = await this.days
      .createQueryBuilder('d')
      .select('COALESCE(SUM(d.seconds), 0)', 's')
      .where('d.userId = :userId AND d.editionId = :editionId', { userId, editionId })
      .getRawOne<{ s: string }>();
    const completed = await this.progress.count({ where: { userId, editionId, completed: true } });
    return { listenedSeconds: Number(sum?.s ?? 0), completedEpisodes: completed };
  }

  async myRating(actor: AuthUser, editionId: string) {
    const rating = await this.ratings.findOne({ where: { editionId, userId: actor.id } });
    const narrators = await this.editions.manager
      .getRepository(EditionNarrator)
      .find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } });
    let eligible = true;
    let reason: string | null = null;
    try {
      assertCanRate({ userId: actor.id, editionNarratorIds: narrators.map((n) => n.userId), ...(await this.listeningOf(actor.id, editionId)) });
    } catch (e) {
      eligible = false;
      reason = (e as DomainError).code;
    }
    return { rating, eligible, reason };
  }

  /** A rating belongs to the edition, after enough listening; narrators can't rate their own work. */
  async rate(actor: AuthUser, editionId: string, dto: RateDto) {
    const rating = await this.uow.run(async (tx) => {
      const edition = await must(tx.repo(Edition).findOne({ where: { id: editionId } }), 'edition');
      if (!isPubliclyAvailable(edition)) throw new DomainError('INVARIANT', 'rating.edition_unavailable', 'edition is not available');
      const narrators = await tx.repo(EditionNarrator).find({ where: { editionId, status: EditionNarratorStatus.ACTIVE } });
      assertCanRate({ userId: actor.id, editionNarratorIds: narrators.map((n) => n.userId), ...(await this.listeningOf(actor.id, editionId)) });
      assertValidRating(dto);
      const existing = await tx.repo(Rating).findOne({ where: { editionId, userId: actor.id } });
      const saved = await tx.repo(Rating).save(
        Object.assign(existing ?? tx.repo(Rating).create({ editionId, bookId: edition.bookId, userId: actor.id }), {
          score: dto.score,
          criteria: dto.criteria ?? {},
          review: dto.review?.trim() || null,
        }),
      );
      await this.refreshEditionRating(tx, editionId);
      tx.emit('RatingSubmitted', { ratingId: saved.id, editionId, userId: actor.id, score: dto.score }, actor.id);
      return saved;
    });
    return rating;
  }

  async refreshEditionRating(tx: Tx, editionId: string) {
    const scores = (
      await tx.repo(Rating).find({ where: { editionId, moderationStatus: ModerationStatus.VISIBLE }, select: { score: true } })
    ).map((r) => r.score);
    const agg = aggregateRatings(scores);
    await tx.repo(Edition).update(editionId, {
      ratingAverage: agg.average,
      ratingCount: agg.count,
      ratingDistribution: agg.distribution as unknown as Record<string, number>,
    });
  }

  /** Reviews (ratings with text) — always shown with their edition. */
  async reviews(filter: { editionId?: string; bookId?: string }, limit = 20) {
    const rows = await this.ratings.find({
      where: { ...filter, moderationStatus: ModerationStatus.VISIBLE },
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const withText = rows.filter((r) => r.review).slice(0, limit);
    const users = await this.directory.map(withText.map((r) => r.userId));
    const eds = withText.length ? await this.editions.find({ where: { id: In(withText.map((r) => r.editionId)) } }) : [];
    return {
      total: rows.filter((r) => r.review).length,
      items: withText.map((r) => ({
        id: r.id,
        score: r.score,
        criteria: r.criteria,
        review: r.review,
        createdAt: r.createdAt,
        author: users.get(r.userId) ?? null,
        edition: (() => {
          const e = eds.find((x) => x.id === r.editionId);
          return e ? { id: e.id, title: e.title } : null;
        })(),
      })),
    };
  }

  // ---------------- comments ----------------

  /** Comment context checks: every target type has its own visibility rule. */
  private async targetVisible(tx: Tx, target: CommentTarget, id: string): Promise<{ visible: boolean; ownerId: string | null }> {
    switch (target) {
      case CommentTarget.BOOK: {
        const b = await tx.repo(Book).findOne({ where: { id } });
        return { visible: b?.moderationStatus === ModerationStatus.VISIBLE, ownerId: null };
      }
      case CommentTarget.EDITION: {
        const e = await tx.repo(Edition).findOne({ where: { id } });
        return { visible: !!e && e.moderationStatus === ModerationStatus.VISIBLE && e.status !== EditionStatus.DRAFT, ownerId: null };
      }
      case CommentTarget.NARRATOR: {
        const u = await tx.repo(User).findOne({ where: { id } });
        return { visible: u?.narratorStatus === NarratorProfileStatus.ACTIVE, ownerId: u?.id ?? null };
      }
      case CommentTarget.CREATIVE_PROPOSAL: {
        const p = await tx.repo(CreativeProposal).findOne({ where: { id } });
        return { visible: p?.moderationStatus === ModerationStatus.VISIBLE, ownerId: p?.authorId ?? null };
      }
      case CommentTarget.NARRATOR_APPLICATION: {
        const a = await tx.repo(NarratorApplication).findOne({ where: { id } });
        return { visible: !!a && isCompeting(a), ownerId: a?.narratorId ?? null };
      }
    }
  }

  private fk(target: CommentTarget): keyof Comment {
    return ({
      [CommentTarget.BOOK]: 'bookId',
      [CommentTarget.EDITION]: 'editionId',
      [CommentTarget.NARRATOR]: 'narratorId',
      [CommentTarget.CREATIVE_PROPOSAL]: 'proposalId',
      [CommentTarget.NARRATOR_APPLICATION]: 'applicationId',
    } as const)[target];
  }

  async comment(actor: AuthUser, target: CommentTarget, targetId: string, body: string, parentId?: string) {
    const c = await this.uow.run(async (tx) => {
      const { visible } = await this.targetVisible(tx, target, targetId);
      const parent = parentId ? await must(tx.repo(Comment).findOne({ where: { id: parentId } }), 'comment') : null;
      assertValidComment({
        body,
        target,
        targetId,
        targetVisible: visible,
        parent: parent ? { target: parent.target, targetId: (parent[this.fk(parent.target)] as string) ?? '', parentId: parent.parentId } : null,
      });
      const created = await tx.repo(Comment).save(
        tx.repo(Comment).create({ target, [this.fk(target)]: targetId, parentId: parentId ?? null, authorId: actor.id, body: body.trim() }),
      );
      if (parent) await tx.repo(Comment).increment({ id: parent.id }, 'replyCount', 1);
      if (target === CommentTarget.CREATIVE_PROPOSAL) await tx.repo(CreativeProposal).increment({ id: targetId }, 'commentCount', 1);
      if (target === CommentTarget.NARRATOR_APPLICATION) await tx.repo(NarratorApplication).increment({ id: targetId }, 'commentCount', 1);
      tx.emit('CommentPosted', { commentId: created.id, target, targetId, authorId: actor.id, parentAuthorId: parent?.authorId ?? null }, actor.id);
      return created;
    });
    return (await this.present([c], actor.id))[0];
  }

  private async present(rows: Comment[], viewerId: string | null) {
    const users = await this.directory.map(rows.map((r) => r.authorId));
    const liked = viewerId && rows.length ? await this.likes.find({ where: { userId: viewerId, commentId: In(rows.map((r) => r.id)) } }) : [];
    return rows.map((r) => ({
      id: r.id,
      target: r.target,
      parentId: r.parentId,
      body: r.body,
      likeCount: r.likeCount,
      replyCount: r.replyCount,
      createdAt: r.createdAt,
      author: users.get(r.authorId) ?? null,
      viewerLiked: liked.some((l) => l.commentId === r.id),
      isMine: viewerId === r.authorId,
    }));
  }

  async thread(target: CommentTarget, targetId: string, viewerId: string | null, limit = 30) {
    const where = { target, [this.fk(target)]: targetId, moderationStatus: ModerationStatus.VISIBLE };
    const top = await this.comments.find({ where: { ...where, parentId: IsNull() }, order: { createdAt: 'DESC' }, take: limit });
    const replies = top.length ? await this.comments.find({ where: { ...where, parentId: In(top.map((t) => t.id)) }, order: { createdAt: 'ASC' } }) : [];
    const total = await this.comments.count({ where });
    const presented = await this.present([...top, ...replies], viewerId);
    return {
      total,
      items: presented.filter((c) => !c.parentId).map((c) => ({ ...c, replies: presented.filter((r) => r.parentId === c.id) })),
    };
  }

  /** Likes are a social signal only. */
  async like(actor: AuthUser, commentId: string, on: boolean) {
    await this.uow.run(async (tx) => {
      const c = await must(tx.repo(Comment).findOne({ where: { id: commentId } }), 'comment');
      if (c.authorId === actor.id) throw new DomainError('FORBIDDEN', 'comment.self_like', 'you cannot like your own comment');
      const exists = await tx.repo(CommentLike).exist({ where: { commentId, userId: actor.id } });
      if (on && !exists) await tx.repo(CommentLike).save({ commentId, userId: actor.id });
      if (!on && exists) await tx.repo(CommentLike).delete({ commentId, userId: actor.id });
      c.likeCount = await tx.repo(CommentLike).count({ where: { commentId } });
      await tx.repo(Comment).save(c);
    });
    return { ok: true };
  }

  async deleteOwnComment(actor: AuthUser, commentId: string) {
    const c = await must(this.comments.findOne({ where: { id: commentId } }), 'comment');
    if (c.authorId !== actor.id) throw new DomainError('FORBIDDEN', 'comment.not_owner', 'not your comment');
    c.moderationStatus = ModerationStatus.REMOVED; // soft delete — history is kept
    await this.comments.save(c);
    return { ok: true };
  }

  // ---------------- listening ----------------

  /**
   * Progress report from the player. Only counts for episodes the user may
   * actually stream (listening drives rating eligibility and statistics).
   */
  async reportProgress(actor: AuthUser, episodeId: string, positionSec: number, listenedSec: number, completed?: boolean) {
    return this.uow.run(async (tx) => {
      const ep = await must(tx.repo(Episode).findOne({ where: { id: episodeId } }), 'episode');
      const edition = await tx.repo(Edition).findOneByOrFail({ id: ep.editionId });
      const entitled = await tx.repo(Entitlement).exist({ where: { userId: actor.id, editionId: edition.id, status: EntitlementStatus.ACTIVE } });
      const access = decideStreamAccess({
        userId: actor.id,
        edition,
        episode: { number: ep.number, listenable: ep.publishedRevisionId !== null, moderationStatus: ep.moderationStatus },
        hasActiveEntitlement: entitled,
        isProductionMember: false,
      });
      if (!access.allowed) throw new DomainError('FORBIDDEN', 'listening.not_allowed', 'you cannot listen to this episode');

      const pos = Math.min(positionSec, ep.durationSec || positionSec);
      const existing = await tx.repo(ListeningProgress).findOne({ where: { userId: actor.id, episodeId } });
      await tx.repo(ListeningProgress).save(
        Object.assign(existing ?? tx.repo(ListeningProgress).create({ userId: actor.id, editionId: edition.id, episodeId }), {
          positionSec: pos,
          completed: completed ?? existing?.completed ?? (ep.durationSec > 0 && pos >= ep.durationSec - 15),
        }),
      );

      const firstTimeEdition = !(await tx.repo(ListeningDay).exist({ where: { userId: actor.id, editionId: edition.id } }));
      const firstTimeEpisode = !(await tx.repo(ListeningDay).exist({ where: { userId: actor.id, episodeId } }));
      const day = today();
      const d = await tx.repo(ListeningDay).findOne({ where: { userId: actor.id, episodeId, day } });
      const add = Math.min(listenedSec, MAX_LISTEN_REPORT_SEC);
      await tx.repo(ListeningDay).save(
        Object.assign(d ?? tx.repo(ListeningDay).create({ userId: actor.id, editionId: edition.id, episodeId, day, seconds: 0 }), {
          seconds: (d?.seconds ?? 0) + add,
        }),
      );
      if (firstTimeEdition) await tx.repo(Edition).increment({ id: edition.id }, 'listenerCount', 1);
      if (firstTimeEpisode) await tx.repo(Episode).increment({ id: ep.id }, 'listenerCount', 1);
      return { ok: true };
    });
  }

  /** "ادامهٔ گوش دادن" — the most recent thing the user listened to. */
  async nowPlaying(userId: string) {
    const last = await this.progress.findOne({ where: { userId }, order: { updatedAt: 'DESC' } });
    if (!last) return null;
    const ep = await this.editions.manager.getRepository(Episode).findOne({ where: { id: last.episodeId } });
    const edition = await this.editions.findOne({ where: { id: last.editionId } });
    if (!ep || !edition) return null;
    return {
      episode: { id: ep.id, number: ep.number, title: ep.title, durationSec: ep.durationSec },
      editionId: edition.id,
      positionSec: last.positionSec,
    };
  }

  async listBookmarks(userId: string, editionId: string) {
    return this.bookmarks.find({ where: { userId, editionId }, order: { createdAt: 'DESC' } });
  }

  async addBookmark(actor: AuthUser, episodeId: string, positionSec: number, note?: string) {
    const ep = await must(this.editions.manager.getRepository(Episode).findOne({ where: { id: episodeId } }), 'episode');
    return this.bookmarks.save(this.bookmarks.create({ userId: actor.id, editionId: ep.editionId, episodeId, positionSec, note: note ?? null }));
  }

  async deleteBookmark(actor: AuthUser, id: string) {
    const b = await must(this.bookmarks.findOne({ where: { id } }), 'bookmark');
    if (b.userId !== actor.id) throw new DomainError('FORBIDDEN', 'bookmark.not_owner', 'not your bookmark');
    await this.bookmarks.delete(id);
    return { ok: true };
  }

  // ---------------- library & follows ----------------

  async save(actor: AuthUser, editionId: string, on: boolean) {
    await must(this.editions.findOne({ where: { id: editionId } }), 'edition');
    const exists = await this.library.exist({ where: { userId: actor.id, editionId } });
    if (on && !exists) await this.library.save({ userId: actor.id, editionId });
    if (!on && exists) await this.library.delete({ userId: actor.id, editionId });
    return { saved: on };
  }

  async follow(actor: AuthUser, targetType: FollowTarget, targetId: string, on: boolean) {
    const repo =
      targetType === FollowTarget.EDITION ? Edition : targetType === FollowTarget.BOOK_REQUEST ? BookRequest : User;
    await must(this.editions.manager.getRepository(repo).findOne({ where: { id: targetId } }), targetType);
    if (targetType === FollowTarget.NARRATOR && targetId === actor.id) {
      throw new DomainError('INVARIANT', 'follow.self', 'you cannot follow yourself');
    }
    const exists = await this.follows.exist({ where: { userId: actor.id, targetType, targetId } });
    if (on && !exists) await this.follows.save({ userId: actor.id, targetType, targetId });
    if (!on && exists) await this.follows.delete({ userId: actor.id, targetType, targetId });
    return { following: on };
  }
}
