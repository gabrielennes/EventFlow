import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp, { ChannelModel, ConfirmChannel } from 'amqplib';
import { MetricsService } from '../telemetry/metrics.service.js';
import {
  endSpanError,
  endSpanOk,
  injectTraceHeaders,
  startPublishSpan,
} from '../telemetry/tracing.js';
import { assertProcessTopology } from './assert-process-topology.js';
import { PROCESS_EVENTS_QUEUE } from './rabbitmq.constants.js';

export type PublishProcessEventInput = {
  id: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
};

@Injectable()
export class RabbitMqPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqPublisher.name);
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly metrics: MetricsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const url = this.configService.getOrThrow<string>('RABBITMQ_URL');

    this.connection = await amqp.connect(url);
    this.channel = await this.connection.createConfirmChannel();
    await assertProcessTopology(this.channel);

    this.logger.log(`Publisher ready for queue ${PROCESS_EVENTS_QUEUE}`);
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

  async publishProcessEvent(event: PublishProcessEventInput): Promise<void> {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not initialized');
    }

    const span = startPublishSpan(event.id, event.type);

    try {
      const body = Buffer.from(
        JSON.stringify({
          id: event.id,
          type: event.type,
          source: event.source,
          payload: event.payload,
        }),
        'utf8',
      );

      const headers = injectTraceHeaders({
        'x-attempt': 0,
      });

      const sent = this.channel.sendToQueue(PROCESS_EVENTS_QUEUE, body, {
        persistent: true,
        contentType: 'application/json',
        messageId: event.id,
        headers,
      });

      if (!sent) {
        throw new Error(`Failed to enqueue event ${event.id}`);
      }

      await this.channel.waitForConfirms();
      this.metrics.recordPublished(event.type);
      endSpanOk(span);

      this.logger.log(`Published event ${event.id} to ${PROCESS_EVENTS_QUEUE}`);
    } catch (error) {
      endSpanError(span, error);
      throw error;
    }
  }
}
