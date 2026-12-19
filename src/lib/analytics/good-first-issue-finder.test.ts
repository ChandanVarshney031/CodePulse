import { describe, expect, it } from 'vitest';
import { filterGoodFirstIssues } from './good-first-issue-finder';

describe('good-first-issue-finder (#8416)', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const sample = [
    {
      id: 1,
      repository: 'org/ts-app',
      title: 'Fix button aria-label',
      url: 'https://github.com/org/ts-app/issues/1',
      language: 'TypeScript',
      labels: ['good first issue'],
      createdAt: '2026-12-15T12:00:00Z',
    },
    {
      id: 2,
      repository: 'org/archived-repo',
      title: 'Archived issue',
      url: 'https://github.com/org/archived-repo/issues/2',
      language: 'TypeScript',
      labels: ['good first issue'],
      createdAt: '2026-12-16T12:00:00Z',
      isArchived: true,
    },
    {
      id: 3,
      repository: 'org/locked-repo',
      title: 'Locked issue',
      url: 'https://github.com/org/locked-repo/issues/3',
      language: 'TypeScript',
      labels: ['help wanted'],
      createdAt: '2026-12-17T12:00:00Z',
      isLocked: true,
    },
    {
      id: 4,
      repository: 'org/py-lib',
      title: 'Add type hints',
      url: 'https://github.com/org/py-lib/issues/4',
      language: 'Python',
      labels: ['help wanted'],
      createdAt: '2026-12-18T12:00:00Z',
    },
  ];

  it('defaults to user top languages and excludes archived and locked issues', () => {
    const res = filterGoodFirstIssues(sample, ['TypeScript'], { nowMs: now });
    expect(res.map((i) => i.id)).toEqual([1]);
  });

  it('supports explicit language and recency filters', () => {
    const res = filterGoodFirstIssues(sample, ['TypeScript'], {
      languages: ['Python'],
      maxAgeDays: 2,
      nowMs: now,
    });
    expect(res.map((i) => i.id)).toEqual([4]);
  });
});
