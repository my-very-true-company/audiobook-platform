import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import {
  ACTIVE_REQUEST_STATUSES,
  BookRequestStatus,
  PublicationStatus,
  RightsAgreementStatus,
  RightsAgreementType,
  RightsStatus,
  agreementIsInForce,
  bookRequestMachine,
  isRightsTerminating,
  publicationMachine,
  rightsAllow,
  rightsMachine,
} from '@nava/domain';
import { Tx, UnitOfWork } from 'src/core/events/unit-of-work';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { Book } from './entities/book.entity';
import { RightsAgreement, RightsHolder, RightsStatusChange } from './entities/rights.entities';
import { BookRequest } from '../requests/entities/request.entities';
import { Edition, EditionStatusChange } from '../editions/entities/edition.entities';
import { ChangeRightsDto, CreateRightsAgreementDto, CreateRightsHolderDto } from './dto/books.dto';

/**
 * Rights are a first-class concern. A change of rights status cascades:
 *  - terminating statuses mark the active request UNAVAILABLE and suspend
 *    published editions (production uploads are blocked by the domain rules);
 *  - restoring rights brings the request back to gathering demand.
 */
@Injectable()
export class RightsService {
  constructor(
    private readonly uow: UnitOfWork,
    @InjectRepository(RightsAgreement) private readonly agreements: Repository<RightsAgreement>,
    @InjectRepository(RightsHolder) private readonly holders: Repository<RightsHolder>,
    @InjectRepository(RightsStatusChange) private readonly history: Repository<RightsStatusChange>,
  ) {}

  changeStatus(actor: AuthUser, bookId: string, dto: ChangeRightsDto) {
    return this.uow.run(async (tx) => {
      await this.applyStatus(tx, actor.id, bookId, dto.status, dto.reason, dto.publicNote);
      return tx.repo(Book).findOneByOrFail({ id: bookId });
    });
  }

  /** Shared by manual changes and agreement activation. */
  async applyStatus(
    tx: Tx,
    actorId: string | null,
    bookId: string,
    to: RightsStatus,
    reason: string,
    publicNote?: string,
  ) {
    const book = await must(tx.repo(Book).findOne({ where: { id: bookId } }), 'book');
    const from = book.rightsStatus;
    if (from === to) return book;
    rightsMachine.assert(from, to);
    book.rightsStatus = to;
    if (publicNote !== undefined) book.rightsNote = publicNote;
    await tx.repo(Book).save(book);
    await tx.repo(RightsStatusChange).save({ bookId, fromStatus: from, toStatus: to, reason, actorId });
    tx.emit('BookRightsChanged', { bookId, from, to }, actorId);

    const request = await tx.repo(BookRequest).findOne({
      where: { bookId, status: In([...ACTIVE_REQUEST_STATUSES]) },
    });

    if (isRightsTerminating(to)) {
      if (request && request.status !== BookRequestStatus.UNAVAILABLE) {
        bookRequestMachine.assert(request.status, BookRequestStatus.UNAVAILABLE);
        request.status = BookRequestStatus.UNAVAILABLE;
        request.statusChangedAt = new Date();
        request.statusReason = reason;
        await tx.repo(BookRequest).save(request);
      }
      const published = await tx.repo(Edition).find({
        where: { bookId, publicationStatus: PublicationStatus.PUBLISHED },
      });
      for (const e of published) {
        publicationMachine.assert(e.publicationStatus, PublicationStatus.SUSPENDED);
        await tx.repo(EditionStatusChange).save({
          editionId: e.id,
          dimension: 'publication',
          fromStatus: e.publicationStatus,
          toStatus: PublicationStatus.SUSPENDED,
          reason: `rights: ${reason}`,
          actorId,
        });
        e.publicationStatus = PublicationStatus.SUSPENDED;
        e.statusReason = reason;
        await tx.repo(Edition).save(e);
        tx.emit('EditionSuspended', { editionId: e.id, reason: 'rights' }, actorId);
      }
    } else if (request?.status === BookRequestStatus.UNAVAILABLE && rightsAllow(to, 'collect_demand') && !isRightsTerminating(to)) {
      request.status = BookRequestStatus.GATHERING_DEMAND;
      request.statusChangedAt = new Date();
      request.statusReason = reason;
      await tx.repo(BookRequest).save(request);
    }
    return book;
  }

  rightsHistory(bookId: string) {
    return this.history.find({ where: { bookId }, order: { createdAt: 'DESC' } });
  }

  listAgreements(bookId: string) {
    return this.agreements.find({ where: { bookId }, order: { createdAt: 'DESC' } });
  }

  createAgreement(actor: AuthUser, bookId: string, dto: CreateRightsAgreementDto) {
    return this.agreements.save(
      this.agreements.create({
        bookId,
        type: dto.type,
        rightsHolderId: dto.rightsHolderId ?? null,
        status: RightsAgreementStatus.DRAFT,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        allowsAudioProduction: dto.allowsAudioProduction ?? true,
        allowsSale: dto.allowsSale ?? true,
        allowsDownload: dto.allowsDownload ?? false,
        maxEditions: dto.maxEditions ?? null,
        documentRef: dto.documentRef ?? null,
        notes: dto.notes ?? null,
        createdById: actor.id,
      }),
    );
  }

  /**
   * Activating an agreement that allows production licenses the book;
   * terminating the last active one sends the book back to review.
   */
  setAgreementStatus(actor: AuthUser, agreementId: string, status: RightsAgreementStatus, reason: string) {
    return this.uow.run(async (tx) => {
      const a = await must(tx.repo(RightsAgreement).findOne({ where: { id: agreementId } }), 'agreement');
      a.status = status;
      await tx.repo(RightsAgreement).save(a);
      const book = await tx.repo(Book).findOneByOrFail({ id: a.bookId });

      if (status === RightsAgreementStatus.ACTIVE && agreementIsInForce(a) && a.allowsAudioProduction) {
        const target =
          a.type === RightsAgreementType.PUBLIC_DOMAIN_DETERMINATION
            ? RightsStatus.PUBLIC_DOMAIN
            : RightsStatus.LICENSED;
        if (book.rightsStatus !== target && rightsMachine.can(book.rightsStatus, target)) {
          await this.applyStatus(tx, actor.id, book.id, target, `agreement activated: ${reason}`);
        }
      }
      if (status === RightsAgreementStatus.TERMINATED || status === RightsAgreementStatus.EXPIRED) {
        const others = await tx.repo(RightsAgreement).count({
          where: { bookId: a.bookId, status: RightsAgreementStatus.ACTIVE, id: Not(a.id) },
        });
        if (others === 0 && rightsMachine.can(book.rightsStatus, RightsStatus.PENDING_REVIEW)) {
          await this.applyStatus(tx, actor.id, book.id, RightsStatus.PENDING_REVIEW, `agreement ended: ${reason}`);
        }
      }
      return a;
    });
  }

  /** Whether the active agreement allows offline downloads (defaults to false). */
  async allowsDownload(bookId: string): Promise<boolean> {
    const active = await this.agreements.find({
      where: { bookId, status: RightsAgreementStatus.ACTIVE },
    });
    return active.some((a) => agreementIsInForce(a) && a.allowsDownload);
  }

  holdersList() {
    return this.holders.find({ order: { name: 'ASC' } });
  }

  createHolder(dto: CreateRightsHolderDto) {
    return this.holders.save(this.holders.create({ ...dto, contact: dto.contact ?? null }));
  }
}
