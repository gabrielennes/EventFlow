import { Injectable } from '@nestjs/common';
import { metrics, Counter } from '@opentelemetry/api';

@Injectable()
export class MetricsService {
  private readonly publishedCounter: Counter;

  constructor() {
    const meter = metrics.getMeter('eventflow-api');
    this.publishedCounter = meter.createCounter(
      'eventflow_events_published_total',
      {
        description: 'Total events published to RabbitMQ',
      },
    );
  }

  recordPublished(eventType: string): void {
    this.publishedCounter.add(1, { event_type: eventType });
  }
}
