import { sanitizeApiBaseUrl } from './shared/api';
import {
  clearProfileCache,
  loadSettings,
  saveSettings,
} from './shared/storage';
import { DEFAULT_API_BASE_URL, DEFAULT_CACHE_TTL_MS } from './shared/types';

async function initOptionsPage(): Promise<void> {
  const enabledToggle = document.getElementById(
    'enabledToggle',
  ) as HTMLInputElement | null;
  const apiBaseUrlInput = document.getElementById(
    'apiBaseUrlInput',
  ) as HTMLInputElement | null;
  const cacheTtlMinutesInput = document.getElementById(
    'cacheTtlMinutesInput',
  ) as HTMLInputElement | null;
  const saveButton = document.getElementById('saveButton');
  const clearCacheButton = document.getElementById('clearCacheButton');
  const statusEl = document.getElementById('statusMessage');

  if (
    !enabledToggle ||
    !apiBaseUrlInput ||
    !cacheTtlMinutesInput ||
    !saveButton ||
    !clearCacheButton ||
    !statusEl
  ) {
    return;
  }

  const showStatus = (message: string) => {
    statusEl.textContent = message;
  };

  const settings = await loadSettings();
  enabledToggle.checked = settings.enabled;
  apiBaseUrlInput.value = settings.apiBaseUrl;
  cacheTtlMinutesInput.value = String(
    Math.round(settings.cacheTtlMs / 60_000),
  );

  saveButton.addEventListener('click', async () => {
    const minutes = Number(cacheTtlMinutesInput.value);
    const cacheTtlMs =
      Number.isFinite(minutes) && minutes >= 0
        ? Math.min(minutes, 60) * 60_000
        : DEFAULT_CACHE_TTL_MS;

    const saved = await saveSettings({
      enabled: enabledToggle.checked,
      apiBaseUrl: sanitizeApiBaseUrl(
        apiBaseUrlInput.value || DEFAULT_API_BASE_URL,
      ),
      cacheTtlMs,
    });

    apiBaseUrlInput.value = saved.apiBaseUrl;
    showStatus(
      saved.enabled
        ? 'Settings saved. GitHub profile overlay is enabled.'
        : 'Settings saved. GitHub profile overlay is disabled.',
    );
  });

  clearCacheButton.addEventListener('click', async () => {
    const removed = await clearProfileCache();
    showStatus(`Cleared ${removed} cached profile entr${removed === 1 ? 'y' : 'ies'}.`);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    void initOptionsPage();
  });
}
