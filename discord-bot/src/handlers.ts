import type { CodePulsePublicClient } from './codepulse-client';
import {
  buildBattleEmbedResponse,
  buildRankEmbedResponse,
  buildRateLimitResponse,
  buildStatsEmbedResponse,
  buildUnlinkedUserResponse,
} from './embeds';
import type { PerUserRateLimiter } from './rate-limiter';
import {
  DISCORD_EPHEMERAL_FLAG,
  DISCORD_INTERACTION_TYPE,
  DISCORD_RESPONSE_TYPE,
  type DiscordInteraction,
  type DiscordInteractionResponse,
} from './types';

function getInvokerId(interaction: DiscordInteraction): string {
  return interaction.member?.user?.id || interaction.user?.id || 'anonymous';
}

function getOptionValue(
  interaction: DiscordInteraction,
  optionName: string,
): string | undefined {
  return interaction.data?.options?.find((opt) => opt.name === optionName)
    ?.value;
}

export class DiscordBotHandler {
  constructor(
    private readonly client: CodePulsePublicClient,
    private readonly rateLimiter: PerUserRateLimiter,
  ) {}

  async handleInteraction(
    interaction: DiscordInteraction,
  ): Promise<DiscordInteractionResponse> {
    if (interaction.type === DISCORD_INTERACTION_TYPE.PING) {
      return { type: DISCORD_RESPONSE_TYPE.PONG };
    }

    if (interaction.type !== DISCORD_INTERACTION_TYPE.APPLICATION_COMMAND) {
      return {
        type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: DISCORD_EPHEMERAL_FLAG,
          content: 'Unsupported Discord interaction type.',
        },
      };
    }

    const invokerId = getInvokerId(interaction);
    const rateCheck = this.rateLimiter.consume(invokerId);
    if (!rateCheck.allowed) {
      return buildRateLimitResponse(rateCheck.retryAfterSeconds);
    }

    const commandName = interaction.data?.name;
    const defaultLinkUrl = this.client.getLinkSettingsUrl();

    try {
      if (commandName === 'rank' || commandName === 'stats') {
        const targetId = getOptionValue(interaction, 'user') || invokerId;
        const lookup = await this.client.lookupDiscordUser(targetId);
        if (!lookup.linked || !lookup.user) {
          return buildUnlinkedUserResponse({
            commandName,
            isSelf: targetId === invokerId,
            targetDiscordId: targetId,
            linkUrl: lookup.linkUrl || defaultLinkUrl,
          });
        }

        const profileUrl =
          lookup.profileUrl || this.client.getProfileUrl(lookup.user.username);
        return commandName === 'rank'
          ? buildRankEmbedResponse({ user: lookup.user, profileUrl })
          : buildStatsEmbedResponse({ user: lookup.user, profileUrl });
      }

      if (commandName === 'battle') {
        const opponentId = getOptionValue(interaction, 'opponent');
        if (!opponentId) {
          return {
            type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
            data: {
              flags: DISCORD_EPHEMERAL_FLAG,
              content: 'Please choose an opponent with `/battle opponent:@friend`.',
            },
          };
        }

        if (opponentId === invokerId) {
          return {
            type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
            data: {
              flags: DISCORD_EPHEMERAL_FLAG,
              content: 'You cannot challenge yourself to a battle. Pick a friend!',
            },
          };
        }

        const [challengerLookup, opponentLookup] = await Promise.all([
          this.client.lookupDiscordUser(invokerId),
          this.client.lookupDiscordUser(opponentId),
        ]);

        if (!challengerLookup.linked || !challengerLookup.user) {
          return buildUnlinkedUserResponse({
            commandName: 'battle',
            isSelf: true,
            targetDiscordId: invokerId,
            linkUrl: challengerLookup.linkUrl || defaultLinkUrl,
          });
        }

        if (!opponentLookup.linked || !opponentLookup.user) {
          return buildUnlinkedUserResponse({
            commandName: 'battle',
            isSelf: false,
            targetDiscordId: opponentId,
            linkUrl: opponentLookup.linkUrl || defaultLinkUrl,
          });
        }

        const category = getOptionValue(interaction, 'category') || 'Algorithms';
        const headToHead = await this.client.getHeadToHead(
          challengerLookup.user.username,
          opponentLookup.user.username,
        );
        const battleUrl = this.client.getBattleChallengeUrl(
          challengerLookup.user.username,
          opponentLookup.user.username,
          category,
        );

        return buildBattleEmbedResponse({
          challenger: challengerLookup.user,
          opponent: opponentLookup.user,
          category,
          headToHead,
          battleUrl,
        });
      }

      return {
        type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: DISCORD_EPHEMERAL_FLAG,
          content: `Unknown command \`/${commandName || 'unknown'}\`. Available commands: \`/rank\`, \`/stats\`, \`/battle\`.`,
        },
      };
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : 'Unexpected CodePulse API error.';
      return {
        type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
        data: {
          flags: DISCORD_EPHEMERAL_FLAG,
          content: `Could not reach CodePulse right now (${detail}). Please try again shortly.`,
        },
      };
    }
  }
}
