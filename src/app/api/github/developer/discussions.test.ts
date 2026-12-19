import { describe, it, expect, vi } from 'vitest';
import {
  fetchGithubDiscussions,
  GITHUB_DISCUSSIONS_QUERY,
  mapDiscussionsGraphqlResponse,
} from './discussions';
import { buildGithubFetchOptions, classifyGithubToken } from './cache-policy';

describe('GitHub Discussions GraphQL mapping & caching', () => {
  const fixedNow = new Date('2026-12-15T12:00:00Z');

  it('maps discussions started, answers given, accepted answers, and 6-month trend accurately', () => {
    const mapped = mapDiscussionsGraphqlResponse(
      {
        repositoryDiscussions: {
          totalCount: 7,
          nodes: [
            { createdAt: '2026-12-05T10:00:00Z' },
            { createdAt: '2026-10-12T10:00:00Z' },
          ],
        },
        discussionAnswers: {
          totalCount: 19,
          nodes: [
            { createdAt: '2026-12-09T10:00:00Z', isAnswer: true },
            { createdAt: '2026-12-02T10:00:00Z', isAnswer: false },
            { createdAt: '2026-11-18T10:00:00Z', isAnswer: true },
          ],
        },
        acceptedDiscussionAnswers: {
          totalCount: 6,
          nodes: [
            { createdAt: '2026-12-09T10:00:00Z' },
            { createdAt: '2026-11-18T10:00:00Z' },
          ],
        },
      },
      fixedNow,
    );

    expect(mapped).not.toBeNull();
    expect(mapped?.started).toBe(7);
    expect(mapped?.answersGiven).toBe(19);
    expect(mapped?.acceptedAnswers).toBe(6);
    expect(mapped?.hasActivity).toBe(true);
    expect(mapped?.trend).toHaveLength(6);
    expect(mapped?.trend.map((p) => p.month)).toEqual([
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ]);
    expect(mapped?.trend[3]).toMatchObject({ month: 'Oct', started: 1, total: 1 });
    expect(mapped?.trend[4]).toMatchObject({
      month: 'Nov',
      answersGiven: 1,
      acceptedAnswers: 1,
    });
    expect(mapped?.trend[5]).toMatchObject({
      month: 'Dec',
      started: 1,
      answersGiven: 2,
      acceptedAnswers: 1,
      total: 3,
    });
  });

  it('derives accepted answers from isAnswer nodes when acceptedDiscussionAnswers connection is absent', () => {
    const mapped = mapDiscussionsGraphqlResponse(
      {
        repositoryDiscussions: { totalCount: 1, nodes: [] },
        repositoryDiscussionComments: {
          totalCount: 3,
          nodes: [
            { createdAt: '2026-12-01T00:00:00Z', isAnswer: true },
            { createdAt: '2026-12-02T00:00:00Z', isAnswer: false },
            { createdAt: '2026-12-03T00:00:00Z', isAnswer: true },
          ],
        },
      },
      fixedNow,
    );

    expect(mapped).toMatchObject({
      started: 1,
      answersGiven: 3,
      acceptedAnswers: 2,
      hasActivity: true,
    });
  });

  it('marks hasActivity=false and omits trend when all discussion counts are zero', () => {
    const mapped = mapDiscussionsGraphqlResponse(
      {
        repositoryDiscussions: { totalCount: 0, nodes: [] },
        discussionAnswers: { totalCount: 0, nodes: [] },
        acceptedDiscussionAnswers: { totalCount: 0, nodes: [] },
      },
      fixedNow,
    );

    expect(mapped).toEqual({
      started: 0,
      answersGiven: 0,
      acceptedAnswers: 0,
      hasActivity: false,
      trend: [],
    });
  });

  it('returns null when user node is missing', () => {
    expect(mapDiscussionsGraphqlResponse(null, fixedNow)).toBeNull();
  });

  it('skips GraphQL fetch when no token header is present', async () => {
    const anonCtx = classifyGithubToken(null, '', 'octocat');
    const fetchOpts = buildGithubFetchOptions('octocat', anonCtx);
    const fetchSpy = vi.fn<typeof fetch>();

    const result = await fetchGithubDiscussions('octocat', fetchOpts, fetchSpy);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ discussions: null });
  });

  it('forwards token-class caching policy and handles rate limits cleanly', async () => {
    const serverCtx = classifyGithubToken(null, 'ghp_server_secret', 'octocat');
    const serverOpts = buildGithubFetchOptions('octocat', serverCtx);

    const okFetch = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              repositoryDiscussions: { totalCount: 4, nodes: [] },
              discussionAnswers: { totalCount: 11, nodes: [] },
              acceptedDiscussionAnswers: { totalCount: 5, nodes: [] },
            },
          },
        }),
        { status: 200 },
      ),
    );

    const okRes = await fetchGithubDiscussions('octocat', serverOpts, okFetch, fixedNow);
    expect(okFetch).toHaveBeenCalledWith(
      'https://api.github.com/graphql',
      expect.objectContaining({
        method: 'POST',
        next: { revalidate: 3600, tags: ['github-octocat', 'github-octocat:server'] },
        body: JSON.stringify({
          query: GITHUB_DISCUSSIONS_QUERY,
          variables: { login: 'octocat' },
        }),
      }),
    );
    expect(okRes.discussions).toMatchObject({
      started: 4,
      answersGiven: 11,
      acceptedAnswers: 5,
      hasActivity: true,
    });

    const userCtx = classifyGithubToken('Bearer user_tok', 'ghp_server_secret', 'octocat');
    const userOpts = buildGithubFetchOptions('octocat', userCtx);
    const rateLimitedFetch = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      }),
    );

    const rlRes = await fetchGithubDiscussions('octocat', userOpts, rateLimitedFetch, fixedNow);
    expect(rateLimitedFetch).toHaveBeenCalledWith(
      'https://api.github.com/graphql',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(rlRes).toEqual({
      discussions: null,
      rateLimited: true,
      warning: 'discussions:rate_limited',
    });
  });
});
