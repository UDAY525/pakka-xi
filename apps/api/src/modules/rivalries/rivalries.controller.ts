import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { shareRivalrySchema, type ShareRivalryInput } from '@pakkaxi/shared';
import { CurrentUser, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { RivalriesService } from './rivalries.service';

@ApiTags('Rivalries')
@Controller('rivalries')
export class RivalriesController {
  constructor(private readonly rivalriesService: RivalriesService) {}

  @Get('compare')
  compare(
    @CurrentUser() user: RequestUser,
    @Query('opponentId') opponentId: string,
    @Query('roomId') roomId?: string,
  ) {
    return this.rivalriesService.compare(user.id, opponentId, roomId);
  }

  @Post(':opponentId/share')
  share(
    @CurrentUser() user: RequestUser,
    @Param('opponentId') opponentId: string,
    @Body(new ZodValidationPipe(shareRivalrySchema)) body: ShareRivalryInput,
  ) {
    return this.rivalriesService.shareToRoom(user.id, opponentId, body);
  }
}
