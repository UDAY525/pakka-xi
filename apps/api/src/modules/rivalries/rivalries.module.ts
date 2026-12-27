import { Module } from '@nestjs/common';
import { FeedModule } from '../feed/feed.module';
import { RivalriesController } from './rivalries.controller';
import { RivalriesService } from './rivalries.service';

@Module({
  imports: [FeedModule],
  controllers: [RivalriesController],
  providers: [RivalriesService],
  exports: [RivalriesService],
})
export class RivalriesModule {}
