import { useQuery } from '@tanstack/react-query';
import type { GistsAnalyticsData } from '@/types';

/**
 * Fetches public GitHub Gists metrics through CodePulse's own cached proxy route.
 * Never calls `api.github.com` directly from the browser.
 */
export function useDeveloperGists(username?: string | null) {
  const cleanUsername = username?.trim() || '';

  return useQuery<GistsAnalyticsData>({
    queryKey: ['github', 'gists', cleanUsername.toLowerCase()],
    enabled: Boolean(cleanUsername),
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: 1,
    queryFn: async () => {
      const response = await fetch(
        `/api/github/gists?username=${encodeURIComponent(cleanUsername)}`,
        {
          headers: { Accept: 'application/json' },
        },
      );

      if (!response.ok) {
        let errorMessage = `Failed to load gists (HTTP ${response.status})`;
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload?.error) errorMessage = payload.error;
        } catch {
          // Keep default error message
        }
        throw new Error(errorMessage);
      }

      return (await response.json()) as GistsAnalyticsData;
    },
  });
}
