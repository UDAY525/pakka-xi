# PakkaXI

> **Predict. Compete. Banter. Repeat.**  
> A free-to-play social cricket prediction and community platform (IPL-first). **No real-money betting, gambling, deposits, or withdrawals.**

## Live Website

- **Live Preview (Google Cloud Run):** https://pakkaxi-531161302498.asia-southeast1.run.app
- **Alternate Cloud Run URL:** https://pakkaxi-2hsqxkksvq-as.a.run.app

> *Note: The live link runs a free-tier cloud preview (Google Sign-In + Firestore) so anyone can try the UI immediately. This repository contains the full production monorepo architecture described below.*

---

## Features

- **Match Centre & Predictions** — Live/upcoming/completed matches, squads, Playing XI, and scorecards. Predict **Match Winner (+10)**, **Player of the Match (+20)**, **Top Scorer (+15)**, **Top Wicket-Taker (+15)**, and **Toss Winner (+5)** with backend lock timestamps and hidden-before-lock reveals.
- **Pakka Challenge** — One weekly double-or-nothing call (`2×` points on win, `−1×` on miss, refunded if void/abandoned) using virtual points only.
- **Rooms & Real-Time Chat** — Public fan clubs and invite-code private rooms with isolated room leaderboards, Socket.IO chat, typing indicators, online presence, replies, and reactions.
- **Leaderboards & Rivalries** — Global, Room, Friends, and Team Fan leaderboards with deterministic tie-breakers plus 1v1 head-to-head rivalry stats and titles (*Arch Rival*, *Cricket Nemesis*, *Comeback King*, etc.).
- **Social Feed** — Chronological community, following, room, and match feeds with polls, reactions, replies, mentions, and moderation controls.
- **Holographic Achievement Cards** — 14 original collectible cards across 5 rarities (`Common` → `Mythic`) with interactive 3D tilt, sheen, flip animation, and profile showcases (up to 4 pinned cards).
- **Season Wrapped** — Animated end-of-season recap cards summarizing stats, streaks, rivalries, and earned badges.
- **Clean, Mobile-First UI** — Dark-first design (with light mode toggle), electric lime accents, PWA support, and a single subtle parallax hero on the homepage.

---

## Architecture

PakkaXI is organized as a **modular monolith** inside a `pnpm` monorepo to keep infrastructure costs low and guarantee transactional consistency across predictions, scoring ledgers, and leaderboards.

```mermaid
flowchart LR
  Web["Next.js 15 Web App<br/>(apps/web)"] -->|"REST + Socket.IO"| API["NestJS Modular API<br/>(apps/api)"]
  API --> Shared["Shared Types & Zod<br/>(packages/shared)"]
  Web --> Shared
  API --> DB["PostgreSQL 16 + Prisma<br/>(packages/database)"]
  API --> Redis["Redis 7<br/>(Cache & Presence)"]
  API --> Provider["Cricket Data Providers<br/>(Mock / Cricsheet / Swappable APIs)"]
```

| Path | Responsibility |
| --- | --- |
| `apps/web` | Next.js 15 App Router frontend (Tailwind CSS, Framer Motion, TanStack Query, Zustand, PWA) |
| `apps/api` | NestJS 10 REST + Socket.IO backend (Auth, Rooms, Matches, Predictions, Scoring, Chat, Feed, Gamification) |
| `packages/shared` | Shared TypeScript DTOs, Zod validation schemas, scoring/tie-breaker utilities, and WS event contracts |
| `packages/database` | Prisma schema, PostgreSQL partial unique constraints (`constraints.sql`), and mock IPL 2027 seed data |
| `docker/` | Local Docker Compose (Postgres + Redis) and multi-stage production Dockerfiles |
| `docs/` | Detailed setup, full implementation checklist, PRD, deployment guide, and ADRs |

---

## Quick Start

```bash
cp .env.example .env
pnpm install
pnpm infra:up                       # Start PostgreSQL 16 & Redis 7
pnpm --filter @pakkaxi/shared build
pnpm db:generate && pnpm db:push && pnpm db:seed
pnpm dev                            # API (:4000) & Web (:3000)
```

For full setup (including `constraints.sql`, test invite codes, and E2E commands), see **[docs/README.md](docs/README.md)**.

---

## Documentation

- **[Setup, Phases & Verification](docs/README.md)** — Full phase-by-phase breakdown, local setup, and test commands
- **[PRD & Architecture](docs/PRD_AND_ARCHITECTURE.md)** — Product requirements, ER design, and API contracts
- **[Deployment Guide](docs/DEPLOYMENT.md)** — Low-cost production hosting and environment checklist
- **[ADR 0001 — Modular Monolith](docs/ADR/0001-modular-monolith.md)**
- **[ADR 0002 — Auditable Points Ledger & Isolation](docs/ADR/0002-points-ledger-and-isolation.md)**
