FROM node:24-bookworm-slim AS base
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
RUN npm ci

FROM deps AS build
COPY . .
RUN npm exec --workspace=api -- prisma generate
RUN npm run build --workspace=api

FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /app /app
WORKDIR /app/apps/api

EXPOSE 3000 9464

CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
