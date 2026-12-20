import type { Page } from '@playwright/test';

export type VisualTheme = 'dark' | 'light';

export const FROZEN_NOW_ISO = '2026-12-15T12:00:00.000Z';

const PLACEHOLDER_AVATAR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="24" fill="#4f46e5"/><circle cx="48" cy="38" r="16" fill="#e0e7ff"/><path d="M22 80c4-14 14-22 26-22s22 8 26 22" fill="#e0e7ff"/></svg>';

const CONTRIBUTION_DAYS = Array.from({ length: 30 }, (_, idx) => {
  const day = String(idx + 1).padStart(2, '0');
  const count = (idx % 5) + 1;
  return {
    date: `2026-11-${day}`,
    count,
    level: Math.min(4, count) as 0 | 1 | 2 | 3 | 4,
  };
});

export const MOCK_USER = {
  id: 'user-visual-1',
  githubId: '583231',
  username: 'octocat',
  name: 'The Octocat',
  avatar: '/logo.png',
  bio: 'Open source maintainer building fast developer tooling and distributed systems.',
  location: 'San Francisco, CA',
  company: 'GitHub',
  website: 'https://code-pulse-three.vercel.app',
  githubUrl: 'https://github.com/octocat',
  joinedAt: '2021-01-15T00:00:00.000Z',
  isOnline: true,
  rating: {
    overall: 94,
    level: 28,
    xp: 18450,
    xpToNextLevel: 20000,
    rank: 4,
    totalDevelopers: 12500,
    tier: 'Diamond',
    growthScore: 88,
    streak: 14,
  },
  stats: {
    totalCommits: 1840,
    totalPRs: 96,
    totalIssues: 42,
    totalReviews: 78,
    totalStars: 2450,
    totalForks: 310,
    totalRepos: 24,
    followers: 1280,
    following: 64,
    contributions: 1978,
    streak: 14,
    longestStreak: 32,
    avgCommitsPerDay: 5.0,
    activeDays: 210,
    contributionData: CONTRIBUTION_DAYS,
    commitActivity: [
      { date: '2026-12-09', count: 8 },
      { date: '2026-12-10', count: 12 },
      { date: '2026-12-11', count: 6 },
      { date: '2026-12-12', count: 15 },
      { date: '2026-12-13', count: 9 },
      { date: '2026-12-14', count: 11 },
      { date: '2026-12-15', count: 14 },
    ],
    discussions: {
      started: 8,
      answersGiven: 24,
      acceptedAnswers: 11,
      hasActivity: true,
      trend: [
        { month: 'Jul', started: 1, answersGiven: 3, acceptedAnswers: 1, total: 4 },
        { month: 'Aug', started: 2, answersGiven: 4, acceptedAnswers: 2, total: 6 },
        { month: 'Sep', started: 1, answersGiven: 3, acceptedAnswers: 2, total: 4 },
        { month: 'Oct', started: 2, answersGiven: 5, acceptedAnswers: 2, total: 7 },
        { month: 'Nov', started: 1, answersGiven: 5, acceptedAnswers: 2, total: 6 },
        { month: 'Dec', started: 1, answersGiven: 4, acceptedAnswers: 2, total: 5 },
      ],
    },
  },
  languages: [
    { name: 'TypeScript', color: '#3178c6', percentage: 58, linesOfCode: 42000, repos: 14 },
    { name: 'Rust', color: '#dea584', percentage: 26, linesOfCode: 19000, repos: 6 },
    { name: 'Python', color: '#3572a5', percentage: 16, linesOfCode: 11500, repos: 4 },
  ],
  repositories: [
    {
      id: 'repo-1',
      name: 'pulse-engine',
      fullName: 'octocat/pulse-engine',
      description: 'High-throughput telemetry aggregator for GitHub repositories.',
      language: 'TypeScript',
      languageColor: '#3178c6',
      stars: 1420,
      forks: 190,
      watchers: 120,
      issues: 14,
      pullRequests: 6,
      commits: 640,
      contributors: 18,
      size: 4200,
      createdAt: '2024-03-01T00:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
      topics: ['typescript', 'telemetry'],
      isPrivate: false,
      url: 'https://github.com/octocat/pulse-engine',
    },
    {
      id: 'repo-2',
      name: 'rust-ast-diff',
      fullName: 'octocat/rust-ast-diff',
      description: 'Structural AST diffing CLI for polyglot codebases.',
      language: 'Rust',
      languageColor: '#dea584',
      stars: 1030,
      forks: 120,
      watchers: 85,
      issues: 5,
      pullRequests: 2,
      commits: 410,
      contributors: 9,
      size: 2900,
      createdAt: '2025-01-12T00:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
      topics: ['rust', 'cli'],
      isPrivate: false,
      url: 'https://github.com/octocat/rust-ast-diff',
    },
  ],
  achievements: [
    {
      id: 'ach-1',
      title: 'Pull Request Pioneer',
      description: 'Open 50 pull requests across open-source repositories.',
      icon: 'GitPullRequest',
      category: 'Milestones',
      rarity: 'rare',
      isUnlocked: true,
      unlockedAt: '2026-11-20T00:00:00.000Z',
      progress: 50,
      target: 50,
      xpReward: 300,
    },
    {
      id: 'ach-2',
      title: 'Two-Week Streak',
      description: 'Maintain an active commit streak for 14 consecutive days.',
      icon: 'Flame',
      category: 'Consistency',
      rarity: 'epic',
      isUnlocked: true,
      unlockedAt: '2026-12-14T00:00:00.000Z',
      progress: 14,
      target: 14,
      xpReward: 500,
    },
  ],
  activities: [
    {
      id: 'act-1',
      type: 'commit',
      title: 'Merged performance cache optimization',
      description: 'Reduced proxy cache latency by 35% in pulse-engine.',
      repository: 'octocat/pulse-engine',
      xpEarned: 120,
      createdAt: '2026-12-15T10:30:00.000Z',
    },
    {
      id: 'act-2',
      type: 'pr',
      title: 'Opened PR #412: Add GraphQL discussion metrics',
      description: 'Implemented discussions count & trend aggregation.',
      repository: 'octocat/rust-ast-diff',
      xpEarned: 200,
      createdAt: '2026-12-14T16:15:00.000Z',
    },
  ],
};

