# PakkaXI — Low-Cost Production Deployment Guide

PakkaXI is designed to run cleanly on low-cost or free-tier managed infrastructure without paid cricket APIs or microservices overhead.

## Recommended Stack (Minimal Cost)

| Component | Recommended Option | Alternatives |
| --- | --- | --- |
| **Web (`apps/web`)** | Vercel (Hobby/Pro) or Cloudflare Pages | Self-hosted Docker (`docker/Dockerfile.web`) |
| **API (`apps/api`)** | Render Web Service / Fly.io / Railway | Hetzner / Oracle VPS (`docker/Dockerfile.api`) |
| **PostgreSQL 16** | Neon / Supabase free tier | Self-hosted Postgres 16 container |
| **Redis 7** | Upstash Redis free tier | Self-hosted Redis 7 container |
| **Object Storage** | Cloudflare R2 (zero egress) | S3-compatible bucket (optional) |
| **Cricket Data** | `CricsheetHistoricalProvider` (ODC-By) / `MockCricketDataProvider` (demo) | Licensed API key (CricketData.org / Highlightly) |

## Required Production Environment Variables

### API (`apps/api`)

| Variable | Requirement | Example / Notes |
| --- | --- | --- |
| `NODE_ENV` | Required | `production` |
| `ENABLE_DEV_AUTH` | Required | `false` (API **fails to boot** if `true` in production) |
| `JWT_ACCESS_SECRET` | Required | Random 32+ char secret (must not contain `change-me`) |
| `JWT_REFRESH_SECRET` | Required | Different random 32+ char secret (must not contain `change-me`) |
| `DATABASE_URL` | Required | `postgresql://user:pass@host:5432/pakkaxi?sslmode=require` |
| `REDIS_URL` | Recommended | `rediss://default:pass@host:6379` |
| `WEB_ORIGIN` | Required | `https://pakkaxi.app` (supports comma-separated origins) |
| `GOOGLE_CLIENT_ID` | Optional | Required for Google OAuth sign-in |
| `GOOGLE_CLIENT_SECRET` | Optional | Required for Google OAuth sign-in |
| `GOOGLE_CALLBACK_URL` | Optional | `https://api.pakkaxi.app/api/v1/auth/google/callback` |
| `ENABLE_SWAGGER` | Optional | Set `false` to hide `/api/docs` in production |
| `API_PORT` | Optional | Defaults to `4000` |

Generate strong JWT secrets locally:

```bash
openssl rand -base64 48
```

### Web (`apps/web`)

| Variable | Requirement | Example / Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Required | `/api/v1` (proxied via Next.js rewrites) or `https://api.pakkaxi.app/api/v1` |
| `NEXT_PUBLIC_WS_URL` | Required | `https://api.pakkaxi.app` |
| `API_INTERNAL_URL` | Required if proxying | `https://api.pakkaxi.app` |

## Database Initialization

```bash
pnpm --filter @pakkaxi/database prisma:generate
pnpm --filter @pakkaxi/database exec prisma db push --skip-generate
psql "$DATABASE_URL" -f packages/database/prisma/constraints.sql
```

> **Note:** Only run `pnpm db:seed` in **development / staging / demo** environments. Do **not** seed mock IPL 2027 fixtures into a live production database expecting real scores.

## Docker Build Commands

From the repository root:

```bash
docker build -f docker/Dockerfile.api -t pakkaxi-api:latest .
docker build -f docker/Dockerfile.web -t pakkaxi-web:latest \
  --build-arg NEXT_PUBLIC_API_URL=/api/v1 \
  --build-arg NEXT_PUBLIC_WS_URL=https://api.pakkaxi.app \
  --build-arg API_INTERNAL_URL=https://api.pakkaxi.app .
```

Both images run as a non-root user (`pakkaxi`) and expose container `HEALTHCHECK` probes:
- API liveness: `GET /api/v1/health/live`
- API readiness: `GET /api/v1/health/ready`
- Web health: `GET /`

## Security Checklist Before Going Live

1. Verify `NODE_ENV=production` and `ENABLE_DEV_AUTH=false`.
2. Confirm TLS/HTTPS termination at the reverse proxy (`trust proxy` is automatically enabled in production so `Secure` cookies and client IPs work accurately).
3. Restrict `WEB_ORIGIN` to your exact HTTPS frontend origin(s) — never `*`.
4. Confirm Google OAuth authorized redirect URI matches `GOOGLE_CALLBACK_URL`.
5. Keep database backups enabled and test restoring `constraints.sql` partial unique indexes on fresh restores.
