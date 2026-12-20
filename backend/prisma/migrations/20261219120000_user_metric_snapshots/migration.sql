CREATE TABLE IF NOT EXISTS "user_metric_snapshots" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "snapshotDay" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalCommits" INTEGER NOT NULL DEFAULT 0,
  "totalPRs" INTEGER NOT NULL DEFAULT 0,
  "totalIssues" INTEGER NOT NULL DEFAULT 0,
  "totalReviews" INTEGER NOT NULL DEFAULT 0,
  "totalStars" INTEGER NOT NULL DEFAULT 0,
  "totalRepos" INTEGER NOT NULL DEFAULT 0,
  "followers" INTEGER NOT NULL DEFAULT 0,
  "streak" INTEGER NOT NULL DEFAULT 0,
  "peakStreak" INTEGER NOT NULL DEFAULT 0,
  "xp" INTEGER NOT NULL DEFAULT 0,
  "rank" INTEGER NOT NULL DEFAULT 0,
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_metric_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_metric_snapshots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_metric_snapshots_version_check" CHECK ("version" >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_metric_snapshots_userId_snapshotDay_key"
  ON "user_metric_snapshots"("userId", "snapshotDay");
CREATE INDEX IF NOT EXISTS "user_metric_snapshots_userId_capturedAt_idx"
  ON "user_metric_snapshots"("userId", "capturedAt" DESC);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_settings'
  ) THEN
    ALTER TABLE "user_settings"
      ADD COLUMN IF NOT EXISTS "metricSnapshotsEnabled" BOOLEAN NOT NULL DEFAULT false;
  END IF;
END $$;