export const MOCK_CHALLENGES = [
  {
    id: 'chl-1',
    title: 'Weekly Commit Sprint',
    description: 'Push 20 commits across public repositories this week.',
    type: 'weekly',
    difficulty: 'medium',
    xpReward: 350,
    progress: 14,
    target: 20,
    isCompleted: false,
    expiresAt: '2026-12-20T23:59:59.000Z',
    createdAt: '2026-12-13T00:00:00.000Z',
    icon: 'GitCommit',
    category: 'COMMITS',
  },
  {
    id: 'chl-2',
    title: 'Code Review Guardian',
    description: 'Complete 5 thoughtful pull request reviews.',
    type: 'daily',
    difficulty: 'easy',
    xpReward: 150,
    progress: 3,
    target: 5,
    isCompleted: false,
    expiresAt: '2026-12-16T00:00:00.000Z',
    createdAt: '2026-12-15T00:00:00.000Z',
    icon: 'GitPullRequest',
    category: 'REVIEWS',
  },
];

export const MOCK_LEADERBOARD = [
  {
    id: 'lb-1',
    githubId: '1024025',
    username: 'torvalds',
    name: 'Linus Torvalds',
    avatar: '/logo.png',
    avatarUrl: '/logo.png',
    country: 'United States',
    publicRepos: 12,
    followers: 225000,
    totalStars: 185000,
    primaryLanguage: 'C',
    score: 99,
    rating: { overall: 99, tier: 'Grandmaster', rank: 1 },
  },
  {
    id: 'lb-2',
    githubId: '583231',
    username: 'octocat',
    name: 'The Octocat',
    avatar: '/logo.png',
    avatarUrl: '/logo.png',
    country: 'United States',
    publicRepos: 24,
    followers: 1280,
    totalStars: 2450,
    primaryLanguage: 'TypeScript',
    score: 94,
    rating: { overall: 94, tier: 'Diamond', rank: 2 },
  },
  {
    id: 'lb-3',
    githubId: '810438',
    username: 'gaearon',
    name: 'Dan Abramov',
    avatar: '/logo.png',
    avatarUrl: '/logo.png',
    country: 'United Kingdom',
    publicRepos: 148,
    followers: 88000,
    totalStars: 95000,
    primaryLanguage: 'JavaScript',
    score: 91,
    rating: { overall: 91, tier: 'Master', rank: 3 },
  },
  {
    id: 'lb-4',
    githubId: '991234',
    username: 'alice_dev',
    name: 'Alice Smith',
    avatar: '/logo.png',
    avatarUrl: '/logo.png',
    country: 'India',
    publicRepos: 42,
    followers: 610,
    totalStars: 980,
    primaryLanguage: 'Rust',
    score: 85,
    rating: { overall: 85, tier: 'Platinum', rank: 4 },
  },
];

