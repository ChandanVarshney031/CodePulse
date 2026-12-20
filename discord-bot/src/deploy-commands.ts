import { DISCORD_SLASH_COMMANDS } from './commands/definitions';

export async function registerDiscordCommands(params?: {
  applicationId?: string;
  botToken?: string;
  guildId?: string;
}): Promise<unknown> {
  const applicationId =
    params?.applicationId || process.env.DISCORD_APPLICATION_ID;
  const botToken = params?.botToken || process.env.DISCORD_BOT_TOKEN;
  const guildId = params?.guildId || process.env.DISCORD_GUILD_ID;

  if (!applicationId || !botToken) {
    throw new Error(
      'DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN are required to deploy slash commands.',
    );
  }

  const endpoint = guildId
    ? `https://discord.com/api/v10/applications/${encodeURIComponent(applicationId)}/guilds/${encodeURIComponent(guildId)}/commands`
    : `https://discord.com/api/v10/applications/${encodeURIComponent(applicationId)}/commands`;

  const response = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: `Bot ${botToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(DISCORD_SLASH_COMMANDS),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `Failed to register Discord commands (${response.status}): ${body}`,
    );
  }

  return response.json();
}

if (require.main === module) {
  registerDiscordCommands()
    .then((commands) => {
      const count = Array.isArray(commands) ? commands.length : 0;
      console.log(`Successfully registered ${count} CodePulse Discord commands.`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
