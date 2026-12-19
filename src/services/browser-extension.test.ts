import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  buildProfileApiUrl,
  detectGitHubTheme,
  extractGitHubUsername,
  fetchPublicCodePulseProfile,
  normalizeCodePulseProfile,
} from '../../extensions/browser/src/shared/api';
import {
  clearProfileCache,
  loadSettings,
  saveSettings,
} from '../../extensions/browser/src/shared/storage';
import { resolveProfileRequest } from '../../extensions/browser/src/background';
import {
  createOverlayController,
  OVERLAY_HOST_ID,
  removeOverlayCard,
  updateOverlayTheme,
} from '../../extensions/browser/src/content';

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    store,
    async get(keys?: string | string[] | null) {
      if (keys === null || keys === undefined) {
        return Object.fromEntries(store.entries());
      }
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) {
        if (store.has(k)) out[k] = store.get(k);
      }
      return out;
    },
    async set(items: Record<string, unknown>) {
      for (const [k, v] of Object.entries(items)) {
        store.set(k, v);
      }
    },
    async remove(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        store.delete(k);
      }
    },
  };
}

const SAMPLE_DEVELOPER_RESPONSE = {
  id: '583231',
  username: 'octocat',
  name: 'The Octocat',
  score: 94,
  persona: { title: 'Open Source Hero' },
  habit: { title: 'Night Owl' },
  globalRank: { title: 'Top 0.1% Worldwide', percentile: 0.1 },
  stats: {
    totalCommits: 4200,
    totalStars: 1950,
    totalPRs: 32,
    streak: 9,
    peakStreak: 27,
  },
};

