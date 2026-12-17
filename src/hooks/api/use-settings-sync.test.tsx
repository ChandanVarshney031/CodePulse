import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import {
  useUserPreferences,
  SETTINGS_STORAGE_KEY,
  DEFAULT_PREFERENCES,
} from './use-settings';

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/hooks/api/use-auth', () => ({
  useHasAuthToken: vi.fn(() => true),
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: vi.fn(async () => ({ data: { data: null } })),
    put: vi.fn(),
  },
  extractData: vi.fn((res) => res?.data?.data ?? res?.data),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

describe('useUserPreferences failure handling & rollback (#7893)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('surfaces saveError, shows toast, and rolls back optimistic update when server save fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    (apiClient.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { data: DEFAULT_PREFERENCES },
    });
    (apiClient.put as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Network save error')
    );

    const { result } = renderHook(() => useUserPreferences(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    act(() => {
      result.current.updateAppearance({ theme: 'light' });
    });

    await waitFor(() => {
      expect(result.current.saveError).toBe('Network save error');
    });

    expect(result.current.preferences.appearance.theme).toBe('dark');
    expect(toast.error).toHaveBeenCalledWith('Network save error');
    expect(
      JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}').appearance
        .theme
    ).toBe('dark');

    errorSpy.mockRestore();
  });
});
