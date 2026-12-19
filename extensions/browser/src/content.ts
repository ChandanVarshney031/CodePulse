import {
  detectGitHubTheme,
  extractGitHubUsername,
} from './shared/api';
import {
  type CodePulseProfileSummary,
  type ExtensionMessage,
  type GetProfileResponse,
  SETTINGS_STORAGE_KEY,
} from './shared/types';
import { normalizeSettings } from './shared/storage';

export const OVERLAY_HOST_ID = 'codepulse-profile-overlay-host';

declare const browser:
  | {
      runtime?: {
        sendMessage?(message: ExtensionMessage): Promise<GetProfileResponse>;
      };
      storage?: {
        onChanged?: {
          addListener(
            listener: (
              changes: Record<string, { newValue?: unknown }>,
              areaName: string,
            ) => void,
          ): void;
          removeListener?(
            listener: (
              changes: Record<string, { newValue?: unknown }>,
              areaName: string,
            ) => void,
          ): void;
        };
      };
    }
  | undefined;

declare const chrome:
  | {
      runtime?: {
        lastError?: { message?: string };
        sendMessage?(
          message: ExtensionMessage,
          cb: (response: GetProfileResponse) => void,
        ): void;
      };
      storage?: {
        onChanged?: {
          addListener(
            listener: (
              changes: Record<string, { newValue?: unknown }>,
              areaName: string,
            ) => void,
          ): void;
          removeListener?(
            listener: (
              changes: Record<string, { newValue?: unknown }>,
              areaName: string,
            ) => void,
          ): void;
        };
      };
    }
  | undefined;

const OVERLAY_STYLES = `
:host {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  margin: 12px 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}

.cp-card {
  --cp-bg: #ffffff;
  --cp-surface: #f6f8fa;
  --cp-border: #d0d7de;
  --cp-text: #1f2328;
  --cp-muted: #656d76;
  --cp-accent: #6366f1;
  --cp-accent-soft: rgba(99, 102, 241, 0.12);
  --cp-link: #0969da;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  border: 1px solid var(--cp-border);
  border-radius: 8px;
  background: var(--cp-bg);
  color: var(--cp-text);
  padding: 12px;
  line-height: 1.4;
  font-size: 12px;
  overflow: hidden;
}

.cp-card[data-theme="dark"] {
  --cp-bg: #161b22;
  --cp-surface: #0d1117;
  --cp-border: #30363d;
  --cp-text: #e6edf3;
  --cp-muted: #8b949e;
  --cp-accent: #818cf8;
  --cp-accent-soft: rgba(129, 140, 248, 0.15);
  --cp-link: #58a6ff;
}

.cp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.cp-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 13px;
  min-width: 0;
}

.cp-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--cp-accent);
  flex-shrink: 0;
}

.cp-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--cp-accent);
  background: var(--cp-accent-soft);
  padding: 2px 8px;
  border-radius: 9999px;
  white-space: nowrap;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}

.cp-metric {
  background: var(--cp-surface);
  border: 1px solid var(--cp-border);
  border-radius: 6px;
  padding: 8px;
  min-width: 0;
}

.cp-metric-label {
  font-size: 11px;
  color: var(--cp-muted);
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-metric-value {
  font-size: 13px;
  font-weight: 600;
  color: var(--cp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--cp-border);
  font-size: 11px;
  color: var(--cp-muted);
}

.cp-link {
  color: var(--cp-link);
  text-decoration: none;
  font-weight: 600;
  white-space: nowrap;
}

.cp-link:hover {
  text-decoration: underline;
}
`;

