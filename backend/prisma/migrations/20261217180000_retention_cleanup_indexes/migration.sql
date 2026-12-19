CREATE INDEX IF NOT EXISTS "activities_createdAt_idx" ON "activities"("createdAt");
CREATE INDEX IF NOT EXISTS "notifications_isRead_createdAt_idx" ON "notifications"("isRead", "createdAt");
