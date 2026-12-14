# EventFlow

Event-driven processing platform built with Node.js,
TypeScript and NestJS.

## Overview

EventFlow is an educational open-source project focused
on distributed systems, asynchronous processing,
reliability and observability.

## Planned Stack

- NestJS
- TypeScript
- PostgreSQL
- RabbitMQ
- Redis
- Docker
- OpenTelemetry
- Prometheus
- Grafana
- GitHub Actions

## Phases

1. Foundation and monorepo
2. API, database and tests
3. RabbitMQ + Worker
4. Redis and resilience
5. Observability
6. CI/CD pipeline

## Status

Phase 6 complete — CI pipeline with GitHub Actions.

## Local infrastructure

```bash
docker compose up -d
```

- Postgres: `localhost:5439`
- RabbitMQ AMQP: `localhost:5672`
- RabbitMQ Management UI: http://localhost:15672 (`eventflow` / `eventflow_dev`)
- Redis: `localhost:6379`
- Jaeger UI: http://localhost:16686
- Prometheus: http://localhost:9090
- Grafana: http://localhost:3002 (`admin` / `admin`)

## Apps

```bash
npm install
npm run prisma:generate
npm run dev:api
npm run dev:worker
```

Health checks:

- http://localhost:3000/health
- http://localhost:3001/health

Metrics endpoints (OpenTelemetry Prometheus exporter):

- http://localhost:9464/metrics
- http://localhost:9465/metrics

## CI

GitHub Actions workflow: `.github/workflows/ci.yml`

On every push/PR to `main` it runs:

1. Install dependencies
2. `prisma generate` + `prisma migrate deploy`
3. Lint (`oxlint`)
4. Unit + integration tests
5. API e2e tests
6. Build (`api` + `worker`)

Local equivalent:

```bash
npm run ci
```

## Runtime behavior

- Queue: `eventflow.events.process`
- Dead-letter queue: `eventflow.events.process.dlq`
- Redis idempotency keys: `eventflow:done:{id}` / `eventflow:lock:{id}`
- Event status lifecycle: `PENDING` → `PROCESSING` → `COMPLETED` | `FAILED`
- Transient failures retry up to 3 attempts (`x-attempt` header), then move to DLQ
- Traces: API publish → Worker process (W3C `traceparent` over RabbitMQ headers)
- Metrics: published / processed / retry / DLQ + processing duration
