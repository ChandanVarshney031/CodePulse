import type {
  CodePulseDiscordLookupResult,
  CodePulseHeadToHeadResult,
  CodePulseUserProfile,
} from './types';

function unwrapEnvelope<T>(payload: unknown): T {
  if (
    payload !== null &&
    typeof payload === 'object' &&
    'data' in payload &&
    (payload as { success?: unknown }).success === true
  ) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export class CodePulsePublicClient {
  private readonly apiBaseUrl: string;
  private readonly appBaseUrl: string;

  constructor(
    apiBaseUrl: string = process.env.CODEPULSE_API_URL ||
      'http://127.0.0.1:3001/api/v1',
    appBaseUrl: string = process.env.CODEPULSE_APP_URL ||
      'https://code-pulse-three.vercel.app',
  ) {
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
    this.appBaseUrl = appBaseUrl.replace(/\/+$/, '');
  }

  getLinkSettingsUrl(): string {
    return `${this.appBaseUrl}/settings?tab=integrations`;
  }

  getProfileUrl(username: string): string {
    return `${this.appBaseUrl}/profile/${encodeURIComponent(username)}`;
  }

  getBattleChallengeUrl(
    challengerUsername: string,
    opponentUsername: string,
    category: string,
  ): string {
    const url = new URL(`${this.appBaseUrl}/battles`);
    url.searchParams.set('p1', challengerUsername);
    url.searchParams.set('p2', opponentUsername);
    url.searchParams.set('category', category);
    return url.toString();
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      throw new Error(
        `CodePulse public endpoint failed (${response.status}): ${url}`,
      );
    }
    const raw = await response.json();
    return unwrapEnvelope<T>(raw);
  }

  async lookupDiscordUser(
    discordUserId: string,
  ): Promise<CodePulseDiscordLookupResult> {
    const encodedId = encodeURIComponent(discordUserId);
    return this.fetchJson<CodePulseDiscordLookupResult>(
      `${this.apiBaseUrl}/integrations/discord/lookup/${encodedId}`,
    );
  }

  async getPublicProfile(username: string): Promise<CodePulseUserProfile> {
    const encoded = encodeURIComponent(username);
    return this.fetchJson<CodePulseUserProfile>(
      `${this.apiBaseUrl}/users/${encoded}`,
    );
  }

  async getHeadToHead(
    user1: string,
    user2: string,
  ): Promise<CodePulseHeadToHeadResult> {
    const url = new URL(`${this.apiBaseUrl}/battles/head-to-head`);
    url.searchParams.set('user1', user1);
    url.searchParams.set('user2', user2);
    try {
      return await this.fetchJson<CodePulseHeadToHeadResult>(url.toString());
    } catch {
      return { user1Wins: 0, user2Wins: 0, draws: 0, totalMatches: 0 };
    }
  }
}
