export interface FilterableGithubRepo {
  name: string;
  private?: boolean;
  fork?: boolean;
  archived?: boolean;
  is_template?: boolean;
  stargazers_count?: number;
  language?: string | null;
  description?: string | null;
  topics?: string[];
}

export interface RepoFilterOptions {
  includeForks?: boolean;
  includeArchived?: boolean;
  includeTemplates?: boolean;
}

export interface RepoExclusionBreakdown {
  forks: number;
  archived: number;
  templates: number;
}

export interface RepoFilterResult<T extends FilterableGithubRepo> {
  included: T[];
  excludedCount: number;
  excludedBreakdown: RepoExclusionBreakdown;
  publicCount: number;
  options: Required<RepoFilterOptions>;
}

/**
 * Parses URL query flags for repository filtering:
 * - Default excludes forks, archived repositories, and templates.
 * - `includeExcluded=true` enables all three unless individually overridden.
 */
export function parseRepoFilterOptions(
  searchParams: Pick<URLSearchParams, 'get'>,
): Required<RepoFilterOptions> {
  const includeAll = searchParams.get('includeExcluded') === 'true';
  return {
    includeForks:
      searchParams.get('includeForks') !== null
        ? searchParams.get('includeForks') === 'true'
        : includeAll,
    includeArchived:
      searchParams.get('includeArchived') !== null
        ? searchParams.get('includeArchived') === 'true'
        : includeAll,
    includeTemplates:
      searchParams.get('includeTemplates') !== null
        ? searchParams.get('includeTemplates') === 'true'
        : includeAll,
  };
}

/**
 * Filters public repositories (always dropping private repos) according to
 * fork, archived, and template inclusion flags and reports excluded counts.
 */
export function filterDeveloperRepositories<T extends FilterableGithubRepo>(
  rawRepos: T[],
  options: RepoFilterOptions = {},
): RepoFilterResult<T> {
  const resolvedOptions: Required<RepoFilterOptions> = {
    includeForks: Boolean(options.includeForks),
    includeArchived: Boolean(options.includeArchived),
    includeTemplates: Boolean(options.includeTemplates),
  };

  const publicRepos = Array.isArray(rawRepos)
    ? rawRepos.filter((r) => Boolean(r) && !r.private)
    : [];

  const included: T[] = [];
  const excludedBreakdown: RepoExclusionBreakdown = {
    forks: 0,
    archived: 0,
    templates: 0,
  };
  let excludedCount = 0;

  for (const repo of publicRepos) {
    const excludeFork = Boolean(repo.fork) && !resolvedOptions.includeForks;
    const excludeArchived = Boolean(repo.archived) && !resolvedOptions.includeArchived;
    const excludeTemplate = Boolean(repo.is_template) && !resolvedOptions.includeTemplates;

    if (excludeFork || excludeArchived || excludeTemplate) {
      excludedCount += 1;
      if (excludeFork) excludedBreakdown.forks += 1;
      if (excludeArchived) excludedBreakdown.archived += 1;
      if (excludeTemplate) excludedBreakdown.templates += 1;
      continue;
    }

    included.push(repo);
  }

  return {
    included,
    excludedCount,
    excludedBreakdown,
    publicCount: publicRepos.length,
    options: resolvedOptions,
  };
}
