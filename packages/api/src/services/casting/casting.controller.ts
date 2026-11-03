import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { NarratorCallStatus, Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { CastingService } from './casting.service';
import { CastingQuery } from './casting.query';
import {
  ApplicationDecisionDto,
  ApplyDto,
  EvaluationDto,
  FinalizeSelectionDto,
  OpenCallDto,
  ReopenCallDto,
  TechnicalCheckDto,
} from './dto/casting.dto';
import { ReasonDto } from '../editions/dto/editions.dto';

@ApiTags('casting')
@Controller()
export class CastingController {
  constructor(
    private readonly casting: CastingService,
    private readonly query: CastingQuery,
  ) {}

  @Public()
  @Get('calls')
  open(@CurrentUser() user?: AuthUser) {
    return this.query.openCalls(user?.id ?? null);
  }

  @Public()
  @Get('calls/:id')
  call(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.query.call(id, user?.id ?? null);
  }

  @Public()
  @Get('calls/:id/applications')
  applications(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('sort') sort?: 'top' | 'new',
    @CurrentUser() user?: AuthUser,
  ) {
    return this.query.listApplications(id, user?.id ?? null, sort);
  }

  @Public()
  @Get('calls/:id/result')
  result(@Param('id', ParseUUIDPipe) id: string) {
    return this.query.result(id);
  }

  @Post('calls/:id/applications')
  apply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyDto,
  ) {
    return this.casting.apply(user, id, dto);
  }

  @Public()
  @Get('applications/:id')
  application(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.query.application(id, user?.id ?? null);
  }

  @Post('applications/:id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.casting.withdraw(user, id);
  }

  @Post('applications/:id/support')
  support(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.casting.support(user, id);
  }

  @Delete('applications/:id/support')
  unsupport(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.casting.unsupport(user, id);
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminCastingController {
  constructor(
    private readonly casting: CastingService,
    private readonly query: CastingQuery,
  ) {}

  @Get('calls')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  calls(@Query('status') status?: NarratorCallStatus) {
    return this.query.adminCalls(status);
  }

  @Get('calls/:id')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  call(@Param('id', ParseUUIDPipe) id: string) {
    return this.query.adminCall(id);
  }

  @Get('calls/:id/ranking')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  ranking(@Param('id', ParseUUIDPipe) id: string) {
    return this.casting.ranking(id);
  }

  @Post('editions/:editionId/calls')
  @RequirePermissions(Permission.EDITION_MANAGE)
  openCall(
    @CurrentUser() actor: AuthUser,
    @Param('editionId', ParseUUIDPipe) editionId: string,
    @Body() dto: OpenCallDto,
  ) {
    return this.casting.openCall(actor, editionId, dto);
  }

  @Post('calls/:id/close')
  @RequirePermissions(Permission.EDITION_MANAGE)
  close(@Param('id', ParseUUIDPipe) id: string) {
    return this.casting.closeCall(id);
  }

  @Post('calls/:id/reopen')
  @RequirePermissions(Permission.EDITION_MANAGE)
  reopen(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenCallDto) {
    return this.casting.reopenCall(id, dto.closesAt);
  }

  @Post('calls/:id/cancel')
  @RequirePermissions(Permission.EDITION_MANAGE)
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReasonDto,
  ) {
    return this.casting.cancelCall(actor, id, dto.reason);
  }

  @Post('applications/:id/technical-check')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  technical(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TechnicalCheckDto,
  ) {
    return this.casting.technicalCheck(actor, id, dto.result, dto.note);
  }

  @Post('applications/:id/decision')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  decide(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplicationDecisionDto,
  ) {
    return this.casting.decide(actor, id, dto.action, dto.feedback, dto.availabilityScore);
  }

  @Post('applications/:id/evaluations')
  @RequirePermissions(Permission.CASTING_EVALUATE)
  evaluate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EvaluationDto,
  ) {
    return this.casting.evaluate(actor, id, dto);
  }

  /** Final narrator selection requires the editorial finalize permission. */
  @Post('calls/:id/finalize')
  @RequirePermissions(Permission.CASTING_FINALIZE)
  finalize(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinalizeSelectionDto,
  ) {
    return this.casting.finalizeSelection(actor, id, dto);
  }
}
