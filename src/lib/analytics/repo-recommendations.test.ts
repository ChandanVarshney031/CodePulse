import { describe, expect, it } from 'vitest';
import { recommendRepositories } from './repo-recommendations';

describe('repo-recommendations (#8417)', () => {
  it('excludes owned, contributed, archived, and inactive repos while explaining matches', () => {
    const recs = recommendRepositories(
      {
        username: 'alice',
        topLanguages: ['TypeScript'],
        starredTopics: ['nestjs', 'testing'],
        contributedRepos: ['org/already-contributed'],
      },
      [
        {
          fullName: 'alice/my-repo',
          owner: 'alice',
          primaryLanguage: 'TypeScript',
          topics: ['nestjs'],
          stars: 500,
          daysSinceLastPush: 2,
        },
        {
          fullName: 'org/already-contributed',
          owner: 'org',
          primaryLanguage: 'TypeScript',
          topics: ['testing'],
          stars: 1200,
          daysSinceLastPush: 5,
        },
        {
          fullName: 'org/archived-lib',
          owner: 'org',
          primaryLanguage: 'TypeScript',
          topics: ['nestjs'],
          stars: 9000,
          isArchived: true,
          daysSinceLastPush: 1,
        },
        {
          fullName: 'org/stale-lib',
          owner: 'org',
          primaryLanguage: 'TypeScript',
          topics: ['nestjs'],
          stars: 3000,
          daysSinceLastPush: 180,
        },
        {
          fullName: 'nestjs/nest',
          owner: 'nestjs',
          primaryLanguage: 'TypeScript',
          topics: ['nestjs', 'backend'],
          stars: 65000,
          daysSinceLastPush: 1,
        },
      ],
    );

    expect(recs).toHaveLength(1);
    expect(recs[0].fullName).toBe('nestjs/nest');
    expect(recs[0].reason).toContain('Matches your TypeScript experience');
    expect(recs[0].reason).toContain('Shares topics: nestjs');
  });

  it('returns sensible default starter repositories for users with no history', () => {
    const recs = recommendRepositories(
      { username: 'newcomer', topLanguages: [], starredTopics: [], contributedRepos: [] },
      [],
    );
    expect(recs.length).toBeGreaterThanOrEqual(2);
  });
});
