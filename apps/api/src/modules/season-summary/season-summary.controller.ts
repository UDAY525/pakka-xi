import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, type RequestUser } from '../../common/decorators';
import { SeasonSummaryService } from './season-summary.service';

@ApiTags('Season Summary')
@Controller('seasons')
export class SeasonSummaryController {
  constructor(private readonly service: SeasonSummaryService) {}

  @Get(':id/wrapped/me')
  wrapped(@CurrentUser() user: RequestUser, @Param('id') seasonId: string) {
    return this.service.getWrapped(user.id, seasonId);
  }
}
