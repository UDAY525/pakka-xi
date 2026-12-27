import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { updateNotificationPrefsSchema, type UpdateNotificationPrefsInput } from '@pakkaxi/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: RequestUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = Math.min(Math.max(Number(limit || 25), 1), 50);
    return this.notificationsService.list(user.id, cursor, parsedLimit);
  }

  @Patch('read')
  markRead(@CurrentUser() user: RequestUser, @Body() body: { id?: string }) {
    return this.notificationsService.markRead(user.id, body?.id);
  }

  @Get('preferences')
  getPrefs(@CurrentUser() user: RequestUser) {
    return this.notificationsService.getPreferences(user.id);
  }

  @Patch('preferences')
  updatePrefs(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(updateNotificationPrefsSchema)) body: UpdateNotificationPrefsInput,
  ) {
    return this.notificationsService.updatePreferences(user.id, body);
  }
}
