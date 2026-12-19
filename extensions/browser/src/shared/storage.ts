import {
  CACHE_KEY_PREFIX,
  type CachedProfileEntry,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  SETTINGS_STORAGE_KEY,
} from './types';
import { sanitizeApiBaseUrl } from './api';

interface StorageAreaLike {
  get(keys?: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

interface ChromeStorageAreaCallbackLike {
  get(
    keys: string | string[] | null,
    cb: (items: Record<string, unknown>) => void,
  ): void;
  set(items: Record<string, unknown>, cb?: () => void): void;
  remove(keys: string | string[], cb?: () => void): void;
}

declare const browser:
  | {
      storage?: { local?: StorageAreaLike };
      runtime?: { lastError?: { message?: string } };
    }
  | undefined;

declare const chrome:
  | {
      storage?: { local?: ChromeStorageAreaCallbackLike | StorageAreaLike };
      runtime?: { lastError?: { message?: string } };
    }
  | undefined;

export function getLocalStorageArea(): StorageAreaLike {
  if (typeof browser !== 'undefined' && browser?.storage?.local) {
    return browser.storage.local;
  }

  const chromeLocal =
    typeof chrome !== 'undefined' ? chrome?.storage?.local : undefined;

  if (!chromeLocal) {
    throw new Error('Browser storage.local API is unavailable.');
  }

  return {
    get(keys) {
      return new Promise((resolve, reject) => {
        (chromeLocal as ChromeStorageAreaCallbackLike).get(
          keys ?? null,
          (items) => {
            const err = chrome?.runtime?.lastError;
            if (err) reject(new Error(err.message || 'Storage read failed'));
            else resolve(items || {});
          },
        );
      });
    },
    set(items) {
      return new Promise((resolve, reject) => {
        (chromeLocal as ChromeStorageAreaCallbackLike).set(items, () => {
          const err = chrome?.runtime?.lastError;
          if (err) reject(new Error(err.message || 'Storage write failed'));
          else resolve();
        });
      });
    },
    remove(keys) {
      return new Promise((resolve, reject) => {
        (chromeLocal as ChromeStorageAreaCallbackLike).remove(keys, () => {
          const err = chrome?.runtime?.lastError;
          if (err) reject(new Error(err.message || 'Storage remove failed'));
          else resolve();
        });
      });
    },
  };
}

export function normalizeSettings(raw: unknown): ExtensionSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const ttl =
    typeof obj.cacheTtlMs === 'number' &&
    Number.isFinite(obj.cacheTtlMs) &&
    obj.cacheTtlMs >= 0
      ? obj.cacheTtlMs
      : DEFAULT_SETTINGS.cacheTtlMs;

  return {
    enabled:
      typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_SETTINGS.enabled,
    apiBaseUrl: sanitizeApiBaseUrl(
      typeof obj.apiBaseUrl === 'string' ? obj.apiBaseUrl : undefined,
    ),
    cacheTtlMs: ttl,
  };
}

export async function loadSettings(
  storage: StorageAreaLike = getLocalStorageArea(),
): Promise<ExtensionSettings> {
  const result = await storage.get(SETTINGS_STORAGE_KEY);
  return normalizeSettings(result[SETTINGS_STORAGE_KEY]);
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
  storage: StorageAreaLike = getLocalStorageArea(),
): Promise<ExtensionSettings> {
  const current = await loadSettings(storage);
  const next = normalizeSettings({ ...current, ...partial });
  await storage.set({ [SETTINGS_STORAGE_KEY]: next });
  return next;
}

export function getProfileCacheKey(username: string): string {
  return `${CACHE_KEY_PREFIX}${username.trim().toLowerCase()}`;
}

export async function getCachedProfile(
  username: string,
  storage: StorageAreaLike = getLocalStorageArea(),
): Promise<CachedProfileEntry | null> {
  const key = getProfileCacheKey(username);
  const result = await storage.get(key);
  const entry = result[key];
  if (!entry || typeof entry !== 'object') return null;
  return entry as CachedProfileEntry;
}

export async function setCachedProfile(
  username: string,
  entry: CachedProfileEntry,
  storage: StorageAreaLike = getLocalStorageArea(),
): Promise<void> {
  const key = getProfileCacheKey(username);
  await storage.set({ [key]: entry });
}

export async function clearProfileCache(
  storage: StorageAreaLike = getLocalStorageArea(),
): Promise<number> {
  const all = await storage.get(null);
  const cacheKeys = Object.keys(all).filter((k) =>
    k.startsWith(CACHE_KEY_PREFIX),
  );
  if (cacheKeys.length > 0) {
    await storage.remove(cacheKeys);
  }
  return cacheKeys.length;
}
