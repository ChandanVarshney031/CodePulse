#!/usr/bin/env node
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_GITHUB_PORT || 4010);

const SAMPLE_PROFILES = {
  octocat: { id: 583231, login: 'octocat', name: 'The Octocat', followers: 1280, public_repos: 24, stars: 480 },
  torvalds: { id: 1024025, login: 'torvalds', name: 'Linus Torvalds', followers: 225000, public_repos: 12, stars: 9500 },
  gaearon: { id: 810438, login: 'gaearon', name: 'Dan Abramov', followers: 88000, public_repos: 148, stars: 6200 },
  sindresorhus: { id: 170270, login: 'sindresorhus', name: 'Sindre Sorhus', followers: 68000, public_repos: 1050, stars: 12000 },
  tj: { id: 25254, login: 'tj', name: 'TJ Holowaychuk', followers: 49000, public_repos: 290, stars: 5100 },
};

function getProfile(username) {
  const key = username.toLowerCase();
  if (SAMPLE_PROFILES[key]) return SAMPLE_PROFILES[key];
  return {
    id: 900001,
    login: username,
    name: username,
    followers: 42,
    public_repos: 8,
    stars: 35,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'X-RateLimit-Limit': '5000',
    'X-RateLimit-Remaining': '4999',
  });
  res.end(body);
}

const CONTRIBUTIONS_DAYS = [
  [
    { date: '2026-12-12', contributionCount: 4 },
    { date: '2026-12-13', contributionCount: 6 },
    { date: '2026-12-14', contributionCount: 3 },
    { date: '2026-12-15', contributionCount: 7 },
    { date: '2026-12-16', contributionCount: 5 },
    { date: '2026-12-17', contributionCount: 8 },
    { date: '2026-12-18', contributionCount: 2 },
  ],
];

export function createMockGithubServer() {
  return createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const path = reqUrl.pathname;

    if (path === '/health') {
      return sendJson(res, 200, { status: 'ok', service: 'mock-github-upstream' });
    }

    if (path === '/graphql' && req.method === 'POST') {
      req.resume();
      return sendJson(res, 200, {
        data: {
          user: {
            repositoryDiscussions: { totalCount: 8, nodes: [] },
            discussionAnswers: { totalCount: 24, nodes: [] },
            contributionsCollection: {
              contributionCalendar: {
                weeks: [{ contributionDays: CONTRIBUTIONS_DAYS[0] }],
              },
            },
          },
        },
      });
    }

    const contribMatch = path.match(/^\/([^/]+)\.json$/);
    if (contribMatch) {
      return sendJson(res, 200, { contributions: CONTRIBUTIONS_DAYS });
    }

    const userReposMatch = path.match(/^\/users\/([^/]+)\/repos$/);
    if (userReposMatch) {
      const profile = getProfile(decodeURIComponent(userReposMatch[1]));
      return sendJson(res, 200, [
        {
          name: 'pulse-engine',
          fork: false,
          private: false,
          stargazers_count: profile.stars,
          language: 'TypeScript',
          description: 'Mocked repository metrics for load testing',
          topics: ['typescript', 'nextjs', 'docker'],
        },
        {
          name: 'cache-core',
          fork: false,
          private: false,
          stargazers_count: Math.round(profile.stars / 2),
          language: 'Rust',
          description: 'Deterministic upstream cache layer',
          topics: ['redis', 'postgresql'],
        },
      ]);
    }

    const statsMatch = path.match(/^\/repos\/([^/]+)\/([^/]+)\/stats\/contributors$/);
    if (statsMatch) {
      const owner = decodeURIComponent(statsMatch[1]);
      return sendJson(res, 200, [
        {
          author: { login: owner },
          weeks: [
            { a: 180, d: 45, c: 12 },
            { a: 220, d: 60, c: 15 },
          ],
        },
      ]);
    }

    const eventsMatch = path.match(/^\/users\/([^/]+)\/events\/public$/);
    if (eventsMatch) {
      return sendJson(res, 200, [
        { type: 'PushEvent', created_at: '2026-12-15T14:00:00Z' },
        { type: 'PullRequestEvent', created_at: '2026-12-15T16:30:00Z' },
      ]);
    }

    const userMatch = path.match(/^\/users\/([^/]+)$/);
    if (userMatch) {
      const username = decodeURIComponent(userMatch[1]);
      if (username.toLowerCase().startsWith('unknown-')) {
        return sendJson(res, 404, { message: 'Not Found' });
      }
      const p = getProfile(username);
      return sendJson(res, 200, {
        id: p.id,
        login: p.login,
        name: p.name,
        avatar_url: 'https://avatars.githubusercontent.com/u/583231',
        bio: 'Mocked GitHub user profile for deterministic load tests.',
        location: 'San Francisco, CA',
        created_at: '2020-01-15T00:00:00Z',
        followers: p.followers,
        public_repos: p.public_repos,
      });
    }

    if (path === '/search/issues' || path === '/search/commits') {
      return sendJson(res, 200, { total_count: path.includes('commits') ? 1420 : 64 });
    }

    return sendJson(res, 404, { message: 'Mock endpoint not found', path });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createMockGithubServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[mock-github-upstream] listening on http://0.0.0.0:${PORT}`);
  });
}
