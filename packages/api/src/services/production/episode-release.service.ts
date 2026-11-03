import { Injectable } from '@nestjs/common';
import {
  EditionNarratorStatus,
  EpisodeStatus,
  RevisionStatus,
  assertCanPublishEpisode,
} from '@nava/domain';
import { Tx } from 'src/core/events/unit-of-work';
import { Edition, EditionNarrator } from '../editions/entities/edition.entities';
import { Book } from '../books/entities/book.entity';
import { Episode, EpisodeRevision, EpisodeStatusChange } from './entities/production.entities';

/**
 * Releases an approved episode to listeners. The active revision becomes the
 * published one; the previously published revision is superseded (kept).
 */
@Injectable()
export class EpisodeReleaseService {
  async releaseInTx(tx: Tx, ep: Episode, actorId: string | null) {
    const edition = await tx.repo(Edition).findOneByOrFail({ id: ep.editionId });
    const book = await tx.repo(Book).findOneByOrFail({ id: edition.bookId });
    const narrators = await tx.repo(EditionNarrator).find({
      where: { editionId: edition.id, status: EditionNarratorStatus.ACTIVE },
    });
    assertCanPublishEpisode(ep, {
      editionStatus: edition.status,
      publicationStatus: edition.publicationStatus,
      rightsStatus: book.rightsStatus,
      activeNarratorIds: narrators.map((n) => n.userId),
    });

    const from = ep.status;
    const revisions = tx.repo(EpisodeRevision);
    if (ep.publishedRevisionId && ep.publishedRevisionId !== ep.activeRevisionId) {
      await revisions.update(ep.publishedRevisionId, { status: RevisionStatus.SUPERSEDED });
    }
    if (ep.activeRevisionId) {
      await revisions.update(ep.activeRevisionId, { status: RevisionStatus.PUBLISHED, publishedAt: new Date() });
    }
    ep.status = EpisodeStatus.PUBLISHED;
    ep.publishedRevisionId = ep.activeRevisionId;
    ep.publishedAt = ep.publishedAt ?? new Date();
    await tx.repo(Episode).save(ep);
    await tx.repo(EpisodeStatusChange).save({
      episodeId: ep.id,
      fromStatus: from,
      toStatus: EpisodeStatus.PUBLISHED,
      actorId,
      note: null,
    });
    tx.emit(
      'EpisodePublished',
      { episodeId: ep.id, editionId: ep.editionId, number: ep.number, title: ep.title },
      actorId,
    );
  }
}
