import { describe, expect, it } from 'vitest';
import { summarizePublicGists } from './github-gists';

describe('github-gists (#8401)', () => {
  it('summarizes public gist counts, stars, top languages, and latest gists', () => {
    const res = summarizePublicGists([
      {
        id: 'g1',
        description: 'Retry helper',
        htmlUrl: 'https://gist.github.com/g1',
        createdAt: '2026-12-10T00:00:00Z',
        stars: 5,
        files: [{ filename: 'retry.ts', language: 'TypeScript' }],
      },
      {
        id: 'g2',
        description: null,
        htmlUrl: 'https://gist.github.com/g2',
        createdAt: '2026-12-18T00:00:00Z',
        stars: 3,
        files: [
          { filename: 'a.ts', language: 'TypeScript' },
          { filename: 'b.py', language: 'Python' },
        ],
      },
    ]);

    expect(res.totalPublicGists).toBe(2);
    expect(res.totalGistStars).toBe(8);
    expect(res.topLanguages[0]).toEqual({ language: 'TypeScript', count: 2 });
    expect(res.latestGists[0].id).toBe('g2');
    expect(res.latestGists[0].description).toBe('Untitled gist');
    expect(res.emptyStateMessage).toBeNull();
  });

  it('returns an empty state when there are no public gists', () => {
    const res = summarizePublicGists([]);
    expect(res.totalPublicGists).toBe(0);
    expect(res.emptyStateMessage).toContain('No public GitHub Gists');
  });
});
