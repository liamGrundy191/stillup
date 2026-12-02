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

## Deploy

One Railway service serves both the API (`/api`) and the built React app, with a Railway Postgres next to it.

Set in the Railway dashboard (app service → Settings; Railway's `railway.json` config files are deprecated and not read by new services):

- Build: `pnpm build` · Pre-deploy: `pnpm db:deploy` (`prisma migrate deploy`) · Start: `pnpm start`
- Healthcheck: `GET /api`. Traffic switches to a new version only once it answers, and a failed migration never replaces the running version.
- Variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}` (a reference, not a pasted value), `NODE_ENV=production` (makes the session cookie `Secure`) and `PORT=3000` (the public domain targets port 3000)
- A push to `main` deploys once CI passes ("Wait for CI").
- The API only parses JSON bodies, so a cross-site HTML form can't log a visitor into another account (login CSRF).
