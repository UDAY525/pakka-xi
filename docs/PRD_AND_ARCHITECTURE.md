# PakkaXI — Product Requirements Document & Technical Architecture Plan

> **Tagline:** Predict. Compete. Banter. Repeat.
> **Status:** Draft v1.0 — Awaiting Approval (No application code written yet)
> **Scope:** Free-to-play social cricket prediction & community platform (IPL-first, multi-tournament ready). Strictly **no real-money wagering, deposits, or withdrawals**.

---

## 1. Repository & Environment Inspection

Inspected `/home/antigravity`:

| Check | Result |
|---|---|
| Existing repository | None — clean empty workspace (only `.android`, `.gradle`, dotfiles) |
| Node.js | `v22.23.5` |
| pnpm | `12.21.0` |
| Docker | `29.10.0` (build `fdd4b8e`) |
| GitHub / Plugins | No connected GitHub repo or cloud plugin yet |

**Implication:** Greenfield monorepo initialization using `pnpm` workspaces + Turborepo, runnable locally via Docker Compose (PostgreSQL 16 + Redis 7 + optional MinIO for S3-compatible local storage).

---

## 2. Technical Ambiguities, Edge Cases & Risks

| # | Ambiguity / Risk | Impact | Proposed Resolution |
|---|---|---|---|
| R1 | **Free cricket APIs cannot sustain 30–60s live polling** (CricketData.org & Highlightly free tiers cap at **100 req/day**; a single 3.5h match polled every 60s = ~210 calls) | Exhausted quota mid-match, stale scores | Build strict `CricketDataProvider` abstraction with `MockCricketDataProvider` (full simulated IPL season + Cricsheet historical replay) as the default dev/demo source, `CachedProvider` wrapper, and adaptive quota-aware polling for live APIs. Keep live provider swappable via env flag when a paid plan is approved later. |
| R2 | **Terms of Service for scraping** (`iplt20.com`, `cricbuzz.com`, `espncricinfo.com`) | Legal/ToS violation, IP blocks, brittle DOM selectors | Do **not** scrape restricted sites or bypass anti-bot controls. Implement `PermittedScraperProvider` interface only as a stub/adapter for explicitly authorized or open sources. Use Cricsheet (ODC-By licensed) for open historical data. |
| R3 | **Playing XI & Impact Player timing vs. prediction deadlines** | Users pick benched players before toss | Two-stage eligibility: allow provisional player picks from squad before toss; re-validate once `PLAYING_XI_ANNOUNCED` arrives. Notify affected users immediately so they can swap before match start (`lock_at`). After lock, automatically void ineligible picks (no negative points; Pakka allowance restored). |
| R4 | **Tied top scorer / top wicket-taker & Super Overs** | Ambiguous settlement | Award full points to **all** players tied for highest runs/wickets. Match winner in a Super Over follows the official match result (`winner_team_id`). No-result / abandoned / cancelled matches void unresolved markets and refund Pakka Challenges. |
| R5 | **Official result / MVP corrections post-settlement** | Duplicate points or inconsistent leaderboards | Use an **append-only auditable `PointsLedger`** with deterministic `idempotency_key` (`settlementId:entryType:revision`). Corrections issue reversing delta ledger entries + recompute affected leaderboard snapshots in a single Prisma transaction. |
| R6 | **Hidden-before-lock leakage** | Unfair prediction copying | Enforce server-side projection stripping on REST **and** Socket.IO payloads and exclude individual picks and aggregate distributions while `now() < lock_at`. Never rely on frontend hiding. |
| R7 | **Global vs. Room prediction inflation** | Gaming global leaderboard via multiple rooms | Strict `PredictionScope` (`GLOBAL` vs `ROOM`) with unique DB constraints: one `GLOBAL` prediction per `(userId, matchId, categoryId)` and one `ROOM` prediction per `(userId, roomId, matchId, categoryId)`. Optional "Copy Global → Selected Rooms" action creates explicit room-scoped rows. |
| R8 | **Pakka Challenge concurrency / race conditions** | Using >1 challenge per week | Enforce weekly quota inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` on a `(userId, weekKey)` lock/record plus unique constraint on `(userId, seasonId, weekKey, slotNumber)`. |
| R9 | **Real-time Socket.IO scaling & auth** | Unauthorized private room eavesdropping | Verify JWT/session cookie during Socket.IO handshake, re-check `RoomMember` status & visibility on every `room:join` and message emit, and attach `@socket.io/redis-adapter` for multi-instance support. |
| R10 | **Google OAuth without real credentials in dev** | Blocks local testing | Support real Google OAuth 2.0 in production/configured environments, plus a strictly dev-only mock login strategy gated behind `NODE_ENV !== 'production' && ENABLE_DEV_AUTH=true`. |

---

## 3. Product Requirements Document (PRD)

### 3.1 Vision & Goals
PakkaXI blends **Instagram-clean social engagement**, **WhatsApp-fast group chat**, **fantasy-style IPL prediction rivalries**, **Discord-like rooms**, and **original holographic collectible achievement cards** into a free-to-play, youthful, ultra-clean cricket community app.

**Design Mandate (User Preference):**
- **Clean, dark-first UI** (with optional light mode): deep charcoal/navy canvas, generous whitespace, crisp typography, subtle borders, electric lime (`#A3E635` / `#84CC16`) primary accent, restrained team-color accents only on badges/indicators.
- **Single Parallax Section on Homepage:** Only the featured Match Spotlight Hero uses a subtle, scroll-linked Framer Motion parallax effect (`useScroll` + `useTransform` on layered geometric stadium lights/pitch lines, automatically disabled when `prefers-reduced-motion: reduce`). Every other page and section remains **super clean and flat/crisp**.
- **Holographic effects reserved strictly for Achievement Cards & Pakka Challenge lock reveal.**

