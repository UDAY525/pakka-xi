-- Partial unique indexes enforcing strict Global vs Room prediction isolation
-- Run after prisma db push / migrate to guarantee DB-level uniqueness.

CREATE UNIQUE INDEX IF NOT EXISTS "prediction_unique_global_active"
  ON "Prediction" ("userId", "matchId", "categoryId")
  WHERE "scope" = 'GLOBAL' AND "deletedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "prediction_unique_room_active"
  ON "Prediction" ("userId", "roomId", "matchId", "categoryId")
  WHERE "scope" = 'ROOM' AND "deletedAt" IS NULL;
