import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { revalidateTag } from 'next/cache';
import { GET } from './route';
import { mapGraphqlGistsToAnalytics, mapRestGistsToAnalytics } from './gists';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
}));

describe('GET /api/github/gists & mappers (#8401)', () => {
  const originalGithubToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.INTERNAL_API_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.GITHUB_TOKEN;
  });

  afterEach(() => {
    if (originalGithubToken !== undefined) {
      process.env.GITHUB_TOKEN = originalGithubToken;
    } else {
      delete process.env.GITHUB_TOKEN;
    }
  });

  it('rejects missing or malformed usernames with 400 before external fetches', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');

    for (const bad of ['', '../orgs', 'user?admin=1', '-invalid']) {
      const res = await GET(
        new Request(
          `http://localhost:3000/api/github/gists?username=${encodeURIComponent(bad)}`,
        ),
      );
      expect(res.status).toBe(400);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('maps GraphQL and REST gist payloads accurately (counts, stars, languages, latest gists)', () => {
    const gqlMapped = mapGraphqlGistsToAnalytics('octocat', {
      totalCount: 3,
      nodes: [
        {
          name: 'g1',
          description: 'TypeScript config',
          url: 'https://gist.github.com/octocat/g1',
          stargazerCount: 12,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-12-10T00:00:00Z',
          files: [
            { name: 'tsconfig.json', language: { name: 'JSON' } },
            { name: 'index.ts', language: { name: 'TypeScript' } },
          ],
        },
        {
          name: 'g2',
          description: '',
          url: 'https://gist.github.com/octocat/g2',
          stargazerCount: 5,
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
          files: [{ name: 'helpers.ts', language: { name: 'TypeScript' } }],
        },
      ],
    });

    expect(gqlMapped).toMatchObject({
      username: 'octocat',
      totalGists: 3,
      totalStars: 17,
      topLanguages: [
        { language: 'TypeScript', count: 2 },
        { language: 'JSON', count: 1 },
      ],
    });
    expect(gqlMapped?.latestGists[0].id).toBe('g1');
    expect(gqlMapped?.latestGists[1].description).toBe('helpers.ts');

    const restMapped = mapRestGistsToAnalytics('octocat', [
      {
        id: '101',
        public: true,
        description: 'Docker cheat sheet',
        html_url: 'https://gist.github.com/octocat/101',
        stargazer_count: 4,
        comments: 2,
        updated_at: '2026-12-05T00:00:00Z',
        files: { 'Dockerfile': { filename: 'Dockerfile', language: 'Dockerfile' } },
      },
      {
        id: '102',
        public: false, // private should never leak into public summary
        description: 'Secret snippet',
        files: { 'secret.txt': { filename: 'secret.txt', language: 'Text' } },
      },
    ]);
    expect(restMapped.totalGists).toBe(1);
    expect(restMapped.totalStars).toBe(4);
    expect(restMapped.latestGists).toHaveLength(1);
    expect(restMapped.latestGists[0].description).toBe('Docker cheat sheet');
  });

  it('uses shared cache for server requests and bypasses cache for user Authorization tokens', async () => {
    process.env.GITHUB_TOKEN = 'ghp_server_tok';
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/graphql')) {
        return new Response(
          JSON.stringify({
            data: {
              user: {
                gists: {
                  totalCount: 1,
                  nodes: [
                    {
                      name: 'g1',
                      description: 'Snippet',
                      url: 'https://gist.github.com/octocat/g1',
                      stargazerCount: 8,
                      createdAt: '2026-12-01T00:00:00Z',
                      updatedAt: '2026-12-02T00:00:00Z',
                      files: [{ name: 'app.ts', language: { name: 'TypeScript' } }],
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('[]', { status: 200 });
    });

    try {
      const serverRes = await GET(
        new Request('http://localhost:3000/api/github/gists?username=octocat&force=true'),
      );
      expect(serverRes.status).toBe(200);
      expect(revalidateTag).toHaveBeenCalledWith('github-octocat', { expire: 0 });
      expect(serverRes.headers.get('Cache-Control')).toContain('s-maxage=3600');
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://api.github.com/graphql',
        expect.objectContaining({
          next: { revalidate: 3600, tags: ['github-octocat', 'github-octocat:server'] },
        }),
      );

      const userRes = await GET(
        new Request('http://localhost:3000/api/github/gists?username=octocat', {
          headers: { Authorization: 'Bearer user_tok_123' },
        }),
      );
      expect(userRes.status).toBe(200);
      expect(userRes.headers.get('Cache-Control')).toContain('no-store');
      expect(fetchSpy).toHaveBeenLastCalledWith(
        'https://api.github.com/graphql',
        expect.objectContaining({ cache: 'no-store' }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
