CREATE TABLE IF NOT EXISTS "discord_links" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "discordUserId" TEXT NOT NULL,
  "discordUsername" TEXT NOT NULL,
  "discordGlobalName" TEXT,
  "discordAvatar" TEXT,
  "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discord_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "discord_links_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "discord_links_userId_key" ON "discord_links"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "discord_links_discordUserId_key" ON "discord_links"("discordUserId");
CREATE INDEX IF NOT EXISTS "discord_links_discordUserId_idx" ON "discord_links"("discordUserId");