### 3.2 Non-Goals (Out of Scope)
- Real-money gaming, betting, odds, wallets, deposits, withdrawals, or prizes of monetary value.
- Heavy algorithmic social feed ranking (v1 is strictly chronological).
- Microservices architecture (modular monolith + separate worker process from same codebase).
- Automated scraping of unauthorized/protected cricket websites.

### 3.3 Core Modules & Functional Requirements

| Module | Key Capabilities |
|---|---|
| **Auth & Profiles** | Google OAuth 2.0, secure HTTP-only session cookies + rotating refresh token, unique `@username` onboarding, avatar/cover upload, bio, favourite IPL team, public/private toggle, follow/unfollow, block/report, search. Profile displays stats (total, correct, accuracy, points, current/longest streak, global & authorized room ranks, showcased cards, history, activity, followers/following). |
| **Rooms & Communities** | Multiple concurrent Public & Private rooms. Invite links + short join codes, approval requests. Roles: `OWNER`, `ADMIN`, `MODERATOR`, `MEMBER`. Configurable prediction categories & versioned scoring rules (locked once competition starts). Announcements, pinned messages, match threads, room stats, rivalries, leave/mute/report/archive. |
| **Match Centre** | Dedicated page per match; views for Today, Live, Upcoming, Completed, Schedule, Standings. States: `SCHEDULED`, `TOSS_COMPLETED`, `PLAYING_XI_ANNOUNCED`, `LIVE`, `DELAYED`, `INTERRUPTED`, `COMPLETED`, `ABANDONED`, `CANCELLED`, `NO_RESULT`. Shows IST countdown, venue, squads, confirmed Playing XI + Impact Players, scorecard, community % (post-lock only), data freshness badge. |
| **Prediction Engine** | Default versioned scoring: Match Winner (`10`), Player of the Match (`20`), Highest Run Scorer (`15`), Highest Wicket-Taker (`15`), Toss Winner (`5`), Winner+MVP Combo Bonus (`5`). Server-authoritative UTC lock timestamps. Toss locks pre-toss; Winner locks pre-match; Player picks allow provisional squad selection + swap before lock. Hidden before lock; revealed with distribution & reactions after lock. |
| **Pakka Challenge** | Configurable weekly allowance (default `1/week`) applied to an eligible Match Winner prediction. Win = `2x` normal points; Loss = `-1x` normal points; Void/Cancelled/Abandoned = restored allowance. Animated Pakka badge revealed post-lock. |
| **Leaderboards** | Global, Room, Weekly, Monthly, Tournament, Friends, Favourite-Team Fan. Shows current/prev rank, movement delta, points, accuracy, correct count, streak, avatar, team, featured badge. Deterministic tie-breakers: (1) Total points DESC, (2) Accuracy DESC, (3) Correct picks DESC, (4) MVP correct DESC, (5) Earliest lock time ASC. Real-time updates post-settlement + historical snapshots. |
| **Rivalry System** | 1v1 head-to-head comparison: W-L record, points diff, accuracy diff, matches together, disagreements, streak, history, shareable inside rooms. Auto-assigned titles: *Arch Rival*, *Cricket Nemesis*, *Prediction Destroyer*, *Comeback King*, *Ultimate Jinx*. |
| **Minimal Social Feed** | Chronological Following, Community, Room, and Match feeds. Text, image/meme, cricket polls, likes/reactions, nested comments/replies, `@mentions`, `#hashtags`, share, report/delete. Strictly respects private room visibility across feed, search, and notifications. |
| **Real-time Chat** | WhatsApp-inspired Public/Private room chats & match channels via Socket.IO. Persistence in PostgreSQL, Redis pub/sub & presence. Replies, emoji reactions, image attachments (optional pluggable GIF picker when free API key provided), typing indicators, online presence, unread counts, edit/delete, mentions, pins, infinite cursor pagination, IST timestamps. |
| **Achievement Cards** | Original artwork holographic trading cards (zero copyrighted IP). Tiers: `COMMON`, `RARE`, `EPIC`, `LEGENDARY`, `MYTHIC`. CSS/Framer Motion 3D tilt, foil sheen, flip animation, shimmer, unlock modal (reduced-motion & touch aware). All 14 initial achievements seeded with event-driven rules, progress tracking, rarity filters, profile showcase, and downloadable/shareable PNG card export. |
| **Season Wrapped** | Story-style animated season summary (totals, accuracy, rank, fav team stats, best streak, top rivalry, best category, Pakka stats, cards, fun title, YoY comparison) with shareable image export. |
| **Notifications** | In-app notification centre + granular user preferences (match reminders, lock deadlines, Playing XI, ineligible player alert, settlement, rank delta, achievements, room invites/joins, mentions, replies, rivalry milestones) with de-duplication & throttling. Web Push interface stubbed as optional Phase 5 enhancement. |
| **Moderation & Ops** | Report queue, soft-delete/restore, user bans/mutes within rooms, audit log, health checks (`/health/live`, `/health/ready`), data sync status panel (no routine manual cricket data entry required). |

### 3.4 UI & Accessibility Standards
- Mobile-first breakpoints (`375px` → `768px` → `1280px+`).
- Desktop sidebar nav: Home, Matches, Rooms, Leaderboards, Feed, Cards, Notifications, Profile, Settings.
- Mobile bottom nav: Home, Matches, Rooms, Leaderboard, Profile (+ contextual header actions for Chat, Feed, Notifications).
- Skeleton loaders, empty states, error boundaries, offline banner, keyboard navigation, ARIA labels, `prefers-reduced-motion` compliance.
- All timestamps stored in **UTC** (`TIMESTAMPTZ`) and rendered in **IST (`Asia/Kolkata`)** by default (user-configurable later).

