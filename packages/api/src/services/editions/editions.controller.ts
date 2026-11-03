import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EditionStatus, Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { EditionsService } from './editions.service';
import { EditionsQuery } from './editions.query';
import { PricingDto, ReasonDto, RemoveNarratorDto, UpdateEditionDto } from './dto/editions.dto';

@ApiTags('editions')
@Controller()
export class EditionsController {
  constructor(private readonly query: EditionsQuery) {}

  @Public()
  @Get('editions/:id')
  page(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.query.page(id, user?.id ?? null);
  }

  @Public()
  @Get('editions/:id/episodes')
  episodes(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.query.episodeList(id, user?.id ?? null);
  }

  @Public()
  @Get('books/:bookId/editions')
  byBook(@Param('bookId', ParseUUIDPipe) bookId: string, @CurrentUser() user?: AuthUser) {
    return this.query.byBook(bookId, user?.id ?? null);
  }
}

@ApiTags('admin')
@Controller('admin/editions')
export class AdminEditionsController {
  constructor(
    private readonly editions: EditionsService,
    private readonly query: EditionsQuery,
  ) {}

  @Get()
  @RequirePermissions(Permission.EDITION_MANAGE)
  async list(@Query('status') status?: EditionStatus) {
    return this.query.cards(await this.editions.adminList(status));
  }

  @Get(':id')
  @RequirePermissions(Permission.EDITION_MANAGE)
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    const [card, history, check] = await Promise.all([
      this.query.page(id, null),
      this.editions.history(id),
      this.editions.publishCheck(id),
    ]);
    return { ...card, history, publication: check };
  }

  @Patch(':id')
  @RequirePermissions(Permission.EDITION_MANAGE)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEditionDto) {
    return this.editions.update(id, dto);
  }

  @Patch(':id/pricing')
  @RequirePermissions(Permission.PRICING_MANAGE)
  pricing(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PricingDto) {
    return this.editions.setPricing(id, dto);
  }

  @Post(':id/start-production')
  @RequirePermissions(Permission.EDITION_MANAGE)
  start(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.startProduction(actor, id);
  }

  @Post(':id/publish')
  @RequirePermissions(Permission.EDITION_MANAGE, Permission.EPISODE_PUBLISH)
  publish(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.publish(actor, id);
  }

  @Post(':id/suspend')
  @RequirePermissions(Permission.EDITION_MANAGE)
  suspend(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.editions.suspend(actor, id, dto.reason);
  }

  @Post(':id/reinstate')
  @RequirePermissions(Permission.EDITION_MANAGE)
  reinstate(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.reinstate(actor, id);
  }

  @Post(':id/withdraw')
  @RequirePermissions(Permission.EDITION_MANAGE)
  withdraw(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.editions.withdraw(actor, id, dto.reason);
  }

  @Post(':id/final-review')
  @RequirePermissions(Permission.EDITION_MANAGE)
  finalReview(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.submitForFinalReview(actor, id);
  }

  @Post(':id/complete')
  @RequirePermissions(Permission.EDITION_MANAGE)
  complete(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.complete(actor, id);
  }

  @Post(':id/cancel')
  @RequirePermissions(Permission.EDITION_MANAGE)
  cancel(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.editions.cancel(actor, id, dto.reason);
  }

  @Post(':id/archive')
  @RequirePermissions(Permission.EDITION_MANAGE)
  archive(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.editions.archive(actor, id);
  }

  @Post(':id/remove-narrator')
  @RequirePermissions(Permission.EDITION_MANAGE)
  removeNarrator(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveNarratorDto) {
    return this.editions.removeNarrator(actor, id, dto.userId, dto.reason);
  }
}