export function sendRuntimeMessage(
  message: ExtensionMessage,
): Promise<GetProfileResponse> {
  if (typeof browser !== 'undefined' && browser?.runtime?.sendMessage) {
    return browser.runtime.sendMessage(message);
  }
  if (typeof chrome !== 'undefined' && chrome?.runtime?.sendMessage) {
    return new Promise((resolve, reject) => {
      chrome.runtime!.sendMessage!(message, (response) => {
        const err = chrome?.runtime?.lastError;
        if (err) reject(new Error(err.message || 'Runtime message failed'));
        else resolve(response);
      });
    });
  }
  return Promise.reject(new Error('Extension runtime messaging is unavailable.'));
}

/**
 * Finds a safe anchor element inside a GitHub user profile sidebar without
 * disrupting repositories, organizations, or mobile stacked layouts.
 */
export function findProfileAnchor(doc: Document): HTMLElement | null {
  if (doc.querySelector('[itemtype="http://schema.org/Organization"]')) {
    return null;
  }

  const candidates = [
    '.js-profile-editable-area',
    '[data-testid="profile-side-panel"]',
    '.Layout-sidebar .h-card',
    '.Layout-sidebar',
  ];

  for (const selector of candidates) {
    const el = doc.querySelector<HTMLElement>(selector);
    if (el) return el;
  }

  return null;
}

export function removeOverlayCard(doc: Document): void {
  const existing = doc.getElementById(OVERLAY_HOST_ID);
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }
}

export function updateOverlayTheme(
  doc: Document,
  matchMediaImpl?: (query: string) => { matches: boolean },
): void {
  const host = doc.getElementById(OVERLAY_HOST_ID);
  if (!host) return;
  const theme = detectGitHubTheme(doc, matchMediaImpl);
  host.setAttribute('data-theme', theme);
  const card = host.shadowRoot?.querySelector<HTMLElement>('.cp-card');
  if (card) {
    card.setAttribute('data-theme', theme);
  }
}

function createMetricBox(
  doc: Document,
  label: string,
  value: string,
): HTMLElement {
  const box = doc.createElement('div');
  box.className = 'cp-metric';

  const labelEl = doc.createElement('div');
  labelEl.className = 'cp-metric-label';
  labelEl.textContent = label;

  const valueEl = doc.createElement('div');
  valueEl.className = 'cp-metric-value';
  valueEl.textContent = value;

  box.appendChild(labelEl);
  box.appendChild(valueEl);
  return box;
}

function formatCompactNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export function renderOverlayCard(
  doc: Document,
  anchor: HTMLElement,
  profile: CodePulseProfileSummary,
  theme: 'light' | 'dark',
): HTMLElement {
  removeOverlayCard(doc);

  const host = doc.createElement('div');
  host.id = OVERLAY_HOST_ID;
  host.setAttribute('data-username', profile.username);
  host.setAttribute('data-theme', theme);

  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = doc.createElement('style');
  styleEl.textContent = OVERLAY_STYLES;
  shadow.appendChild(styleEl);

  const card = doc.createElement('section');
  card.className = 'cp-card';
  card.setAttribute('data-theme', theme);
  card.setAttribute('aria-label', `CodePulse stats for ${profile.username}`);

  const header = doc.createElement('div');
  header.className = 'cp-header';

  const brand = doc.createElement('div');
  brand.className = 'cp-brand';
  const dot = doc.createElement('span');
  dot.className = 'cp-dot';
  const title = doc.createElement('span');
  title.textContent = 'CodePulse';
  brand.appendChild(dot);
  brand.appendChild(title);

  const badge = doc.createElement('span');
  badge.className = 'cp-badge';
  badge.textContent = profile.personaTitle;

  header.appendChild(brand);
  header.appendChild(badge);
  card.appendChild(header);

  const grid = doc.createElement('div');
  grid.className = 'cp-grid';
  grid.appendChild(createMetricBox(doc, 'Pulse Score', `${profile.score} / 100`));
  grid.appendChild(createMetricBox(doc, 'Global Rank', profile.rankTitle));
  grid.appendChild(
    createMetricBox(
      doc,
      'Streak',
      `${profile.currentStreak}d (Peak ${profile.peakStreak}d)`,
    ),
  );
  grid.appendChild(
    createMetricBox(
      doc,
      'Commits / Stars',
      `${formatCompactNumber(profile.totalCommits)} / ${formatCompactNumber(profile.totalStars)}`,
    ),
  );
  card.appendChild(grid);

  const footer = doc.createElement('div');
  footer.className = 'cp-footer';

  const habitSpan = doc.createElement('span');
  habitSpan.textContent = profile.habitTitle;

  const link = doc.createElement('a');
  link.className = 'cp-link';
  link.href = profile.profileUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Open in CodePulse →';

  footer.appendChild(habitSpan);
  footer.appendChild(link);
  card.appendChild(footer);

  shadow.appendChild(card);
  anchor.appendChild(host);
  return host;
}

