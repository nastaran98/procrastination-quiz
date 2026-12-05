CREATE TABLE "CastlePlayer" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "completedLevel" INTEGER NOT NULL DEFAULT 0,
  "currentLevel" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastPlayedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CastlePlayer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CastlePlayer_levels_check" CHECK ("completedLevel" BETWEEN 0 AND 10 AND "currentLevel" BETWEEN 1 AND 10)
);
CREATE UNIQUE INDEX "CastlePlayer_email_key" ON "CastlePlayer"("email");
CREATE TABLE "CastleSession" (
  "tokenHash" TEXT NOT NULL,
  "playerId" UUID NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CastleSession_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "CastleSession_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "CastlePlayer"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CastleSession_playerId_idx" ON "CastleSession"("playerId");
CREATE INDEX "CastleSession_expiresAt_idx" ON "CastleSession"("expiresAt");
CREATE TABLE "CastleVisit" (
  "id" UUID NOT NULL,
  "browserId" UUID NOT NULL,
  "playerId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  CONSTRAINT "CastleVisit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CastleVisit_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "CastlePlayer"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "CastleVisit_browserId_idx" ON "CastleVisit"("browserId");
CREATE INDEX "CastleVisit_playerId_idx" ON "CastleVisit"("playerId");
CREATE INDEX "CastleVisit_createdAt_idx" ON "CastleVisit"("createdAt");
