# PakkaXI

> **Predict. Compete. Banter. Repeat.**
> Free-to-play social cricket prediction and community platform (IPL-first). **Zero real-money betting, gambling, deposits, or withdrawals.**

## Implementation Status

- [x] **Phase 1 — Foundation** (Current)
  - `pnpm` + Turborepo monorepo (`apps/web`, `apps/api`, `packages/shared`, `packages/database`)
  - Normalized Prisma PostgreSQL schema covering all 5 phases + partial unique SQL constraints (`packages/database/prisma/constraints.sql`)
  - Idempotent mock IPL 2027 seed script (10 teams, 120 squad players, 10 venues, 12 matches, 5 users, 4 public/private rooms, 14 achievements)
  - NestJS modular monolith API with Swagger (`/api/docs`), Helmet, CORS, rate limiting, cookie-based JWT auth + rotating refresh tokens, Google OAuth 2.0 strategy, and strictly dev-only mock login switcher (`ENABLE_DEV_AUTH=true` & `NODE_ENV !== 'production'`)
  - UsersModule (search, profiles, privacy, follow/unfollow, block/unblock)
  - RoomsModule (public discovery, private rooms, invite codes, RBAC, leave/update)
  - DataIngestionModule (`CricketDataProvider` interface, `MockCricketDataProvider`, `CricsheetHistoricalProvider` ODC-By adapter, Redis-cached wrapper)
  - CricketModule (seasons, teams, squads, derived standings, matches, leaderboard preview, achievements)
  - HealthModule (`/api/v1/health/live`, `/api/v1/health/ready`)
  - Clean, dark-first (+ light mode) Next.js 15 App Router UI with desktop sidebar, mobile bottom nav, and **one** subtle scroll-linked parallax hero section on the homepage (`FeaturedMatchParallax`)
  - Unit tests for dev-auth guard, private room RBAC, and provider caching
- [x] **Phase 2 — Prediction Platform** (Current)
  - Shared prediction/leaderboard Zod schemas, DTOs, adaptive polling intervals, and deterministic tie-breaker comparator (`packages/shared/src/predictions.ts`)
  - Enriched idempotent seed (`packages/database/prisma/seed-phase2.ts`): confirmed Playing XIs + Impact Players, full innings scorecards, player match stats, settled Global & Room predictions, `PointsLedger` entries, and weekly leaderboard snapshots
  - `ScoringModule`: Strategy evaluators (Match Winner, Toss, POTM, tied top scorer/wicket-taker, Super Over, abandoned/no-result voiding, ineligible voiding) + transactional, idempotent, reversible `PointsLedger` settlement + Winner+MVP combo bonus (`+5`) + strict Global vs Room score isolation
  - `PredictionsModule`: Authoritative backend UTC lock enforcement (`409 LOCKED`), room-scoped picks, `Copy Global → Rooms`, ineligible-player detection + notifications after Playing XI announcement, and strict hidden-before-lock reveal enforcement
  - `MatchesModule`: Match full detail, adaptive polling metadata, `DataSyncLog` sync endpoint, and strictly dev-only Match Lifecycle Simulator (`TOSS`, `PLAYING_XI`, `START_LIVE`, `COMPLETE_AND_SETTLE`, `CORRECT_RESULT`, `ABANDON`)
  - `LeaderboardModule`: Global, Room (isolated & private-room guarded), Friends, and Team Fan leaderboards across All Time / Weekly / Monthly / Season with rank movement deltas and deterministic tie-breakers
  - Upgraded Next.js UI: dedicated `/matches/[id]` page (Predict, Reveals, Playing XI & Squads, Scorecard, Copy Global → Rooms, dev simulator), multi-scope `/leaderboards`, and isolated room leaderboard inside `/rooms/[slug]`
  - 5 Jest test suites (14 tests) covering strategies, UTC lock enforcement, hidden-before-lock reveal, tie-breakers, private room RBAC, dev-auth guard, and provider caching
- [x] **Phase 3 — Social Platform** (Current)
  - Shared social/chat/notification/moderation Zod schemas, DTOs, WS event constants, and `#hashtag`/`@mention` parsers (`packages/shared/src/social.ts`)
  - Enriched idempotent seed (`packages/database/prisma/seed-phase3.ts`): public & private room posts, cricket poll with votes, threaded comments, emoji reactions, room & live match chat messages, and notifications
  - `FeedModule`: Chronological Community/Following/Room/Match feeds, strict private-room visibility isolation, bi-directional block filtering, polls (unique vote/user), nested replies, reactions, `@mentions` notifications
  - `ChatModule`: REST + Socket.IO gateway (`chat.gateway.ts`) with cookie/JWT handshake auth, per-event room RBAC, Redis-backed online presence, typing indicators, `clientMsgId` idempotency, mute/ban enforcement, pins, replies, edits/deletes, and emoji reactions
  - `NotificationsModule`: Cursor inbox, unread count, mark read, granular preferences (suppressing opted-out alerts), and `PredictionSettled` event listener
  - `ModerationModule`: Content reporting, global moderator review queue, room member mute/ban actions, and `AuditLog` persistence
  - Upgraded Next.js UI: `/feed`, `/notifications` (with live unread badge in `AppShell`), reusable `ChatPane` & `FeedSection` embedded in `/rooms/[slug]` (`Chat | Leaderboard | Feed`) and `/matches/[id]` (`Live Thread`)
  - 8 Jest test suites (22 tests) passing
