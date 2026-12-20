import { test, expect, type Page } from '@playwright/test';
import {
  setupVisualTestEnvironment,
  stabilizePageForScreenshot,
  type VisualTheme,
} from './fixtures';

interface VisualPageSpec {
  name: 'dashboard' | 'analytics' | 'compare' | 'leaderboard' | 'profile';
  path: string;
  waitForReady: (page: Page) => Promise<void>;
}

const VISUAL_PAGES: VisualPageSpec[] = [
  {
    name: 'dashboard',
    path: '/dashboard',
    waitForReady: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Dashboard' }),
      ).toBeVisible();
      await expect(page.getByText('Active Quests')).toBeVisible();
    },
  },
  {
    name: 'analytics',
    path: '/analytics',
    waitForReady: async (page) => {
      await expect(
        page.getByRole('heading', { name: /Analytics Hub/i }),
      ).toBeVisible();
      await expect(page.getByText('PR & Review Velocity')).toBeVisible();
    },
  },
  {
    name: 'compare',
    path: '/compare?user1=octocat&user2=torvalds',
    waitForReady: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Compare Developers' }),
      ).toBeVisible();
      await expect(page.getByText('Stats Showdown')).toBeVisible();
      await expect(page.getByText('Linus Torvalds')).toBeVisible();
    },
  },
  {
    name: 'leaderboard',
    path: '/leaderboard',
    waitForReady: async (page) => {
      await expect(page.getByText('Olympic Podium')).toBeVisible();
      await expect(page.getByText('Linus Torvalds').first()).toBeVisible();
    },
  },
  {
    name: 'profile',
    path: '/profile/octocat',
    waitForReady: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'The Octocat' }),
      ).toBeVisible();
      await expect(page.getByText('Developer Rating Score')).toBeVisible();
    },
  },
];

const THEMES: VisualTheme[] = ['dark', 'light'];

test.describe('Visual Regression Baselines (Light & Dark Themes)', () => {
  for (const theme of THEMES) {
    for (const target of VISUAL_PAGES) {
      test(`${target.name} renders consistently in ${theme} theme`, async ({
        page,
      }) => {
        await setupVisualTestEnvironment(page, theme);
        await page.goto(target.path, { waitUntil: 'domcontentloaded' });
        await target.waitForReady(page);
        await stabilizePageForScreenshot(page, theme);

        await expect(page).toHaveScreenshot(`${target.name}-${theme}.png`, {
          fullPage: false,
          animations: 'disabled',
        });
      });
    }
  }
});
