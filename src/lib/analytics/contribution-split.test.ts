import { describe, expect, it } from 'vitest';
import { computeContributionSplit } from './contribution-split';

describe('contribution-split (#8406)', () => {
  it('separates own vs external contributions with totals summing to overallTotal', () => {
    const res = computeContributionSplit(
      'alice',
      [
        { repoFullName: 'alice/app', repoOwner: 'alice', commits: 40, pullRequests: 5, issues: 5 },
        { repoFullName: 'org/core', repoOwner: 'org', commits: 20, pullRequests: 10, issues: 0 },
        { repoFullName: 'org/docs', repoOwner: 'org', commits: 15, pullRequests: 5, issues: 0 },
      ],
      2,
    );

    expect(res.ownTotal).toBe(50);
    expect(res.externalTotal).toBe(50);
    expect(res.ownTotal + res.externalTotal).toBe(res.overallTotal);
    expect(res.topExternalProjects).toEqual([
      { repoFullName: 'org/core', totalContributions: 30 },
      { repoFullName: 'org/docs', totalContributions: 20 },
    ]);
    expect(res.emptyExternalState).toBeNull();
  });

  it('returns an explanatory empty state when no external contributions exist', () => {
    const res = computeContributionSplit('alice', [
      { repoFullName: 'alice/solo', repoOwner: 'alice', commits: 10, pullRequests: 0, issues: 0 },
    ]);
    expect(res.externalTotal).toBe(0);
    expect(res.emptyExternalState).toContain('No external repository contributions');
  });
});
