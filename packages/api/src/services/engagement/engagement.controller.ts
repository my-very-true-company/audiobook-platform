import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CommentTarget } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { EngagementService } from './engagement.service';
import { LibraryQuery } from './library.query';
import { BookmarkDto, CommentDto, CommentTargetParams, FollowDto, ProgressDto, RateDto } from './dto/engagement.dto';

@ApiTags('engagement')
@Controller()
export class EngagementController {
  constructor(
    private readonly engagement: EngagementService,
    private readonly library: LibraryQuery,
  ) {}

  // ratings & reviews
  @Get('editions/:id/my-rating')
  myRating(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.myRating(user, id);
  }

  @Put('editions/:id/rating')
  rate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RateDto) {
    return this.engagement.rate(user, id, dto);
  }

  @Public()
  @Get('editions/:id/reviews')
  editionReviews(@Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.reviews({ editionId: id });
  }

  @Public()
  @Get('books/:id/reviews')
  bookReviews(@Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.reviews({ bookId: id });
  }

  // comments — always addressed by an explicit target type
  @Public()
  @Get('comments/:target/:targetId')
  thread(@Param() p: CommentTargetParams, @CurrentUser() user?: AuthUser) {
    return this.engagement.thread(p.target, p.targetId, user?.id ?? null);
  }

  @Post('comments/:target/:targetId')
  comment(@CurrentUser() user: AuthUser, @Param() p: CommentTargetParams, @Body() dto: CommentDto) {
    return this.engagement.comment(user, p.target as CommentTarget, p.targetId, dto.body, dto.parentId);
  }

  @Post('comments/:id/like')
  like(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.like(user, id, true);
  }

  @Delete('comments/:id/like')
  unlike(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.like(user, id, false);
  }

  @Delete('comments/:id')
  deleteComment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.deleteOwnComment(user, id);
  }

  // listening
  @Post('listening/progress')
  progress(@CurrentUser() user: AuthUser, @Body() dto: ProgressDto) {
    return this.engagement.reportProgress(user, dto.episodeId, dto.positionSec, dto.listenedSec, dto.completed);
  }

  @Get('me/now-playing')
  nowPlaying(@CurrentUser() user: AuthUser) {
    return this.engagement.nowPlaying(user.id);
  }

  @Get('editions/:id/bookmarks')
  bookmarks(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.listBookmarks(user.id, id);
  }

  @Post('bookmarks')
  addBookmark(@CurrentUser() user: AuthUser, @Body() dto: BookmarkDto) {
    return this.engagement.addBookmark(user, dto.episodeId, dto.positionSec, dto.note);
  }

  @Delete('bookmarks/:id')
  deleteBookmark(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.engagement.deleteBookmark(user, id);
  }

  // library & follows
  @Get('me/library')
  myLibrary(@CurrentUser() user: AuthUser) {
    return this.library.library(user.id);
  }

  @Put('me/library/:editionId')
  save(@CurrentUser() user: AuthUser, @Param('editionId', ParseUUIDPipe) editionId: string) {
    return this.engagement.save(user, editionId, true);
  }

  @Delete('me/library/:editionId')
  unsave(@CurrentUser() user: AuthUser, @Param('editionId', ParseUUIDPipe) editionId: string) {
    return this.engagement.save(user, editionId, false);
  }

  @Post('follows')
  follow(@CurrentUser() user: AuthUser, @Body() dto: FollowDto) {
    return this.engagement.follow(user, dto.targetType, dto.targetId, true);
  }

  @Delete('follows')
  unfollow(@CurrentUser() user: AuthUser, @Query() dto: FollowDto) {
    return this.engagement.follow(user, dto.targetType, dto.targetId, false);
  }
}
