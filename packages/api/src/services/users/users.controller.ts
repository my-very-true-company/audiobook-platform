import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { Permission, UserRole } from '@nava/domain';
import { appConfig } from 'src/core/config/app-config';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { UsersService } from './users.service';
import {
  AdminUsersQueryDto,
  NarratorDecisionDto,
  SetNarratorFlagsDto,
  SetRolesDto,
  SetUserStatusDto,
  UpdateAccountDto,
  UpdateNarratorProfileDto,
  UpdatePreferencesDto,
} from './dto/users.dto';

@ApiTags('account')
@Controller('me')
export class AccountController {
  constructor(private readonly users: UsersService) {}

  @Get('account')
  account(@CurrentUser() user: AuthUser) {
    return this.users.account(user.id);
  }

  @Patch('account')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateAccountDto) {
    return this.users.updateAccount(user.id, dto);
  }

  @Patch('preferences')
  preferences(@CurrentUser() user: AuthUser, @Body() dto: UpdatePreferencesDto) {
    return this.users.updatePreferences(user.id, dto);
  }

  @Patch('narrator-profile')
  narratorProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateNarratorProfileDto) {
    return this.users.updateNarratorProfile(user, dto);
  }

  @Post('narrator-profile/submit')
  submitNarrator(@CurrentUser() user: AuthUser) {
    return this.users.submitNarratorVerification(user);
  }
}

@ApiTags('admin')
@Controller('admin/users')
export class AdminUsersController {
  private readonly cfg = appConfig();

  constructor(private readonly users: UsersService) {}

  private cookie(maxAgeSeconds: number): CookieOptions {
    return {
      httpOnly: true,
      secure: this.cfg.isProduction,
      sameSite: 'lax',
      maxAge: maxAgeSeconds * 1000,
      path: '/',
    };
  }

  @Get()
  @RequirePermissions(Permission.USER_MANAGE)
  list(@Query() q: AdminUsersQueryDto) {
    return this.users.adminList(q);
  }

  @Get('staff')
  @RequirePermissions(Permission.EDITION_MANAGE)
  staff(@Query('role') role?: UserRole) {
    return this.users.staff(role);
  }

  @Get('narrators/pending')
  @RequirePermissions(Permission.NARRATOR_VERIFY)
  pending() {
    return this.users.pendingNarrators();
  }

  @Get(':id')
  @RequirePermissions(Permission.USER_MANAGE)
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.adminDetail(id);
  }

  @Patch(':id/roles')
  @RequirePermissions(Permission.USER_MANAGE)
  roles(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRolesDto) {
    return this.users.setRoles(actor, id, dto.roles);
  }

  @Patch(':id/status')
  @RequirePermissions(Permission.USER_MANAGE)
  status(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetUserStatusDto) {
    return this.users.setStatus(actor, id, dto.status);
  }

  @Patch(':id/narrator-flags')
  @RequirePermissions(Permission.NARRATOR_VERIFY)
  flags(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetNarratorFlagsDto) {
    return this.users.setNarratorFlags(id, dto);
  }

  @Post(':id/narrator-decision')
  @RequirePermissions(Permission.NARRATOR_VERIFY)
  decide(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NarratorDecisionDto) {
    return this.users.decideNarrator(actor, id, dto.approve, dto.note);
  }

  /** Become any user. Requires USER_MANAGE (admins have it). */
  @Post(':id/impersonate')
  @HttpCode(200)
  @RequirePermissions(Permission.USER_MANAGE)
  async impersonate(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.users.impersonate(actor, id, req.headers['user-agent']);
    res.cookie('accessToken', result.tokens.accessToken, this.cookie(this.cfg.jwt.accessTtlSeconds));
    res.cookie('refreshToken', result.tokens.refreshToken, this.cookie(this.cfg.jwt.refreshTtlSeconds));
    return result.profile;
  }
}
