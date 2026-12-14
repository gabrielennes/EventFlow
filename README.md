# EventFlow

[![CI](https://github.com/gabrielennes/EventFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/gabrielennes/EventFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Plataforma educacional de processamento **event-driven** com NestJS, focada em sistemas distribuídos, confiabilidade e observabilidade.

## Problema

APIs síncronas não escalam bem para trabalho pesado ou falhas parciais. Sem fila, retries e rastreamento, fica difícil garantir processamento confiável e debugar o caminho de um evento.

## Solução

O EventFlow separa **ingestão** (API) de **processamento** (Worker):

1. A API persiste o evento no Postgres (`PENDING`) e publica na fila RabbitMQ
2. O Worker consome a mensagem, aplica idempotência via Redis e atualiza o status
3. Falhas transitórias fazem retry; após o limite, a mensagem vai para a DLQ (`FAILED`)
4. Traces e métricas (OpenTelemetry) alimentam Jaeger, Prometheus e Grafana

## Arquitetura

```mermaid
flowchart LR
  Client[Cliente HTTP] --> API[NestJS API]
  API --> PG[(PostgreSQL)]
  API --> RQ[[RabbitMQ<br/>eventflow.events.process]]
  RQ --> Worker[NestJS Worker]
  Worker --> Redis[(Redis<br/>idempotência)]
  Worker --> PG
  Worker --> DLQ[[DLQ<br/>eventflow.events.process.dlq]]
  API --> OTel[OpenTelemetry]
  Worker --> OTel
  OTel --> Jaeger[Jaeger]
  OTel --> Prom[Prometheus]
  Prom --> Grafana[Grafana]
```

| Componente | Papel |
|------------|--------|
| `apps/api` | REST + publish na fila |
| `apps/worker` | Consume, processa, ACK/retry/DLQ |
| PostgreSQL | Fonte de verdade do evento/status |
| RabbitMQ | Desacoplamento assíncrono |
| Redis | Lock + marca de processado |
| OTel + Jaeger/Prometheus/Grafana | Traces e métricas |

## Stack

- NestJS + TypeScript (monorepo npm workspaces)
- PostgreSQL + Prisma
- RabbitMQ
- Redis
- Docker Compose
- OpenTelemetry
- Prometheus + Grafana + Jaeger
- GitHub Actions (CI)

## Como rodar

### Opção A — stack completa com Docker (recomendado)

```bash
docker compose up -d --build
```

Sobe Postgres, RabbitMQ, Redis, Jaeger, Prometheus, Grafana, **API** e **Worker**.

Teste rápido:

```bash
curl -X POST http://localhost:3000/events ^
  -H "Content-Type: application/json" ^
  -d "{\"type\":\"order.created\",\"source\":\"checkout\",\"payload\":{\"orderId\":\"ORD-1\"}}"
```

### Opção B — apps no host (dev)

1. Copie os exemplos de ambiente:

```bash
copy .env.example .env
copy apps\api\.env.example apps\api\.env
copy apps\worker\.env.example apps\worker\.env
```

2. Suba só a infra:

```bash
docker compose up -d postgres rabbitmq redis jaeger prometheus grafana
```

3. Rode os apps:

```bash
npm install
npm run prisma:generate
npm run dev:api
npm run dev:worker
```

> Em Linux/macOS use `cp` no lugar de `copy`.

## Variáveis de ambiente

| Arquivo | Uso |
|---------|-----|
| [`.env.example`](.env.example) | Notas locais vs Docker |
| [`apps/api/.env.example`](apps/api/.env.example) | API em modo host |
| [`apps/worker/.env.example`](apps/worker/.env.example) | Worker em modo host |

Não commite arquivos `.env` (já estão no `.gitignore`).

## Endpoints e UIs

| Recurso | URL |
|---------|-----|
| API health | http://localhost:3000/health |
| Worker health | http://localhost:3001/health |
| API metrics | http://localhost:9464/metrics |
| Worker metrics | http://localhost:9465/metrics |
| RabbitMQ UI | http://localhost:15672 (`eventflow` / `eventflow_dev`) |
| Jaeger | http://localhost:16686 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3002 (`admin` / `admin`) |

## Comportamento runtime

- Fila: `eventflow.events.process`
- DLQ: `eventflow.events.process.dlq`
- Status: `PENDING` → `PROCESSING` → `COMPLETED` \| `FAILED`
- Redis: `eventflow:lock:{id}` / `eventflow:done:{id}`
- Retry: até 3 tentativas (`x-attempt`), depois DLQ
- Trace: propagação W3C (`traceparent`) via headers da mensagem

Forçar falha (para ver retry/DLQ):

```bash
curl -X POST http://localhost:3000/events ^
  -H "Content-Type: application/json" ^
  -d "{\"type\":\"order.created\",\"source\":\"checkout\",\"payload\":{\"__forceFail\":true}}"
```

## CI

Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

Em todo push/PR para `main`:

1. `npm ci`
2. Prisma generate + migrate
3. Lint
4. Testes (unit + integration)
5. E2E da API
6. Build

Local:

```bash
npm run ci
```

## Screenshots

Adicione prints em [`docs/screenshots/`](docs/screenshots/) para o LinkedIn/GitHub:

- CI verde no GitHub Actions
- Dashboard Grafana (EventFlow Overview)
- Trace no Jaeger (API → Worker)

## O que este projeto demonstra

- Monorepo NestJS com API e Worker separados
- Mensageria com ACK, retry e dead-letter queue
- Idempotência e locks com Redis
- Ciclo de vida de status no banco
- Observabilidade com OpenTelemetry
- Pipeline de CI no GitHub Actions
- Empacotamento com Docker Compose

## Fases

1. Fundação e monorepo  
2. API, banco e testes  
3. RabbitMQ + Worker  
4. Redis e resiliência  
5. Observabilidade  
6. CI (GitHub Actions)  

## Licença

MIT — veja [LICENSE](LICENSE).
