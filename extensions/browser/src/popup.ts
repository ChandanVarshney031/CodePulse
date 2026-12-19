import { loadSettings, saveSettings } from './shared/storage';

declare const browser:
  | { runtime?: { openOptionsPage?(): Promise<void> } }
  | undefined;

declare const chrome:
  | { runtime?: { openOptionsPage?(): void } }
  | undefined;

async function initPopup(): Promise<void> {
  const toggle = document.getElementById(
    'popupEnabledToggle',
  ) as HTMLInputElement | null;
  const openOptionsBtn = document.getElementById('openOptionsBtn');

  if (!toggle || !openOptionsBtn) return;

  const settings = await loadSettings();
  toggle.checked = settings.enabled;

  toggle.addEventListener('change', async () => {
    await saveSettings({ enabled: toggle.checked });
  });

  openOptionsBtn.addEventListener('click', () => {
    if (typeof browser !== 'undefined' && browser?.runtime?.openOptionsPage) {
      void browser.runtime.openOptionsPage();
    } else if (typeof chrome !== 'undefined' && chrome?.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    void initPopup();
  });
}
