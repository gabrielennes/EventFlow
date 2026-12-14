import { config } from 'dotenv';
import { resolve } from 'node:path';
import { startTelemetry } from './telemetry/telemetry.js';

config({ path: resolve(process.cwd(), '.env') });

await startTelemetry({
  serviceName: 'eventflow-worker',
  metricsPort: 9465,
});

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('./app.module.js');

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3001);
}

await bootstrap();