export const MOCK_COMPARE_DEVS: Record<string, unknown> = {
  octocat: {
    id: '583231',
    username: 'octocat',
    name: 'The Octocat',
    avatar: '/logo.png',
    bio: 'Open source maintainer building fast developer tooling.',
    location: 'San Francisco',
    joinedAt: 'Jan 2011',
    score: 94,
    persona: { title: 'Open Source Hero', iconName: 'Star', type: 'amber' },
    habit: { title: 'Night Owl', iconName: 'Moon' },
    globalRank: { title: 'Top 0.1% Worldwide', percentile: 0.1, color: 'text-amber-400' },
    frameworks: { React: 12, NextJS: 9, Docker: 7, PostgreSQL: 5 },
    topLanguages: [
      { name: 'TypeScript', count: 14 },
      { name: 'Rust', count: 6 },
      { name: 'Python', count: 4 },
    ],
    stats: {
      totalCommits: 1840,
      totalPRs: 96,
      totalReviews: 78,
      totalIssues: 42,
      totalStars: 2450,
      followers: 1280,
      streak: 14,
      repos: 24,
      peakStreak: 32,
      linesAdded: 84200,
      linesDeleted: 21500,
    },
  },
  torvalds: {
    id: '1024025',
    username: 'torvalds',
    name: 'Linus Torvalds',
    avatar: '/logo.png',
    bio: 'Creator of Linux and Git.',
    location: 'Portland',
    joinedAt: 'Sep 2011',
    score: 99,
    persona: { title: 'Open Source Hero', iconName: 'Star', type: 'amber' },
    habit: { title: 'Consistent Coder', iconName: 'Coffee' },
    globalRank: { title: 'Top 0.1% Worldwide', percentile: 0.1, color: 'text-amber-400' },
    frameworks: { Linux: 20, Git: 18, Docker: 4, PostgreSQL: 2 },
    topLanguages: [
      { name: 'C', count: 10 },
      { name: 'Shell', count: 4 },
    ],
    stats: {
      totalCommits: 9600,
      totalPRs: 34,
      totalReviews: 120,
      totalIssues: 18,
      totalStars: 185000,
      followers: 225000,
      streak: 21,
      repos: 12,
      peakStreak: 64,
      linesAdded: 310000,
      linesDeleted: 140000,
    },
  },
};

export const MOCK_GISTS = {
  username: 'octocat',
  totalGists: 6,
  totalStars: 48,
  topLanguages: [
    { language: 'TypeScript', count: 4 },
    { language: 'Shell', count: 2 },
  ],
  latestGists: [
    {
      id: 'gist-1',
      description: 'Deterministic Playwright visual testing helper',
      htmlUrl: 'https://gist.github.com/octocat/gist-1',
      filesCount: 2,
      primaryLanguage: 'TypeScript',
      languages: ['TypeScript', 'JSON'],
      stars: 26,
      comments: 4,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-12T15:00:00.000Z',
    },
    {
      id: 'gist-2',
      description: 'PostgreSQL materialized view concurrent refresh',
      htmlUrl: 'https://gist.github.com/octocat/gist-2',
      filesCount: 1,
      primaryLanguage: 'SQL',
      languages: ['SQL'],
      stars: 22,
      comments: 2,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-12-08T12:00:00.000Z',
    },
  ],
};

