import { Injectable } from '@nestjs/common';
import { metrics, Counter, Histogram } from '@opentelemetry/api';

@Injectable()
export class MetricsService {
  private readonly processedCounter: Counter;
  private readonly retryCounter: Counter;
  private readonly dlqCounter: Counter;
  private readonly processingDuration: Histogram;

  constructor() {
    const meter = metrics.getMeter('eventflow-worker');

    this.processedCounter = meter.createCounter(
      'eventflow_events_processed_total',
      {
        description: 'Total events handled by the worker',
      },
    );

    this.retryCounter = meter.createCounter('eventflow_events_retry_total', {
      description: 'Total processing retries scheduled',
    });

    this.dlqCounter = meter.createCounter('eventflow_events_dlq_total', {
      description: 'Total events moved to the dead-letter queue',
    });

    this.processingDuration = meter.createHistogram(
      'eventflow_events_processing_duration_seconds',
      {
        description: 'Event processing duration in seconds',
        unit: 's',
      },
    );
  }

  recordProcessed(outcome: 'processed' | 'duplicate' | 'failed'): void {
    this.processedCounter.add(1, { outcome });
  }

  recordRetry(attempt: number): void {
    this.retryCounter.add(1, { attempt: String(attempt) });
  }

  recordDlq(reason: string): void {
    this.dlqCounter.add(1, { reason });
  }

  recordProcessingDuration(seconds: number, outcome: string): void {
    this.processingDuration.record(seconds, { outcome });
  }
}
