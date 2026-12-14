import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

export type EventStatusValue =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED';

@Injectable()
export class EventStatusService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventStatusService.name);
  private pool: Pool | null = null;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    this.pool = new Pool({
      connectionString: this.configService.getOrThrow<string>('DATABASE_URL'),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  async updateStatus(
    eventId: string,
    status: EventStatusValue,
  ): Promise<void> {
    if (!this.pool) {
      throw new Error('Postgres pool is not initialized');
    }

    const result = await this.pool.query(
      `UPDATE events
       SET status = $1::"EventStatus", "updatedAt" = NOW()
       WHERE id = $2::uuid`,
      [status, eventId],
    );

    if (result.rowCount === 0) {
      this.logger.warn(
        `Event ${eventId} not found while updating status to ${status}`,
      );
    }
  }
}
