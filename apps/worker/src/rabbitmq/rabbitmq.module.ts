import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { EventProcessorService } from './event-processor.service.js';
import { RabbitMqConsumer } from './rabbitmq.consumer.js';

@Module({
  imports: [RedisModule, EventsModule],
  providers: [EventProcessorService, RabbitMqConsumer],
  exports: [EventProcessorService],
})
export class RabbitMqModule {}
