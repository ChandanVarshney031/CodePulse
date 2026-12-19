import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as http from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import * as path from 'node:path';
import {
  buildDeveloperEndpoint,
  type DeveloperApiPayload,
  runDeveloperCommand,
} from '../../cli/src/commands/profile';
import { createCliProgram } from '../../cli/src/main';

const execFileAsync = promisify(execFile);

const SAMPLE_DEVELOPER: DeveloperApiPayload = {
  id: '583231',
  username: 'octocat',
  name: 'The Octocat',
  score: 92,
  persona: { title: 'Open Source Hero', iconName: 'Star', type: 'amber' },
  habit: { title: 'Night Owl', iconName: 'Moon' },
  globalRank: {
    title: 'Top 0.1% Worldwide',
    percentile: 0.1,
    color: 'text-amber-400',
  },
  topLanguages: [
    { name: 'TypeScript', count: 14 },
    { name: 'Rust', count: 5 },
  ],
  streakSource: 'deno',
  stats: {
    totalCommits: 14560,
    totalPRs: 42,
    totalReviews: 19,
    totalIssues: 12,
    totalStars: 22992,
    followers: 25701,
    streak: 14,
    peakStreak: 31,
    repos: 8,
    linesAdded: 1557920,
    linesDeleted: 29120,
  },
};

function createIoCapture(fetchImpl: typeof fetch) {
  const out: string[] = [];
  const err: string[] = [];
  let exitCode = 0;

  return {
    out,
    err,
    get exitCode() {
      return exitCode;
    },
    deps: {
      fetchImpl,
      stdout: (msg: string) => out.push(msg),
      stderr: (msg: string) => err.push(msg),
      exitWithCode: (code: number) => {
        exitCode = code;
      },
    },
  };
}

describe('CodePulse CLI stats / streak / rank commands', () => {
  it('builds expected endpoints for app and backend base URLs', () => {
    expect(
      buildDeveloperEndpoint('https://code-pulse-three.vercel.app/', 'octocat'),
    ).toBe(
      'https://code-pulse-three.vercel.app/api/github/developer?username=octocat',
    );
    expect(
      buildDeveloperEndpoint('http://localhost:3001/api/v1/', 'octocat'),
    ).toBe('http://localhost:3001/api/v1/github/developer?username=octocat');
  });

  it('prints compact formatted tables for stats, streak, and rank for a known user', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify(SAMPLE_DEVELOPER), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const statsIo = createIoCapture(fetchMock);
    await createCliProgram(statsIo.deps).parseAsync(
      ['stats', 'octocat', '--api-url', 'https://example.test'],
      { from: 'user' },
    );
    expect(statsIo.exitCode).toBe(0);
    expect(statsIo.err).toHaveLength(0);
    expect(statsIo.out[0]).toContain('@octocat — The Octocat (Open Source Hero)');
    expect(statsIo.out[0]).toContain('92 / 100');
    expect(statsIo.out[0]).toContain('14,560');
    expect(statsIo.out[0]).toContain('TypeScript, Rust');

    const streakIo = createIoCapture(fetchMock);
    await createCliProgram(streakIo.deps).parseAsync(
      ['streak', '@octocat', '--api-url', 'https://example.test'],
      { from: 'user' },
    );
    expect(streakIo.exitCode).toBe(0);
    expect(streakIo.out[0]).toContain('Current Streak');
    expect(streakIo.out[0]).toContain('14 days');
    expect(streakIo.out[0]).toContain('31 days');
    expect(streakIo.out[0]).toContain('Active');

    const rankIo = createIoCapture(fetchMock);
    await createCliProgram(rankIo.deps).parseAsync(
      ['rank', 'octocat', '--api-url', 'https://example.test'],
      { from: 'user' },
    );
    expect(rankIo.exitCode).toBe(0);
    expect(rankIo.out[0]).toContain('Global Rank');
    expect(rankIo.out[0]).toContain('Top 0.1% Worldwide');
    expect(rankIo.out[0]).toContain('Top 0.1%');
  });

  it('outputs valid and stable JSON for stats, streak, and rank with --json', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify(SAMPLE_DEVELOPER), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const statsIo = createIoCapture(fetchMock);
    await runDeveloperCommand('stats', 'octocat', { json: true }, statsIo.deps);
    expect(statsIo.exitCode).toBe(0);
    expect(JSON.parse(statsIo.out[0])).toEqual({
      username: 'octocat',
      name: 'The Octocat',
      score: 92,
      rank: { title: 'Top 0.1% Worldwide', percentile: 0.1 },
      persona: 'Open Source Hero',
      habit: 'Night Owl',
      streak: { current: 14, peak: 31, source: 'deno' },
      stats: {
        totalCommits: 14560,
        totalPRs: 42,
        totalReviews: 19,
        totalIssues: 12,
        totalStars: 22992,
        followers: 25701,
        repos: 8,
        linesAdded: 1557920,
        linesDeleted: 29120,
      },
      topLanguages: [
        { name: 'TypeScript', count: 14 },
        { name: 'Rust', count: 5 },
      ],
    });

    const streakIo = createIoCapture(fetchMock);
    await runDeveloperCommand('streak', 'octocat', { json: true }, streakIo.deps);
    expect(streakIo.exitCode).toBe(0);
    expect(JSON.parse(streakIo.out[0])).toEqual({
      username: 'octocat',
      name: 'The Octocat',
      currentStreak: 14,
      peakStreak: 31,
      active: true,
      habit: 'Night Owl',
      source: 'deno',
    });

    const rankIo = createIoCapture(fetchMock);
    await runDeveloperCommand('rank', 'octocat', { json: true }, rankIo.deps);
    expect(rankIo.exitCode).toBe(0);
    expect(JSON.parse(rankIo.out[0])).toEqual({
      username: 'octocat',
      name: 'The Octocat',
      score: 92,
      rankTitle: 'Top 0.1% Worldwide',
      percentile: 0.1,
      tier: 'Open Source Hero',
    });
  });

  it('prints a clear error and exits non-zero for an unknown user (404)', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const io = createIoCapture(fetchMock);
    const ok = await runDeveloperCommand('stats', 'missing-dev-404', {}, io.deps);

    expect(ok).toBe(false);
    expect(io.exitCode).toBe(1);
    expect(io.out).toHaveLength(0);
    expect(io.err[0]).toContain('User "@missing-dev-404" not found.');
  });

  it('returns a non-zero exit code on network failure', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new Error('ECONNREFUSED');
    });

    const io = createIoCapture(fetchMock);
    const ok = await runDeveloperCommand('rank', 'octocat', {}, io.deps);

    expect(ok).toBe(false);
    expect(io.exitCode).toBe(1);
    expect(io.out).toHaveLength(0);
    expect(io.err[0]).toContain('Network error while fetching data for "@octocat"');
    expect(io.err[0]).toContain('ECONNREFUSED');
  });

  it('returns a non-zero exit code when the request times out', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    );

    const io = createIoCapture(fetchMock);
    const ok = await runDeveloperCommand(
      'streak',
      'octocat',
      { timeout: 25 },
      io.deps,
    );

    expect(ok).toBe(false);
    expect(io.exitCode).toBe(1);
    expect(io.out).toHaveLength(0);
    expect(io.err[0]).toContain('Request timed out after 25ms');
  });
});

