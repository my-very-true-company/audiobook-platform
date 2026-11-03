import { Body, Controller, Get, Global, Module, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { NotificationCategory } from '@nava/domain';
import { CurrentUser } from 'src/shared/decorators/current-user.decorator';
import type { AuthUser } from 'src/shared/types/auth-user';
import { NotificationsService } from './notifications.service';
import { NotificationHandlers } from './notification.handlers';

class PreferenceDto {
  @IsEnum(NotificationCategory) category: NotificationCategory;
  @IsOptional() @IsBoolean() inApp?: boolean;
  @IsOptional() @IsBoolean() sms?: boolean;
  @IsOptional() @IsBoolean() email?: boolean;
}

@ApiTags('notifications')
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  inbox(@CurrentUser() user: AuthUser, @Query('category') category?: NotificationCategory) {
    return this.notifications.inbox(user.id, category);
  }

  @Post('read-all')
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markRead(user.id);
  }

  @Post(':id/read')
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(user.id, id);
  }

  @Get('preferences')
  preferences(@CurrentUser() user: AuthUser) {
    return this.notifications.preferences(user.id);
  }

  @Put('preferences')
  setPreference(@CurrentUser() user: AuthUser, @Body() dto: PreferenceDto) {
    return this.notifications.setPreference(user.id, dto.category, dto);
  }
}

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationHandlers],
  exports: [NotificationsService],
})
export class NotificationsModule {}
