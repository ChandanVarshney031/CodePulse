export const REPOSITORY_NAME_REGEX =
  /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export interface ParsedRepoCompareParams {
  repo1: string;
  repo2: string;
  invalidRepos: string[];
}

export function isValidRepoFullName(repo: string): boolean {
  const trimmed = repo.trim();
  return REPOSITORY_NAME_REGEX.test(trimmed) && !trimmed.includes('..');
}

/**
 * Parses and validates ?repo1=&repo2= query parameters from the URL.
 */
export function parseRepoCompareQueryParams(
  searchParams: Pick<URLSearchParams, 'get'>,
): ParsedRepoCompareParams {
  const repo1 = (searchParams.get('repo1') || '').trim();
  const repo2 = (searchParams.get('repo2') || '').trim();

  const invalidRepos: string[] = [];
  if (repo1 && !isValidRepoFullName(repo1)) {
    invalidRepos.push(repo1);
  }
  if (repo2 && !isValidRepoFullName(repo2)) {
    invalidRepos.push(repo2);
  }

  return { repo1, repo2, invalidRepos };
}

/**
 * Builds the canonical ?repo1=&repo2= query string while preserving unrelated params.
 */
export function buildRepoCompareUrlSearch(
  currentSearch: string,
  repo1: string,
  repo2: string,
): string {
  const params = new URLSearchParams(currentSearch);
  const r1 = repo1.trim();
  const r2 = repo2.trim();

  if (r1) params.set('repo1', r1);
  else params.delete('repo1');

  if (r2) params.set('repo2', r2);
  else params.delete('repo2');

  const query = params.toString();
  return query ? `?${query}` : '';
}