export interface OverlayControllerDeps {
  doc?: Document;
  getPathname?: () => string;
  fetchProfile?: (username: string) => Promise<GetProfileResponse>;
  matchMediaImpl?: (query: string) => { matches: boolean };
}

export function createOverlayController(deps: OverlayControllerDeps = {}) {
  const doc = deps.doc ?? document;
  const getPathname = deps.getPathname ?? (() => window.location.pathname);
  const fetchProfile =
    deps.fetchProfile ??
    ((username: string) =>
      sendRuntimeMessage({ type: 'CODEPULSE_GET_PROFILE', username }));

  let refreshSeq = 0;

  async function refresh(): Promise<void> {
    const seq = ++refreshSeq;
    const username = extractGitHubUsername(getPathname());
    if (!username) {
      removeOverlayCard(doc);
      return;
    }

    const anchor = findProfileAnchor(doc);
    if (!anchor) {
      removeOverlayCard(doc);
      return;
    }

    let response: GetProfileResponse;
    try {
      response = await fetchProfile(username);
    } catch {
      if (seq === refreshSeq) {
        removeOverlayCard(doc);
      }
      return;
    }

    // Abort stale async responses if user navigated away mid-request
    if (seq !== refreshSeq) return;

    if (!response.enabled || !response.found || !response.profile) {
      removeOverlayCard(doc);
      return;
    }

    const currentAnchor = findProfileAnchor(doc);
    if (!currentAnchor) {
      removeOverlayCard(doc);
      return;
    }

    const theme = detectGitHubTheme(doc, deps.matchMediaImpl);
    renderOverlayCard(doc, currentAnchor, response.profile, theme);
  }

  return { refresh };
}

function bootstrapContentScript(): void {
  const controller = createOverlayController();
  let lastHref = window.location.href;

  void controller.refresh();

  document.addEventListener('turbo:load', () => {
    void controller.refresh();
  });
  document.addEventListener('pjax:end', () => {
    void controller.refresh();
  });
  window.addEventListener('popstate', () => {
    void controller.refresh();
  });

  // Watch SPA route changes and GitHub light/dark theme attribute switches
  const observer = new MutationObserver(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      void controller.refresh();
      return;
    }
    updateOverlayTheme(document);
  });

  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-color-mode', 'data-dark-theme', 'data-light-theme'],
    childList: true,
    subtree: true,
  });

  const mediaQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', () => updateOverlayTheme(document));
  }

  const storageOnChanged =
    (typeof browser !== 'undefined' && browser?.storage?.onChanged) ||
    (typeof chrome !== 'undefined' && chrome?.storage?.onChanged) ||
    null;

  if (storageOnChanged) {
    storageOnChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (SETTINGS_STORAGE_KEY in changes) {
        const nextSettings = normalizeSettings(
          changes[SETTINGS_STORAGE_KEY]?.newValue,
        );
        if (!nextSettings.enabled) {
          removeOverlayCard(document);
        } else {
          void controller.refresh();
        }
      }
    });
  }
}

if (
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  window.location?.hostname === 'github.com'
) {
  bootstrapContentScript();
}
