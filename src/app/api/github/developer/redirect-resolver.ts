export interface ResolvedGithubUserResponse {
  response: Response;
  requestedUsername: string;
  canonicalUsername: string;
  redirected: boolean;
}

const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);
const MAX_REDIRECT_HOPS = 3;

/**
 * Extracts a safe GitHub `/users/:login` redirect target, blocking open redirects / SSRF.
 */
export function parseGithubUserRedirectLogin(location: string): string | null {
  if (!location || !location.trim()) return null;
  try {
    const parsed = new URL(location.trim(), 'https://api.github.com');
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== 'api.github.com'
    ) {
      return null;
    }
    const match = parsed.pathname.match(/^\/users\/([^/]+)\/?$/i);
    if (!match || !match[1]) return null;
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return null;
  }
}

/**
 * Fetches `/users/:username` and explicitly handles GitHub 301/302/307/308 redirects
 * when a GitHub account has been renamed, validating the redirect destination.
 */
export async function fetchGithubUserWithRedirect(
  requestedUsername: string,
  buildOptions: (targetUsername: string) => RequestInit,
  fetchFn: typeof fetch = fetch,
): Promise<ResolvedGithubUserResponse> {
  let currentUsername = requestedUsername.trim();
  let redirected = false;
  const visited = new Set<string>([currentUsername.toLowerCase()]);

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const url = `https://api.github.com/users/${encodeURIComponent(currentUsername)}`;
    const res = await fetchFn(url, buildOptions(currentUsername));

    if (REDIRECT_STATUSES.has(res.status) && hop < MAX_REDIRECT_HOPS) {
      let location = res.headers.get('location') || res.headers.get('Location') || '';
      if (!location) {
        try {
          const payload = (await res.json()) as { url?: string };
          if (payload?.url) location = payload.url;
        } catch {
          // Ignore unparseable redirect body
        }
      }

      const nextLogin = parseGithubUserRedirectLogin(location);
      if (nextLogin && !visited.has(nextLogin.toLowerCase())) {
        visited.add(nextLogin.toLowerCase());
        currentUsername = nextLogin;
        redirected = true;
        continue;
      }
    }

    return {
      response: res,
      requestedUsername,
      canonicalUsername: currentUsername,
      redirected,
    };
  }

  // Defensive fallback; loop always returns above
  const fallbackRes = await fetchFn(
    `https://api.github.com/users/${encodeURIComponent(currentUsername)}`,
    buildOptions(currentUsername),
  );
  return {
    response: fallbackRes,
    requestedUsername,
    canonicalUsername: currentUsername,
    redirected,
  };
}
