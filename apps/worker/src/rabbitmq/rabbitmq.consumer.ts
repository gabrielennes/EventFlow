import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp, {
  ChannelModel,
  ConfirmChannel,
  ConsumeMessage,
  Options,
} from 'amqplib';
import { EventStatusService } from '../events/event-status.service.js';
import { MetricsService } from '../telemetry/metrics.service.js';
import {
  endSpanError,
  endSpanOk,
  extractParentContext,
  startProcessSpan,
  withSpanContext,
} from '../telemetry/tracing.js';
import { assertProcessTopology } from './assert-process-topology.js';
import {
  EventProcessorService,
  PermanentProcessingError,
  TransientProcessingError,
} from './event-processor.service.js';
import {
  ATTEMPT_HEADER,
  MAX_PROCESSING_ATTEMPTS,
  PROCESS_EVENTS_DLQ,
  PROCESS_EVENTS_QUEUE,
} from './rabbitmq.constants.js';

@Injectable()
export class RabbitMqConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqConsumer.name);
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly eventProcessor: EventProcessorService,
    private readonly eventStatus: EventStatusService,
    private readonly metrics: MetricsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const url = this.configService.getOrThrow<string>('RABBITMQ_URL');

    this.connection = await amqp.connect(url);
    this.channel = await this.connection.createConfirmChannel();

    await assertProcessTopology(this.channel);
    await this.channel.prefetch(1);

    await this.channel.consume(
      PROCESS_EVENTS_QUEUE,
      (message) => {
        void this.handleMessage(message);
      },
      { noAck: false },
    );

    this.logger.log(`Consuming queue ${PROCESS_EVENTS_QUEUE}`);
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.channel?.close();
    } catch (error) {
      this.logger.warn(`Failed to close RabbitMQ channel: ${String(error)}`);
    }

    try {
      await this.connection?.close();
    } catch (error) {
      this.logger.warn(
        `Failed to close RabbitMQ connection: ${String(error)}`,
      );
    }
  }

  private getAttempt(message: ConsumeMessage): number {
    const raw = message.properties.headers?.[ATTEMPT_HEADER];
    const attempt = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(attempt) && attempt >= 0 ? attempt : 0;
  }

  private async publishRetry(
    message: ConsumeMessage,
    nextAttempt: number,
  ): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not initialized');
    }

    const options: Options.Publish = {
      persistent: true,
      contentType: message.properties.contentType ?? 'application/json',
      messageId: message.properties.messageId,
      headers: {
        ...message.properties.headers,
        [ATTEMPT_HEADER]: nextAttempt,
      },
    };

    const sent = this.channel.sendToQueue(
      PROCESS_EVENTS_QUEUE,
      message.content,
      options,
    );

    if (!sent) {
      throw new Error('Failed to requeue message for retry');
    }

    await this.channel.waitForConfirms();
  }

  private async publishToDlq(
    message: ConsumeMessage,
    reason: string,
  ): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not initialized');
    }

    const options: Options.Publish = {
      persistent: true,
      contentType: message.properties.contentType ?? 'application/json',
      messageId: message.properties.messageId,
      headers: {
        ...message.properties.headers,
        'x-death-reason': reason,
      },
    };

    const sent = this.channel.sendToQueue(
      PROCESS_EVENTS_DLQ,
      message.content,
      options,
    );

    if (!sent) {
      throw new Error('Failed to publish message to DLQ');
    }

    await this.channel.waitForConfirms();
  }

  private async failPermanently(
    message: ConsumeMessage,
    reason: string,
    eventId?: string,
  ): Promise<void> {
    if (!this.channel) {
      return;
    }

    if (eventId) {
      try {
        await this.eventStatus.updateStatus(eventId, 'FAILED');
      } catch (error) {
        this.logger.warn(
          `Failed to mark event ${eventId} as FAILED: ${String(error)}`,
        );
      }
    }

    await this.publishToDlq(message, reason);
    this.metrics.recordDlq(reason);
    this.metrics.recordProcessed('failed');
    this.channel.ack(message);
    this.logger.error(`Moved message to DLQ: ${reason}`);
  }

  private async handleMessage(
    message: ConsumeMessage | null,
  ): Promise<void> {
    if (!message || !this.channel) {
      return;
    }

    let eventId: string | undefined;
    const attempt = this.getAttempt(message);
    const parentContext = extractParentContext(
      message.properties.headers as Record<string, unknown> | undefined,
    );
    const span = startProcessSpan(parentContext, { attempt });
    const startedAt = process.hrtime.bigint();

    try {
      await withSpanContext(parentContext, span, async () => {
        let raw: unknown;
        try {
          raw = JSON.parse(message.content.toString('utf8')) as unknown;
        } catch {
          await this.failPermanently(message, 'Invalid JSON payload');
          endSpanError(span, new Error('Invalid JSON payload'));
          return;
        }

        if (
          typeof raw === 'object' &&
          raw !== null &&
          'id' in raw &&
          typeof (raw as { id: unknown }).id === 'string'
        ) {
          eventId = (raw as { id: string }).id;
          span.setAttribute('event.id', eventId);
        }

        const result = await this.eventProcessor.process(raw);
        this.channel!.ack(message);

        const durationSeconds =
          Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;

        if (result.outcome === 'duplicate') {
          this.metrics.recordProcessed('duplicate');
          this.metrics.recordProcessingDuration(durationSeconds, 'duplicate');
          this.logger.debug(
            `ACK duplicate event ${result.eventId} deliveryTag=${message.fields.deliveryTag}`,
          );
        } else {
          this.metrics.recordProcessed('processed');
          this.metrics.recordProcessingDuration(durationSeconds, 'processed');
          this.logger.debug(
            `ACK message deliveryTag=${message.fields.deliveryTag}`,
          );
        }

        endSpanOk(span);
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const isPermanent =
        error instanceof PermanentProcessingError ||
        (!(error instanceof TransientProcessingError) &&
          reason.includes('Invalid process-event message shape'));

      if (isPermanent) {
        await this.failPermanently(message, reason, eventId);
        endSpanError(span, error);
        return;
      }

      const nextAttempt = attempt + 1;

      if (nextAttempt >= MAX_PROCESSING_ATTEMPTS) {
        await this.failPermanently(
          message,
          `Max attempts (${MAX_PROCESSING_ATTEMPTS}) exceeded: ${reason}`,
          eventId,
        );
        endSpanError(span, error);
        return;
      }

      try {
        await this.publishRetry(message, nextAttempt);
        this.metrics.recordRetry(nextAttempt);
        this.channel.ack(message);
        endSpanError(span, error);
        this.logger.warn(
          `Retry scheduled for deliveryTag=${message.fields.deliveryTag} attempt=${nextAttempt}: ${reason}`,
        );
      } catch (retryError) {
        this.logger.error(
          `Failed to schedule retry, NACK without requeue: ${String(retryError)}`,
        );
        this.channel.nack(message, false, false);
        endSpanError(span, retryError);
      }
    }
  }
}
