import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { Prisma } from '../generated/prisma/client.js';
import { ListEventsQueryDto } from './dto/list-events-query.dto.js';
import { RabbitMqPublisher } from '../rabbitmq/rabbitmq.publisher.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitMqPublisher: RabbitMqPublisher,
  ) {}

  async create(dto: CreateEventDto) {
    const event = await this.prisma.event.create({
      data: {
        type: dto.type,
        source: dto.source,
        payload: dto.payload as Prisma.InputJsonObject,
      },
    });

    await this.rabbitMqPublisher.publishProcessEvent({
      id: event.id,
      type: event.type,
      source: event.source,
      payload: event.payload as Record<string, unknown>,
    });

    return event;
  }

  async findAll(query: ListEventsQueryDto) {
    const { page, limit } = query;

    const skip = (page - 1) * limit;

    const [events, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        skip,
        take: limit,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
      }),
      this.prisma.event.count(),
    ]);

    return {
      data: events,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const event = await this.prisma.event.findUnique({
      where: { id },
    });

    if (!event) {
      throw new NotFoundException(`Event with ID ${id} not found`);
    }
    return event;
  }
}
