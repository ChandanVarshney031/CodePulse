-- Add opt-out preference for weekly trending leaderboard
ALTER TABLE "user_settings"
ADD COLUMN IF NOT EXISTS "trendingOptOut" BOOLEAN NOT NULL DEFAULT false;