- [x] **Phase 4 — Gamification** (Current)
  - Shared gamification Zod schemas, DTOs, and deterministic rivalry title logic (`packages/shared/src/gamification.ts`)
  - `ChallengesModule`: Weekly Pakka Challenge (atomic DB-constrained quota `409`, `MATCH_WINNER` only, lock enforcement, concurrent `P2002` handling, refunded-slot recycling) + auto-resolution inside `ScoringService` (`WON` `2×`, `LOST` `-1×`, `REFUNDED` on void/abandoned)
  - `RivalriesModule`: 1v1 head-to-head stats, disagreements, streaks, rivalry titles (*Arch Rival*, *Cricket Nemesis*, *Prediction Destroyer*, *Comeback King*, *Ultimate Jinx*, *Fresh Matchup*), canonical persistence, and sharing to rooms/feed
  - `AchievementsModule`: Event-driven idempotent rule engine for all 14 achievement cards, progress tracking, unlock notifications, and profile showcase (up to 4 unlocked cards)
  - `SeasonSummaryModule`: Personalized Season Wrapped recap (`/seasons/active/wrapped/me`) with fun titles, category/team/Pakka/rivalry stats, and earned cards
  - Upgraded Next.js UI: original interactive 3D foil `HoloCard` component (pointer tilt, sheen, flip, reduced-motion aware, client-side PNG export), upgraded `/cards`, dedicated `/rivalries`, story-style `/wrapped` (with PNG export), and Pakka toggle/badge in `/matches/[id]`
  - 12 Jest test suites (33 tests) passing + full live E2E verification
- [x] **Phase 5 — Production Readiness** (Current)
  - Fail-fast production environment validation (`apps/api/src/common/env.validation.ts`): rejects missing/short/`change-me` JWT secrets and `ENABLE_DEV_AUTH=true` in production; shared secret and comma-separated CORS helpers across HTTP & Socket.IO
  - Graceful shutdown hooks (`enableShutdownHooks()`), Express `trust proxy` in production, configurable Swagger (`ENABLE_SWAGGER`), and tightened rate limit on `POST /matches/:id/sync`
  - Profile showcase display: `UsersService` returns `showcasedCardIds` & `isShowcased` flags, highlighted on `/profile/[username]`
  - Progressive Web App support: `apps/web/public/manifest.json`, viewport/theme metadata, and `<OfflineBanner />`
  - Multi-stage non-root Dockerfiles (`docker/Dockerfile.api`, `docker/Dockerfile.web`) and `.dockerignore`
  - GitHub Actions CI pipeline (`.github/workflows/ci.yml`) and repeatable E2E smoke test suite (`pnpm test:e2e` / `scripts/e2e-smoke.mjs`)
  - Deployment guide (`docs/DEPLOYMENT.md`) and ADRs (`docs/ADR/0001-modular-monolith.md`, `docs/ADR/0002-points-ledger-and-isolation.md`)

## Local Setup

```bash
cp .env.example .env
pnpm install
pnpm infra:up                       # Starts PostgreSQL 16 & Redis 7
pnpm --filter @pakkaxi/shared build
pnpm db:generate
pnpm db:push
psql "$DATABASE_URL" -f packages/database/prisma/constraints.sql
pnpm db:seed
pnpm dev                            # Starts API (:4000) & Web (:3000)
```

## Verification Commands

```bash
pnpm -r typecheck                   # TypeScript checks across all packages
pnpm --filter @pakkaxi/api test     # Jest unit tests (13 suites)
pnpm build                          # Build shared, database, API, and Web
pnpm test:e2e                       # End-to-end smoke checks against running API & Web
```

## Documentation

- [Overview (Root README)](../README.md)
- [PRD & Architecture](./PRD_AND_ARCHITECTURE.md)
- [Low-Cost Deployment Guide](./DEPLOYMENT.md)
- [ADR 0001 — Modular Monolith](./ADR/0001-modular-monolith.md)
- [ADR 0002 — Auditable Points Ledger & Isolation](./ADR/0002-points-ledger-and-isolation.md)

> **Note:** Seeded IPL 2027 matches and scores are **simulated mock data** (`dataSource: "MOCK"`) for development and demonstration. No external cricket website is scraped.

## Dev-Only Test Invite Codes
- Private room `Hostel Block B XI`: `HOSTEL27`
- Private room `Office Banter League`: `OFFICE27`
