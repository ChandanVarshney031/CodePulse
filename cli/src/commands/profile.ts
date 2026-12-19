export const DEFAULT_API_URL =
  process.env.CODEPULSE_API_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://code-pulse-three.vercel.app';

export const DEFAULT_TIMEOUT_MS = 10_000;

const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

export type DeveloperCommandKind = 'stats' | 'streak' | 'rank';

export type CliErrorKind =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'RATE_LIMIT'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'HTTP'
  | 'INVALID_RESPONSE';

export class CliCommandError extends Error {
  public readonly kind: CliErrorKind;
  public readonly exitCode: number;

  constructor(kind: CliErrorKind, message: string, exitCode = 1) {
    super(message);
    this.name = 'CliCommandError';
    this.kind = kind;
    this.exitCode = exitCode;
  }
}

export interface DeveloperApiPayload {
  id?: string;
  username: string;
  name?: string;
  score?: number;
  persona?: {
    title?: string;
    iconName?: string;
    type?: string;
  };
  habit?: {
    title?: string;
    iconName?: string;
  };
  globalRank?: {
    title?: string;
    percentile?: number;
    color?: string;
  };
  topLanguages?: Array<{ name: string; count: number }>;
  streakSource?: string;
  stats?: {
    totalCommits?: number;
    totalPRs?: number;
    totalReviews?: number;
    totalIssues?: number;
    totalStars?: number;
    followers?: number;
    streak?: number;
    peakStreak?: number;
    repos?: number;
    linesAdded?: number;
    linesDeleted?: number;
  };
  error?: string;
  message?: string;
  data?: DeveloperApiPayload;
}

export interface StatsReport {
  username: string;
  name: string;
  score: number;
  rank: {
    title: string;
    percentile: number;
  };
  persona: string;
  habit: string;
  streak: {
    current: number;
    peak: number;
    source: string;
  };
  stats: {
    totalCommits: number;
    totalPRs: number;
    totalReviews: number;
    totalIssues: number;
    totalStars: number;
    followers: number;
    repos: number;
    linesAdded: number;
    linesDeleted: number;
  };
  topLanguages: Array<{ name: string; count: number }>;
}

export interface StreakReport {
  username: string;
  name: string;
  currentStreak: number;
  peakStreak: number;
  active: boolean;
  habit: string;
  source: string;
}

export interface RankReport {
  username: string;
  name: string;
  score: number;
  rankTitle: string;
  percentile: number;
  tier: string;
}

export interface DeveloperCommandOptions {
  json?: boolean;
  apiUrl?: string;
  timeout?: string | number;
}

export interface CliRuntimeDeps {
  fetchImpl?: typeof fetch;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  exitWithCode?: (code: number) => void;
}

export function normalizeUsername(rawUsername: string): string {
  const cleaned = (rawUsername || '').trim().replace(/^@/, '');
  if (!cleaned || !GITHUB_USERNAME_REGEX.test(cleaned)) {
    throw new CliCommandError(
      'VALIDATION',
      `Invalid GitHub username "${rawUsername}". Provide a valid GitHub handle.`,
      1,
    );
  }
  return cleaned;
}

export function parseTimeoutMs(rawTimeout?: string | number): number {
  if (rawTimeout === undefined || rawTimeout === null || rawTimeout === '') {
    return DEFAULT_TIMEOUT_MS;
  }
  const parsed =
    typeof rawTimeout === 'number' ? rawTimeout : Number(String(rawTimeout).trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new CliCommandError(
      'VALIDATION',
      `Invalid timeout "${rawTimeout}". Timeout must be a positive number of milliseconds.`,
      1,
    );
  }
  return Math.floor(parsed);
}

export function buildDeveloperEndpoint(apiUrl: string, username: string): string {
  const base = (apiUrl || DEFAULT_API_URL).trim().replace(/\/+$/, '');
  if (!base) {
    throw new CliCommandError(
      'VALIDATION',
      'API URL cannot be empty. Pass --api-url <url> or set CODEPULSE_API_URL.',
      1,
    );
  }

  const encoded = encodeURIComponent(username);
  if (base.endsWith('/api/github/developer') || base.endsWith('/github/developer')) {
    return `${base}?username=${encoded}`;
  }
  if (base.endsWith('/api/v1') || base.endsWith('/api')) {
    return `${base}/github/developer?username=${encoded}`;
  }
  return `${base}/api/github/developer?username=${encoded}`;
}

function asNonNegativeNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function extractErrorMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim();
  }
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }
  return undefined;
}

