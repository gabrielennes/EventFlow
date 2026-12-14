import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MetricsService } from '../telemetry/metrics.service.js';
import { PROCESS_EVENTS_QUEUE } from './rabbitmq.constants.js';
import { RabbitMqPublisher } from './rabbitmq.publisher.js';

describe('RabbitMqPublisher', () => {
  let publisher: RabbitMqPublisher;

  const channel = {
    sendToQueue: vi.fn(),
    waitForConfirms: vi.fn(),
  };

  const metrics = {
    recordPublished: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    publisher = new RabbitMqPublisher(
      {
        getOrThrow: vi.fn().mockReturnValue('amqp://localhost'),
      } as unknown as ConfigService,
      metrics as unknown as MetricsService,
    );

    (
      publisher as unknown as {
        channel: typeof channel;
      }
    ).channel = channel;

    channel.sendToQueue.mockReturnValue(true);
    channel.waitForConfirms.mockResolvedValue(undefined);
  });

  it('should publish a process-event message to the queue', async () => {
    const event = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      payload: { orderId: 'ORD-1' },
    };

    await publisher.publishProcessEvent(event);

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      PROCESS_EVENTS_QUEUE,
      Buffer.from(JSON.stringify(event), 'utf8'),
      expect.objectContaining({
        persistent: true,
        contentType: 'application/json',
        messageId: event.id,
        headers: expect.objectContaining({
          'x-attempt': 0,
        }),
      }),
    );
    expect(channel.waitForConfirms).toHaveBeenCalledTimes(1);
    expect(metrics.recordPublished).toHaveBeenCalledWith(event.type);
  });

  it('should throw when the channel is not initialized', async () => {
    (
      publisher as unknown as {
        channel: null;
      }
    ).channel = null;

    await expect(
      publisher.publishProcessEvent({
        id: '1',
        type: 'order.created',
        source: 'checkout',
        payload: {},
      }),
    ).rejects.toThrow('RabbitMQ channel is not initialized');
  });
});
