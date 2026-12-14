import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { EventsService } from './events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RabbitMqPublisher } from '../rabbitmq/rabbitmq.publisher.js';

describe('EventsService', () => {
  let service: EventsService;

  const prismaMock = {
    event: {
      findUnique: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  const rabbitMqPublisherMock = {
    publishProcessEvent: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();

    service = new EventsService(
      prismaMock as unknown as PrismaService,
      rabbitMqPublisherMock as unknown as RabbitMqPublisher,
    );
  });

  it('should return an existing event', async () => {
    const event = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
      type: 'order.created',
      source: 'checkout',
      status: 'PENDING',
    };

    prismaMock.event.findUnique.mockResolvedValue(event);

    const result = await service.findOne(event.id);

    expect(result).toEqual(event);

    expect(prismaMock.event.findUnique).toHaveBeenCalledWith({
      where: { id: event.id },
    });
  });

  it('should throw NotFoundException when event does not exist', async () => {
    const id = '00000000-0000-4000-8000-000000000001';

    prismaMock.event.findUnique.mockResolvedValue(null);

    await expect(service.findOne(id)).rejects.toThrow(NotFoundException);

    expect(prismaMock.event.findUnique).toHaveBeenCalledWith({
      where: { id },
    });
  });

  it('should create an event, publish it, and return the persisted result', async () => {
    const dto = {
      type: 'order.created',
      source: 'checkout',
      payload: {
        orderId: 'ORD-1002',
        amount: 250,
      },
    };

    const createdEvent = {
      id: '19995b3f-3a96-4d76-888d-9daf9b257d0b',
      ...dto,
      status: 'PENDING',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    prismaMock.event.create.mockResolvedValue(createdEvent);
    rabbitMqPublisherMock.publishProcessEvent.mockResolvedValue(undefined);

    const result = await service.create(dto);

    expect(result).toEqual(createdEvent);

    expect(prismaMock.event.create).toHaveBeenCalledWith({
      data: {
        type: dto.type,
        source: dto.source,
        payload: dto.payload,
      },
    });

    expect(rabbitMqPublisherMock.publishProcessEvent).toHaveBeenCalledWith({
      id: createdEvent.id,
      type: createdEvent.type,
      source: createdEvent.source,
      payload: createdEvent.payload,
    });
  });

  it('should return paginated events', async () => {
    const events = [
      {
        id: '19995b3f-3a96-4d76-888d-9daf9b257d0a',
        type: 'order.created',
        source: 'checkout',
        status: 'PENDING',
      },
    ];

    prismaMock.$transaction.mockResolvedValue([events, 15]);

    const result = await service.findAll({
      page: 2,
      limit: 10,
    });

    expect(result.data).toEqual(events);

    expect(result.meta).toEqual({
      total: 15,
      page: 2,
      limit: 10,
      totalPages: 2,
    });

    expect(prismaMock.event.findMany).toHaveBeenCalledWith({
      skip: 10,
      take: 10,
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
    });

    expect(prismaMock.event.count).toHaveBeenCalledTimes(1);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });
});