export async function fetchDeveloperProfile(
  rawUsername: string,
  options: {
    apiUrl?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<DeveloperApiPayload> {
  const username = normalizeUsername(rawUsername);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    throw new CliCommandError(
      'NETWORK',
      'Fetch API is unavailable in this Node.js runtime. Use Node 18+ or provide a fetch implementation.',
      1,
    );
  }

  const endpoint = buildDeveloperEndpoint(
    options.apiUrl ||
      process.env.CODEPULSE_API_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      DEFAULT_API_URL,
    username,
  );

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'codepulse-cli/1.0.0',
      },
      signal: controller.signal,
    });
  } catch (err: unknown) {
    const isAbortError =
      timedOut ||
      (err instanceof Error &&
        (err.name === 'AbortError' || err.name === 'TimeoutError'));

    if (isAbortError) {
      throw new CliCommandError(
        'TIMEOUT',
        `Request timed out after ${timeoutMs}ms while fetching data for "@${username}".`,
        1,
      );
    }

    const detail = err instanceof Error ? err.message : String(err);
    throw new CliCommandError(
      'NETWORK',
      `Network error while fetching data for "@${username}": ${detail}`,
      1,
    );
  } finally {
    clearTimeout(timer);
  }

  let parsedBody: unknown;
  try {
    parsedBody = await response.json();
  } catch {
    if (response.status === 404) {
      throw new CliCommandError('NOT_FOUND', `User "@${username}" not found.`, 1);
    }
    if (!response.ok) {
      throw new CliCommandError(
        'HTTP',
        `Request failed for "@${username}" (HTTP ${response.status}).`,
        1,
      );
    }
    throw new CliCommandError(
      'INVALID_RESPONSE',
      `Received invalid JSON response from ${endpoint}.`,
      1,
    );
  }

  if (response.status === 404) {
    throw new CliCommandError('NOT_FOUND', `User "@${username}" not found.`, 1);
  }

  if (response.status === 429) {
    throw new CliCommandError(
      'RATE_LIMIT',
      `Rate limit exceeded (HTTP 429) while fetching "@${username}". Please try again shortly.`,
      1,
    );
  }

  if (!response.ok) {
    const detail = extractErrorMessage(parsedBody) || response.statusText || 'Unknown error';
    throw new CliCommandError(
      'HTTP',
      `Failed to fetch "@${username}" (HTTP ${response.status}): ${detail}`,
      1,
    );
  }

  if (!parsedBody || typeof parsedBody !== 'object') {
    throw new CliCommandError(
      'INVALID_RESPONSE',
      `Unexpected response payload for "@${username}".`,
      1,
    );
  }

  const rawRecord = parsedBody as DeveloperApiPayload;
  const profile =
    !rawRecord.stats && rawRecord.data && typeof rawRecord.data === 'object'
      ? rawRecord.data
      : rawRecord;

  if (profile.error && profile.error.toLowerCase().includes('not found')) {
    throw new CliCommandError('NOT_FOUND', `User "@${username}" not found.`, 1);
  }

  if (!profile.username || !profile.stats || typeof profile.stats !== 'object') {
    throw new CliCommandError(
      'INVALID_RESPONSE',
      `Developer metrics payload is missing required fields for "@${username}".`,
      1,
    );
  }

  return profile;
}

export function buildStatsReport(profile: DeveloperApiPayload): StatsReport {
  const stats = profile.stats ?? {};
  const languages = Array.isArray(profile.topLanguages)
    ? profile.topLanguages
        .filter((item) => item && typeof item.name === 'string')
        .map((item) => ({
          name: item.name,
          count: asNonNegativeNumber(item.count, 0),
        }))
    : [];

  return {
    username: profile.username,
    name: profile.name || profile.username,
    score: asNonNegativeNumber(profile.score, 0),
    rank: {
      title: profile.globalRank?.title || 'Unranked',
      percentile: asNonNegativeNumber(profile.globalRank?.percentile, 100),
    },
    persona: profile.persona?.title || 'Developer',
    habit: profile.habit?.title || 'Unknown',
    streak: {
      current: asNonNegativeNumber(stats.streak, 0),
      peak: asNonNegativeNumber(stats.peakStreak, 0),
      source: profile.streakSource || 'none',
    },
    stats: {
      totalCommits: asNonNegativeNumber(stats.totalCommits, 0),
      totalPRs: asNonNegativeNumber(stats.totalPRs, 0),
      totalReviews: asNonNegativeNumber(stats.totalReviews, 0),
      totalIssues: asNonNegativeNumber(stats.totalIssues, 0),
      totalStars: asNonNegativeNumber(stats.totalStars, 0),
      followers: asNonNegativeNumber(stats.followers, 0),
      repos: asNonNegativeNumber(stats.repos, 0),
      linesAdded: asNonNegativeNumber(stats.linesAdded, 0),
      linesDeleted: asNonNegativeNumber(stats.linesDeleted, 0),
    },
    topLanguages: languages,
  };
}

export function buildStreakReport(profile: DeveloperApiPayload): StreakReport {
  const stats = profile.stats ?? {};
  const currentStreak = asNonNegativeNumber(stats.streak, 0);
  const peakStreak = asNonNegativeNumber(stats.peakStreak, 0);

  return {
    username: profile.username,
    name: profile.name || profile.username,
    currentStreak,
    peakStreak,
    active: currentStreak > 0,
    habit: profile.habit?.title || 'Unknown',
    source: profile.streakSource || 'none',
  };
}

