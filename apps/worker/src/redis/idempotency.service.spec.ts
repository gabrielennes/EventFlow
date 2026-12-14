import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IdempotencyService } from './idempotency.service.js';
import { RedisService } from './redis.service.js';

describe('IdempotencyService', () => {
  let service: IdempotencyService;

  const pipeline = {
    set: vi.fn(),
    del: vi.fn(),
    exec: vi.fn(),
  };

  const client = {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    pipeline: vi.fn(() => pipeline),
  };

  const redisService = {
    getClient: vi.fn(() => client),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    client.pipeline.mockReturnValue(pipeline);
    service = new IdempotencyService(redisService as unknown as RedisService);
  });

  it('should detect already processed events', async () => {
    client.get.mockResolvedValue('1');

    await expect(
      service.isAlreadyProcessed('event-1'),
    ).resolves.toBe(true);

    expect(client.get).toHaveBeenCalledWith('eventflow:done:event-1');
  });

  it('should acquire a lock with SET NX', async () => {
    client.set.mockResolvedValue('OK');

    await expect(service.tryAcquire('event-1')).resolves.toBe(true);

    expect(client.set).toHaveBeenCalledWith(
      'eventflow:lock:event-1',
      '1',
      'EX',
      60,
      'NX',
    );
  });

  it('should mark processed and clear the lock', async () => {
    pipeline.exec.mockResolvedValue([]);

    await service.markProcessed('event-1');

    expect(pipeline.set).toHaveBeenCalledWith(
      'eventflow:done:event-1',
      '1',
      'EX',
      60 * 60 * 24,
    );
    expect(pipeline.del).toHaveBeenCalledWith('eventflow:lock:event-1');
    expect(pipeline.exec).toHaveBeenCalledTimes(1);
  });
});
