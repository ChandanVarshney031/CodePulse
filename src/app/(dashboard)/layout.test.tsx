import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import DashboardLayout from './layout';

const replaceMock = vi.fn();
const refetchMock = vi.fn().mockResolvedValue(undefined);
const clearAuthTokenMock = vi.fn();

const authState = {
  hasToken: true,
  isLoading: false,
  isError: false,
  error: null as unknown,
  user: { id: 'u1', username: 'dev' } as unknown,
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('@/hooks/use-shortcuts', () => ({
  useShortcuts: () => undefined,
}));

vi.mock('@/hooks/api/use-auth', () => ({
  useHasAuthToken: () => authState.hasToken,
  clearAuthToken: () => clearAuthTokenMock(),
  useCurrentUser: () => ({
    data: authState.user,
    isLoading: authState.isLoading,
    isError: authState.isError,
    error: authState.error,
    refetch: refetchMock,
  }),
}));

vi.mock('@/components/layout/sidebar', () => ({ Sidebar: () => null }));
vi.mock('@/components/layout/topbar', () => ({ Topbar: () => null }));
vi.mock('@/components/layout/mobile-nav', () => ({ MobileNav: () => null }));
vi.mock('@/components/layout/breadcrumbs', () => ({ DashboardBreadcrumbs: () => null }));
vi.mock('@/components/layout/command-palette', () => ({ CommandPalette: () => null }));
vi.mock('@/components/modals/shortcuts-modal', () => ({ ShortcutsModal: () => null }));
vi.mock('@/components/animations/page-transition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/feedback/session-timeout-modal', () => ({
  SessionTimeoutModal: () => null,
}));
vi.mock('@/components/feedback/offline-banner', () => ({ OfflineBanner: () => null }));
vi.mock('@/components/providers/battle-socket-provider', () => ({
  BattleSocketProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('DashboardLayout Cold-Start & Error Retry UI (#7608)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.hasToken = true;
    authState.isLoading = false;
    authState.isError = false;
    authState.error = null;
    authState.user = { id: 'u1', username: 'dev' };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows waking up backend screen with manual retry and automatic backoff for non-401 errors', () => {
    vi.useFakeTimers();
    authState.isError = true;
    authState.error = new Error('Network Timeout');
    authState.user = undefined;

    render(
      <DashboardLayout>
        <div>Dashboard Child</div>
      </DashboardLayout>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Waking up backend\.\.\./i)).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Retry now/i });
    fireEvent.click(retryBtn);
    expect(refetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(refetchMock).toHaveBeenCalledTimes(2);
  });

  it('redirects 401 errors to /login without showing cold-start UI', () => {
    authState.isError = true;
    authState.error = { isAxiosError: true, response: { status: 401 } };
    authState.user = undefined;

    render(
      <DashboardLayout>
        <div>Dashboard Child</div>
      </DashboardLayout>,
    );

    expect(clearAuthTokenMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/login');
    expect(screen.queryByText(/Waking up backend/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard-auth-skeleton')).toBeInTheDocument();
  });

  it('renders deterministic skeleton instead of blank null when hasToken is false during SSR/hydration', () => {
    authState.hasToken = false;
    authState.user = undefined;

    render(
      <DashboardLayout>
        <div>Dashboard Child</div>
      </DashboardLayout>,
    );

    expect(screen.getByTestId('dashboard-auth-skeleton')).toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith('/login');
  });
});