export function buildRankReport(profile: DeveloperApiPayload): RankReport {
  return {
    username: profile.username,
    name: profile.name || profile.username,
    score: asNonNegativeNumber(profile.score, 0),
    rankTitle: profile.globalRank?.title || 'Unranked',
    percentile: asNonNegativeNumber(profile.globalRank?.percentile, 100),
    tier: profile.persona?.title || 'Developer',
  };
}

function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

function formatDays(days: number): string {
  return `${formatCount(days)} ${days === 1 ? 'day' : 'days'}`;
}

export function formatCompactTable(
  heading: string,
  rows: ReadonlyArray<readonly [string, string | number]>,
  headers: readonly [string, string] = ['Metric', 'Value'],
): string {
  const stringRows = rows.map(([k, v]) => [k, String(v)] as const);
  const leftWidth = Math.max(
    headers[0].length,
    ...stringRows.map(([k]) => k.length),
  );
  const rightWidth = Math.max(
    headers[1].length,
    ...stringRows.map(([, v]) => v.length),
  );

  const top = `┌${'─'.repeat(leftWidth + 2)}┬${'─'.repeat(rightWidth + 2)}┐`;
  const sep = `├${'─'.repeat(leftWidth + 2)}┼${'─'.repeat(rightWidth + 2)}┤`;
  const bottom = `└${'─'.repeat(leftWidth + 2)}┴${'─'.repeat(rightWidth + 2)}┘`;
  const formatRow = (left: string, right: string) =>
    `│ ${left.padEnd(leftWidth)} │ ${right.padEnd(rightWidth)} │`;

  return [
    heading,
    top,
    formatRow(headers[0], headers[1]),
    sep,
    ...stringRows.map(([k, v]) => formatRow(k, v)),
    bottom,
  ].join('\n');
}

export function formatStatsTable(report: StatsReport): string {
  const languagesText =
    report.topLanguages.length > 0
      ? report.topLanguages.map((lang) => lang.name).join(', ')
      : 'None';

  return formatCompactTable(
    `@${report.username} — ${report.name} (${report.persona})`,
    [
      ['Pulse Score', `${report.score} / 100`],
      ['Global Rank', `${report.rank.title} (${report.rank.percentile}%)`],
      ['Current Streak', formatDays(report.streak.current)],
      ['Peak Streak', formatDays(report.streak.peak)],
      ['Commits', formatCount(report.stats.totalCommits)],
      ['Pull Requests', formatCount(report.stats.totalPRs)],
      ['Code Reviews', formatCount(report.stats.totalReviews)],
      ['Issues', formatCount(report.stats.totalIssues)],
      ['Stars', formatCount(report.stats.totalStars)],
      ['Repositories', formatCount(report.stats.repos)],
      ['Followers', formatCount(report.stats.followers)],
      ['Coding Habit', report.habit],
      ['Top Languages', languagesText],
    ],
  );
}

export function formatStreakTable(report: StreakReport): string {
  return formatCompactTable(`@${report.username} — ${report.name}`, [
    ['Current Streak', formatDays(report.currentStreak)],
    ['Peak Streak', formatDays(report.peakStreak)],
    ['Status', report.active ? 'Active' : 'Inactive'],
    ['Coding Habit', report.habit],
  ]);
}

export function formatRankTable(report: RankReport): string {
  return formatCompactTable(`@${report.username} — ${report.name}`, [
    ['Pulse Score', `${report.score} / 100`],
    ['Global Rank', report.rankTitle],
    ['Percentile', `Top ${report.percentile}%`],
    ['Tier', report.tier],
  ]);
}

export async function runDeveloperCommand(
  kind: DeveloperCommandKind,
  rawUsername: string,
  options: DeveloperCommandOptions = {},
  deps: CliRuntimeDeps = {},
): Promise<boolean> {
  const stdout = deps.stdout ?? ((msg: string) => console.log(msg));
  const stderr = deps.stderr ?? ((msg: string) => console.error(msg));
  const exitWithCode =
    deps.exitWithCode ??
    ((code: number) => {
      process.exitCode = code;
    });

  try {
    const timeoutMs = parseTimeoutMs(options.timeout);
    const profile = await fetchDeveloperProfile(rawUsername, {
      apiUrl: options.apiUrl,
      timeoutMs,
      fetchImpl: deps.fetchImpl,
    });

    const report =
      kind === 'stats'
        ? buildStatsReport(profile)
        : kind === 'streak'
          ? buildStreakReport(profile)
          : buildRankReport(profile);

    if (options.json) {
      stdout(JSON.stringify(report, null, 2));
    } else if (kind === 'stats') {
      stdout(formatStatsTable(report as StatsReport));
    } else if (kind === 'streak') {
      stdout(formatStreakTable(report as StreakReport));
    } else {
      stdout(formatRankTable(report as RankReport));
    }

    return true;
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : `Unexpected error: ${String(err)}`;
    const code = err instanceof CliCommandError ? err.exitCode : 1;
    stderr(`Error: ${message}`);
    exitWithCode(code);
    return false;
  }
}
