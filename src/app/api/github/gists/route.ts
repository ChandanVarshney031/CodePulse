import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import {
  buildGithubCacheTag,
  buildGithubFetchOptions,
  buildProxyResponseHeaders,
  classifyGithubToken,
  normalizeGithubUsername,
} from '@/app/api/github/developer/cache-policy';
import {
  checkForceRefreshPolicy,
  extractClientKey,
} from '@/app/api/github/developer/force-refresh-guard';
import {
  GITHUB_GISTS_GRAPHQL_QUERY,
  mapGraphqlGistsToAnalytics,
  mapRestGistsToAnalytics,
  type RawGraphqlGistsConnection,
  type RawRestGist,
} from './gists';

const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawUsername = searchParams.get('username');
  const force = searchParams.get('force') === 'true';

  if (!rawUsername || !rawUsername.trim()) {
    return NextResponse.json(
      { error: 'Username is required' },
      { status: 400 },
    );
  }

  const rawTrimmed = rawUsername.trim();
  if (!GITHUB_USERNAME_REGEX.test(rawTrimmed)) {
    return NextResponse.json(
      { error: 'Invalid GitHub username format' },
      { status: 400 },
    );
  }

  const username = normalizeGithubUsername(rawTrimmed);
  const encodedUsername = encodeURIComponent(username);
  const authHeader = request.headers.get('Authorization');
  const tokenCtx = classifyGithubToken(
    authHeader,
    process.env.GITHUB_TOKEN,
    username,
  );
  const responseHeaders = buildProxyResponseHeaders(tokenCtx.tokenClass);

  if (force) {
    const hasAuthOrSession = Boolean(
      authHeader || request.headers.get('cookie'),
    );
    const guardResult = checkForceRefreshPolicy({
      clientKey: extractClientKey(request),
      username,
      hasAuthOrSession,
      requireSession: process.env.FORCE_REFRESH_REQUIRE_AUTH === 'true',
    });
    if (!guardResult.allowed) {
      return NextResponse.json(
        { error: guardResult.message },
        {
          status: guardResult.status,
          headers: {
            ...responseHeaders,
            ...(guardResult.retryAfterSec
              ? { 'Retry-After': String(guardResult.retryAfterSec) }
              : {}),
          },
        },
      );
    }
    if (tokenCtx.tokenClass !== 'user') {
      revalidateTag(buildGithubCacheTag(username), { expire: 0 });
    }
  }

  // Prefer NestJS backend SWR proxy when configured
  const backendBase =
    process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;
  if (backendBase) {
    try {
      const backendUrl = `${backendBase.replace(/\/$/, '')}/github/gists/${encodedUsername}${force ? '?force=true' : ''}`;
      const backendFetchOpts = buildGithubFetchOptions(username, tokenCtx, {
        includeAuthHeader: false,
        extraHeaders: authHeader ? { Authorization: authHeader } : {},
      });
      const backendRes = await fetch(backendUrl, {
        ...backendFetchOpts,
        signal: AbortSignal.timeout(6000),
      });

      if (backendRes.status === 429) {
        return NextResponse.json(
          { error: 'Rate limit exceeded. Please wait before trying again.' },
          { status: 429, headers: responseHeaders },
        );
      }

      if (backendRes.ok) {
        const payload = await backendRes.json();
        const data = payload && payload.data ? payload.data : payload;
        return NextResponse.json(data, { headers: responseHeaders });
      }
    } catch {
      // Fallback to direct server proxy fetch below
    }
  }

  const fetchOptions = buildGithubFetchOptions(username, tokenCtx);

  try {
    // Use GraphQL when a Bearer token is available (returns exact stargazerCount & totalCount)
    if (tokenCtx.token) {
      try {
        const graphqlRes = await fetch('https://api.github.com/graphql', {
          ...fetchOptions,
          method: 'POST',
          headers: {
            ...(fetchOptions.headers as Record<string, string>),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query: GITHUB_GISTS_GRAPHQL_QUERY,
            variables: { login: username },
          }),
        });

        const remaining = graphqlRes.headers?.get?.('x-ratelimit-remaining');
        if (
          graphqlRes.status === 429 ||
          (graphqlRes.status === 403 && remaining === '0')
        ) {
          return NextResponse.json(
            { error: 'Rate limit exceeded. Please wait before trying again.' },
            { status: 429, headers: responseHeaders },
          );
        }

        if (graphqlRes.ok) {
          const gqlJson = (await graphqlRes.json()) as {
            data?: {
              user?: { gists?: RawGraphqlGistsConnection | null } | null;
            };
          };
          if (gqlJson?.data?.user === null) {
            return NextResponse.json(
              { error: 'Not found' },
              { status: 404, headers: responseHeaders },
            );
          }
          const mapped = mapGraphqlGistsToAnalytics(
            username,
            gqlJson?.data?.user?.gists,
          );
          if (mapped) {
            return NextResponse.json(mapped, { headers: responseHeaders });
          }
        }
      } catch {
        // Fallback to REST gists endpoint below
      }
    }

    const restRes = await fetch(
      `https://api.github.com/users/${encodedUsername}/gists?per_page=100`,
      fetchOptions,
    );

    const remaining = restRes.headers?.get?.('x-ratelimit-remaining');
    if (
      restRes.status === 429 ||
      (restRes.status === 403 && remaining === '0')
    ) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait before trying again.' },
        { status: 429, headers: responseHeaders },
      );
    }

    if (!restRes.ok) {
      return NextResponse.json(
        { error: restRes.status === 404 ? 'Not found' : 'Failed to fetch gists' },
        { status: restRes.status, headers: responseHeaders },
      );
    }

    const rawGists = (await restRes.json()) as RawRestGist[];
    const mapped = mapRestGistsToAnalytics(username, rawGists);
    return NextResponse.json(mapped, { headers: responseHeaders });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to fetch public gists';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: responseHeaders },
    );
  }
}
