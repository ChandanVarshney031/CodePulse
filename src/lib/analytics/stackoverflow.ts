export const STACKOVERFLOW_ID_REGEX = /^\d{1,12}$/;
export const STACKOVERFLOW_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_SO_CACHE_ENTRIES = 500;
const STACKOVERFLOW_STORAGE_KEY = 'codepulse_stackoverflow_user_id';
export const STACKOVERFLOW_LINK_EVENT = 'codepulse-stackoverflow-link-changed';

export interface StackOverflowTagStat {
  name: string;
  answerScore: number;
  answerCount: number;
}

export interface StackOverflowBadgeCounts {
  gold: number;
  silver: number;
  bronze: number;
}

export interface StackOverflowProfileSummary {
  userId: string;
  displayName: string;
  reputation: number | null;
  badges: StackOverflowBadgeCounts;
  topTags: StackOverflowTagStat[];
  profileUrl: string;
  cached: boolean;
  quotaExhausted: boolean;
  quotaRemaining: number | null;
  fallbackReason?: string;
}

interface CachedStackOverflowEntry {
  data: StackOverflowProfileSummary;
  expiresAt: number;
}

const soCache = new Map<string, CachedStackOverflowEntry>();
let backoffUntilMs = 0;
let lastQuotaRemaining: number | null = null;

export function clearStackOverflowCache(): void {
  soCache.clear();
  backoffUntilMs = 0;
  lastQuotaRemaining = null;
}

export function isValidStackOverflowUserId(
  value: string | number | null | undefined,
): boolean {
  if (value === null || value === undefined) return false;
  const trimmed = String(value).trim();
  return STACKOVERFLOW_ID_REGEX.test(trimmed) && Number(trimmed) > 0;
}

export function readLinkedStackOverflowId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STACKOVERFLOW_STORAGE_KEY);
    return isValidStackOverflowUserId(raw) ? String(raw).trim() : null;
  } catch {
    return null;
  }
}

export function writeLinkedStackOverflowId(userId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId && isValidStackOverflowUserId(userId)) {
      localStorage.setItem(STACKOVERFLOW_STORAGE_KEY, userId.trim());
    } else {
      localStorage.removeItem(STACKOVERFLOW_STORAGE_KEY);
    }
    window.dispatchEvent(new Event(STACKOVERFLOW_LINK_EVENT));
  } catch {
    // Ignore storage unavailability
  }
}

interface RawStackExchangeUserResponse {
  items?: Array<{
    user_id?: number;
    display_name?: string;
    reputation?: number;
    badge_counts?: {
      gold?: number;
      silver?: number;
      bronze?: number;
    };
    link?: string;
  }>;
  quota_remaining?: number;
  backoff?: number;
  error_id?: number;
  error_message?: string;
}

interface RawStackExchangeTopTagsResponse {
  items?: Array<{
    tag_name?: string;
    answer_score?: number;
    answer_count?: number;
  }>;
  quota_remaining?: number;
  backoff?: number;
  error_id?: number;
}

function buildFallbackSummary(
  userId: string,
  cachedEntry: CachedStackOverflowEntry | undefined,
  reason: string,
  quotaRemaining: number | null,
): StackOverflowProfileSummary {
  if (cachedEntry) {
    return {
      ...cachedEntry.data,
      cached: true,
      quotaExhausted: true,
      quotaRemaining,
      fallbackReason: reason,
    };
  }

  return {
    userId,
    displayName: `Stack Overflow #${userId}`,
    reputation: null,
    badges: { gold: 0, silver: 0, bronze: 0 },
    topTags: [],
    profileUrl: `https://stackoverflow.com/users/${encodeURIComponent(userId)}`,
    cached: false,
    quotaExhausted: true,
    quotaRemaining,
    fallbackReason: reason,
  };
}

function recordStackOverflowCache(
  userId: string,
  data: StackOverflowProfileSummary,
  nowMs: number,
  ttlMs: number,
): void {
  if (soCache.has(userId)) {
    soCache.delete(userId);
  } else if (soCache.size >= MAX_SO_CACHE_ENTRIES) {
    const oldest = soCache.keys().next().value;
    if (oldest !== undefined) soCache.delete(oldest);
  }
  soCache.set(userId, {
    data,
    expiresAt: nowMs + ttlMs,
  });
}

/**
 * Fetches reputation, badges, and top three tags from the Stack Exchange public API,
 * respecting cache TTL, API backoff, and quota exhaustion gracefully.
 */
