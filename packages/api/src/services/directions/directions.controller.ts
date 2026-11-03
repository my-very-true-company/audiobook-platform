import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DirectionDimension, DirectionStatus, Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { DirectionsService } from './directions.service';
import { CastVotesDto, FinalizeDirectionDto, ReferenceSampleDto, StartDirectionDto } from './dto/directions.dto';

@ApiTags('directions')
@Controller('directions')
export class DirectionsController {
  constructor(private readonly directions: DirectionsService) {}

  @Public()
  @Get('by-request/:requestId')
  async byRequest(@Param('requestId', ParseUUIDPipe) requestId: string, @CurrentUser() user?: AuthUser) {
    const d = await this.directions.byRequest(requestId);
    return this.directions.results(d.id, user?.id);
  }

  @Public()
  @Get(':id')
  results(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.directions.results(id, user?.id);
  }

  @Post(':id/votes')
  vote(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CastVotesDto) {
    return this.directions.vote(user, id, dto.votes);
  }

  @Delete(':id/votes/:dimensionKey')
  clear(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dimensionKey') dimensionKey: string,
  ) {
    return this.directions.clearVote(user, id, dimensionKey);
  }
}

@ApiTags('admin')
@Controller('admin')
export class AdminDirectionsController {
  constructor(private readonly directions: DirectionsService) {}

  @Get('directions')
  @RequirePermissions(Permission.DIRECTION_MANAGE)
  list(@Query('status') status?: DirectionStatus) {
    return this.directions.adminList(status);
  }

  @Post('requests/:requestId/start-direction')
  @RequirePermissions(Permission.DIRECTION_MANAGE)
  start(
    @CurrentUser() actor: AuthUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: StartDirectionDto,
  ) {
    return this.directions.startDirection(actor, requestId, dto);
  }

  @Post('directions/:id/finalize')
  @RequirePermissions(Permission.DIRECTION_MANAGE, Permission.EDITION_MANAGE)
  finalize(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FinalizeDirectionDto) {
    return this.directions.finalize(actor, id, dto);
  }

  @Patch('directions/:id/dimensions')
  @RequirePermissions(Permission.DIRECTION_MANAGE)
  dimensions(@Param('id', ParseUUIDPipe) id: string, @Body() body: { dimensions: DirectionDimension[] }) {
    return this.directions.updateDimensions(id, body.dimensions);
  }

  @Post('directions/:id/reference-samples')
  @RequirePermissions(Permission.DIRECTION_MANAGE)
  sample(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReferenceSampleDto) {
    return this.directions.addReferenceSample(id, dto);
  }
}
