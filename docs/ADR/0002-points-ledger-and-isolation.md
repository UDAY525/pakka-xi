# ADR 0002 — Auditable Points Ledger & Global vs. Room Score Isolation

- **Status:** Accepted
- **Date:** 2026-12-26

## Context
Cricket match results can be delayed, abandoned, tied, or officially corrected after initial publication. At the same time, users participate in multiple private/public rooms and may make different picks in different rooms for the same match.

## Decision
1. **Immutable Ledger:** Every point award, bonus, Pakka penalty, and reversal is recorded in `PointsLedger` with a deterministic `idempotencyKey`. Corrections write `REVERSAL` entries and supersede settlements with an incremented `revision` rather than mutating historical rows.
2. **Strict Scope Isolation:** Each prediction is explicitly scoped to either `GLOBAL` or `ROOM` (`roomId`). Only `GLOBAL` predictions feed global leaderboards, streaks, rivalries, achievements, and Season Wrapped stats. Room predictions only affect their own room's leaderboard.
3. **Database-Level Guards:** Partial unique SQL indexes (`packages/database/prisma/constraints.sql`) enforce one prediction per `(userId, matchId, categoryId)` for `GLOBAL` scope and per `(userId, matchId, categoryId, roomId)` for `ROOM` scope.

## Consequences
- **Pros:**
  - Zero duplicate payouts even under concurrent retries or official score corrections.
  - Room banter picks can never inflate global rankings or achievement unlocks.
  - Full audit trail explains every user's exact point total.
- **Cons:**
  - Settlement and reversal queries are slightly more involved than updating a single mutable integer counter.
