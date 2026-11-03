import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BookRequestStatus, Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { Public } from 'src/shared/decorators/public.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { RequestsService } from './requests.service';
import {
  CloseRequestDto,
  ListRequestsQueryDto,
  SetTargetDto,
  SupportBookDto,
} from './dto/requests.dto';

@ApiTags('requests')
@Controller()
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Public()
  @Get('requests')
  list(@Query() q: ListRequestsQueryDto, @CurrentUser() user?: AuthUser) {
    return this.requests.list(q, user?.id ?? null);
  }

  @Get('me/requests')
  mine(@CurrentUser() user: AuthUser) {
    return this.requests.mine(user.id);
  }

  @Public()
  @Get('requests/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.requests.summary(id, user?.id ?? null);
  }

  /** Request/support a book (creates the collective request if needed). */
  @Post('books/:bookId/request')
  support(
    @CurrentUser() user: AuthUser,
    @Param('bookId', ParseUUIDPipe) bookId: string,
    @Body() dto: SupportBookDto,
  ) {
    return this.requests.support(user, bookId, dto);
  }

  @Delete('requests/:id/support')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.withdraw(user, id);
  }
}

@ApiTags('admin')
@Controller('admin/requests')
export class AdminRequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  @RequirePermissions(Permission.REQUEST_MANAGE)
  list(@Query('status') status?: BookRequestStatus) {
    return this.requests.adminList(status);
  }

  @Patch(':id/target')
  @RequirePermissions(Permission.REQUEST_MANAGE)
  target(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetTargetDto) {
    return this.requests.setTarget(id, dto.target);
  }

  @Post(':id/close')
  @RequirePermissions(Permission.REQUEST_MANAGE)
  close(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseRequestDto,
  ) {
    return this.requests.close(actor, id, dto.reason);
  }
}
