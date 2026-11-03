import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { EntitlementStatus, FollowTarget } from '@nava/domain';
import { Follow, LibraryItem, ListeningProgress } from './entities/engagement.entities';
import { Edition } from '../editions/entities/edition.entities';
import { Episode } from '../production/entities/production.entities';
import { Entitlement } from '../commerce/entities/commerce.entities';
import { BookRequest } from '../requests/entities/request.entities';
import { Book } from '../books/entities/book.entity';
import { CreativeDirection, DirectionVote } from '../directions/entities/direction.entities';
import { ApplicationSupport, NarratorCall } from '../casting/entities/casting.entities';
import { EditionsQuery } from '../editions/editions.query';
import { RequestsService } from '../requests/requests.service';
import { NarratorsQuery } from '../reputation/narrators.query';

/** "کتابخانهٔ من": listening, purchased, saved and followed — all derived from records. */
@Injectable()
export class LibraryQuery {
  constructor(
    private readonly editionsQuery: EditionsQuery,
    private readonly requests: RequestsService,
    private readonly narrators: NarratorsQuery,
    @InjectRepository(LibraryItem) private readonly saved: Repository<LibraryItem>,
    @InjectRepository(Follow) private readonly follows: Repository<Follow>,
    @InjectRepository(ListeningProgress) private readonly progress: Repository<ListeningProgress>,
    @InjectRepository(Entitlement) private readonly entitlements: Repository<Entitlement>,
    @InjectRepository(Edition) private readonly editions: Repository<Edition>,
    @InjectRepository(Episode) private readonly episodes: Repository<Episode>,
    @InjectRepository(BookRequest) private readonly requestRepo: Repository<BookRequest>,
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(CreativeDirection) private readonly directions: Repository<CreativeDirection>,
    @InjectRepository(DirectionVote) private readonly votes: Repository<DirectionVote>,
    @InjectRepository(NarratorCall) private readonly calls: Repository<NarratorCall>,
    @InjectRepository(ApplicationSupport) private readonly supports: Repository<ApplicationSupport>,
  ) {}

  async library(userId: string) {
    const [progress, ents, savedRows, follows] = await Promise.all([
      this.progress.find({ where: { userId }, order: { updatedAt: 'DESC' } }),
      this.entitlements.find({ where: { userId, status: EntitlementStatus.ACTIVE } }),
      this.saved.find({ where: { userId }, order: { createdAt: 'DESC' } }),
      this.follows.find({ where: { userId }, order: { createdAt: 'DESC' } }),
    ]);
    const editionIds = [...new Set([...progress.map((p) => p.editionId), ...ents.map((e) => e.editionId), ...savedRows.map((s) => s.editionId)])];
    const cards = await this.editionsQuery.cards(
      editionIds.length ? await this.editions.find({ where: { id: In(editionIds) } }) : [],
      userId,
    );
    const eps = progress.length ? await this.episodes.find({ where: { id: In(progress.map((p) => p.episodeId)) } }) : [];

    // listening: last position per edition, not finished
    const seen = new Set<string>();
    const listening = progress
      .filter((p) => (seen.has(p.editionId) ? false : (seen.add(p.editionId), true)))
      .map((p) => {
        const ep = eps.find((e) => e.id === p.episodeId);
        const edition = cards.find((c) => c.id === p.editionId);
        if (!ep || !edition) return null;
        return {
          edition,
          episode: { id: ep.id, number: ep.number, title: ep.title, durationSec: ep.durationSec },
          positionSec: p.positionSec,
          remainingInEpisodeSec: Math.max(0, ep.durationSec - p.positionSec),
          totalEpisodes: edition.progress.planned,
          updatedAt: p.updatedAt,
          finished: p.completed && ep.number >= edition.progress.planned,
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x && !x.finished);

    const followed = await this.followed(userId, follows);
    return {
      counts: {
        listening: listening.length,
        purchased: ents.length,
        saved: savedRows.length,
        followed: followed.length,
        all: new Set([...editionIds]).size + followed.length,
      },
      listening,
      purchased: ents.map((e) => cards.find((c) => c.id === e.editionId)).filter(Boolean),
      saved: savedRows.map((s) => cards.find((c) => c.id === s.editionId)).filter(Boolean),
      followed,
    };
  }

  /** Followed requests / editions / narrators with what the viewer did there. */
  private async followed(userId: string, follows: Follow[]) {
    const reqIds = follows.filter((f) => f.targetType === FollowTarget.BOOK_REQUEST).map((f) => f.targetId);
    const edIds = follows.filter((f) => f.targetType === FollowTarget.EDITION).map((f) => f.targetId);
    const narratorIds = follows.filter((f) => f.targetType === FollowTarget.NARRATOR).map((f) => f.targetId);

    const reqs = reqIds.length ? await this.requestRepo.find({ where: { id: In(reqIds) } }) : [];
    const books = reqs.length ? await this.books.find({ where: { id: In(reqs.map((r) => r.bookId)) } }) : [];
    const requestCards = await this.requests.present(reqs, books, userId);
    const directions = reqs.length ? await this.directions.find({ where: { requestId: In(reqIds) } }) : [];
    const myVotes = directions.length ? await this.votes.find({ where: { userId, directionId: In(directions.map((d) => d.id)) } }) : [];

    const relatedEditionIds = [...edIds, ...reqs.map((r) => r.editionId).filter((x): x is string => !!x)];
    const edCards = relatedEditionIds.length ? await this.editionsQuery.cards(await this.editions.find({ where: { id: In(relatedEditionIds) } }), userId) : [];
    const calls = relatedEditionIds.length ? await this.calls.find({ where: { editionId: In(relatedEditionIds) } }) : [];
    const mySupports = calls.length ? await this.supports.find({ where: { userId, callId: In(calls.map((c) => c.id)) } }) : [];
    const narratorCards = narratorIds.length ? await this.narrators.card(narratorIds) : [];

    return [
      ...requestCards.map((r) => {
        const dir = directions.find((d) => d.requestId === r.id);
        const edition = r.editionId ? edCards.find((e) => e.id === r.editionId) : null;
        const call = edition ? calls.find((c) => c.editionId === edition.id) : null;
        return {
          kind: 'request' as const,
          request: r,
          edition,
          viewer: {
            directionAnswers: dir ? myVotes.filter((v) => v.directionId === dir.id).length : 0,
            directionQuestions: dir?.dimensions.length ?? 0,
            auditionsSupported: call ? mySupports.filter((s) => s.callId === call.id).length : 0,
          },
        };
      }),
      ...edCards.filter((e) => edIds.includes(e.id)).map((e) => ({ kind: 'edition' as const, edition: e })),
      ...narratorCards.map((n) => ({ kind: 'narrator' as const, narrator: n })),
    ];
  }
}
