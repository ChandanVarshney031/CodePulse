import { CodePulsePublicClient } from './codepulse-client';
import { DiscordBotHandler } from './handlers';
import { PerUserRateLimiter } from './rate-limiter';
import { createDiscordBotServer } from './server';

export { CodePulsePublicClient } from './codepulse-client';
export { DISCORD_SLASH_COMMANDS } from './commands/definitions';
export {
  buildBattleEmbedResponse,
  buildRankEmbedResponse,
  buildRateLimitResponse,
  buildStatsEmbedResponse,
  buildUnlinkedUserResponse,
} from './embeds';
export { DiscordBotHandler } from './handlers';
export { PerUserRateLimiter } from './rate-limiter';
export { createDiscordBotServer } from './server';
export { verifyDiscordSignature } from './signature';

if (require.main === module) {
  const publicKeyHex = process.env.DISCORD_PUBLIC_KEY;
  if (!publicKeyHex) {
    console.error('DISCORD_PUBLIC_KEY environment variable is required.');
    process.exit(1);
  }

  const maxRequests = Number(process.env.DISCORD_BOT_RATE_LIMIT_MAX || 5);
  const windowMs = Number(process.env.DISCORD_BOT_RATE_LIMIT_WINDOW_MS || 60_000);
  const port = Number(process.env.DISCORD_BOT_PORT || 3005);

  const client = new CodePulsePublicClient(
    process.env.CODEPULSE_API_URL,
    process.env.CODEPULSE_APP_URL,
  );
  const rateLimiter = new PerUserRateLimiter(maxRequests, windowMs);
  const handler = new DiscordBotHandler(client, rateLimiter);
  const server = createDiscordBotServer({ publicKeyHex, handler });

  server.listen(port, '0.0.0.0', () => {
    console.log(
      `CodePulse Discord bot interactions server listening on http://0.0.0.0:${port}/interactions`,
    );
  });
}
