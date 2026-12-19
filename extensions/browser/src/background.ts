import {
  fetchPublicCodePulseProfile,
  isCacheEntryFresh,
} from './shared/api';
import {
  clearProfileCache,
  getCachedProfile,
  getLocalStorageArea,
  loadSettings,
  setCachedProfile,
} from './shared/storage';
import {
  type ExtensionMessage,
  type GetProfileResponse,
} from './shared/types';

declare const browser:
  | {
      runtime?: {
        onMessage?: {
          addListener(
            listener: (
              message: ExtensionMessage,
              sender: unknown,
            ) => Promise<unknown> | void,
          ): void;
        };
      };
    }
  | undefined;

declare const chrome:
  | {
      runtime?: {
        onMessage?: {
          addListener(
            listener: (
              message: ExtensionMessage,
              sender: unknown,
              sendResponse: (response?: unknown) => void,
            ) => boolean | void,
          ): void;
        };
      };
    }
  | undefined;

export async function resolveProfileRequest(
  username: string,
  deps: {
    fetchImpl?: typeof fetch;
    storage?: ReturnType<typeof getLocalStorageArea>;
    now?: () => number;
  } = {},
): Promise<GetProfileResponse> {
  const storage = deps.storage ?? getLocalStorageArea();
  const settings = await loadSettings(storage);
  const now = deps.now ? deps.now() : Date.now();

  if (!settings.enabled) {
    return {
      enabled: false,
      found: false,
      fromCache: false,
      profile: null,
    };
  }

  const cached = await getCachedProfile(username, storage);
  if (isCacheEntryFresh(cached, settings.apiBaseUrl, now)) {
    return {
      enabled: true,
      found: cached.found,
      fromCache: true,
      profile: cached.profile,
    };
  }

  try {
    const profile = await fetchPublicCodePulseProfile(
      username,
      settings.apiBaseUrl,
      deps.fetchImpl,
    );
    const found = Boolean(profile);

    if (settings.cacheTtlMs > 0) {
      await setCachedProfile(
        username,
        {
          found,
          apiBaseUrl: settings.apiBaseUrl,
          fetchedAt: now,
          expiresAt: now + settings.cacheTtlMs,
          profile,
        },
        storage,
      );
    }

    return {
      enabled: true,
      found,
      fromCache: false,
      profile,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      enabled: true,
      found: false,
      fromCache: false,
      profile: null,
      error: message,
    };
  }
}

async function handleExtensionMessage(
  message: ExtensionMessage,
): Promise<unknown> {
  if (!message || typeof message !== 'object') return null;

  if (message.type === 'CODEPULSE_GET_PROFILE') {
    return resolveProfileRequest(message.username);
  }

  if (message.type === 'CODEPULSE_CLEAR_CACHE') {
    const clearedCount = await clearProfileCache();
    return { ok: true, clearedCount };
  }

  return null;
}

if (typeof browser !== 'undefined' && browser?.runtime?.onMessage) {
  browser.runtime.onMessage.addListener((message) =>
    handleExtensionMessage(message),
  );
} else if (typeof chrome !== 'undefined' && chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    handleExtensionMessage(message)
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          enabled: true,
          found: false,
          fromCache: false,
          profile: null,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    return true;
  });
}
