import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { showcaseCardsSchema, type ShowcaseCardsInput } from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { AchievementsService } from './achievements.service';

@ApiTags('Achievements')
@Controller('achievements')
export class AchievementsController {
  constructor(private readonly achievementsService: AchievementsService) {}

  @Public()
  @Get()
  catalog() {
    return this.achievementsService.listCatalog();
  }

  @Get('me')
  myCollection(@CurrentUser() user: RequestUser) {
    return this.achievementsService.getMyCollection(user.id);
  }

  @Post('me/evaluate')
  evaluate(@CurrentUser() user: RequestUser) {
    return this.achievementsService.evaluateUser(user.id);
  }

  @Patch('me/showcase')
  showcase(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(showcaseCardsSchema)) body: ShowcaseCardsInput,
  ) {
    return this.achievementsService.updateShowcase(user.id, body.achievementIds);
  }
}
