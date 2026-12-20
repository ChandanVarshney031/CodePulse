import { describe, expect, it } from 'vitest';
import {
  filterDeveloperRepositories,
  parseRepoFilterOptions,
  type FilterableGithubRepo,
} from './repo-filter';

const mixedRepos: FilterableGithubRepo[] = [
  { name: 'original-app', stargazers_count: 50, language: 'TypeScript', fork: false, archived: false, is_template: false, private: false },
  { name: 'forked-lib', stargazers_count: 200, language: 'Python', fork: true, archived: false, is_template: false, private: false },
  { name: 'old-archived', stargazers_count: 30, language: 'Go', fork: false, archived: true, is_template: false, private: false },
  { name: 'starter-tpl', stargazers_count: 15, language: 'JavaScript', fork: false, archived: false, is_template: true, private: false },
  { name: 'archived-fork', stargazers_count: 90, language: 'Rust', fork: true, archived: true, is_template: false, private: false },
  { name: 'archived-template', stargazers_count: 12, language: 'Ruby', fork: false, archived: true, is_template: true, private: false },
  { name: 'all-flags-repo', stargazers_count: 75, language: 'C++', fork: true, archived: true, is_template: true, private: false },
  { name: 'secret-private', stargazers_count: 999, language: 'Elixir', fork: false, archived: false, is_template: false, private: true },
];

describe('filterDeveloperRepositories (#8649)', () => {
  it('excludes forks, archived repositories, templates, and private repos by default', () => {
    const res = filterDeveloperRepositories(mixedRepos);

    expect(res.included.map((r) => r.name)).toEqual(['original-app']);
    expect(res.publicCount).toBe(7);
    expect(res.excludedCount).toBe(6);
    expect(res.excludedBreakdown).toEqual({
      forks: 3,
      archived: 4,
      templates: 3,
    });
  });

  it('handles every individual include flag combination without leaking private repos', () => {
    // Only forks enabled -> archived-fork & all-flags-repo stay excluded because archived/template are still false
    const forksOnly = filterDeveloperRepositories(mixedRepos, { includeForks: true });
    expect(forksOnly.included.map((r) => r.name)).toEqual(['original-app', 'forked-lib']);
    expect(forksOnly.excludedCount).toBe(5);

    // Only archived enabled
    const archivedOnly = filterDeveloperRepositories(mixedRepos, { includeArchived: true });
    expect(archivedOnly.included.map((r) => r.name)).toEqual(['original-app', 'old-archived']);
    expect(archivedOnly.excludedCount).toBe(5);

    // Only templates enabled
    const templatesOnly = filterDeveloperRepositories(mixedRepos, { includeTemplates: true });
    expect(templatesOnly.included.map((r) => r.name)).toEqual(['original-app', 'starter-tpl']);
    expect(templatesOnly.excludedCount).toBe(5);

    // Forks + archived enabled -> archived-fork is now included; template-bearing repos stay excluded
    const forksAndArchived = filterDeveloperRepositories(mixedRepos, {
      includeForks: true,
      includeArchived: true,
    });
    expect(forksAndArchived.included.map((r) => r.name)).toEqual([
      'original-app',
      'forked-lib',
      'old-archived',
      'archived-fork',
    ]);
    expect(forksAndArchived.excludedCount).toBe(3);

    // Archived + templates enabled -> archived-template is now included
    const archivedAndTemplates = filterDeveloperRepositories(mixedRepos, {
      includeArchived: true,
      includeTemplates: true,
    });
    expect(archivedAndTemplates.included.map((r) => r.name)).toEqual([
      'original-app',
      'old-archived',
      'starter-tpl',
      'archived-template',
    ]);
    expect(archivedAndTemplates.excludedCount).toBe(3);

    // Forks + templates enabled -> forked-lib & starter-tpl included
    const forksAndTemplates = filterDeveloperRepositories(mixedRepos, {
      includeForks: true,
      includeTemplates: true,
    });
    expect(forksAndTemplates.included.map((r) => r.name)).toEqual([
      'original-app',
      'forked-lib',
      'starter-tpl',
    ]);
    expect(forksAndTemplates.excludedCount).toBe(4);

    // All three enabled -> all 7 public repos included, private repo still excluded
    const allPublic = filterDeveloperRepositories(mixedRepos, {
      includeForks: true,
      includeArchived: true,
      includeTemplates: true,
    });
    expect(allPublic.included).toHaveLength(7);
    expect(allPublic.included.some((r) => r.name === 'secret-private')).toBe(false);
    expect(allPublic.excludedCount).toBe(0);
  });

  it('parses URL query params for default, includeExcluded, and per-flag overrides', () => {
    expect(parseRepoFilterOptions(new URLSearchParams(''))).toEqual({
      includeForks: false,
      includeArchived: false,
      includeTemplates: false,
    });

    expect(parseRepoFilterOptions(new URLSearchParams('includeExcluded=true'))).toEqual({
      includeForks: true,
      includeArchived: true,
      includeTemplates: true,
    });

    expect(
      parseRepoFilterOptions(
        new URLSearchParams('includeExcluded=true&includeArchived=false'),
      ),
    ).toEqual({
      includeForks: true,
      includeArchived: false,
      includeTemplates: true,
    });
  });
});
