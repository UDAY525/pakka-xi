import { Module } from '@nestjs/common';
import { SeasonSummaryController } from './season-summary.controller';
import { SeasonSummaryService } from './season-summary.service';

@Module({
  controllers: [SeasonSummaryController],
  providers: [SeasonSummaryService],
  exports: [SeasonSummaryService],
})
export class SeasonSummaryModule {}
