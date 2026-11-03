import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AVATAR_REQUIREMENTS,
  BOOK_COVER_REQUIREMENTS,
  ImageKind,
  Permission,
  assertImageUploadOk,
  invariant,
  requirePermission,
} from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { must } from 'src/shared/utils/text';
import { AuthUser } from 'src/shared/types/auth-user';
import { Book } from '../books/entities/book.entity';
import { User } from '../users/entities/user.entity';
import { ImageAsset } from './entities/image.entities';

const reqOf = (kind: ImageKind) =>
  kind === ImageKind.AVATAR ? AVATAR_REQUIREMENTS : BOOK_COVER_REQUIREMENTS;

@Injectable()
export class ImagesService {
  private readonly cfg = appConfig();

  constructor(
    private readonly storage: ObjectStorage,
    @InjectRepository(ImageAsset) private readonly images: Repository<ImageAsset>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Book) private readonly books: Repository<Book>,
  ) {}

  /** Stable public URL that proxies object storage (presign or byte stream). */
  publicUrl(assetId: string) {
    return `${this.cfg.publicApiUrl}/media/images/${assetId}`;
  }

  async upload(
    actor: AuthUser,
    kind: ImageKind,
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
    contextId?: string,
  ) {
    assertImageUploadOk(
      { name: file.originalname, sizeBytes: file.size, mimeType: file.mimetype },
      reqOf(kind),
    );

    if (kind === ImageKind.BOOK_COVER) {
      requirePermission(actor, Permission.BOOK_MANAGE);
      if (contextId) await must(this.books.findOne({ where: { id: contextId } }), 'book');
    }

    const asset = await this.images.save(
      this.images.create({
        kind,
        ownerId: actor.id,
        storageKey: '', // filled after we know the id
        originalFilename: file.originalname,
        contentType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size,
      }),
    );

    const key = `images/${kind}/${asset.id}/original`;
    await this.storage.put(key, file.buffer, file.size, asset.contentType);
    asset.storageKey = key;
    await this.images.save(asset);

    const url = this.publicUrl(asset.id);

    if (kind === ImageKind.AVATAR) {
      await this.users.update(actor.id, { avatarAssetId: asset.id });
    } else if (kind === ImageKind.BOOK_COVER && contextId) {
      await this.books.update(contextId, { coverAssetId: asset.id, coverUrl: url });
    }

    return {
      id: asset.id,
      kind: asset.kind,
      url,
      contentType: asset.contentType,
      sizeBytes: asset.sizeBytes,
      attached: kind === ImageKind.AVATAR || !!contextId,
    };
  }

  async attachCover(actor: AuthUser, bookId: string, assetId: string) {
    requirePermission(actor, Permission.BOOK_MANAGE);
    const book = await must(this.books.findOne({ where: { id: bookId } }), 'book');
    const asset = await must(this.images.findOne({ where: { id: assetId } }), 'image');
    invariant(asset.kind === ImageKind.BOOK_COVER, 'image.kind_invalid', 'image must be a book cover');
    const url = this.publicUrl(asset.id);
    book.coverAssetId = asset.id;
    book.coverUrl = url;
    await this.books.save(book);
    return { bookId: book.id, coverAssetId: asset.id, coverUrl: url };
  }

  async getForDelivery(id: string) {
    return must(
      this.images.findOne({
        where: { id },
        select: {
          id: true,
          kind: true,
          ownerId: true,
          storageKey: true,
          contentType: true,
          sizeBytes: true,
          originalFilename: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      'image',
    );
  }
}
