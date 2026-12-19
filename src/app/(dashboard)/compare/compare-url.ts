export const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export interface ParsedCompareParams {
  user1: string;
  user2: string;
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
 * Builds the canonical ?user1=&user2= query string while preserving unrelated params
 * and cleaning legacy alias parameters.
 */
export function buildCompareUrlSearch(
  currentSearch: string,
  user1: string,
  user2: string,
): string {
  const params = new URLSearchParams(currentSearch);
  for (const legacyKey of ["dev1", "dev2", "u1", "u2"]) {
    params.delete(legacyKey);
  }

  const u1 = user1.trim();
  const u2 = user2.trim();
  if (u1) params.set("user1", u1);
  else params.delete("user1");

  if (u2) params.set("user2", u2);
  else params.delete("user2");

  const query = params.toString();
  return query ? `?${query}` : "";
}