---

## 4. System Architecture

**Architecture Style:** Modular Monolith (NestJS API + NestJS Worker runtime sharing domain modules) backed by PostgreSQL, Redis, BullMQ, and S3-compatible storage (MinIO locally / Cloudflare R2 or Supabase Storage in low-cost prod).

```mermaid
flowchart TD
    subgraph Clients["Clients (Mobile-First Web / PWA)"]
        Web["Next.js App Router + Tailwind + Shadcn + Framer Motion"]
    end

    subgraph API["NestJS Modular Monolith"]
        REST["REST API (/api/v1) + Swagger"]
        WS["Socket.IO Gateway (Auth + Room Guards)"]
        Auth["AuthModule & UsersModule"]
        Rooms["RoomsModule & ModerationModule"]
        Cricket["CricketModule & MatchesModule"]
        Pred["PredictionsModule & ScoringModule"]
        Comp["LeaderboardModule, ChallengesModule & RivalriesModule"]
        Social["FeedModule, ChatModule & NotificationsModule"]
        Gamify["AchievementsModule & SeasonSummaryModule"]
        Events["Internal EventEmitter2 Bus"]
    end

    subgraph Worker["NestJS BullMQ Worker Process"]
        Ingest["DataIngestionModule (Adaptive Polling)"]
        Settle["Settlement Processor (Transactional)"]
        Snap["Leaderboard Snapshot & Rivalry Job"]
        AchJob["Achievement Evaluator & Season Wrapped"]
        NotifJob["Notification Dispatcher"]
    end

    subgraph Providers["Cricket Data Adapters"]
        Mock["MockCricketDataProvider (Default Dev/Demo)"]
        Cricsheet["CricsheetHistoricalProvider (ODC-By)"]
        ExtAPI["ExternalAPIProvider (CricketData / Highlightly / Sportmonks)"]
        CacheP["CachedCricketDataProvider (Redis Wrapper)"]
    end

    subgraph Infra["Infrastructure (Minimal Cost)"]
        PG[("PostgreSQL 16 (Prisma ORM)")]
        Redis[("Redis 7 (Cache, Pub/Sub, Presence, BullMQ)")]
        S3[("S3-Compatible Storage (MinIO / R2)")]
    end

    Web -->|"HTTPS REST"| REST
    Web -->|"WSS Socket.IO"| WS
    REST --> Auth & Rooms & Cricket & Pred & Comp & Social & Gamify
    WS --> Social & Rooms & Comp
    Auth & Rooms & Cricket & Pred & Comp & Social & Gamify --> PG
    Auth & Rooms & Cricket & Pred & Comp & Social & Gamify --> Redis
    Social --> S3
    Pred & Cricket & Comp --> Events
    Events -->|"Enqueue Jobs"| Redis
    Redis --> Worker
    Ingest --> CacheP
    CacheP --> Mock & Cricsheet & ExtAPI
    Ingest & Settle & Snap & AchJob & NotifJob --> PG
    Settle & Snap & AchJob -->|"Publish Realtime Updates"| Redis
```

### 4.1 Domain Events Flow
`PlayingXIAnnounced` · `MatchStarted` · `PredictionLocked` · `MatchCompleted` · `MatchResultCorrected` · `PredictionSettled` · `PointsAwarded` · `LeaderboardUpdated` · `AchievementUnlocked` · `RoomInviteCreated`

```mermaid
sequenceDiagram
    participant Cron as DataIngestion Worker
    participant DB as PostgreSQL
    participant Q as BullMQ / Redis
    participant Settle as Settlement Worker
    participant Ach as Achievement Worker
    participant WS as Socket.IO Gateway

    Cron->>DB: Upsert MatchResult (idempotent external mapping)
    Cron->>Q: Emit MatchCompleted(matchId, resultRevision)
    Q->>Settle: Process MatchCompleted job
    Settle->>DB: BEGIN TX -> Lock predictions -> Evaluate strategies
    Settle->>DB: Write PredictionSettlement + PointsLedger (unique idempotency_key)
    Settle->>DB: Update PakkaChallenge & COMMIT
    Settle->>Q: Emit PredictionSettled + PointsAwarded
    Q->>Ach: Evaluate achievement rules & rivalry deltas
    Q->>WS: Broadcast match:settled & leaderboard:updated
    Ach->>DB: Upsert UserAchievement & AchievementProgress
    Ach->>WS: Emit achievement:unlocked to user room
```

### 4.2 Prediction Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> OPEN: Match & Category Active
    OPEN --> SUBMITTED: User saves pick (before lockAt)
    SUBMITTED --> SUBMITTED: User edits pick (before lockAt)
    SUBMITTED --> INELIGIBLE: Playing XI excludes picked player
    INELIGIBLE --> SUBMITTED: User replaces pick (before lockAt)
    INELIGIBLE --> VOID: lockAt passed without replacement
    OPEN --> LOCKED: Authoritative UTC lockAt reached
    SUBMITTED --> LOCKED: Authoritative UTC lockAt reached
    LOCKED --> SETTLED_CORRECT: Official result matches pick
    LOCKED --> SETTLED_INCORRECT: Official result differs
    LOCKED --> VOID: Match abandoned / cancelled / no result
    SETTLED_CORRECT --> REVERSED: Official result corrected
    SETTLED_INCORRECT --> REVERSED: Official result corrected
    REVERSED --> SETTLED_CORRECT: Re-evaluated on new revision
    REVERSED --> SETTLED_INCORRECT: Re-evaluated on new revision
