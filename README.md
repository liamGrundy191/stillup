# StillUp

> _Is your site still up?_

An uptime monitor: add URLs, StillUp checks them on a schedule, records response times, detects outages and shows it all on a dashboard.

**Stack:** NestJS · Prisma · PostgreSQL · React · Vite · TanStack Query · Recharts

## Run locally

Requires Node 22+, pnpm 9 and Docker.

```sh
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up        # Postgres on localhost:5434
pnpm db:migrate
pnpm dev          # API on :3000 (under /api), web on :5173
```

Before pushing: `pnpm lint && pnpm typecheck && pnpm test`.
