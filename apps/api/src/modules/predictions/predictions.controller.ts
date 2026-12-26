import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  copyGlobalPredictionsSchema,
  submitPredictionsSchema,
  type CopyGlobalPredictionsInput,
  type SubmitPredictionsInput,
} from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { PredictionsService } from './predictions.service';

@ApiTags('Predictions')
@Controller()
export class PredictionsController {
  constructor(private readonly predictionsService: PredictionsService) {}

  @Public()
  @Get('predictions/categories')
  categories() {
    return this.predictionsService.listCategories();
  }

  @Get('matches/:id/predictions/me')
  myPredictions(
    @CurrentUser() user: RequestUser,
    @Param('id') matchId: string,
    @Query('scope') scope: 'GLOBAL' | 'ROOM' = 'GLOBAL',
    @Query('roomId') roomId?: string,
  ) {
    return this.predictionsService.getMyPredictions(user.id, matchId, scope, roomId);
  }

  @Put('matches/:id/predictions')
  submit(
    @CurrentUser() user: RequestUser,
    @Param('id') matchId: string,
    @Body(new ZodValidationPipe(submitPredictionsSchema)) body: SubmitPredictionsInput,
  ) {
    return this.predictionsService.submitPredictions(user.id, matchId, body);
  }

  @Post('matches/:id/predictions/copy-global')
  copyGlobal(
    @CurrentUser() user: RequestUser,
    @Param('id') matchId: string,
    @Body(new ZodValidationPipe(copyGlobalPredictionsSchema)) body: CopyGlobalPredictionsInput,
  ) {
    return this.predictionsService.copyGlobalToRooms(user.id, matchId, body);
  }

  @Public()
  @Get('matches/:id/predictions/reveal')
  reveal(
    @Param('id') matchId: string,
    @Query('scope') scope: 'GLOBAL' | 'ROOM' = 'GLOBAL',
    @Query('roomId') roomId: string | undefined,
    @CurrentUser() viewer: RequestUser | null,
  ) {
    return this.predictionsService.getReveal(matchId, scope, roomId, viewer?.id);
  }
}
