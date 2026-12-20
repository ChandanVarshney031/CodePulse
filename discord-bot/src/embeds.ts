import type {
  CodePulseHeadToHeadResult,
  CodePulseUserProfile,
  DiscordEmbed,
  DiscordInteractionResponse,
} from './types';
import {
  DISCORD_EPHEMERAL_FLAG,
  DISCORD_RESPONSE_TYPE,
} from './types';

const TIER_COLORS: Record<string, number> = {
  BRONZE: 0xcd7f32,
  SILVER: 0x94a3b8,
  GOLD: 0xf59e0b,
  PLATINUM: 0x38bdf8,
  DIAMOND: 0x6366f1,
  MASTER: 0xa855f7,
  GRANDMASTER: 0xef4444,
};

function formatNumber(value: number | undefined | null): string {
  return (value ?? 0).toLocaleString('en-US');
}

function formatTier(raw?: string | null): string {
  if (!raw) return 'Bronze';
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function buildXpProgressBar(xp: number, xpToNextLevel: number): string {
  const safeTarget = xpToNextLevel > 0 ? xpToNextLevel : 100;
  const ratio = Math.max(0, Math.min(1, xp / safeTarget));
  const filled = Math.round(ratio * 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)} ${Math.round(ratio * 100)}%`;
}

export function buildRateLimitResponse(
  retryAfterSeconds: number,
): DiscordInteractionResponse {
  return {
    type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: DISCORD_EPHEMERAL_FLAG,
      embeds: [
        {
          title: 'Rate Limit Reached',
          description: `You are sending commands too quickly. Please wait **${retryAfterSeconds}s** before trying again.`,
          color: 0xf59e0b,
          footer: { text: 'CodePulse Discord Bot • Per-User Rate Limit' },
        },
      ],
    },
  };
}

export function buildUnlinkedUserResponse(params: {
  commandName: string;
  isSelf: boolean;
  targetDiscordId: string;
  linkUrl: string;
}): DiscordInteractionResponse {
  const who = params.isSelf
    ? 'Your Discord account'
    : `<@${params.targetDiscordId}>`;
  const action = params.isSelf
    ? `Connect your Discord account in [CodePulse Settings](${params.linkUrl}) to use \`/${params.commandName}\`.`
    : `Ask <@${params.targetDiscordId}> to link their Discord account in [CodePulse Settings](${params.linkUrl}) first.`;

  return {
    type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      flags: DISCORD_EPHEMERAL_FLAG,
      embeds: [
        {
          title: 'Discord Account Not Linked',
          description: `${who} is not linked to a CodePulse profile yet.\n\n${action}`,
          color: 0x64748b,
          fields: [
            {
              name: 'How to Link',
              value: `1. Open [CodePulse Settings](${params.linkUrl})\n2. Go to **Integrations → Discord**\n3. Authorize with Discord OAuth`,
            },
          ],
          footer: { text: 'CodePulse Discord Bot' },
        },
      ],
    },
  };
}

export function buildRankEmbedResponse(params: {
  user: CodePulseUserProfile;
  profileUrl: string;
}): DiscordInteractionResponse {
  const { user, profileUrl } = params;
  const rating = user.rating;
  const level = rating?.level ?? 1;
  const xp = rating?.xp ?? 0;
  const xpToNext = rating?.xpToNextLevel ?? 100;
  const rank = rating?.rank ?? 0;
  const totalDevelopers = rating?.totalDevelopers ?? 0;
  const tierLabel = formatTier(rating?.tier);
  const color = TIER_COLORS[(rating?.tier ?? 'BRONZE').toUpperCase()] ?? 0x6366f1;

  const rankDisplay =
    rank > 0
      ? totalDevelopers > 0
        ? `#${formatNumber(rank)} / ${formatNumber(totalDevelopers)}`
        : `#${formatNumber(rank)}`
      : 'Unranked';

  const embed: DiscordEmbed = {
    title: `${user.name || user.username} (@${user.username})`,
    url: profileUrl,
    description: `**Tier:** ${tierLabel} • **Score:** ${formatNumber(Math.round(rating?.overall ?? 0))}`,
    color,
    ...(user.avatar ? { thumbnail: { url: user.avatar } } : {}),
    fields: [
      {
        name: 'Level',
        value: `Level **${formatNumber(level)}**`,
        inline: true,
      },
      {
        name: 'Rank',
        value: `**${rankDisplay}**`,
        inline: true,
      },
      {
        name: 'XP',
        value: `**${formatNumber(xp)}** / ${formatNumber(xpToNext)} XP\n\`${buildXpProgressBar(xp, xpToNext)}\``,
        inline: false,
      },
      ...(user.battleRating
        ? [
            {
              name: 'Battle ELO',
              value: `**${formatNumber(Math.round(user.battleRating.elo))}**`,
              inline: true,
            },
          ]
        : []),
    ],
    footer: { text: 'CodePulse Developer Ranking' },
    timestamp: new Date().toISOString(),
  };

  return {
    type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { embeds: [embed] },
  };
}

