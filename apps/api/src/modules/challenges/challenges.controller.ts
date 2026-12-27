import { Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, type RequestUser } from '../../common/decorators';
import { ChallengesService } from './challenges.service';

@ApiTags('Pakka Challenge')
@Controller()
export class ChallengesController {
  constructor(private readonly challengesService: ChallengesService) {}

  @Get('challenges/me/status')
  status(@CurrentUser() user: RequestUser) {
    return this.challengesService.getMyStatus(user.id);
  }

  @Post('predictions/:id/pakka')
  activate(@CurrentUser() user: RequestUser, @Param('id') predictionId: string) {
    return this.challengesService.activate(user.id, predictionId);
  }

  @Delete('predictions/:id/pakka')
  deactivate(@CurrentUser() user: RequestUser, @Param('id') predictionId: string) {
    return this.challengesService.deactivate(user.id, predictionId);
  }
}
