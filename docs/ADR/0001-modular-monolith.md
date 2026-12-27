# ADR 0001 — Modular Monolith Over Microservices

- **Status:** Accepted
- **Date:** 2026-12-26

## Context
PakkaXI spans authentication, rooms, cricket data ingestion, predictions, scoring, leaderboards, real-time chat, feed, notifications, moderation, Pakka Challenge, rivalries, achievements, and Season Wrapped. Early-stage social products need low operational cost, fast iteration, and transactional consistency across predictions, points ledgers, and achievements.

## Decision
Build PakkaXI as a **NestJS modular monolith** inside a `pnpm` monorepo (`apps/api`, `apps/web`, `packages/shared`, `packages/database`) with clearly separated domain modules and internal domain events (`@nestjs/event-emitter`).

## Consequences
- **Pros:**
  - Single deployable API keeps hosting costs minimal (\$0–\$10/mo).
  - Prediction settlement, Pakka Challenge resolution, and `PointsLedger` updates execute inside a single PostgreSQL ACID transaction.
  - Shared Zod schemas and TypeScript types (`@pakkaxi/shared`) eliminate API contract drift between Next.js and NestJS.
- **Cons:**
  - Heavy future background jobs (e.g., high-frequency live ingestion or image processing) will share CPU/memory with REST & WebSocket traffic until split into a dedicated worker container using the same codebase.
