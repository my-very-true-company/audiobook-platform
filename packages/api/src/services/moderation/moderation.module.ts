import { Body, Controller, Get, Global, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ModeratedTarget, ModerationStatus, Permission } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import { RequirePermissions } from 'src/shared/decorators/permissions.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { ModerationService } from './moderation.service';

class ModerateDto {
  @IsEnum(ModerationStatus) status: ModerationStatus;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
}

class ReportDto {
  @IsString() @MinLength(3) @MaxLength(1000) reason: string;
}

class ResolveDto {
  @IsBoolean() dismissed: boolean;
}

@ApiTags('moderation')
@Controller()
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Post('reports/:target/:id')
  report(
    @CurrentUser() user: AuthUser,
    @Param('target') target: ModeratedTarget,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportDto,
  ) {
    return this.moderation.report(user, target, id, dto.reason);
  }

  @Get('admin/moderation/reports')
  @RequirePermissions(Permission.MODERATE)
  queue() {
    return this.moderation.queue();
  }

  @Get('admin/moderation/actions')
  @RequirePermissions(Permission.MODERATE)
  recent() {
    return this.moderation.recent();
  }

  @Get('admin/moderation/:target/:id')
  @RequirePermissions(Permission.MODERATE)
  history(@Param('target') target: ModeratedTarget, @Param('id', ParseUUIDPipe) id: string) {
    return this.moderation.history(target, id);
  }

  @Post('admin/moderation/:target/:id')
  @RequirePermissions(Permission.MODERATE)
  moderate(
    @CurrentUser() actor: AuthUser,
    @Param('target') target: ModeratedTarget,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerateDto,
  ) {
    return this.moderation.moderate(actor, target, id, dto.status, dto.reason);
  }

  @Post('admin/moderation/:target/:id/resolve-reports')
  @RequirePermissions(Permission.MODERATE)
  resolve(
    @CurrentUser() actor: AuthUser,
    @Param('target') target: ModeratedTarget,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDto,
  ) {
    return this.moderation.resolveReports(actor, target, id, dto.dismissed);
  }
}

@Global()
@Module({
  controllers: [ModerationController],
  providers: [ModerationService],
  exports: [ModerationService],
})
export class ModerationModule {}
