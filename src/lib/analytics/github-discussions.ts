export interface GraphqlDiscussionStatsResponse {
  repositoryDiscussions?: { totalCount?: number } | null;
  repositoryDiscussionComments?: {
    totalCount?: number;
    nodes?: Array<{ isAnswer?: boolean | null }> | null;
  } | null;
}

export interface DiscussionParticipationStats {
  discussionsStarted: number;
  answersGiven: number;
  acceptedAnswers: number;
  hasActivity: boolean;
  emptyStateMessage: string | null;
}

export function mapDiscussionStats(
  raw: GraphqlDiscussionStatsResponse | null | undefined,
): DiscussionParticipationStats {
  const discussionsStarted = Math.max(0, raw?.repositoryDiscussions?.totalCount ?? 0);
  const answersGiven = Math.max(0, raw?.repositoryDiscussionComments?.totalCount ?? 0);
  const acceptedAnswers = (raw?.repositoryDiscussionComments?.nodes ?? []).filter(
    (node) => Boolean(node?.isAnswer),
  ).length;

  const hasActivity = discussionsStarted > 0 || answersGiven > 0 || acceptedAnswers > 0;

  return {
    discussionsStarted,
    answersGiven,
    acceptedAnswers,
    hasActivity,
    emptyStateMessage: hasActivity
      ? null
      : 'No GitHub Discussions activity recorded yet.',
  };
}
