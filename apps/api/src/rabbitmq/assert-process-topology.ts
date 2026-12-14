import type { Channel } from 'amqplib';
import {
  PROCESS_EVENTS_DLQ,
  PROCESS_EVENTS_QUEUE,
} from './rabbitmq.constants.js';

export async function assertProcessTopology(channel: Channel): Promise<void> {
  await channel.assertQueue(PROCESS_EVENTS_DLQ, { durable: true });
  await channel.assertQueue(PROCESS_EVENTS_QUEUE, { durable: true });
}
