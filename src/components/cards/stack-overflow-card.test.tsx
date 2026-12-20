import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StackOverflowCard } from './stack-overflow-card';
import type { StackOverflowProfileSummary } from '@/lib/analytics/stackoverflow';

describe('StackOverflowCard (#8409)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is optional and renders nothing when Stack Overflow account is not linked', () => {
    const { container } = render(<StackOverflowCard userId={null} username="alice" />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('stack-overflow-card')).not.toBeInTheDocument();
  });

  it('displays reputation, badge counts, and top three tags for a linked account and supports unlinking', async () => {
    const onUnlink = vi.fn();
    const payload: StackOverflowProfileSummary = {
      userId: '22656',
      displayName: 'Jon Skeet',
      reputation: 1485000,
      badges: { gold: 870, silver: 9200, bronze: 9300 },
      topTags: [
        { name: 'c#', answerScore: 50000, answerCount: 4200 },
        { name: 'java', answerScore: 21000, answerCount: 1500 },
        { name: 'linq', answerScore: 12000, answerCount: 900 },
      ],
      profileUrl: 'https://stackoverflow.com/users/22656/jon-skeet',
      cached: false,
      quotaExhausted: false,
      quotaRemaining: 250,
    };

    render(
      <StackOverflowCard
        userId="22656"
        username="jonskeet"
        initialData={payload}
        onUnlink={onUnlink}
      />,
    );

    expect(screen.getByTestId('stack-overflow-card')).toBeInTheDocument();
    expect(screen.getByTestId('so-reputation')).toHaveTextContent('1,485,000');
    expect(screen.getByTestId('so-badges-gold')).toHaveTextContent('870');
    expect(screen.getByTestId('so-badges-silver')).toHaveTextContent('9,200');
    expect(screen.getByTestId('so-badges-bronze')).toHaveTextContent('9,300');
    expect(screen.getByTestId('so-tag-c#')).toHaveTextContent('c#');
    expect(screen.getByTestId('so-tag-java')).toHaveTextContent('java');
    expect(screen.getByTestId('so-tag-linq')).toHaveTextContent('linq');

    fireEvent.click(
      screen.getByRole('button', { name: /Unlink Stack Overflow account/i }),
    );
    expect(onUnlink).toHaveBeenCalledTimes(1);
  });

  it('shows cached or fallback notice cleanly when API quota is exhausted', () => {
    render(
      <StackOverflowCard
        userId="777"
        initialData={{
          userId: '777',
          displayName: 'Stack Overflow #777',
          reputation: null,
          badges: { gold: 0, silver: 0, bronze: 0 },
          topTags: [],
          profileUrl: 'https://stackoverflow.com/users/777',
          cached: false,
          quotaExhausted: true,
          quotaRemaining: 0,
          fallbackReason: 'Stack Overflow API quota reached; showing cached or limited summary.',
        }}
      />,
    );

    expect(screen.getByTestId('stackoverflow-quota-fallback')).toHaveTextContent(
      /quota reached/i,
    );
    expect(screen.getByTestId('so-reputation')).toHaveTextContent('Unavailable');
  });
});
