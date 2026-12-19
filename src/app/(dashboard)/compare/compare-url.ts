export const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export const MAX_COMPARE_DEVELOPERS = 4;

export interface ParsedCompareParams {
  user1: string;
  user2: string;
  invalidUsernames: string[];
}

export interface ParsedMultiCompareParams {
  usernames: string[];
  invalidUsernames: string[];
}

export function isValidGithubUsername(username: string): boolean {
  return GITHUB_USERNAME_REGEX.test(username.trim());
}

/**
 * Parses and validates ?user1=&user2= (with legacy dev1/dev2/u1/u2 fallbacks) from URL search params.
 */
export function parseCompareQueryParams(
  searchParams: Pick<URLSearchParams, "get">,
): ParsedCompareParams {
  const user1 = (
    searchParams.get("user1") ||
    searchParams.get("dev1") ||
    searchParams.get("u1") ||
    ""
  ).trim();
  const user2 = (
    searchParams.get("user2") ||
    searchParams.get("dev2") ||
    searchParams.get("u2") ||
    ""
  ).trim();

  const invalidUsernames: string[] = [];
  if (user1 && !isValidGithubUsername(user1)) {
    invalidUsernames.push(user1);
  }
  if (user2 && !isValidGithubUsername(user2)) {
    invalidUsernames.push(user2);
  }

  return { user1, user2, invalidUsernames };
}

/**
 * Parses up to 4 developers from ?user1=&user2=&user3=&user4= (with optional ?users=a,b,c,d fallback).
 */
export function parseMultiCompareQueryParams(
  searchParams: Pick<URLSearchParams, "get">,
): ParsedMultiCompareParams {
  const pair = parseCompareQueryParams(searchParams);
  const slot3 = (searchParams.get("user3") || "").trim();
  const slot4 = (searchParams.get("user4") || "").trim();

  let candidates: string[] = [];
  if (pair.user1 || pair.user2 || slot3 || slot4) {
    candidates = [pair.user1, pair.user2, slot3, slot4].filter(Boolean);
  } else {
    const csv = (searchParams.get("users") || "").trim();
    if (csv) {
      candidates = csv
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean)
        .slice(0, MAX_COMPARE_DEVELOPERS);
    }
  }

  const invalidUsernames = candidates.filter((u) => !isValidGithubUsername(u));
  return {
    usernames: candidates,
    invalidUsernames,
  };
}

/**
 * Builds the canonical ?user1=&user2= query string while preserving unrelated params
 * and cleaning legacy alias parameters.
 */
export function buildCompareUrlSearch(
  currentSearch: string,
  user1: string,
  user2: string,
): string {
  return buildMultiCompareUrlSearch(currentSearch, [user1, user2]);
}

/**
 * Builds a shareable query string supporting 2 to 4 developers (?user1=..&user4=..)
 * while keeping ?user1=&user2= clean when only two developers are compared.
 */
export function buildMultiCompareUrlSearch(
  currentSearch: string,
  usernames: string[],
): string {
  const params = new URLSearchParams(currentSearch);
  for (const legacyKey of ["dev1", "dev2", "u1", "u2", "users"]) {
    params.delete(legacyKey);
  }

  for (let i = 0; i < MAX_COMPARE_DEVELOPERS; i++) {
    const key = `user${i + 1}`;
    const value = (usernames[i] || "").trim();
    if (value) params.set(key, value);
    else params.delete(key);
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}
