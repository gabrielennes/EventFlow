import { Injectable } from '@nestjs/common';
import { RedisService } from './redis.service.js';

const DONE_TTL_SECONDS = 60 * 60 * 24;
const LOCK_TTL_SECONDS = 60;

@Injectable()
export class IdempotencyService {
  constructor(private readonly redisService: RedisService) {}

  private doneKey(eventId: string): string {
    return `eventflow:done:${eventId}`;
  }

  private lockKey(eventId: string): string {
    return `eventflow:lock:${eventId}`;
  }

  async isAlreadyProcessed(eventId: string): Promise<boolean> {
    const value = await this.redisService.getClient().get(this.doneKey(eventId));
    return value !== null;
  }

  async tryAcquire(eventId: string): Promise<boolean> {
    const result = await this.redisService
      .getClient()
      .set(this.lockKey(eventId), '1', 'EX', LOCK_TTL_SECONDS, 'NX');

    return result === 'OK';
  }

  async markProcessed(eventId: string): Promise<void> {
    const client = this.redisService.getClient();
    const pipeline = client.pipeline();
    pipeline.set(this.doneKey(eventId), '1', 'EX', DONE_TTL_SECONDS);
    pipeline.del(this.lockKey(eventId));
    await pipeline.exec();
  }

  async release(eventId: string): Promise<void> {
    await this.redisService.getClient().del(this.lockKey(eventId));
  }
}
