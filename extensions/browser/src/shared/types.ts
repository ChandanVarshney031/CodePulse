export const DEFAULT_API_BASE_URL = 'https://code-pulse-three.vercel.app';
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const CACHE_KEY_PREFIX = 'codepulse_profile_cache:';
export const SETTINGS_STORAGE_KEY = 'codepulse_extension_settings';

export interface ExtensionSettings {
  enabled: boolean;
  apiBaseUrl: string;
  cacheTtlMs: number;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  apiBaseUrl: DEFAULT_API_BASE_URL,
  cacheTtlMs: DEFAULT_CACHE_TTL_MS,
};

export interface CodePulseProfileSummary {
  username: string;
  name: string;
  score: number;
  rankTitle: string;
  percentile: number;
  personaTitle: string;
  habitTitle: string;
  currentStreak: number;
  peakStreak: number;
  totalCommits: number;
  totalStars: number;
  totalPRs: number;
  profileUrl: string;
}

export interface CachedProfileEntry {
  found: boolean;
  apiBaseUrl: string;
  fetchedAt: number;
  expiresAt: number;
  profile: CodePulseProfileSummary | null;
}

export interface GetProfileRequest {
  type: 'CODEPULSE_GET_PROFILE';
  username: string;
}

export interface ClearCacheRequest {
  type: 'CODEPULSE_CLEAR_CACHE';
}

export type ExtensionMessage = GetProfileRequest | ClearCacheRequest;

export interface GetProfileResponse {
  enabled: boolean;
  found: boolean;
  fromCache: boolean;
  profile: CodePulseProfileSummary | null;
  error?: string;
}
