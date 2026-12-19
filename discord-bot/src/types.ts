export const DISCORD_INTERACTION_TYPE = {
  PING: 1,
  APPLICATION_COMMAND: 2,
} as const;

export const DISCORD_RESPONSE_TYPE = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
} as const;

export const DISCORD_EPHEMERAL_FLAG = 64;

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  thumbnail?: { url: string };
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
}

export interface DiscordInteractionResponse {
  type: number;
  data?: {
    content?: string;
    embeds?: DiscordEmbed[];
    flags?: number;
  };
}

export interface DiscordCommandOption {
  name: string;
  type: number;
  value?: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
}

export interface DiscordInteraction {
  id: string;
  type: number;
  token?: string;
  guild_id?: string;
  channel_id?: string;
  member?: { user?: DiscordUser };
  user?: DiscordUser;
  data?: {
    id?: string;
    name: string;
    options?: DiscordCommandOption[];
  };
}

export interface CodePulseUserProfile {
  id: string;
  username: string;
  name?: string | null;
  avatar?: string | null;
  bio?: string | null;
  rating?: {
    overall: number;
    level: number;
    xp: number;
    xpToNextLevel: number;
    rank: number;
    totalDevelopers: number;
    tier: string;
    growthScore?: number;
  } | null;
  stats?: {
    totalCommits: number;
    totalPRs: number;
    totalIssues: number;
    totalReviews: number;
    totalStars: number;
    totalForks?: number;
    totalRepos: number;
    followers: number;
    streak: number;
    longestStreak: number;
  } | null;
  battleRating?: {
    elo: number;
    seasonNumber?: number;
  } | null;
  languages?: Array<{
    name: string;
    percentage: number;
    color?: string | null;
  }>;
}

export interface CodePulseDiscordLookupResult {
  linked: boolean;
  discordUserId: string;
  discordUsername?: string;
  profileUrl?: string;
  linkUrl?: string;
  message?: string;
  user?: CodePulseUserProfile;
}

export interface CodePulseHeadToHeadResult {
  user1Wins?: number;
  user2Wins?: number;
  draws?: number;
  totalMatches?: number;
}