export function buildStatsEmbedResponse(params: {
  user: CodePulseUserProfile;
  profileUrl: string;
}): DiscordInteractionResponse {
  const { user, profileUrl } = params;
  const rating = user.rating;
  const stats = user.stats;
  const tierLabel = formatTier(rating?.tier);
  const color = TIER_COLORS[(rating?.tier ?? 'BRONZE').toUpperCase()] ?? 0x6366f1;
  const topLanguages = (user.languages ?? [])
    .slice(0, 3)
    .map((l) => `${l.name} (${Math.round(l.percentage)}%)`)
    .join(', ');

  const embed: DiscordEmbed = {
    title: `Developer Stats — @${user.username}`,
    url: profileUrl,
    description: `Level **${formatNumber(rating?.level ?? 1)}** • **${formatNumber(rating?.xp ?? 0)} XP** • Rank **#${formatNumber(rating?.rank ?? 0)}** (${tierLabel})`,
    color,
    ...(user.avatar ? { thumbnail: { url: user.avatar } } : {}),
    fields: [
      { name: 'Commits', value: formatNumber(stats?.totalCommits), inline: true },
      { name: 'Pull Requests', value: formatNumber(stats?.totalPRs), inline: true },
      { name: 'Stars', value: formatNumber(stats?.totalStars), inline: true },
      {
        name: 'Streak',
        value: `${formatNumber(stats?.streak)}d (Best ${formatNumber(stats?.longestStreak)}d)`,
        inline: true,
      },
      { name: 'Repositories', value: formatNumber(stats?.totalRepos), inline: true },
      { name: 'Followers', value: formatNumber(stats?.followers), inline: true },
      ...(topLanguages
        ? [{ name: 'Top Languages', value: topLanguages, inline: false }]
        : []),
    ],
    footer: { text: 'CodePulse Analytics' },
    timestamp: new Date().toISOString(),
  };

  return {
    type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { embeds: [embed] },
  };
}

export function buildBattleEmbedResponse(params: {
  challenger: CodePulseUserProfile;
  opponent: CodePulseUserProfile;
  category: string;
  headToHead: CodePulseHeadToHeadResult;
  battleUrl: string;
}): DiscordInteractionResponse {
  const { challenger, opponent, category, headToHead, battleUrl } = params;
  const h2hSummary =
    (headToHead.totalMatches ?? 0) > 0
      ? `${headToHead.user1Wins ?? 0}W - ${headToHead.user2Wins ?? 0}L - ${headToHead.draws ?? 0}D`
      : 'First meeting!';

  const embed: DiscordEmbed = {
    title: `CodePulse Battle Challenge: @${challenger.username} vs @${opponent.username}`,
    url: battleUrl,
    description: `**Category:** ${category}\n[Launch & Accept Battle on CodePulse](${battleUrl})`,
    color: 0xa855f7,
    fields: [
      {
        name: `@${challenger.username}`,
        value: `Level **${formatNumber(challenger.rating?.level ?? 1)}** • ${formatNumber(challenger.rating?.xp ?? 0)} XP\nRank **#${formatNumber(challenger.rating?.rank ?? 0)}** • Score ${formatNumber(Math.round(challenger.rating?.overall ?? 0))}`,
        inline: true,
      },
      {
        name: `@${opponent.username}`,
        value: `Level **${formatNumber(opponent.rating?.level ?? 1)}** • ${formatNumber(opponent.rating?.xp ?? 0)} XP\nRank **#${formatNumber(opponent.rating?.rank ?? 0)}** • Score ${formatNumber(Math.round(opponent.rating?.overall ?? 0))}`,
        inline: true,
      },
      {
        name: 'Head-to-Head Record',
        value: h2hSummary,
        inline: false,
      },
    ],
    footer: { text: 'CodePulse Arena • Ready for Combat' },
    timestamp: new Date().toISOString(),
  };

  return {
    type: DISCORD_RESPONSE_TYPE.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { embeds: [embed] },
  };
}