describe('Compiled CLI binary execution (dist/main.js)', () => {
  const cliEntrypoint = path.resolve(__dirname, '../../cli/dist/main.js');
  const cliTsconfig = path.resolve(__dirname, '../../cli/tsconfig.json');
  const tscBin = path.resolve(__dirname, '../../node_modules/typescript/bin/tsc');
  let server: http.Server | null = null;
  let baseUrl = '';

  beforeAll(() => {
    execFileSync(process.execPath, [tscBin, '-p', cliTsconfig], {
      stdio: 'pipe',
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
  });

  it('executes compiled bin over HTTP for valid JSON, 404, and timeout with accurate exit codes', async () => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const username = url.searchParams.get('username');

      if (username === 'slowpoke') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(SAMPLE_DEVELOPER));
          }
        }, 500);
        return;
      }

      if (username === 'octocat') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(SAMPLE_DEVELOPER));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    // 1. Known user JSON success
    const { stdout } = await execFileAsync(process.execPath, [
      cliEntrypoint,
      'streak',
      'octocat',
      '--json',
      '--api-url',
      baseUrl,
    ]);
    const parsed = JSON.parse(stdout);
    expect(parsed).toEqual({
      username: 'octocat',
      name: 'The Octocat',
      currentStreak: 14,
      peakStreak: 31,
      active: true,
      habit: 'Night Owl',
      source: 'deno',
    });

    // 2. Unknown user non-zero exit code
    await expect(
      execFileAsync(process.execPath, [
        cliEntrypoint,
        'rank',
        'nobody-here',
        '--api-url',
        baseUrl,
      ]),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('User "@nobody-here" not found.'),
    });

    // 3. Timeout non-zero exit code
    await expect(
      execFileAsync(process.execPath, [
        cliEntrypoint,
        'stats',
        'slowpoke',
        '--timeout',
        '50',
        '--api-url',
        baseUrl,
      ]),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('Request timed out after 50ms'),
    });
  });
});
