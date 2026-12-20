import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CompetitiveProgrammingCard } from './competitive-programming-card';
import { CP_HANDLES_STORAGE_KEY } from '@/lib/analytics/competitive-programming';

describe('CompetitiveProgrammingCard (#8408)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('collects only public usernames (no passwords), validates inputs, and displays rating & solved count', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          profiles: [
            {
              platform: 'leetcode',
              platformLabel: 'LeetCode',
              username: 'ada_lc',
              status: 'ok',
              rating: 2250,
              solvedCount: 340,
              profileUrl: 'https://leetcode.com/u/ada_lc/',
              cached: false,
            },
            {
              platform: 'codeforces',
              platformLabel: 'Codeforces',
              username: 'ada_cf',
              status: 'unavailable',
              rating: null,
              solvedCount: null,
              profileUrl: 'https://codeforces.com/profile/ada_cf',
              cached: false,
              error: 'Codeforces stats are temporarily unavailable.',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const { container } = render(<CompetitiveProgrammingCard />);
    expect(container.querySelector('input[type="password"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Add Handles/i }));
    expect(container.querySelector('input[type="password"]')).toBeNull();

    const lcInput = screen.getByLabelText('LeetCode username');
    fireEvent.change(lcInput, { target: { value: 'user@secret' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Handles/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/public handle only/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.change(lcInput, { target: { value: 'ada_lc' } });
    fireEvent.change(screen.getByLabelText('Codeforces username'), {
      target: { value: 'ada_cf' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Handles/i }));

    await waitFor(() => {
      expect(screen.getByTestId('cp-platform-leetcode')).toBeInTheDocument();
    });
    expect(screen.getByTestId('cp-platform-leetcode')).toHaveTextContent('2,250');
    expect(screen.getByTestId('cp-platform-leetcode')).toHaveTextContent('340');
    expect(screen.getByTestId('cp-platform-codeforces')).toHaveTextContent(
      /temporarily unavailable/i,
    );
    expect(JSON.parse(localStorage.getItem(CP_HANDLES_STORAGE_KEY) || '{}')).toEqual({
      leetcode: 'ada_lc',
      codeforces: 'ada_cf',
    });
  });
});
