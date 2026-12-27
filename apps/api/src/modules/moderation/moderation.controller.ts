import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  moderateRoomMemberSchema,
  reportSchema,
  resolveReportSchema,
  type ModerateRoomMemberInput,
  type ReportInput,
  type ResolveReportInput,
} from '@pakkaxi/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { ModerationService } from './moderation.service';

@ApiTags('Moderation')
@Controller()
export class ModerationController {
  constructor(private readonly moderationService: ModerationService) {}

  @Post('reports')
  fileReport(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(reportSchema)) body: ReportInput,
  ) {
    return this.moderationService.fileReport(user.id, body);
  }

  @Get('moderation/reports')
  listReports(@CurrentUser() user: RequestUser) {
    return this.moderationService.listReports(user.id, user.role);
  }

  @Patch('moderation/reports/:id')
  resolveReport(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(resolveReportSchema)) body: ResolveReportInput,
  ) {
    return this.moderationService.resolveReport(id, user.id, user.role, body);
  }

  @Post('rooms/:slug/members/:userId/moderate')
  moderateMember(
    @Param('slug') slug: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(moderateRoomMemberSchema)) body: ModerateRoomMemberInput,
  ) {
    return this.moderationService.moderateRoomMember(slug, user.id, targetUserId, body);
  }
}
