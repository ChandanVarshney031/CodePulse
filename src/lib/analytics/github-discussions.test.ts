import { describe, expect, it } from 'vitest';
import { mapDiscussionStats } from './github-discussions';

describe('github-discussions (#8402)', () => {
  it('maps GraphQL discussion totals and accepted answer counts', () => {
    const res = mapDiscussionStats({
      repositoryDiscussions: { totalCount: 4 },
      repositoryDiscussionComments: {
        totalCount: 11,
        nodes: [{ isAnswer: true }, { isAnswer: false }, { isAnswer: true }],
      },
    });

    expect(res).toEqual({
      discussionsStarted: 4,
      answersGiven: 11,
      acceptedAnswers: 2,
      hasActivity: true,
      emptyStateMessage: null,
    });
  });

  it('returns an empty state when no discussion activity exists', () => {
    const res = mapDiscussionStats({
      repositoryDiscussions: { totalCount: 0 },
      repositoryDiscussionComments: { totalCount: 0, nodes: [] },
    });
    expect(res.hasActivity).toBe(false);
    expect(res.emptyStateMessage).toContain('No GitHub Discussions activity');
  });
});
