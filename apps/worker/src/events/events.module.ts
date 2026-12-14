import { Module } from '@nestjs/common';
import { EventStatusService } from './event-status.service.js';

@Module({
  providers: [EventStatusService],
  exports: [EventStatusService],
})
export class EventsModule {}
