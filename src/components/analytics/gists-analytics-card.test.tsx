import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GistsAnalyticsCard } from './gists-analytics-card';

describe('GistsAnalyticsCard (#8401)', () => {
  it('renders skeleton loading state matching analytics cards', () => {
    render(<GistsAnalyticsCard isLoading />);
    const loading = screen.getByTestId('gists-loading');
    expect(loading).toHaveAttribute('aria-busy', 'true');
  });

  it('renders error alert and triggers keyboard-accessible Retry button', () => {
    const onRetry = vi.fn();
    render(
      <GistsAnalyticsCard
        isError
        errorMessage="Rate limit exceeded"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByTestId('gists-error')).toHaveAttribute('role', 'alert');
    expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders a friendly empty state when user has zero public gists', () => {
    render(
      <GistsAnalyticsCard
        data={{
          username: 'octocat',
          totalGists: 0,
          totalStars: 0,
          topLanguages: [],
          latestGists: [],
        }}
      />,
    );

    expect(screen.getByTestId('gists-empty-state')).toBeInTheDocument();
    expect(screen.getByText('No public gists yet')).toBeInTheDocument();
    expect(screen.queryByTestId('gists-total-count')).not.toBeInTheDocument();
  });

  it('displays total gists, total stars, top languages, and accessible links for latest gists', () => {
    render(
      <GistsAnalyticsCard
        data={{
          username: 'octocat',
          totalGists: 14,
          totalStars: 62,
          topLanguages: [
            { language: 'TypeScript', count: 9 },
            { language: 'Shell', count: 4 },
          ],
          latestGists: [
            {
              id: 'g1',
              description: 'Fast vitest setup',
              htmlUrl: 'https://gist.github.com/octocat/g1',
              filesCount: 2,
              primaryLanguage: 'TypeScript',
              languages: ['TypeScript', 'JSON'],
              stars: 18,
              comments: 3,
              createdAt: '2026-11-01T00:00:00Z',
              updatedAt: '2026-12-10T00:00:00Z',
            },
          ],
        }}
      />,
    );

    expect(screen.getByTestId('gists-total-count')).toHaveTextContent('14');
    expect(screen.getByTestId('gists-stars-count')).toHaveTextContent('62');
    expect(screen.getByTestId('gists-languages-list')).toHaveTextContent('TypeScript');
    expect(screen.getByTestId('gists-languages-list')).toHaveTextContent('Shell');

    const link = screen.getByRole('link', { name: /Fast vitest setup/i });
    expect(link).toHaveAttribute('href', 'https://gist.github.com/octocat/g1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByText('2 files')).toBeInTheDocument();
  });
});
