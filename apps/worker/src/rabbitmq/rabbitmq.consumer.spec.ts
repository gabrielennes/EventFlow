import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { ConsumeMessage } from 'amqplib';
import { EventStatusService } from '../events/event-status.service.js';
import { MetricsService } from '../telemetry/metrics.service.js';
import {
  EventProcessorService,
  PermanentProcessingError,
  TransientProcessingError,
} from './event-processor.service.js';
import {
  MAX_PROCESSING_ATTEMPTS,
  PROCESS_EVENTS_DLQ,
  PROCESS_EVENTS_QUEUE,
} from './rabbitmq.constants.js';
import { RabbitMqConsumer } from './rabbitmq.consumer.js';

describe('RabbitMqConsumer', () => {
  let consumer: RabbitMqConsumer;

  const channel = {
    ack: vi.fn(),
    nack: vi.fn(),
    sendToQueue: vi.fn(),
    waitForConfirms: vi.fn(),
  };

  const eventProcessor = {
    process: vi.fn(),
  };

  const eventStatus = {
    updateStatus: vi.fn(),
  };

  const metrics = {
    recordProcessed: vi.fn(),
    recordRetry: vi.fn(),
    recordDlq: vi.fn(),
    recordProcessingDuration: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    consumer = new RabbitMqConsumer(
      { getOrThrow: vi.fn() } as unknown as ConfigService,
      eventProcessor as unknown as EventProcessorService,
      eventStatus as unknown as EventStatusService,
      metrics as unknown as MetricsService,
    );

    (
      consumer as unknown as {
        channel: typeof channel;
      }
    ).channel = channel;

    channel.sendToQueue.mockReturnValue(true);
    channel.waitForConfirms.mockResolvedValue(undefined);
  });

  it('should ACK messages that process successfully', async () => {
    const message = {
      content: Buffer.from(
        JSON.stringify({
          id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
          type: 'order.created',
          source: 'checkout',
          payload: { orderId: 'ORD-1' },
        }),
      ),
      fields: { deliveryTag: 1 },
      properties: { headers: { 'x-attempt': 0 } },
    } as unknown as ConsumeMessage;

    eventProcessor.process.mockResolvedValue({
      outcome: 'processed',
      event: {},
    });

    await (
      consumer as unknown as {
        handleMessage: (msg: ConsumeMessage) => Promise<void>;
      }
    ).handleMessage(message);

    expect(eventProcessor.process).toHaveBeenCalledTimes(1);
    expect(channel.ack).toHaveBeenCalledWith(message);
    expect(metrics.recordProcessed).toHaveBeenCalledWith('processed');
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('should move invalid JSON to DLQ without retry', async () => {
    const message = {
      content: Buffer.from('not-json'),
      fields: { deliveryTag: 2 },
      properties: { headers: {} },
    } as unknown as ConsumeMessage;

    await (
      consumer as unknown as {
        handleMessage: (msg: ConsumeMessage) => Promise<void>;
      }
    ).handleMessage(message);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      PROCESS_EVENTS_DLQ,
      message.content,
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-death-reason': 'Invalid JSON payload',
        }),
      }),
    );
    expect(metrics.recordDlq).toHaveBeenCalled();
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('should retry transient failures and ACK the original message', async () => {
    const payload = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: { __forceFail: true },
    };

    const message = {
      content: Buffer.from(JSON.stringify(payload)),
      fields: { deliveryTag: 3 },
      properties: {
        contentType: 'application/json',
        messageId: payload.id,
        headers: { 'x-attempt': 0 },
      },
    } as unknown as ConsumeMessage;

    eventProcessor.process.mockRejectedValue(
      new TransientProcessingError('Forced failure'),
    );

    await (
      consumer as unknown as {
        handleMessage: (msg: ConsumeMessage) => Promise<void>;
      }
    ).handleMessage(message);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      PROCESS_EVENTS_QUEUE,
      message.content,
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-attempt': 1,
        }),
      }),
    );
    expect(metrics.recordRetry).toHaveBeenCalledWith(1);
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('should move to DLQ after max attempts and mark FAILED', async () => {
    const payload = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: { __forceFail: true },
    };

    const message = {
      content: Buffer.from(JSON.stringify(payload)),
      fields: { deliveryTag: 4 },
      properties: {
        contentType: 'application/json',
        messageId: payload.id,
        headers: { 'x-attempt': MAX_PROCESSING_ATTEMPTS - 1 },
      },
    } as unknown as ConsumeMessage;

    eventProcessor.process.mockRejectedValue(
      new TransientProcessingError('Forced failure'),
    );
    eventStatus.updateStatus.mockResolvedValue(undefined);

    await (
      consumer as unknown as {
        handleMessage: (msg: ConsumeMessage) => Promise<void>;
      }
    ).handleMessage(message);

    expect(eventStatus.updateStatus).toHaveBeenCalledWith(payload.id, 'FAILED');
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      PROCESS_EVENTS_DLQ,
      message.content,
      expect.any(Object),
    );
    expect(metrics.recordProcessed).toHaveBeenCalledWith('failed');
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('should move permanent failures to DLQ immediately', async () => {
    const message = {
      content: Buffer.from(
        JSON.stringify({
          type: 'order.created',
        }),
      ),
      fields: { deliveryTag: 5 },
      properties: { headers: { 'x-attempt': 0 } },
    } as unknown as ConsumeMessage;

    eventProcessor.process.mockRejectedValue(
      new PermanentProcessingError('Invalid process-event message shape'),
    );

    await (
      consumer as unknown as {
        handleMessage: (msg: ConsumeMessage) => Promise<void>;
      }
    ).handleMessage(message);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      PROCESS_EVENTS_DLQ,
      message.content,
      expect.any(Object),
    );
    expect(channel.ack).toHaveBeenCalledWith(message);
  });
});
