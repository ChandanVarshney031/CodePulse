import { createHash } from 'node:crypto';

export type GithubTokenClass = 'user' | 'server' | 'anonymous';

export interface GithubTokenContext {
  tokenClass: GithubTokenClass;
  token: string;
  cacheKey: string;
}

export function normalizeGithubUsername(username: string): string {
  return typeof username === 'string' ? username.trim().toLowerCase() : '';
}

export function buildGithubCacheTag(username: string): string {
  return `github-${normalizeGithubUsername(username)}`;
}

/**
 * Extracts a Bearer token from an Authorization header if present and non-empty.
 */
export function parseBearerToken(authHeader: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Builds a cache key partitioned by token class. User tokens are hashed into a
 * private key and never share cache entries with server tokens or other callers.
 */
export function buildGithubCacheKey(
  username: string,
  tokenClass: GithubTokenClass,
  token?: string,
): string {
  const normalizedUser = normalizeGithubUsername(username);
  if (tokenClass === 'user') {
    const tokenHash = createHash('sha256')
      .update(token || '', 'utf8')
      .digest('hex')
      .slice(0, 16);
    return `github:${normalizedUser}:user:${tokenHash}`;
  }
  return `github:${normalizedUser}:server`;
}

/**
 * Classifies the effective GitHub token (user Bearer token vs server GITHUB_TOKEN vs anonymous).
 */
export function classifyGithubToken(
  authHeader: string | null,
  serverToken: string | undefined = process.env.GITHUB_TOKEN,
  username = '',
): GithubTokenContext {
  const userToken = parseBearerToken(authHeader);
  if (userToken) {
    return {
      tokenClass: 'user',
      token: userToken,
      cacheKey: buildGithubCacheKey(username, 'user', userToken),
    };
  }

  const trimmedServer = serverToken?.trim() || '';
  if (trimmedServer) {
    return {
      tokenClass: 'server',
      token: trimmedServer,
      cacheKey: buildGithubCacheKey(username, 'server'),
    };
  }

  return {
    tokenClass: 'anonymous',
    token: '',
    cacheKey: buildGithubCacheKey(username, 'anonymous'),
  };
}

export type NextFetchRequestInit = RequestInit & {
  next?: { revalidate?: number | false; tags?: string[] };
};

/**
 * Returns fetch caching options isolated by token class:
 * - User-token requests skip Next.js shared cache completely (`cache: 'no-store'`).
 * - Server/anonymous requests use the 1-hour shared cache tagged per user & server class.
 */
export function buildGithubFetchOptions(
  username: string,
  tokenCtx: GithubTokenContext,
  options?: { includeAuthHeader?: boolean; extraHeaders?: Record<string, string> },
): NextFetchRequestInit {
  const normalizedUser = normalizeGithubUsername(username);
  const includeAuth = options?.includeAuthHeader ?? true;
  const headers: Record<string, string> = {
    ...(options?.extraHeaders ?? {}),
    ...(includeAuth && tokenCtx.token
      ? { Authorization: `Bearer ${tokenCtx.token}` }
      : {}),
  };

  if (tokenCtx.tokenClass === 'user') {
    return {
      headers,
      cache: 'no-store',
    };
  }

  return {
    headers,
    next: {
      revalidate: 3600,
      tags: [`github-${normalizedUser}`, `github-${normalizedUser}:server`],
    },
  };
}

/**
 * Builds HTTP response headers that forbid shared CDN/proxy caching of user-scoped responses.
 */
export function getGithubApiBaseUrl(): string {
  return (process.env.GITHUB_API_BASE_URL || 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
}

export function getContributionsApiBaseUrl(): string {
  return (
    process.env.GITHUB_CONTRIBUTIONS_API_URL ||
    'https://github-contributions-api.deno.dev'
  ).replace(/\/+$/, '');
}

export function buildProxyResponseHeaders(
  tokenClass: GithubTokenClass,
): Record<string, string> {
  if (tokenClass === 'user') {
    return {
      'Cache-Control': 'private, no-store, max-age=0',
      Vary: 'Authorization',
    };
  }
  return {
    'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=60',
    Vary: 'Authorization',
  };
}
