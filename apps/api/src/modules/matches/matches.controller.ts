import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { simulateMatchStageSchema, type SimulateMatchStageInput } from '@pakkaxi/shared';
import { Public } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { MatchesService } from './matches.service';

@ApiTags('Matches')
@Controller('matches')
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Public()
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.matchesService.getMatchFull(id);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post(':id/sync')
  sync(@Param('id') id: string) {
    return this.matchesService.syncMatch(id);
  }

  @Post(':id/simulate')
  simulate(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(simulateMatchStageSchema)) body: SimulateMatchStageInput,
  ) {
    return this.matchesService.simulateStage(id, body);
  }
}
