import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventStatusService } from '../events/event-status.service.js';
import { IdempotencyService } from '../redis/idempotency.service.js';
import {
  EventProcessorService,
  PermanentProcessingError,
  TransientProcessingError,
} from './event-processor.service.js';

describe('EventProcessorService', () => {
  let service: EventProcessorService;

  const idempotency = {
    isAlreadyProcessed: vi.fn(),
    tryAcquire: vi.fn(),
    markProcessed: vi.fn(),
    release: vi.fn(),
  };

  const eventStatus = {
    updateStatus: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    service = new EventProcessorService(
      idempotency as unknown as IdempotencyService,
      eventStatus as unknown as EventStatusService,
    );
  });

  it('should process a valid event message', async () => {
    const message = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: {
        orderId: 'ORD-1002',
        amount: 250,
      },
    };

    idempotency.isAlreadyProcessed.mockResolvedValue(false);
    idempotency.tryAcquire.mockResolvedValue(true);
    eventStatus.updateStatus.mockResolvedValue(undefined);
    idempotency.markProcessed.mockResolvedValue(undefined);

    await expect(service.process(message)).resolves.toEqual({
      outcome: 'processed',
      event: message,
    });

    expect(eventStatus.updateStatus).toHaveBeenCalledWith(
      message.id,
      'PROCESSING',
    );
    expect(eventStatus.updateStatus).toHaveBeenCalledWith(
      message.id,
      'COMPLETED',
    );
    expect(idempotency.markProcessed).toHaveBeenCalledWith(message.id);
  });

  it('should skip already processed events', async () => {
    const message = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: {},
    };

    idempotency.isAlreadyProcessed.mockResolvedValue(true);

    await expect(service.process(message)).resolves.toEqual({
      outcome: 'duplicate',
      eventId: message.id,
    });

    expect(idempotency.tryAcquire).not.toHaveBeenCalled();
  });

  it('should reject an invalid message shape permanently', async () => {
    await expect(service.process({ type: 'order.created' })).rejects.toBeInstanceOf(
      PermanentProcessingError,
    );
  });

  it('should fail transiently when payload asks for a forced failure', async () => {
    const message = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: {
        __forceFail: true,
      },
    };

    idempotency.isAlreadyProcessed.mockResolvedValue(false);
    idempotency.tryAcquire.mockResolvedValue(true);
    eventStatus.updateStatus.mockResolvedValue(undefined);
    idempotency.release.mockResolvedValue(undefined);

    await expect(service.process(message)).rejects.toBeInstanceOf(
      TransientProcessingError,
    );

    expect(idempotency.release).toHaveBeenCalledWith(message.id);
  });

  it('should fail transiently when lock cannot be acquired', async () => {
    const message = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: {},
    };

    idempotency.isAlreadyProcessed.mockResolvedValue(false);
    idempotency.tryAcquire.mockResolvedValue(false);

    await expect(service.process(message)).rejects.toBeInstanceOf(
      TransientProcessingError,
    );
  });
});
