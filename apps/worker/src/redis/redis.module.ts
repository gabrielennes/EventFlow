import { Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service.js';
import { RedisService } from './redis.service.js';

@Module({
  providers: [RedisService, IdempotencyService],
  exports: [RedisService, IdempotencyService],
})
export class RedisModule {}
