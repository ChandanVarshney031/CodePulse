import type { NextFetchRequestInit } from './cache-policy';

export interface DiscussionTrendPoint {
  month: string;
  started: number;
  answersGiven: number;
  acceptedAnswers: number;
  total: number;
}

export interface DiscussionStats {
  started: number;
  answersGiven: number;
  acceptedAnswers: number;
  hasActivity: boolean;
  trend: DiscussionTrendPoint[];
}

interface GraphqlConnectionNode {
  createdAt?: string | null;
  isAnswer?: boolean | null;
}

interface GraphqlDiscussionConnection {
  totalCount?: number;
  nodes?: Array<GraphqlConnectionNode | null>;
}

export interface GraphqlUserDiscussionsNode {
  repositoryDiscussions?: GraphqlDiscussionConnection | null;
  discussionAnswers?: GraphqlDiscussionConnection | null;
  repositoryDiscussionComments?: GraphqlDiscussionConnection | null;
  acceptedDiscussionAnswers?: GraphqlDiscussionConnection | null;
}

export interface FetchDiscussionsResult {
  discussions: DiscussionStats | null;
  rateLimited?: boolean;
  warning?: string;
}

const GITHUB_GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';
const TREND_MONTH_COUNT = 6;

export const GITHUB_DISCUSSIONS_QUERY = `
  query GetDeveloperDiscussions($login: String!) {
    user(login: $login) {
      repositoryDiscussions(first: 100, orderBy: { field: CREATED_AT, direction: DESC }) {
        totalCount
        nodes {
          createdAt
        }
      }
      discussionAnswers: repositoryDiscussionComments(first: 100) {
        totalCount
        nodes {
          createdAt
          isAnswer
        }
      }
      acceptedDiscussionAnswers: repositoryDiscussionComments(first: 100, onlyAnswers: true) {
        totalCount
        nodes {
          createdAt
        }
      }
    }
  }
`;

function toNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function getMonthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatMonthLabel(date: Date): string {
  return date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
}

function buildMonthlyTrend(
  startedDates: Array<string | null | undefined>,
  answerDates: Array<string | null | undefined>,
  acceptedDates: Array<string | null | undefined>,
  referenceDate: Date = new Date(),
): DiscussionTrendPoint[] {
  const buckets = new Map<string, DiscussionTrendPoint>();
  const orderedKeys: string[] = [];

  for (let offset = TREND_MONTH_COUNT - 1; offset >= 0; offset--) {
    const d = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() - offset, 1),
    );
    const key = getMonthKey(d);
    orderedKeys.push(key);
    buckets.set(key, {
      month: formatMonthLabel(d),
      started: 0,
      answersGiven: 0,
      acceptedAnswers: 0,
      total: 0,
    });
  }

  const increment = (
    rawDate: string | null | undefined,
    field: 'started' | 'answersGiven' | 'acceptedAnswers',
  ) => {
    if (!rawDate) return;
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return;
    const bucket = buckets.get(getMonthKey(parsed));
    if (!bucket) return;
    bucket[field] += 1;
    bucket.total = bucket.started + bucket.answersGiven;
  };

  for (const d of startedDates) increment(d, 'started');
  for (const d of answerDates) increment(d, 'answersGiven');
  for (const d of acceptedDates) increment(d, 'acceptedAnswers');

  return orderedKeys.map((key) => buckets.get(key)!);
}

/**
 * Maps a GitHub GraphQL `user` node containing discussion connections into
 * normalized discussion counts and a 6-month activity trend.
 */
export function mapDiscussionsGraphqlResponse(
  userNode: GraphqlUserDiscussionsNode | null | undefined,
  referenceDate: Date = new Date(),
): DiscussionStats | null {
  if (!userNode || typeof userNode !== 'object') {
    return null;
  }

  const startedConn = userNode.repositoryDiscussions;
  const answersConn = userNode.discussionAnswers ?? userNode.repositoryDiscussionComments;
  const acceptedConn = userNode.acceptedDiscussionAnswers;

  const started = toNonNegativeInt(startedConn?.totalCount);
  const answersNodes = Array.isArray(answersConn?.nodes)
    ? answersConn.nodes.filter((n): n is GraphqlConnectionNode => Boolean(n))
    : [];
  const startedNodes = Array.isArray(startedConn?.nodes)
    ? startedConn.nodes.filter((n): n is GraphqlConnectionNode => Boolean(n))
    : [];

  const answersGiven = toNonNegativeInt(
    answersConn?.totalCount ?? answersNodes.length,
  );

  const acceptedFromNodes = answersNodes.filter((n) => n.isAnswer === true);
  const acceptedNodes = Array.isArray(acceptedConn?.nodes)
    ? acceptedConn.nodes.filter((n): n is GraphqlConnectionNode => Boolean(n))
    : acceptedFromNodes;

  const acceptedAnswers =
    typeof acceptedConn?.totalCount === 'number'
      ? toNonNegativeInt(acceptedConn.totalCount)
      : acceptedFromNodes.length;

  const hasActivity = started > 0 || answersGiven > 0 || acceptedAnswers > 0;
  const trend = hasActivity
    ? buildMonthlyTrend(
        startedNodes.map((n) => n.createdAt),
        answersNodes.map((n) => n.createdAt),
        acceptedNodes.map((n) => n.createdAt),
        referenceDate,
      )
    : [];

  return {
    started,
    answersGiven,
    acceptedAnswers,
    hasActivity,
    trend,
  };
}

/**
 * Fetches GitHub Discussion statistics via GitHub's GraphQL API while preserving
 * token-class cache options (`fetchOptions`) and rate-limit handling.
 */
export async function fetchGithubDiscussions(
  username: string,
  fetchOptions: NextFetchRequestInit,
  fetchFn: typeof fetch = fetch,
  referenceDate: Date = new Date(),
): Promise<FetchDiscussionsResult> {
  const incomingHeaders =
    fetchOptions.headers &&
    typeof fetchOptions.headers === 'object' &&
    !Array.isArray(fetchOptions.headers)
      ? (fetchOptions.headers as Record<string, string>)
      : {};

  // GitHub GraphQL API requires an Authorization Bearer token.
  if (!incomingHeaders.Authorization && !incomingHeaders.authorization) {
    return { discussions: null };
  }

  try {
    const res = await fetchFn(GITHUB_GRAPHQL_ENDPOINT, {
      ...fetchOptions,
      method: 'POST',
      headers: {
        ...incomingHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: GITHUB_DISCUSSIONS_QUERY,
        variables: { login: username },
      }),
    });

    const remaining = res.headers?.get?.('x-ratelimit-remaining');
    if (res.status === 429 || (res.status === 403 && remaining === '0')) {
      return {
        discussions: null,
        rateLimited: true,
        warning: 'discussions:rate_limited',
      };
    }

    if (!res.ok) {
      return {
        discussions: null,
        warning: `discussions:${res.status}`,
      };
    }

    const payload = (await res.json()) as {
      data?: { user?: GraphqlUserDiscussionsNode | null };
      errors?: Array<{ type?: string; message?: string }>;
    };

    if (
      Array.isArray(payload?.errors) &&
      payload.errors.some((e) => e?.type === 'RATE_LIMITED')
    ) {
      return {
        discussions: null,
        rateLimited: true,
        warning: 'discussions:rate_limited',
      };
    }

    const mapped = mapDiscussionsGraphqlResponse(payload?.data?.user, referenceDate);
    return { discussions: mapped };
  } catch {
    return {
      discussions: null,
      warning: 'discussions:error',
    };
  }
}