export async function fetchStackOverflowProfile(
  rawUserId: string,
  options: {
    fetchFn?: typeof fetch;
    ttlMs?: number;
    now?: () => number;
  } = {},
): Promise<StackOverflowProfileSummary> {
  const userId = String(rawUserId).trim();
  const fetchFn = options.fetchFn ?? fetch;
  const ttlMs = options.ttlMs ?? STACKOVERFLOW_CACHE_TTL_MS;
  const nowFn = options.now ?? Date.now;
  const currentNow = nowFn();

  const cached = soCache.get(userId);
  if (cached && currentNow < cached.expiresAt) {
    return {
      ...cached.data,
      cached: true,
      quotaRemaining: lastQuotaRemaining,
    };
  }

  if (currentNow < backoffUntilMs || lastQuotaRemaining === 0) {
    return buildFallbackSummary(
      userId,
      cached,
      'Stack Overflow API quota reached; showing cached or limited summary.',
      lastQuotaRemaining,
    );
  }

  const encodedId = encodeURIComponent(userId);
  const keyParam =
    typeof process !== 'undefined' && process.env?.STACKEXCHANGE_API_KEY
      ? `&key=${encodeURIComponent(process.env.STACKEXCHANGE_API_KEY)}`
      : '';

  const userUrl = `https://api.stackexchange.com/2.3/users/${encodedId}?order=desc&sort=reputation&site=stackoverflow${keyParam}`;
  const tagsUrl = `https://api.stackexchange.com/2.3/users/${encodedId}/top-tags?pagesize=3&site=stackoverflow${keyParam}`;

  try {
    const [userRes, tagsRes] = await Promise.all([
      fetchFn(userUrl, { headers: { Accept: 'application/json' } }),
      fetchFn(tagsUrl, { headers: { Accept: 'application/json' } }),
    ]);

    if (
      userRes.status === 429 ||
      userRes.status === 502 ||
      userRes.status === 503 ||
      tagsRes.status === 429 ||
      tagsRes.status === 502 ||
      tagsRes.status === 503
    ) {
      lastQuotaRemaining = 0;
      return buildFallbackSummary(
        userId,
        cached,
        'Stack Overflow API quota reached; showing cached or limited summary.',
        0,
      );
    }

    if (!userRes.ok) {
      return buildFallbackSummary(
        userId,
        cached,
        `Stack Overflow profile temporarily unavailable (HTTP ${userRes.status}).`,
        lastQuotaRemaining,
      );
    }

    const userJson = (await userRes.json()) as RawStackExchangeUserResponse;
    if (typeof userJson.backoff === 'number' && userJson.backoff > 0) {
      backoffUntilMs = currentNow + userJson.backoff * 1000;
    }
    if (typeof userJson.quota_remaining === 'number') {
      lastQuotaRemaining = userJson.quota_remaining;
    }

    // Stack Exchange uses error_id 502 for throttle_violation even on 400 responses
    if (userJson.error_id === 502 || userJson.quota_remaining === 0) {
      lastQuotaRemaining = userJson.quota_remaining ?? 0;
      return buildFallbackSummary(
        userId,
        cached,
        'Stack Overflow API quota reached; showing cached or limited summary.',
        lastQuotaRemaining,
      );
    }

    const profileItem = userJson.items?.[0];
    if (!profileItem) {
      return {
        userId,
        displayName: `Stack Overflow #${userId}`,
        reputation: null,
        badges: { gold: 0, silver: 0, bronze: 0 },
        topTags: [],
        profileUrl: `https://stackoverflow.com/users/${encodedId}`,
        cached: false,
        quotaExhausted: false,
        quotaRemaining: lastQuotaRemaining,
        fallbackReason: 'Stack Overflow account not found for this ID.',
      };
    }

    let topTags: StackOverflowTagStat[] = [];
    if (tagsRes.ok) {
      const tagsJson = (await tagsRes.json()) as RawStackExchangeTopTagsResponse;
      if (typeof tagsJson.quota_remaining === 'number') {
        lastQuotaRemaining = tagsJson.quota_remaining;
      }
      if (typeof tagsJson.backoff === 'number' && tagsJson.backoff > 0) {
        backoffUntilMs = Math.max(backoffUntilMs, currentNow + tagsJson.backoff * 1000);
      }
      topTags = (tagsJson.items ?? [])
        .slice(0, 3)
        .filter((t) => Boolean(t?.tag_name))
        .map((t) => ({
          name: String(t.tag_name),
          answerScore: Number(t.answer_score ?? 0),
          answerCount: Number(t.answer_count ?? 0),
        }));
    }

    const summary: StackOverflowProfileSummary = {
      userId,
      displayName: profileItem.display_name || `Stack Overflow #${userId}`,
      reputation: Number(profileItem.reputation ?? 0),
      badges: {
        gold: Number(profileItem.badge_counts?.gold ?? 0),
        silver: Number(profileItem.badge_counts?.silver ?? 0),
        bronze: Number(profileItem.badge_counts?.bronze ?? 0),
      },
      topTags,
      profileUrl:
        profileItem.link || `https://stackoverflow.com/users/${encodedId}`,
      cached: false,
      quotaExhausted: false,
      quotaRemaining: lastQuotaRemaining,
    };

    recordStackOverflowCache(userId, summary, currentNow, ttlMs);
    return summary;
  } catch {
    return buildFallbackSummary(
      userId,
      cached,
      'Unable to reach Stack Overflow right now; showing cached or limited summary.',
      lastQuotaRemaining,
    );
  }
}