describe('CodePulse Browser Extension (Chrome & Firefox)', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-color-mode');
    document.documentElement.removeAttribute('data-dark-theme');
  });

  describe('Route & Privacy Guards', () => {
    it('extracts usernames strictly from GitHub profile URLs and skips reserved/repo routes', () => {
      expect(extractGitHubUsername('/octocat')).toBe('octocat');
      expect(extractGitHubUsername('/torvalds/')).toBe('torvalds');
      expect(extractGitHubUsername('/octo-cat?tab=repositories')).toBe('octo-cat');

      expect(extractGitHubUsername('/')).toBeNull();
      expect(extractGitHubUsername('/settings')).toBeNull();
      expect(extractGitHubUsername('/explore')).toBeNull();
      expect(extractGitHubUsername('/orgs')).toBeNull();
      expect(extractGitHubUsername('/octocat/Hello-World')).toBeNull();
      expect(extractGitHubUsername('/orgs/github/people')).toBeNull();
    });

    it('fetches public stats with credentials omitted and zero auth headers or tokens', async () => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify(SAMPLE_DEVELOPER_RESPONSE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const profile = await fetchPublicCodePulseProfile(
        'octocat',
        'https://code-pulse-three.vercel.app',
        fetchMock,
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, init] = fetchMock.mock.calls[0];
      expect(calledUrl).toBe(
        'https://code-pulse-three.vercel.app/api/github/developer?username=octocat',
      );
      expect(init?.credentials).toBe('omit');
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.Authorization).toBeUndefined();
      expect(headers.Cookie).toBeUndefined();

      expect(profile?.score).toBe(94);
      expect(profile?.currentStreak).toBe(9);
      expect(profile?.rankTitle).toBe('Top 0.1% Worldwide');
    });

    it('supports backend /api/v1/users/:username payloads and returns null on missing profiles', async () => {
      expect(
        buildProfileApiUrl('http://localhost:3001/api/v1', 'dev-user'),
      ).toBe('http://localhost:3001/api/v1/users/dev-user');

      const backendNormalized = normalizeCodePulseProfile(
        {
          username: 'dev-user',
          name: 'Dev User',
          rating: { overallScore: 78, tier: 'Consistent Coder', percentile: 12 },
          stats: { streak: 5, peakStreak: 15, totalCommits: 310, totalStars: 40, totalPRs: 9 },
        },
        'http://localhost:3001/api/v1',
      );
      expect(backendNormalized).toMatchObject({
        username: 'dev-user',
        score: 78,
        currentStreak: 5,
        peakStreak: 15,
      });

      const fetch404 = vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }),
      );
      await expect(
        fetchPublicCodePulseProfile('unknown-dev', undefined, fetch404),
      ).resolves.toBeNull();
    });
  });

  describe('Short-lived Cache & Options', () => {
    it('caches public profiles briefly and skips fetch on cache hits until TTL expires', async () => {
      const storage = createMemoryStorage();
      let nowMs = 1_000_000;
      const fetchMock = vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify(SAMPLE_DEVELOPER_RESPONSE), { status: 200 }),
      );

      // First fetch hits API
      const first = await resolveProfileRequest('octocat', {
        storage,
        fetchImpl: fetchMock,
        now: () => nowMs,
      });
      expect(first.found).toBe(true);
      expect(first.fromCache).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Second fetch 30s later uses cache
      nowMs += 30_000;
      const second = await resolveProfileRequest('octocat', {
        storage,
        fetchImpl: fetchMock,
        now: () => nowMs,
      });
      expect(second.found).toBe(true);
      expect(second.fromCache).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // After 6 minutes (> 5m TTL), cache expires and refetches
      nowMs += 6 * 60 * 1000;
      const third = await resolveProfileRequest('octocat', {
        storage,
        fetchImpl: fetchMock,
        now: () => nowMs,
      });
      expect(third.fromCache).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Clear cache removes only cache entries, keeping settings intact
      await saveSettings({ enabled: true }, storage);
      const removed = await clearProfileCache(storage);
      expect(removed).toBe(1);
      expect((await loadSettings(storage)).enabled).toBe(true);
    });

    it('returns enabled: false and avoids fetching when disabled in extension options', async () => {
      const storage = createMemoryStorage();
      await saveSettings({ enabled: false }, storage);
      const fetchMock = vi.fn<typeof fetch>();

      const res = await resolveProfileRequest('octocat', {
        storage,
        fetchImpl: fetchMock,
      });
      expect(res.enabled).toBe(false);
      expect(res.found).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('DOM Overlay Injection & Light/Dark Themes', () => {
    it('renders Shadow DOM card on profile pages, adapts to light/dark themes, and hides when user is missing', async () => {
      document.documentElement.setAttribute('data-color-mode', 'light');
      document.body.innerHTML = `
        <div class="Layout-sidebar">
          <div class="js-profile-editable-area"></div>
        </div>
      `;

      const profileSummary = normalizeCodePulseProfile(SAMPLE_DEVELOPER_RESPONSE)!;
      let currentPath = '/octocat';
      let responseMode: 'found' | 'missing' | 'disabled' = 'found';

      const controller = createOverlayController({
        doc: document,
        getPathname: () => currentPath,
        fetchProfile: async () => {
          if (responseMode === 'disabled') {
            return { enabled: false, found: false, fromCache: false, profile: null };
          }
          if (responseMode === 'missing') {
            return { enabled: true, found: false, fromCache: false, profile: null };
          }
          return { enabled: true, found: true, fromCache: false, profile: profileSummary };
        },
      });

      await controller.refresh();
      const host = document.getElementById(OVERLAY_HOST_ID);
      expect(host).not.toBeNull();
      expect(host?.getAttribute('data-theme')).toBe('light');
      expect(host?.shadowRoot?.textContent).toContain('CodePulse');
      expect(host?.shadowRoot?.textContent).toContain('94 / 100');
      expect(host?.shadowRoot?.textContent).toContain('Top 0.1% Worldwide');
      expect(host?.shadowRoot?.textContent).toContain('9d (Peak 27d)');

      // Switch GitHub to dark theme and confirm live update
      document.documentElement.setAttribute('data-color-mode', 'dark');
      updateOverlayTheme(document);
      expect(host?.getAttribute('data-theme')).toBe('dark');
      expect(
        host?.shadowRoot?.querySelector('.cp-card')?.getAttribute('data-theme'),
      ).toBe('dark');

      // Test auto color mode detection
      document.documentElement.setAttribute('data-color-mode', 'auto');
      expect(
        detectGitHubTheme(document, () => ({ matches: true })),
      ).toBe('dark');
      expect(
        detectGitHubTheme(document, () => ({ matches: false })),
      ).toBe('light');

      // Navigate to user without CodePulse profile -> card must be hidden
      responseMode = 'missing';
      currentPath = '/no-codepulse-profile';
      await controller.refresh();
      expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();

      // Re-open octocat then disable overlay -> card must be removed
      responseMode = 'found';
      currentPath = '/octocat';
      await controller.refresh();
      expect(document.getElementById(OVERLAY_HOST_ID)).not.toBeNull();

      responseMode = 'disabled';
      await controller.refresh();
      expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();

      removeOverlayCard(document);
    });

    it('never injects the overlay card on GitHub organization pages', async () => {
      document.body.innerHTML = `
        <div itemtype="http://schema.org/Organization">
          <div class="Layout-sidebar">
            <div class="js-profile-editable-area"></div>
          </div>
        </div>
      `;

      const fetchProfile = vi.fn();
      const controller = createOverlayController({
        doc: document,
        getPathname: () => '/vercel',
        fetchProfile,
      });

      await controller.refresh();
      expect(document.getElementById(OVERLAY_HOST_ID)).toBeNull();
      expect(fetchProfile).not.toHaveBeenCalled();
    });
  });

  describe('Chrome & Firefox Build Outputs', () => {
    it('builds valid Chrome and Firefox MV3 bundles with minimal privacy-preserving permissions', () => {
      const extRoot = path.resolve(__dirname, '../../extensions/browser');
      const buildScript = path.join(extRoot, 'scripts', 'build.mjs');
      execFileSync(process.execPath, [buildScript], { stdio: 'pipe' });

      const chromeManifest = JSON.parse(
        fs.readFileSync(path.join(extRoot, 'dist/chrome/manifest.json'), 'utf-8'),
      );
      const firefoxManifest = JSON.parse(
        fs.readFileSync(path.join(extRoot, 'dist/firefox/manifest.json'), 'utf-8'),
      );

      expect(chromeManifest.manifest_version).toBe(3);
      expect(chromeManifest.permissions).toEqual(['storage']);
      expect(chromeManifest.background.service_worker).toBe('background.js');
      expect(chromeManifest.options_ui.page).toBe('options.html');

      expect(firefoxManifest.manifest_version).toBe(3);
      expect(firefoxManifest.permissions).toEqual(['storage']);
      expect(firefoxManifest.background.scripts).toEqual(['background.js']);
      expect(firefoxManifest.browser_specific_settings.gecko.id).toBeTruthy();

      for (const target of ['chrome', 'firefox']) {
        for (const file of [
          'background.js',
          'content.js',
          'options.html',
          'options.css',
          'options.js',
          'popup.html',
          'popup.js',
          'icons/icon16.png',
          'icons/icon48.png',
          'icons/icon128.png',
        ]) {
          expect(
            fs.existsSync(path.join(extRoot, 'dist', target, file)),
          ).toBe(true);
        }
      }
    });
  });
});
