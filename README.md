# EventFlow

[![CI](https://github.com/gabrielennes/EventFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/gabrielennes/EventFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Educational **event-driven** processing platform built with NestJS, focused on distributed systems, reliability, and observability.

## Problem

Synchronous APIs do not handle heavy work or partial failures well. Without queues, retries, and tracing, it is hard to guarantee reliable processing and debug an event’s path through the system.

## Solution

EventFlow separates **ingestion** (API) from **processing** (Worker):

1. The API persists the event in Postgres (`PENDING`) and publishes it to RabbitMQ
2. The Worker consumes the message, applies Redis idempotency, and updates status
3. Transient failures are retried; after the limit, the message goes to the DLQ (`FAILED`)
4. OpenTelemetry traces and metrics feed Jaeger, Prometheus, and Grafana

## Architecture

```mermaid
flowchart LR
  Client[HTTP Client] --> API[NestJS API]
  API --> PG[(PostgreSQL)]
  API --> RQ[[RabbitMQ<br/>eventflow.events.process]]
  RQ --> Worker[NestJS Worker]
  Worker --> Redis[(Redis<br/>idempotency)]
  Worker --> PG
  Worker --> DLQ[[DLQ<br/>eventflow.events.process.dlq]]
  API --> OTel[OpenTelemetry]
  Worker --> OTel
  OTel --> Jaeger[Jaeger]
  OTel --> Prom[Prometheus]
  Prom --> Grafana[Grafana]
```

| Component | Role |
|-----------|------|
| `apps/api` | REST API + queue publisher |
| `apps/worker` | Consume, process, ACK / retry / DLQ |
| PostgreSQL | Source of truth for events and status |
| RabbitMQ | Asynchronous decoupling |
| Redis | Processing lock + done marker |
| OTel + Jaeger / Prometheus / Grafana | Traces and metrics |

## Stack

- NestJS + TypeScript (npm workspaces monorepo)
- PostgreSQL + Prisma
- RabbitMQ
- Redis
- Docker Compose
- OpenTelemetry
- Prometheus + Grafana + Jaeger
- GitHub Actions (CI)

## Getting started

### Option A — full stack with Docker (recommended)

```bash
docker compose up -d --build
```

This starts Postgres, RabbitMQ, Redis, Jaeger, Prometheus, Grafana, **API**, and **Worker**.

Quick test:

```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"order.created","source":"checkout","payload":{"orderId":"ORD-1"}}'
```

### Option B — apps on the host (local dev)

1. Copy environment examples:

```bash
# Windows
copy .env.example .env
copy apps\api\.env.example apps\api\.env
copy apps\worker\.env.example apps\worker\.env

# Linux / macOS
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
```

2. Start infrastructure only:

```bash
docker compose up -d postgres rabbitmq redis jaeger prometheus grafana
```

3. Run the apps:

```bash
npm install
npm run prisma:generate
npm run dev:api
npm run dev:worker
```

## Environment variables

| File | Purpose |
|------|---------|
| [`.env.example`](.env.example) | Notes for local vs Docker hostnames |
| [`apps/api/.env.example`](apps/api/.env.example) | API running on the host |
| [`apps/worker/.env.example`](apps/worker/.env.example) | Worker running on the host |

Do not commit `.env` files (they are already in `.gitignore`).

## Endpoints and UIs

| Resource | URL |
|----------|-----|
| API health | http://localhost:3000/health |
| Worker health | http://localhost:3001/health |
| API metrics | http://localhost:9464/metrics |
| Worker metrics | http://localhost:9465/metrics |
| RabbitMQ UI | http://localhost:15672 (`eventflow` / `eventflow_dev`) |
| Jaeger | http://localhost:16686 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3002 (`admin` / `admin`) |

## Runtime behavior

- Queue: `eventflow.events.process`
- DLQ: `eventflow.events.process.dlq`
- Status: `PENDING` → `PROCESSING` → `COMPLETED` \| `FAILED`
- Redis: `eventflow:lock:{id}` / `eventflow:done:{id}`
- Retry: up to 3 attempts (`x-attempt`), then DLQ
- Trace: W3C propagation (`traceparent`) via message headers

Force a failure (to observe retry / DLQ):

```bash
curl -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{"type":"order.created","source":"checkout","payload":{"__forceFail":true}}'
```

## CI

Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

On every push/PR to `main`:

1. `npm ci`
2. Prisma generate + migrate
3. Lint
4. Unit + integration tests
5. API e2e tests
6. Build

Locally:

```bash
npm run ci
```

## Screenshots

![CI](docs/screenshots/ci-passing.png)

![Grafana](docs/screenshots/grafana-overview.png)

![Jaeger](docs/screenshots/jaeger-trace.png)

## What this project demonstrates

- NestJS monorepo with separate API and Worker apps
- Messaging with ACK, retry, and dead-letter queue
- Idempotency and locks with Redis
- Event status lifecycle in the database
- Observability with OpenTelemetry
- CI pipeline with GitHub Actions
- Packaging with Docker Compose

## Phases

1. Foundation and monorepo  
2. API, database, and tests  
3. RabbitMQ + Worker  
4. Redis and resilience  
5. Observability  
6. CI (GitHub Actions)  

## License

MIT — see [LICENSE](LICENSE).
