import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WakaTimeAnalyticsCard } from './wakatime-analytics-card';

const mockGet = vi.fn();
const mockPut = vi.fn();
const mockDelete = vi.fn();

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
  extractData: <T,>(res: { data?: { data?: T } }) => (res?.data?.data ?? res?.data) as T,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('WakaTimeAnalyticsCard (#8407)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('connects with a valid key to display weekly hours, languages, and editors, then disconnects cleanly', async () => {
    mockGet.mockResolvedValue({
      data: { data: { connected: false, stats: null, degraded: false } },
    });
    mockPut.mockResolvedValue({
      data: {
        data: {
          connected: true,
          degraded: false,
          stats: {
            weeklyCodingHours: 28.5,
            dailyAverageMinutes: 244,
            rangeText: 'last 7 days',
            topLanguages: [
              { name: 'TypeScript', hours: 18.5, percent: 65 },
              { name: 'Python', hours: 10, percent: 35 },
            ],
            topEditors: [
              { name: 'VS Code', hours: 22, percent: 77 },
              { name: 'Neovim', hours: 6.5, percent: 23 },
            ],
            updatedAt: '2026-12-20T00:00:00.000Z',
          },
        },
      },
    });
    mockDelete.mockResolvedValue({
      data: { data: { connected: false, stats: null, degraded: false } },
    });

    render(<WakaTimeAnalyticsCard />);

    const keyInput = await screen.findByLabelText('WakaTime API Key');
    expect(keyInput).toHaveAttribute('type', 'password');

    fireEvent.change(keyInput, { target: { value: 'waka_valid_test_key_12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Connect WakaTime/i }));

    await waitFor(() => {
      expect(mockPut).toHaveBeenCalledWith('/settings/wakatime', {
        apiKey: 'waka_valid_test_key_12345',
      });
    });

    expect(await screen.findByTestId('wakatime-weekly-hours')).toHaveTextContent('28.5 hrs');
    expect(screen.getByTestId('wakatime-languages')).toHaveTextContent('TypeScript');
    expect(screen.getByTestId('wakatime-editors')).toHaveTextContent('VS Code');

    fireEvent.click(screen.getByRole('button', { name: /Disconnect WakaTime account/i }));

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith('/settings/wakatime');
    });
    expect(await screen.findByTestId('wakatime-connect-form')).toBeInTheDocument();
  });

  it('shows a clear inline error when connecting an invalid API key', async () => {
    mockGet.mockResolvedValue({
      data: { data: { connected: false, stats: null, degraded: false } },
    });
    mockPut.mockRejectedValue({
      response: {
        data: {
          message: 'Invalid WakaTime API key. Please check your key in WakaTime settings.',
        },
      },
    });

    render(<WakaTimeAnalyticsCard />);

    const keyInput = await screen.findByLabelText('WakaTime API Key');
    fireEvent.change(keyInput, { target: { value: 'waka_bad_key_123' } });
    fireEvent.click(screen.getByRole('button', { name: /Connect WakaTime/i }));

    expect(await screen.findByTestId('wakatime-error')).toHaveTextContent(
      /Invalid WakaTime API key/i,
    );
  });

  it('renders cached metrics with a degraded notice when rate limited', () => {
    render(
      <WakaTimeAnalyticsCard
        initialState={{
          connected: true,
          degraded: true,
          rateLimited: true,
          notice: 'WakaTime API rate limit reached; showing your cached weekly summary.',
          stats: {
            weeklyCodingHours: 14.2,
            dailyAverageMinutes: 121,
            rangeText: 'last 7 days',
            topLanguages: [{ name: 'Go', hours: 14.2, percent: 100 }],
            topEditors: [{ name: 'GoLand', hours: 14.2, percent: 100 }],
            updatedAt: '2026-12-20T00:00:00.000Z',
          },
        }}
      />,
    );

    expect(screen.getByTestId('wakatime-degraded-notice')).toHaveTextContent(
      /rate limit reached/i,
    );
    expect(screen.getByTestId('wakatime-weekly-hours')).toHaveTextContent('14.2 hrs');
  });
});
