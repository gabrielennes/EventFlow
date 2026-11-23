import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from 'vitest';

import { PrismaModule } from './prisma.module';
import { PrismaService } from './prisma.service';

describe('Prisma Integration', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: '.env',
        }),
        PrismaModule,
      ],
    }).compile();

    prisma = module.get(PrismaService);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('should connect to PostgreSQL', async () => {
    const result = await prisma.$queryRaw<
      Array<{ connected: number }>
    >`SELECT 1 AS connected`;

    expect(result[0].connected).toBe(1);
  });

  it('should access the events table', async () => {
    const count = await prisma.event.count();

    expect(count).toBeGreaterThanOrEqual(0);
  });
});