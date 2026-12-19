import { describe, expect, it } from 'vitest';
import {
  buildRepoCompareQuery,
  compareRepositories,
  parseRepoSlug,
  restoreRepoCompareSelection,
} from './repo-comparison';

describe('repo-comparison (#8420)', () => {
  it('validates owner/name slugs and rejects invalid formats', () => {
    expect(parseRepoSlug(' vercel/next.js ')).toEqual({ owner: 'vercel', name: 'next.js' });
    expect(() => parseRepoSlug('invalid-slug')).toThrow('Expected "owner/name"');
  });

  it('compares two repositories across all metrics and generates a shareable URL', () => {
    const result = compareRepositories(
      {
        fullName: 'facebook/react',
        stars: 220000,
        forks: 45000,
        recentCommits: 120,
        openIssues: 800,
        contributors: 1600,
        languages: ['JavaScript', 'TypeScript'],
        healthScore: 94,
      },
      {
        fullName: 'vuejs/core',
        stars: 46000,
        forks: 8000,
        recentCommits: 150,
        openIssues: 400,
        contributors: 450,
        languages: ['TypeScript'],
        healthScore: 94,
      },
    );

    expect(result.rows.find((r) => r.metric === 'stars')?.winner).toBe('left');
    expect(result.rows.find((r) => r.metric === 'recentCommits')?.winner).toBe('right');
    expect(result.rows.find((r) => r.metric === 'healthScore')?.winner).toBe('tie');
    expect(result.shareQuery).toBe('?repo1=facebook%2Freact&repo2=vuejs%2Fcore');
  });

  it('restores valid repository selections from URL search params', () => {
    const query = buildRepoCompareQuery('nestjs/nest', 'fastify/fastify');
    expect(restoreRepoCompareSelection(query)).toEqual({
      repo1: 'nestjs/nest',
      repo2: 'fastify/fastify',
    });
    expect(restoreRepoCompareSelection('?repo1=bad&repo2=nestjs/nest')).toEqual({
      repo1: null,
      repo2: 'nestjs/nest',
    });
  });
});
