import { describe, expect, it, vi } from 'vitest';
import {
  fetchGithubUserWithRedirect,
  parseGithubUserRedirectLogin,
} from './redirect-resolver';

describe('fetchGithubUserWithRedirect (#8653)', () => {
  it('validates redirect targets strictly to api.github.com/users/<login>', () => {
    expect(
      parseGithubUserRedirectLogin('https://api.github.com/users/New-Handle'),
    ).toBe('New-Handle');
    expect(parseGithubUserRedirectLogin('/users/Relative-Handle')).toBe(
      'Relative-Handle',
    );
    expect(parseGithubUserRedirectLogin('https://evil.example/users/x')).toBeNull();
    expect(parseGithubUserRedirectLogin('https://api.github.com/orgs/acme')).toBeNull();
  });

  it('follows 301 redirects to resolve renamed GitHub accounts', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 301,
          headers: { Location: 'https://api.github.com/users/New-Alice' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 7, login: 'New-Alice' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const resolved = await fetchGithubUserWithRedirect(
      'old-alice',
      () => ({}),
      fetchMock,
    );

    expect(resolved.redirected).toBe(true);
    expect(resolved.canonicalUsername).toBe('New-Alice');
    expect(resolved.response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://api.github.com/users/New-Alice',
    );
  });

  it('returns 404 directly when an account no longer exists', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    const resolved = await fetchGithubUserWithRedirect(
      'deleted-user',
      () => ({}),
      fetchMock,
    );

    expect(resolved.redirected).toBe(false);
    expect(resolved.response.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
