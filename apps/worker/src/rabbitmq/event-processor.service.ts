import { Injectable, Logger } from '@nestjs/common';
import { EventStatusService } from '../events/event-status.service.js';
import { IdempotencyService } from '../redis/idempotency.service.js';
import {
  isProcessEventMessage,
  ProcessEventMessage,
} from './process-event.message.js';

export class TransientProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientProcessingError';
  }
}

export class PermanentProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentProcessingError';
  }
}

export type ProcessResult =
  | { outcome: 'processed'; event: ProcessEventMessage }
  | { outcome: 'duplicate'; eventId: string };

@Injectable()
export class EventProcessorService {
  private readonly logger = new Logger(EventProcessorService.name);

  constructor(
    private readonly idempotency: IdempotencyService,
    private readonly eventStatus: EventStatusService,
  ) {}

  async process(raw: unknown): Promise<ProcessResult> {
    if (!isProcessEventMessage(raw)) {
      throw new PermanentProcessingError('Invalid process-event message shape');
    }

    if (await this.idempotency.isAlreadyProcessed(raw.id)) {
      this.logger.log(`Skipping already processed event ${raw.id}`);
      return { outcome: 'duplicate', eventId: raw.id };
    }

    const acquired = await this.idempotency.tryAcquire(raw.id);
    if (!acquired) {
      throw new TransientProcessingError(
        `Event ${raw.id} is locked by another worker`,
      );
    }

    try {
      await this.eventStatus.updateStatus(raw.id, 'PROCESSING');

      if (raw.payload.__forceFail === true) {
        throw new TransientProcessingError(
          `Forced failure for event ${raw.id}`,
        );
      }

      this.logger.log(
        `Processing event ${raw.id} type=${raw.type} source=${raw.source}`,
      );

      await new Promise((resolve) => setTimeout(resolve, 25));

      await this.eventStatus.updateStatus(raw.id, 'COMPLETED');
      await this.idempotency.markProcessed(raw.id);

      this.logger.log(`Completed event ${raw.id}`);

      return { outcome: 'processed', event: raw };
    } catch (error) {
      await this.idempotency.release(raw.id);
      throw error;
    }
  }
}
