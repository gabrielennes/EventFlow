
import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
} from 'vitest';

import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RabbitMqPublisher } from '../src/rabbitmq/rabbitmq.publisher.js';

describe('Events API - Database E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const createdIds: string[] = [];

  const rabbitMqPublisherMock = {
    onModuleInit: async () => undefined,
    onModuleDestroy: async () => undefined,
    publishProcessEvent: async () => undefined,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(RabbitMqPublisher)
      .useValue(rabbitMqPublisherMock)
      .compile();

    app = moduleRef.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (prisma && createdIds.length > 0) {
      await prisma.event.deleteMany({
        where: {
          id: {
            in: createdIds,
          },
        },
      });
    }

    await app?.close();
  });

  it('should create and retrieve a real event', async () => {
    const dto = {
      type: 'order.created',
      source: 'e2e-test',
      payload: {
        orderId: `TEST-${crypto.randomUUID()}`,
        amount: 150,
      },
    };

    const createResponse = await request(app.getHttpServer())
      .post('/events')
      .send(dto)
      .expect(201);

    const createdEvent = createResponse.body;

    expect(createdEvent.id).toBeDefined();
    expect(createdEvent.status).toBe('PENDING');

    createdIds.push(createdEvent.id);

    const getResponse = await request(app.getHttpServer())
      .get(`/events/${createdEvent.id}`)
      .expect(200);

    expect(getResponse.body.id).toBe(createdEvent.id);
    expect(getResponse.body.type).toBe(dto.type);
    expect(getResponse.body.source).toBe(dto.source);
  });
});
