import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { leaderboardQuerySchema, type LeaderboardQueryInput } from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { LeaderboardService } from './leaderboard.service';

@ApiTags('Leaderboards')
@Controller('leaderboards')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Public()
  @Get()
  list(
    @Query(new ZodValidationPipe(leaderboardQuerySchema)) query: LeaderboardQueryInput,
    @CurrentUser() viewer: RequestUser | null,
  ) {
    return this.leaderboardService.getLeaderboard(query, viewer?.id);
  }

  @Public()
  @Get('snapshots')
  snapshots(
    @Query('scope') scope = 'GLOBAL',
    @Query('scopeId') scopeId = 'global',
    @Query('periodKey') periodKey?: string,
  ) {
    return this.leaderboardService.getSnapshots(scope, scopeId, periodKey);
  }
}
