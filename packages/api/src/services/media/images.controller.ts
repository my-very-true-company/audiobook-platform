import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { DomainError, ImageKind } from '@nava/domain';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { ImagesService } from './images.service';

class UploadImageDto {
  @IsEnum(ImageKind)
  kind: ImageKind;

  /** book id when uploading a cover to attach immediately */
  @IsOptional()
  @IsUUID()
  contextId?: string;
}

class AttachCoverDto {
  @IsUUID()
  assetId: string;
}

@ApiTags('media')
@Controller('media')
export class ImagesController {
  constructor(
    private readonly images: ImagesService,
    private readonly storage: ObjectStorage,
  ) {}

  @Post('images')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: Object.values(ImageKind) },
        contextId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 8 * 1024 ** 2 },
    }),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadImageDto,
  ) {
    if (!file?.buffer?.length) {
      throw new DomainError('VALIDATION', 'image.missing', 'image file is required');
    }
    return this.images.upload(
      user,
      dto.kind,
      {
        buffer: file.buffer,
        originalname: file.originalname || 'image.jpg',
        mimetype: file.mimetype,
        size: file.size,
      },
      dto.contextId,
    );
  }

  @Post('images/attach-cover/:bookId')
  attachCover(
    @CurrentUser() user: AuthUser,
    @Param('bookId', ParseUUIDPipe) bookId: string,
    @Body() dto: AttachCoverDto,
  ) {
    return this.images.attachCover(user, bookId, dto.assetId);
  }

  /** Public image delivery — covers and avatars are not entitlement-gated. */
  @Public()
  @Get('images/:id')
  async deliver(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const asset = await this.images.getForDelivery(id);
    const direct = await this.storage.signedUrl(asset.storageKey, 3600);
    if (direct) return res.redirect(302, direct);

    const info = await this.storage.stat(asset.storageKey);
    if (!info) throw new DomainError('NOT_FOUND', 'image.missing', 'image file missing');
    res.setHeader('Content-Type', asset.contentType || info.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Length', String(info.size));
    (await this.storage.get(asset.storageKey)).pipe(res);
  }
}
