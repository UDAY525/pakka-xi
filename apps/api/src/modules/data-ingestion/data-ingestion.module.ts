import { Module } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.module';
import { RedisService } from '../../common/redis.module';
import { CRICKET_DATA_PROVIDER } from './cricket-data-provider.interface';
import {
  CachedCricketDataProvider,
  CricsheetHistoricalProvider,
  MockCricketDataProvider,
} from './providers';

@Module({
  providers: [
    MockCricketDataProvider,
    CricsheetHistoricalProvider,
    {
      provide: CRICKET_DATA_PROVIDER,
      inject: [MockCricketDataProvider, CricsheetHistoricalProvider, RedisService, PrismaService],
      useFactory: (
        mock: MockCricketDataProvider,
        cricsheet: CricsheetHistoricalProvider,
        redis: RedisService,
      ) => {
        const mode = (process.env.CRICKET_DATA_PROVIDER || 'mock').toLowerCase();
        const ttl = Number(process.env.CRICKET_SYNC_CACHE_TTL_SECONDS || 60);
        const delegate = mode === 'cricsheet' ? cricsheet : mock;
        return new CachedCricketDataProvider(
          delegate,
          (key) => redis.getJson(key),
          (key, val, exp) => redis.setJson(key, val, exp),
          ttl,
        );
      },
    },
  ],
  exports: [CRICKET_DATA_PROVIDER],
})
export class DataIngestionModule {}
