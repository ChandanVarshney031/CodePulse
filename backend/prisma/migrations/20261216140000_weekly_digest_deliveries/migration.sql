CREATE TABLE "weekly_digest_deliveries" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "weekKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "xpGained" INTEGER NOT NULL DEFAULT 0,
  "rankCurrent" INTEGER,
  "rankDelta" INTEGER NOT NULL DEFAULT 0,
  "challengesCompleted" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "weekly_digest_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "weekly_digest_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "weekly_digest_deliveries_status_check" CHECK ("status" IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED')),
  CONSTRAINT "weekly_digest_deliveries_attempts_check" CHECK ("attempts" >= 0)
);

CREATE UNIQUE INDEX "weekly_digest_deliveries_userId_weekKey_key" ON "weekly_digest_deliveries"("userId", "weekKey");
CREATE INDEX "weekly_digest_deliveries_weekKey_status_idx" ON "weekly_digest_deliveries"("weekKey", "status");
CREATE INDEX "weekly_digest_deliveries_userId_sentAt_idx" ON "weekly_digest_deliveries"("userId", "sentAt");

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_settings'
  ) THEN
    ALTER TABLE "user_settings" ALTER COLUMN "weeklyDigest" SET DEFAULT false;
  END IF;
END $$;
