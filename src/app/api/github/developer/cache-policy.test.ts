import { describe, expect, it } from 'vitest';
import {
  buildGithubCacheKey,
  buildGithubCacheTag,
  buildGithubFetchOptions,
  classifyGithubToken,
  normalizeGithubUsername,
} from './cache-policy';

describe('GitHub username normalization & cache keys (#8654)', () => {
  it('normalizes mixed-case and padded usernames consistently', () => {
    expect(normalizeGithubUsername('Octocat')).toBe('octocat');
    expect(normalizeGithubUsername('  Octo-Cat  ')).toBe('octo-cat');
    expect(normalizeGithubUsername('UPPERCASE')).toBe('uppercase');
    expect(buildGithubCacheTag('  OctoCat ')).toBe('github-octocat');
  });

  it('produces identical cache keys and Next.js cache tags across capitalizations', () => {
    const serverCtxUpper = classifyGithubToken(null, 'ghp_srv', 'OctoCat');
    const serverCtxLower = classifyGithubToken(null, 'ghp_srv', 'octocat');
    const serverCtxPadded = classifyGithubToken(null, 'ghp_srv', '  oCtOcAt ');

    expect(serverCtxUpper.cacheKey).toBe('github:octocat:server');
    expect(serverCtxLower.cacheKey).toBe('github:octocat:server');
    expect(serverCtxPadded.cacheKey).toBe('github:octocat:server');

    expect(buildGithubCacheKey('OctoCat', 'server')).toBe('github:octocat:server');
    expect(buildGithubCacheKey('  OctoCat ', 'user', 'tok-1')).toBe(
      buildGithubCacheKey('octocat', 'user', 'tok-1'),
    );

    const optsUpper = buildGithubFetchOptions('OctoCat', serverCtxUpper);
    const optsLower = buildGithubFetchOptions('  octocat ', serverCtxLower);

    expect(optsUpper.next?.tags).toEqual(['github-octocat', 'github-octocat:server']);
    expect(optsLower.next?.tags).toEqual(['github-octocat', 'github-octocat:server']);
  });
});
