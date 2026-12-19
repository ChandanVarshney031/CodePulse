import { describe, expect, it } from 'vitest';
import { buildGitHubSponsorsSummary } from './github-sponsors';

describe('github-sponsors (#8403)', () => {
  it('hides the sponsors section when sponsorship is not enabled', () => {
    expect(buildGitHubSponsorsSummary('alice', false, 12)).toEqual({
      visible: false,
      sponsorUrl: null,
      sponsorCount: 0,
    });
  });

  it('builds a public sponsor link and non-negative count when enabled', () => {
    expect(buildGitHubSponsorsSummary('alice', true, 18)).toEqual({
      visible: true,
      sponsorUrl: 'https://github.com/sponsors/alice',
      sponsorCount: 18,
    });
  });
});
