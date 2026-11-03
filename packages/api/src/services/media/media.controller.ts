import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DomainError, Permission, ProcessingJobStatus } from '@nava/domain';
import { ObjectStorage } from 'src/infrastructure/storage/storage.port';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { UploadsService } from './uploads.service';
import { PlaybackService } from './playback.service';
import { ProcessingRunner } from './processing.runner';
import { ProcessingJob } from './entities/media.entities';
import { CreateUploadDto, GrantQueryDto } from './dto/media.dto';

const MAX_CHUNK_BYTES = 16 * 1024 * 1024;

async function readBody(req: Request): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_CHUNK_BYTES) throw new DomainError('VALIDATION', 'upload.chunk_too_large', 'chunk too large (max 16MB)');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

@ApiTags('uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUploadDto) {
    return this.uploads.create(user, dto);
  }

  @Get('assets/:assetId')
  assetStatus(@CurrentUser() user: AuthUser, @Param('assetId', ParseUUIDPipe) assetId: string) {
    return this.uploads.assetStatus(user, assetId);
  }

  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.uploads.status(user, id);
  }

  /** Raw bytes (application/octet-stream) appended at `offset`. */
  @Put(':id/chunks')
  async chunk(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('offset', ParseIntPipe) offset: number,
    @Req() req: Request,
  ) {
    return this.uploads.append(user, id, offset, await readBody(req));
  }

  @Post(':id/complete')
  complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.uploads.complete(user, id);
  }

  @Delete(':id')
  abort(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.uploads.abort(user, id);
  }
}

@ApiTags('playback')
@Controller()
export class PlaybackController {
  constructor(
    private readonly playback: PlaybackService,
    private readonly storage: ObjectStorage,
  ) {}

  @Public()
  @Get('playback/episodes/:id')
  episode(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: GrantQueryDto,
    @Query('preview') preview?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.playback.episodeGrant(user ?? null, id, { quality: q.quality, preview: preview === 'true' });
  }

  @Get('playback/episodes/:id/download')
  download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.playback.episodeGrant(user, id, { download: true });
  }

  @Public()
  @Get('playback/applications/:id')
  audition(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.playback.applicationGrant(user ?? null, id);
  }

  @Public()
  @Get('playback/assets/:id')
  sample(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.playback.sampleGrant(user ?? null, id);
  }

  /** Byte delivery for a valid grant. Supports HTTP Range for seeking. */
  @Public()
  @Get('media/stream/:token')
  async stream(@Param('token') token: string, @Headers('range') range: string | undefined, @Res() res: Response) {
    const grant = await this.playback.verify(token);
    const asset = await this.playback.storageKeyOf(grant.a);
    const direct = await this.storage.signedUrl(asset.storageKey!, 300);
    if (direct) return res.redirect(302, direct);

    const info = await this.storage.stat(asset.storageKey!);
    if (!info) throw new DomainError('NOT_FOUND', 'media.missing', 'audio file missing');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', info.contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    if (grant.d) res.setHeader('Content-Disposition', 'attachment');

    const match = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      (await this.storage.get(asset.storageKey!, { start, end })).pipe(res);
    } else {
      res.setHeader('Content-Length', String(info.size));
      (await this.storage.get(asset.storageKey!)).pipe(res);
    }
  }
}

@ApiTags('admin')
@Controller('admin/media')
export class AdminMediaController {
  constructor(
    private readonly runner: ProcessingRunner,
    @InjectRepository(ProcessingJob) private readonly jobs: Repository<ProcessingJob>,
  ) {}

  @Get('jobs')
  @RequirePermissions(Permission.EPISODE_REVIEW)
  list(@Query('status') status?: ProcessingJobStatus) {
    return this.jobs.find({ where: status ? { status } : {}, order: { createdAt: 'DESC' }, take: 200 });
  }

  @Post('jobs/:id/retry')
  @RequirePermissions(Permission.EPISODE_REVIEW)
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.runner.retry(id);
  }
}
