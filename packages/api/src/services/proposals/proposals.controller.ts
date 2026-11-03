import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { ProposalsService } from './proposals.service';
import { CreateProposalDto, ListProposalsQueryDto, ProposalVoteDto } from './dto/proposals.dto';

@ApiTags('proposals')
@Controller()
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Public()
  @Get('directions/:directionId/proposals')
  list(
    @Param('directionId', ParseUUIDPipe) directionId: string,
    @Query() q: ListProposalsQueryDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.proposals.list(directionId, user?.id ?? null, q.sort, Number(q.limit) || 20);
  }

  @Public()
  @Get('books/:bookId/proposals')
  byBook(@Param('bookId', ParseUUIDPipe) bookId: string, @CurrentUser() user?: AuthUser) {
    return this.proposals.listByBook(bookId, user?.id ?? null);
  }

  @Post('directions/:directionId/proposals')
  create(
    @CurrentUser() user: AuthUser,
    @Param('directionId', ParseUUIDPipe) directionId: string,
    @Body() dto: CreateProposalDto,
  ) {
    return this.proposals.create(user, directionId, dto);
  }

  @Public()
  @Get('proposals/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.proposals.get(id, user?.id ?? null);
  }

  @Post('proposals/:id/vote')
  vote(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposalVoteDto,
  ) {
    return this.proposals.vote(user, id, dto.value);
  }

  @Delete('proposals/:id/vote')
  unvote(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.proposals.unvote(user, id);
  }
}