```

### 4.3 Low-Cost Deployment Strategy
- **Local Dev:** Docker Compose (`postgres:16-alpine`, `redis:7-alpine`, `minio/minio`, optional API/Web containers).
- **Production (Low-Cost):** Frontend on Vercel free/hobby or Cloudflare Pages; NestJS API + Worker on a single low-cost container host (e.g., Render / Fly.io / Hetzner CX22 VPS with Docker Compose); Managed free-tier Postgres (Neon / Supabase) + Upstash Redis (or self-hosted on VPS); Cloudflare R2 (10 GB free egress-free) for image uploads. **Zero paid services provisioned without explicit approval.**

---

## 5. Entity-Relationship (ER) Diagram

All timestamps are `TIMESTAMPTZ` (UTC). Core user-facing entities support `deletedAt` soft deletion. Monetary tables do **not** exist (virtual points only).

```mermaid
erDiagram
    %% Identity & Communities
    User ||--|| UserProfile : "has"
    User ||--|| UserPreference : "has"
    User ||--o{ UserFollow : "follows"
    User ||--o{ UserBlock : "blocks"
    User ||--o{ RoomMember : "joins"
    User ||--o{ Room : "owns"
    Room ||--|| RoomSettings : "configured by"
    Room ||--o{ RoomMember : "contains"
    Room ||--o{ RoomInvitation : "issues"
    Room ||--o{ RoomJoinRequest : "receives"

    %% Cricket
    Tournament ||--o{ Season : "contains"
    Season ||--o{ TeamSquad : "registers"
    Team ||--o{ TeamSquad : "fields"
    Player ||--o{ TeamSquad : "belongs to"
    Season ||--o{ Match : "schedules"
    Venue ||--o{ Match : "hosts"
    Team ||--o{ Match : "plays as home/away"
    Match ||--o{ MatchPlayingXI : "announces"
    Match ||--o| MatchScorecard : "records"
    Match ||--o{ PlayerMatchStatistics : "tracks"
    Match ||--o| MatchResult : "resolves"
    ExternalEntityMapping }o--|| Match : "maps external IDs"
    DataSyncLog }o--o| Match : "logs sync"

    %% Predictions & Competition
    Match ||--o{ Prediction : "receives"
    User ||--o{ Prediction : "submits"
    Room ||--o{ Prediction : "scopes (nullable for GLOBAL)"
    PredictionCategory ||--o{ Prediction : "classifies"
    ScoringRule ||--o{ PredictionCategory : "prices"
    Prediction ||--o{ PredictionSettlement : "evaluated by"
    Prediction ||--o| PakkaChallenge : "boosted by"
    User ||--o{ PointsLedger : "accrues"
    PredictionSettlement ||--o{ PointsLedger : "audits"
    User ||--o{ LeaderboardSnapshot : "ranked in"
    User ||--o{ Rivalry : "competes head-to-head"

    %% Social
    User ||--o{ Post : "authors"
    Room ||--o{ Post : "hosts (optional)"
    Match ||--o{ Post : "links (optional)"
    Post ||--o{ PostComment : "has"
    Post ||--o{ PostReaction : "receives"
    Post ||--o| Poll : "embeds"
    Poll ||--o{ PollOption : "offers"
    PollOption ||--o{ PollVote : "records"
    ChatChannel ||--o{ ChatMessage : "contains"
    Room ||--o{ ChatChannel : "owns"
    Match ||--o{ ChatChannel : "owns"
    ChatMessage ||--o{ MessageReaction : "receives"
    Attachment }o--o| Post : "attached to"
    Attachment }o--o| ChatMessage : "attached to"
    User ||--o{ Notification : "receives"
    User ||--o{ Report : "files"

    %% Gamification
    Achievement ||--o{ AchievementRule : "defined by"
    User ||--o{ UserAchievement : "unlocks"
    Achievement ||--o{ UserAchievement : "awarded as"
    User ||--o{ AchievementProgress : "tracks"
    Achievement ||--o{ AchievementProgress : "measured for"
    User ||--o{ SeasonSummary : "receives wrapped"
    Season ||--o{ SeasonSummary : "summarizes"

    User {
        uuid id PK
        string email UK
        string googleId UK
        string username UK
        string role
        timestamp createdAt
        timestamp deletedAt
    }
    Room {
        uuid id PK
        string slug UK
        string inviteCode UK
        string name
        string visibility "PUBLIC | PRIVATE"
        uuid ownerId FK
        boolean isArchived
    }
    RoomMember {
        uuid id PK
        uuid roomId FK
        uuid userId FK
        string role "OWNER | ADMIN | MOD | MEMBER"
        timestamp mutedUntil
        timestamp joinedAt
    }
    Match {
        uuid id PK
        uuid seasonId FK
        uuid homeTeamId FK
        uuid awayTeamId FK
        uuid venueId FK
        string status "SCHEDULED | LIVE | COMPLETED | ..."
        timestamp startTimeUtc
        timestamp tossTimeUtc
        timestamp lockAtUtc
        timestamp lastSyncedAt
        int resultRevision
    }
    Prediction {
        uuid id PK
        uuid userId FK
        uuid matchId FK
        uuid roomId FK "nullable for GLOBAL"
        string scope "GLOBAL | ROOM"
        uuid categoryId FK
        uuid selectedTeamId FK
        uuid selectedPlayerId FK
        boolean isPakkaChallenge
        string status "OPEN | LOCKED | INELIGIBLE | SETTLED | VOID"
        timestamp submittedAt
        timestamp lockedAt
    }
    PredictionSettlement {
        uuid id PK
        uuid predictionId FK
        int revision
        string outcome "CORRECT | INCORRECT | VOID"
        int basePoints
        int multiplier
        int awardedPoints
        timestamp settledAt
    }
    PointsLedger {
        uuid id PK
        uuid userId FK
        uuid roomId FK "nullable for GLOBAL"
        uuid matchId FK
        uuid settlementId FK
        string idempotencyKey UK
        string entryType "AWARD | BONUS | PAKKA_PENALTY | REVERSAL"
        int deltaPoints
        timestamp createdAt
    }
    PakkaChallenge {
        uuid id PK
        uuid userId FK
        uuid seasonId FK
        string weekKey "ISO week e.g. 2027-W14"
        uuid predictionId FK
        string status "USED | WON | LOST | REFUNDED"
    }
    Achievement {
        uuid id PK
        string code UK
        string name
        string rarity "COMMON | RARE | EPIC | LEGENDARY | MYTHIC"
        string artworkKey
        jsonb unlockCriteria
    }
```

**Critical Database-Level Constraints & Indexes:**
- `RoomMember`: `UNIQUE(roomId, userId)`
- `Prediction`: Partial unique indexes:
  - `UNIQUE(userId, matchId, categoryId) WHERE scope = 'GLOBAL' AND deletedAt IS NULL`
  - `UNIQUE(userId, roomId, matchId, categoryId) WHERE scope = 'ROOM' AND deletedAt IS NULL`
- `PredictionSettlement`: `UNIQUE(predictionId, revision)`
- `PointsLedger`: `UNIQUE(idempotencyKey)` (prevents duplicate awards under retries/concurrency)
- `PakkaChallenge`: `UNIQUE(userId, seasonId, weekKey, slotNumber)`
- `LeaderboardSnapshot`: `UNIQUE(scope, scopeId, periodType, periodKey, userId)` + index on `(scope, scopeId, periodType, periodKey, rank)`
- `ExternalEntityMapping`: `UNIQUE(provider, entityType, externalId)`
- `ChatMessage`: composite cursor index on `(channelId, createdAt DESC, id DESC)`
- `Post`: index on `(visibility, createdAt DESC)` and `(roomId, createdAt DESC)`
- `UserAchievement`: `UNIQUE(userId, achievementId, seasonId)`

---

## 6. Proposed Monorepo Folder Structure

```text
pakkaxi/
├── apps/
│   ├── web/                          # Next.js 15 App Router (TypeScript)
│   │   ├── public/                   # Original SVG crests, card frames, manifest.json
│   │   └── src/
│   │       ├── app/
│   │       │   ├── (auth)/           # /login, /onboarding
│   │       │   ├── (main)/           # Authenticated/public shell
│   │       │   │   ├── page.tsx      # Home dashboard (ONLY parallax hero section)
│   │       │   │   ├── matches/      # Match centre + /matches/[id]
│   │       │   │   ├── rooms/        # Discover + /rooms/[slug] (chat, picks, board)
│   │       │   │   ├── leaderboards/ # Global, room, weekly, friends, fan boards
│   │       │   │   ├── feed/         # Minimal chronological social feed
│   │       │   │   ├── cards/        # Holographic Achievement Collection
│   │       │   │   ├── rivalries/     # H2H rivalry comparison
│   │       │   │   ├── wrapped/      # Season Wrapped story mode
│   │       │   │   ├── notifications/
│   │       │   │   ├── profile/[username]/
│   │       │   │   └── settings/
│   │       │   └── layout.tsx
│   │       ├── components/
│   │       │   ├── ui/               # Shadcn UI primitives
│   │       │   ├── layout/           # Clean desktop sidebar + mobile bottom nav
│   │       │   ├── home/             # FeaturedMatchParallax.tsx (single parallax section)
│   │       │   ├── matches/          # MatchCard, Scorecard, PlayingXI, Countdown
│   │       │   ├── predictions/      # PredictionForm, RevealBar, PakkaBadge
│   │       │   ├── chat/             # ChatPane, MessageBubble, Reactions, Composer
│   │       │   ├── cards/            # HoloCard.tsx (3D tilt + foil), CardUnlockModal
│   │       │   └── common/           # Skeletons, EmptyState, OfflineBanner
│   │       ├── hooks/                # TanStack Query + Socket.IO hooks
│   │       ├── lib/                  # API client, IST date utils, auth helpers
│   │       └── stores/               # Lightweight Zustand (UI/socket/theme)
│   │
│   └── api/                          # NestJS Modular Monolith
│       └── src/
│           ├── main.ts               # REST API + Swagger + Socket.IO bootstrap
│           ├── worker.ts             # BullMQ background worker entrypoint
│           ├── app.module.ts
│           ├── common/               # Guards, interceptors, filters, logger, IST/UTC utils
│           └── modules/
│               ├── auth/
│               ├── users/
│               ├── rooms/
│               ├── cricket/
│               ├── data-ingestion/   # Provider interface + Mock/Cricsheet/API/Cache adapters
│               ├── matches/
│               ├── predictions/      # Strategies + lock checks + hidden projection
│               ├── scoring/          # Auditable PointsLedger + reversal logic
│               ├── leaderboard/
│               ├── challenges/       # Pakka Challenge rules & weekly allowance
│               ├── rivalries/
│               ├── feed/
│               ├── chat/             # Socket.IO gateway + Redis adapter
│               ├── achievements/     # Event-driven rule engine + 14 seeded cards
│               ├── notifications/
│               ├── moderation/
│               ├── season-summary/
│               └── health/
│
├── packages/
│   ├── shared/                       # Shared TS types, Zod schemas, enums, constants, tie-breakers
│   │   └── src/
│   │       ├── schemas/
│   │       ├── types/
│   │       └── constants/            # Default scoring, IPL team metadata, IST helpers
│   ├── database/                     # Prisma schema, migrations, seed (full IPL mock season)
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   └── src/index.ts
│   └── config/                       # Shared ESLint, Prettier, tsconfig presets
│
├── docker/
│   ├── docker-compose.yml            # PostgreSQL, Redis, MinIO (+ optional api/web)
│   ├── Dockerfile.api
│   └── Dockerfile.web
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   └── ADR/                          # Architecture Decision Records
├── .github/workflows/ci.yml          # Lint, typecheck, unit/integration tests, build
├── .env.example
├── pnpm-workspace.yaml
├── turbo.json
└── README.md
```

---

## 7. REST API Contracts & WebSocket Events

**Base URL:** `/api/v1` · **OpenAPI Docs:** `/api/docs` · **Pagination:** Cursor-based (`cursor`, `limit`) · **Timestamps:** ISO 8601 UTC.

### 7.1 REST Endpoints (Core Surface)

| Domain | Method & Path | Auth / Guard | Notes |
|---|---|---|---|
| **Auth** | `GET /auth/google` · `GET /auth/google/callback` | Public | Google OAuth 2.0 flow → sets HTTP-only cookies |
| | `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me` | Session | Rotating refresh token |
| | `POST /auth/dev-login` | Dev-only flag | Disabled in production (`404` when off) |
| **Users** | `GET /users/search?q=` | Public/Auth | Respects private profiles & blocks |
| | `GET /users/:username` · `PATCH /users/me` | Public / Owner | Stats, streaks, fav team, showcased cards |
| | `POST /users/:id/follow` · `DELETE /users/:id/follow` | Auth | Follow/unfollow |
| | `POST /users/:id/block` · `DELETE /users/:id/block` | Auth | Bi-directional filtering |
| **Rooms** | `GET /rooms` (discover public) · `POST /rooms` | Public / Auth | Create public/private room |
| | `GET /rooms/:slug` · `PATCH /rooms/:slug` · `DELETE /rooms/:slug` | Member / Admin+ | Archive = soft-close |
| | `POST /rooms/join/:code` · `POST /rooms/:slug/requests` | Auth | Code join or approval request |
| | `PATCH /rooms/:slug/members/:userId` | Owner / Admin | Role change, kick, mute |
| | `GET/POST /rooms/:slug/announcements` | Member / Mod+ | Pinned announcements |
| | `GET/PUT /rooms/:slug/rules` | Member / Owner | Locked once competition starts |
| **Cricket / Matches** | `GET /seasons` · `GET /seasons/:id/standings` | Public | Standings derived from completed matches |
| | `GET /teams` · `GET /teams/:id/squad` | Public | Cached centrally in Redis |
| | `GET /matches?status=&date=&seasonId=` | Public | Match centre list |
| | `GET /matches/:id` · `GET /matches/:id/scorecard` · `GET /matches/:id/playing-xi` | Public | Includes `lastSyncedAt` freshness metadata |
| | `POST /internal/sync/:matchId` | Admin/Ops | Manual emergency re-sync trigger |
| **Predictions** | `GET /matches/:id/predictions/me?scope=&roomId=` | Auth | Own picks |
| | `PUT /matches/:id/predictions` | Auth + LockGuard | Idempotent upsert; rejects if `now() >= lockAt` (`409 LOCKED`) |
| | `POST /matches/:id/predictions/copy-global` | Auth + RoomMember | Copies GLOBAL picks → selected `roomIds[]` |
| | `GET /matches/:id/predictions/reveal?scope=&roomId=` | Auth | Returns `403/locked` summary before `lockAt`; full picks & distributions after |
| **Pakka Challenge** | `GET /challenges/me/status` | Auth | Current week allowance & history |
| | `POST /predictions/:id/pakka` · `DELETE /predictions/:id/pakka` | Auth + TxLock | Atomic weekly quota enforcement before lock |
| **Leaderboards** | `GET /leaderboards?scope=&scopeId=&period=&cursor=` | Public / RoomMember | Global, Room, Weekly, Monthly, Tournament, Friends, Fan |
| | `GET /leaderboards/snapshots/:periodKey` | Public / RoomMember | Historical snapshots |
| **Rivalries** | `GET /rivalries/compare?opponentId=&roomId=` | Auth | H2H stats + assigned rivalry title |
| | `POST /rivalries/:opponentId/share` | Auth + RoomMember | Posts rivalry card into room feed/chat |
| **Feed** | `GET /feed?tab=following|community|room|match&cursor=` | Auth / RoomMember | Chronological, visibility-enforced |
| | `POST /posts` · `DELETE /posts/:id` | Auth / Author/Mod | Text, image, poll, match/room linked |
| | `POST /posts/:id/reactions` · `GET/POST /posts/:id/comments` | Auth | Reactions & threaded replies |
| | `POST /polls/:id/vote` | Auth | One vote per user (`UNIQUE`) |
| **Chat** | `GET /channels/:channelId/messages?cursor=` | Auth + ChannelGuard | Infinite cursor pagination |
| | `POST /uploads/presign` | Auth | S3 presigned URL with MIME/size limits |
| **Gamification** | `GET /achievements` · `GET /achievements/me` | Public / Auth | All cards + progress + earned |
| | `PATCH /achievements/me/showcase` | Auth | Select cards shown on profile |
| | `GET /seasons/:id/wrapped/me` | Auth | Personalized Season Wrapped payload |
| **Notifications & Mod** | `GET /notifications` · `PATCH /notifications/read` | Auth | Cursor list + mark read |
| | `GET/PATCH /notifications/preferences` | Auth | Granular opt-in/out |
| | `POST /reports` · `GET /moderation/reports` · `PATCH /moderation/reports/:id` | Auth / Mod+ | Safety & audit logged |
| **Health** | `GET /health/live` · `GET /health/ready` | Public | Postgres, Redis & Queue health |

### 7.2 WebSocket Events (Socket.IO)

**Handshake:** JWT / session cookie verified in `io.use()` middleware. Every channel subscription validates `RoomMember` / visibility in DB/Redis before joining the Socket.IO room.

| Direction | Event | Payload | Purpose |
|---|---|---|---|
| Client → Server | `channel:join` / `channel:leave` | `{ channelId }` | Authorized subscribe/unsubscribe |
| Client → Server | `chat:send` | `{ channelId, clientMsgId, body, replyToId?, attachmentIds?, mentions? }` | Persist message + emit ack (idempotent via `clientMsgId`) |
| Client → Server | `chat:edit` / `chat:delete` | `{ messageId, body? }` | Author/Mod enforced |
| Client → Server | `chat:react` | `{ messageId, emoji }` | Toggle emoji reaction |
| Client → Server | `chat:typing` | `{ channelId, isTyping }` | Throttled ephemeral broadcast |
| Server → Client | `chat:message` / `chat:updated` / `chat:reaction` | Normalized message DTO | Real-time room/match chat |
| Server → Client | `presence:update` | `{ channelId, onlineCount, userIds[] }` | Redis-backed online presence |
| Server → Client | `match:live` | `{ matchId, status, scorecardSummary, playingXI?, lastSyncedAt }` | Live score & state transitions |
| Server → Client | `match:locked` | `{ matchId, category, revealSummary }` | Instant reveal after backend lock |
| Server → Client | `leaderboard:updated` | `{ scope, scopeId, periodKey, updatedAt }` | Triggers efficient query invalidation |
| Server → Client | `notification:new` | Notification DTO | In-app toast + unread badge |
| Server → Client | `achievement:unlocked` | `{ achievement, unlockedAt }` | Triggers animated Holo card unlock modal |

---

## 8. Cricket Data Sources Evaluation

Evaluated against **cost, legal terms, IPL coverage, Playing XI / Impact Player support, and reliability**:

| Source | Type | Free Tier | Paid Pricing | IPL Live / XI / Impact Player | Terms / Legal Notes | Verdict |
|---|---|---|---|---|---|---|
| **MockCricketDataProvider** (internal) | Simulated JSON | Unlimited (\$0) | \$0 | Full (all states, toss, XI, Impact Player, ties, Super Overs, corrections) | 100% original synthetic/seeded fixtures | **Primary Dev, Test & Demo Provider** |
| **Cricsheet.org** | Open downloadable archive | Unlimited (\$0) | \$0 | Historical ball-by-ball, People/Venue registers (**no live feed**) | **Open Data Commons Attribution (ODC-By)** — permitted with attribution | **Best Open Source for historical seeding & replay simulation** |
| **CricketData.org** (formerly CricAPI) | Official REST API | **100 hits/day** | \$29.99/mo (100k hits/day) · \$64.99/mo (unlimited) | Live scores, scorecards, squads, fixtures (XI availability varies by tier) | Standard API ToS; prohibits scraping/multi-IP key abuse | **Viable Adapter** (free tier for fixture tests only; paid needed for live match polling) |
| **Highlightly Cricket API** | REST API (Direct / RapidAPI) | **100 req/day** (no card) | From \$5.99/mo (annual discount) | Live scores, scorecards, players, 900+ leagues; exposes `x-ratelimit-requests-remaining` | Standard API ToS | **Best low-cost paid upgrade option** when live API is approved |
| **Sportmonks Cricket API** | REST API | 14-day trial | From €29/mo (2,000 req/hr) | Confirmed both XIs, venues, ball-by-ball, IPL 2026 | Commercial license | **Strongest accuracy/XI coverage** if budget permits |
| **EntitySport** | REST API | Free trial | Starter/Pro/Elite + \$10/100k add-ons | Full IPL, fantasy points, ball-by-ball | Commercial license | Viable alternative at scale |
| **Roanuz Cricket API** | REST / GraphQL | Sandbox/virtual only | Commercial tiered (no free prod tier) | Full IPL + fantasy credits | Commercial license | Too expensive for initial MVP |
| **Direct scraping** (`iplt20.com`, `cricbuzz.com`, `espncricinfo.com`) | HTML/Playwright | N/A | N/A | High if unblocked | **Proprietary rights / restrictive ToS / anti-bot gates** — prohibited | **Do NOT use** |

### 8.1 Recommended Strategy
1. **Default out-of-the-box:** `MockCricketDataProvider` + optional `CricsheetHistoricalProvider` replay so PakkaXI runs a complete, realistic IPL season with **\$0 cost** and zero external blockers.
2. **Adapter interface:** `CricketDataProvider` (`getSeasons`, `getTeams`, `getSquads`, `getFixtures`, `getMatchDetails`, `getPlayingXI`, `getLiveScore`, `getScorecard`, `getMatchResult`, `getPlayerOfTheMatch`) wrapped by `CachedCricketDataProvider` (Redis central cache, exponential backoff, jitter, circuit breaker, failover, `DataSyncLog`).
3. **Adaptive Polling (BullMQ repeatable jobs):**
   - Future fixtures (>24h): `6–12h`
   - Upcoming matches (<24h): `15–30m`
   - Toss window (-45m to start): `1–2m`
   - Live matches: `30–60s` (auto-throttled if remaining quota drops below threshold)
   - Completed / pending official POTM: `5m` → `30m` until official confirmation
4. **Never fabricate production data:** If live data or Playing XI isn't available from an external provider, display a clear **Pending** state with last-sync timestamp.

---

## 9. Phased Implementation Checklist & Dependencies

### Phase 1 — Foundation
- [ ] Monorepo setup (`pnpm` workspaces, Turborepo, ESLint, Prettier, tsconfig)
- [ ] `docker/docker-compose.yml` (Postgres 16, Redis 7, MinIO) + `.env.example`
- [ ] `packages/shared` (Zod schemas, types, constants, default scoring, IST utils)
- [ ] `packages/database` (full Prisma schema, initial migration, constraints + IPL mock seed)
- [ ] `apps/api`: `AuthModule` (Google OAuth + dev login flag), `UsersModule` (profiles, follow, block, search), `RoomsModule` (public/private, invite codes, join requests, roles), `CricketModule` + `DataIngestionModule` (`CricketDataProvider` + `MockProvider` + `CachedProvider`), `HealthModule`
- [ ] `apps/web`: Clean dark-first theme (+ light toggle), responsive shell (desktop sidebar + mobile bottom nav), Home dashboard skeleton with **single parallax hero section**, Auth/Onboarding, Profile, Rooms discovery/detail
- [ ] Unit tests for auth guards, room RBAC, and provider adapter
- **Exit Criteria:** Users can sign in, edit profile, create/join public & private rooms, browse seeded IPL fixtures, and switch dark/light mode.

### Phase 2 — Prediction Platform *(depends on Phase 1)*
- [ ] `DataIngestionModule` BullMQ adaptive polling + Playing XI sync + idempotent `ExternalEntityMapping` + `DataSyncLog`
- [ ] `MatchesModule` API + Match Centre pages (Today/Live/Upcoming/Completed, Standings, Match Detail, Scorecard, Playing XI, Pending states)
- [ ] `PredictionsModule` (Global vs Room scope, Strategy evaluators, authoritative UTC lock guard, provisional→ineligible handling, copy-global-to-rooms, hidden-before-lock server enforcement)
- [ ] `ScoringModule` (transactional, idempotent, reversible `PointsLedger`) + Settlement BullMQ worker
- [ ] `LeaderboardModule` (Global, Room, Weekly, Monthly, Tournament, Friends, Fan + deterministic tie-breakers + historical snapshots)
- [ ] Tests: concurrent submission race, lock enforcement, duplicate settlement prevention, score corrections, abandoned/no-result/tied/Super Over outcomes
- **Exit Criteria:** Complete simulated IPL match moves from Scheduled → Toss → Playing XI → Live → Completed → Settled with accurate, non-duplicated Global & Room leaderboards.

### Phase 3 — Social Platform *(depends on Phase 2)*
- [ ] `ChatModule`: Socket.IO gateway + Redis adapter + auth/room guards + Postgres persistence + replies, reactions, edits, deletes, typing, presence, pins, unread counts, cursor scroll, S3 presigned image upload
- [ ] `FeedModule`: Chronological Following/Community/Room/Match feed, text/image/poll posts, reactions, comments, mentions, hashtags
- [ ] `NotificationsModule`: In-app centre + granular preferences + domain-event triggers (including ineligible player & lock reminders)
- [ ] `ModerationModule`: Reporting, room mute/ban, audit logs
- [ ] WebSocket authorization & visibility leakage tests
- **Exit Criteria:** Real-time room chat, match threads, social feed, notifications, and moderation work end-to-end with strict private-room isolation.

### Phase 4 — Gamification *(depends on Phase 2 & 3)*
- [ ] `ChallengesModule`: Pakka Challenge (atomic weekly quota, 2x/-1x/refund, animated lock badge)
- [ ] `RivalriesModule`: H2H comparison, rivalry titles, room sharing
- [ ] `AchievementsModule`: Event-driven rule engine + all 14 seeded achievements + progress tracking + showcase selection
- [ ] Original SVG/CSS holographic collectible card component (`HoloCard` with 3D tilt, foil sheen, flip, shimmer, touch + reduced-motion support, shareable PNG export) + unlock animation modal
- [ ] `SeasonSummaryModule` + Season Wrapped animated story experience
- [ ] Tests: Pakka quota concurrency, refund on abandoned match, achievement unlock idempotency
- **Exit Criteria:** Users can trigger Pakka Challenges, compare rivalries, collect/inspect/share holographic cards, and view Season Wrapped.

### Phase 5 — Production Readiness *(depends on Phases 1–4)*
- [ ] Security audit (RBAC, CSRF/XSS, rate limiting, upload validation, secret hygiene)
- [ ] Performance tuning (indexes, Redis hit ratios, bundle splitting, lazy-loading animations, image optimization)
- [ ] End-to-end Playwright suite covering core user journeys
- [ ] GitHub Actions CI/CD workflow (`.github/workflows/ci.yml`)
- [ ] PWA manifest + service worker offline banner (optional push hook)
- [ ] Deployment guide (low-cost stack), complete `README.md`, and ADR docs
- **Exit Criteria:** Clean green CI, reproducible Docker Compose boot, full test coverage on critical paths, documented low-cost deploy.

---

## 10. Open Questions Before Phase 1 Begins

Please confirm your preferences on these few points so Phase 1 starts cleanly:
1. **Cricket data mode for initial build:** Start with `MockCricketDataProvider` (full simulated IPL season) + `CricsheetHistoricalProvider` (ODC-By historical replay) at \$0 cost, with `CricketData.org` / `Highlightly` adapters ready to plug in when you provide an API key?
2. **Homepage parallax section:** Place the single subtle parallax effect on the **Featured Match Spotlight hero** (layered stadium glow + pitch line depth via Framer Motion, disabled on reduced-motion) while keeping the rest of the app ultra-clean and crisp?
3. **Auth in local dev:** Include a strictly dev-only mock Google sign-in button alongside real Google OAuth 2.0 so you can test multi-user rooms, chat, and rivalries locally without configuring Google Cloud OAuth first?
4. **GIF provider in chat:** Leave GIF search as a pluggable optional adapter (activated only if a free Tenor/Giphy key is supplied) so Phase 3 stays zero-dependency?
5. **Phase 1 approval:** Once confirmed, proceed directly with implementing **Phase 1 (Foundation)**?
