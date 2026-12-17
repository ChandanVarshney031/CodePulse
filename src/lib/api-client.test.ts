import { describe, it, expect, beforeEach, vi } from 'vitest';
import { apiClient, clearCachedCsrfToken } from './api-client';

describe('apiClient cookie-based auth & CSRF configuration (#7828)', () => {
  beforeEach(() => {
    clearCachedCsrfToken();
    localStorage.clear();
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('sends credentials with requests and never injects localStorage Bearer tokens', async () => {
    expect(apiClient.defaults.withCredentials).toBe(true);

    localStorage.setItem('devbattle_token', 'should-never-be-sent');
    const adapter = vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {},
    });

    await apiClient.get('/users/profile', { adapter });

    expect(adapter).toHaveBeenCalledTimes(1);
    const reqConfig = adapter.mock.calls[0][0];
    expect(reqConfig.withCredentials).toBe(true);
    expect(reqConfig.headers?.Authorization).toBeUndefined();
    expect(reqConfig.headers?.authorization).toBeUndefined();
  });

  it('attaches x-csrf-token from csrf-token cookie on state-changing requests', async () => {
    document.cookie = 'csrf-token=signed.csrf.token; path=/';

    const adapter = vi.fn().mockResolvedValue({
      data: { success: true, data: { message: 'ok' } },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {},
    });

    await apiClient.post('/auth/logout', {}, { adapter });

    expect(adapter).toHaveBeenCalledTimes(1);
    const reqConfig = adapter.mock.calls[0][0];
    expect(reqConfig.headers?.['x-csrf-token']).toBe('signed.csrf.token');
  });
});
