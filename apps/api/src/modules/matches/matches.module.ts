import { Module } from '@nestjs/common';
import { DataIngestionModule } from '../data-ingestion/data-ingestion.module';
import { PredictionsModule } from '../predictions/predictions.module';
import { ScoringModule } from '../scoring/scoring.module';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';

@Module({
  imports: [DataIngestionModule, PredictionsModule, ScoringModule],
  controllers: [MatchesController],
  providers: [MatchesService],
  exports: [MatchesService],
})
export class MatchesModule {}