export async function setupVisualTestEnvironment(
  page: Page,
  theme: VisualTheme,
): Promise<void> {
  await page.emulateMedia({
    colorScheme: theme,
    reducedMotion: 'reduce',
  });

  await page.addInitScript(
    ({ initialTheme, frozenIso }: { initialTheme: VisualTheme; frozenIso: string }) => {
      const fixedMs = new Date(frozenIso).getTime();
      const OriginalDate = Date;

      class FrozenDate extends OriginalDate {
        constructor(...args: unknown[]) {
          if (args.length === 0) {
            super(fixedMs);
          } else {
            super(...(args as [string | number | Date]));
          }
        }
        static now() {
          return fixedMs;
        }
      }
      Object.setPrototypeOf(FrozenDate, OriginalDate);
      // Freeze clock timestamps for deterministic relative dates/timers in UI
      (window as unknown as { Date: typeof Date }).Date = FrozenDate as unknown as typeof Date;

      // Prevent OfflineBanner in sandboxed/offline Chromium environments
      try {
        Object.defineProperty(Navigator.prototype, 'onLine', {
          get: () => true,
          configurable: true,
        });
      } catch {
        // Ignore if non-configurable in environment
      }

      localStorage.setItem('devbattle_session_active', '1');
      localStorage.setItem('theme', initialTheme);
      localStorage.setItem(
        'devbattle_user_preferences',
        JSON.stringify({
          appearance: {
            theme: initialTheme,
            accentColor: 'purple',
            colorVisionTheme: 'normal',
            developerTheme: 'default',
            customAccent: null,
            compactTableView: false,
            reducedMotion: true,
            defaultLandingTab: 'dashboard',
          },
          notifications: {
            battleChallenges: true,
            weeklyDigest: true,
            achievementUnlocks: true,
            leaderboardUpdates: false,
            challengeReminders: true,
            productUpdates: true,
          },
        }),
      );
      localStorage.setItem(
        'codepulse_recent_comparisons',
        JSON.stringify([{ u1: 'octocat', u2: 'torvalds' }]),
      );
    },
    { initialTheme: theme, frozenIso: FROZEN_NOW_ISO },
  );

  // Intercept WebSocket polling cleanly so offline CI never hangs
  await page.route('**/socket.io/**', (route) =>
    route.fulfill({ status: 400, contentType: 'application/json', body: '{}' }),
  );

  // Intercept Supabase client checks so no external network calls occur
  await page.route('**/*.supabase.co/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null }),
    }),
  );

  // Replace external GitHub avatars with a crisp deterministic local SVG
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: PLACEHOLDER_AVATAR_SVG,
    }),
  );

  // Mock Next.js GitHub developer proxy
  await page.route('**/api/github/developer**', (route) => {
    const url = new URL(route.request().url());
    const username = (url.searchParams.get('username') || 'octocat').toLowerCase();
    const payload = MOCK_COMPARE_DEVS[username] ?? MOCK_COMPARE_DEVS.octocat;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  // Mock Next.js Gists proxy
  await page.route('**/api/github/gists**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_GISTS),
    }),
  );

  // Mock NestJS backend API routes deterministically (wrapped in TransformInterceptor shape)
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const reply = (payload: unknown) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: payload,
          timestamp: FROZEN_NOW_ISO,
        }),
      });

    if (
      path.endsWith('/users/profile') ||
      path.endsWith('/users/code-with-abhi-i5') ||
      path.endsWith('/users/octocat')
    ) {
      return reply(MOCK_USER);
    }

    if (path.includes('/leaderboards/')) {
      return reply({ data: MOCK_LEADERBOARD, nextCursor: null });
    }

    if (path.includes('/challenges')) {
      return reply(MOCK_CHALLENGES);
    }

    if (path.includes('/battles/head-to-head')) {
      return reply({
        user1Wins: 4,
        user2Wins: 2,
        draws: 1,
        totalMatches: 7,
        latest: {
          date: '2026-12-10T12:00:00.000Z',
          category: 'Algorithms',
          user1Score: 94,
          user2Score: 88,
          winner: 'octocat',
        },
      });
    }

    if (path.includes('/battles/user/')) {
      return reply([]);
    }

    if (path.includes('/friends/status/')) {
      return reply({ isFollowing: false, followersCount: 1280 });
    }

    if (path.includes('/sync/')) {
      return reply({
        lastSyncedAt: '2026-12-15T11:55:00.000Z',
        canSync: true,
        cooldownRemainingMs: 0,
      });
    }

    if (path.includes('/notifications')) {
      return reply([]);
    }

    return reply({});
  });
}

export async function stabilizePageForScreenshot(
  page: Page,
  theme: VisualTheme,
): Promise<void> {
  await page.evaluate((targetTheme: VisualTheme) => {
    const html = document.documentElement;
    html.classList.remove('light', 'dark');
    html.classList.add(targetTheme);
    html.style.colorScheme = targetTheme;
  }, theme);

  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation: none !important;
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition: none !important;
        transition-duration: 0s !important;
        caret-color: transparent !important;
      }
      nextjs-portal,
      [data-nextjs-toast],
      [data-nextjs-dialog-overlay],
      .tsqd-parent-container,
      [aria-label="Open Tanstack query devtools"] {
        display: none !important;
      }
      [aria-label^="Connection:"] {
        visibility: hidden !important;
      }
    `,
  });

  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            }),
      ),
    );
  });

  // Allow Framer Motion AnimatedCounter springs (duration: 1500ms) to settle cleanly
  await page.waitForTimeout(1800);
}
