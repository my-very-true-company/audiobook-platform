import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ImageKind, ModerationStatus, RightsStatus, invariant } from '@nava/domain';
import { must, normalizeSearch } from 'src/shared/utils/text';
import { pageArgs } from 'src/shared/utils/pagination';
import { mediaImageUrl } from 'src/shared/utils/presenters';
import { ImageAsset } from '../media/entities/image.entities';
import { Book } from './entities/book.entity';
import { AdminBooksQueryDto, CreateBookDto, UpdateBookDto } from './dto/books.dto';

export const bookSearchText = (b: Pick<Book, 'title' | 'author' | 'translator' | 'originalTitle'>) =>
  normalizeSearch([b.title, b.originalTitle, b.author, b.translator].filter(Boolean).join(' '));

/** Catalog management. Books are created by staff; users request existing books. */
@Injectable()
export class BooksService {
  constructor(
    @InjectRepository(Book) private readonly books: Repository<Book>,
    @InjectRepository(ImageAsset) private readonly images: Repository<ImageAsset>,
  ) {}

  private async resolveCover(assetId?: string | null, fallbackUrl?: string | null) {
    if (!assetId) return { coverAssetId: null as string | null, coverUrl: fallbackUrl ?? null };
    const asset = await must(this.images.findOne({ where: { id: assetId } }), 'image');
    invariant(asset.kind === ImageKind.BOOK_COVER, 'image.kind_invalid', 'image must be a book cover');
    return { coverAssetId: asset.id, coverUrl: mediaImageUrl(asset.id)! };
  }

  async create(dto: CreateBookDto) {
    const cover = await this.resolveCover(dto.coverAssetId, dto.coverUrl);
    const book = this.books.create({
      ...dto,
      originalTitle: dto.originalTitle ?? null,
      translator: dto.translator ?? null,
      publisher: dto.publisher ?? null,
      firstPublishedYear: dto.firstPublishedYear ?? null,
      localPublishedYear: dto.localPublishedYear ?? null,
      description: dto.description ?? '',
      coverUrl: cover.coverUrl,
      coverAssetId: cover.coverAssetId,
      coverTone: dto.coverTone ?? null,
      isbn: dto.isbn ?? null,
      externalIds: dto.externalIds ?? {},
      genres: dto.genres ?? [],
      language: dto.language ?? 'fa',
      rightsStatus: RightsStatus.UNKNOWN,
    });
    book.searchText = bookSearchText(book);
    return this.books.save(book);
  }

  async update(id: string, dto: UpdateBookDto) {
    const book = await must(this.books.findOne({ where: { id } }), 'book');
    const { coverAssetId, coverUrl, ...rest } = dto;
    Object.assign(book, rest);
    if (coverAssetId !== undefined) {
      const cover = await this.resolveCover(coverAssetId, coverUrl);
      book.coverAssetId = cover.coverAssetId;
      book.coverUrl = cover.coverUrl;
    } else if (coverUrl !== undefined) {
      book.coverUrl = coverUrl ?? null;
    }
    book.searchText = bookSearchText(book);
    return this.books.save(book);
  }

  async adminList(q: AdminBooksQueryDto) {
    const { skip, take, page, limit } = pageArgs(q);
    const qb = this.books.createQueryBuilder('b').orderBy('b.createdAt', 'DESC').skip(skip).take(take);
    if (q.search) qb.andWhere('b.searchText LIKE :s', { s: `%${normalizeSearch(q.search)}%` });
    if (q.rightsStatus) qb.andWhere('b.rightsStatus = :r', { r: q.rightsStatus });
    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  get(id: string) {
    return must(this.books.findOne({ where: { id } }), 'book');
  }

  async getPublic(id: string) {
    const book = await this.get(id);
    if (book.moderationStatus !== ModerationStatus.VISIBLE) {
      return must(Promise.resolve(null), 'book');
    }
    return book;
  }
}
