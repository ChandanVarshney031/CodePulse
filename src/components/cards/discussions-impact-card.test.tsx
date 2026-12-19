import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DiscussionsImpactCard } from './discussions-impact-card';
import {
  DISCUSSION_ACHIEVEMENT_ID,
  mergeDiscussionAchievements,
} from '@/lib/discussion-achievements';
import type { Achievement } from '@/types';

describe('DiscussionsImpactCard & Achievement Integration', () => {
  it('shows an empty state instead of zeros when user has no discussion activity', () => {
    const { rerender } = render(<DiscussionsImpactCard />);
    expect(screen.getByTestId('discussions-empty-state')).toBeInTheDocument();
    expect(screen.getByText('No discussion activity yet')).toBeInTheDocument();
    expect(screen.queryByTestId('discussions-started-count')).not.toBeInTheDocument();

    rerender(
      <DiscussionsImpactCard
        discussions={{
          started: 0,
          answersGiven: 0,
          acceptedAnswers: 0,
          hasActivity: false,
          trend: [],
        }}
      />,
    );
    expect(screen.getByTestId('discussions-empty-state')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('displays started discussions, answers given, accepted answers, and trend when active', () => {
    render(
      <DiscussionsImpactCard
        discussions={{
          started: 12,
          answersGiven: 30,
          acceptedAnswers: 15,
          hasActivity: true,
          trend: [
            { month: 'Jul', started: 1, answersGiven: 2, acceptedAnswers: 1, total: 3 },
            { month: 'Aug', started: 0, answersGiven: 4, acceptedAnswers: 2, total: 4 },
            { month: 'Sep', started: 2, answersGiven: 5, acceptedAnswers: 3, total: 7 },
            { month: 'Oct', started: 3, answersGiven: 6, acceptedAnswers: 4, total: 9 },
            { month: 'Nov', started: 2, answersGiven: 7, acceptedAnswers: 3, total: 9 },
            { month: 'Dec', started: 4, answersGiven: 6, acceptedAnswers: 2, total: 10 },
          ],
        }}
      />,
    );

    expect(screen.queryByTestId('discussions-empty-state')).not.toBeInTheDocument();
    expect(screen.getByTestId('discussions-started-count')).toHaveTextContent('12');
    expect(screen.getByTestId('discussions-answers-count')).toHaveTextContent('30');
    expect(screen.getByTestId('discussions-accepted-count')).toHaveTextContent('15');
    expect(screen.getByText('50% accepted')).toBeInTheDocument();
    expect(screen.getByTestId('discussions-trend')).toBeInTheDocument();
    expect(screen.getByText('Dec')).toBeInTheDocument();
  });

  it('feeds accepted discussion answers into achievements as a progress counter', () => {
    const base: Achievement[] = [
      {
        id: 'first-commit',
        title: 'First Commit',
        description: 'Push your first commit',
        icon: 'GitCommit',
        category: 'Milestones',
        rarity: 'common',
        isUnlocked: true,
        progress: 1,
        target: 1,
        xpReward: 50,
      },
    ];

    const withZero = mergeDiscussionAchievements(base, {
      discussions: {
        started: 0,
        answersGiven: 0,
        acceptedAnswers: 0,
        hasActivity: false,
        trend: [],
      },
    });
    expect(withZero).toHaveLength(1);

    const withAccepted = mergeDiscussionAchievements(base, {
      discussions: {
        started: 2,
        answersGiven: 6,
        acceptedAnswers: 4,
        hasActivity: true,
        trend: [],
      },
    });
    const added = withAccepted.find((a) => a.id === DISCUSSION_ACHIEVEMENT_ID);
    expect(added).toBeDefined();
    expect(added?.progress).toBe(4);
    expect(added?.target).toBe(5);
    expect(added?.isUnlocked).toBe(false);

    const unlocked = mergeDiscussionAchievements(base, {
      discussions: {
        started: 3,
        answersGiven: 10,
        acceptedAnswers: 7,
        hasActivity: true,
        trend: [],
      },
    });
    expect(
      unlocked.find((a) => a.id === DISCUSSION_ACHIEVEMENT_ID)?.isUnlocked,
    ).toBe(true);
  });
});
