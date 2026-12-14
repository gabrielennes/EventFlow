import { config } from 'dotenv';
import { resolve } from 'node:path';
import { startTelemetry } from './telemetry/telemetry.js';

config({ path: resolve(process.cwd(), '.env') });

await startTelemetry({
  serviceName: 'eventflow-api',
  metricsPort: 9464,
});

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('./app.module.js');
const { ValidationPipe } = await import('@nestjs/common');

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
