import { createHash } from "node:crypto";

export interface ForceRefreshCheckOptions {
  clientKey: string;
  username: string;
  hasAuthOrSession: boolean;
  requireSession?: boolean;
  cooldownMs?: number;
  nowMs?: number;
}

export type ForceRefreshCheckResult =
  | { allowed: true }
  | { allowed: false; status: 401 | 429; retryAfterSec?: number; message: string };

const DEFAULT_COOLDOWN_MS = 120_000;
const forceRefreshTimestamps = new Map<string, number>();

export function clearForceRefreshStore(): void {
  forceRefreshTimestamps.clear();
}

export function extractClientKey(request: Request): string {
  const auth = request.headers.get("authorization");
  if (auth) {
    const hash = createHash("sha256").update(auth).digest("hex").slice(0, 12);
    return `auth:${hash}`;
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "anonymous-client";
}

export function checkForceRefreshPolicy(
  options: ForceRefreshCheckOptions,
): ForceRefreshCheckResult {
  const {
    clientKey,
    username,
    hasAuthOrSession,
    requireSession = false,
    cooldownMs = DEFAULT_COOLDOWN_MS,
    nowMs = Date.now(),
  } = options;

  if (requireSession && !hasAuthOrSession) {
    return {
      allowed: false,
      status: 401,
      message: "Authentication is required to force-refresh developer cache.",
    };
  }

  const bucketKey = `${clientKey}:${username.toLowerCase()}`;
  const lastAt = forceRefreshTimestamps.get(bucketKey);
  if (lastAt !== undefined && nowMs - lastAt < cooldownMs) {
    const remainingMs = cooldownMs - (nowMs - lastAt);
    const retryAfterSec = Math.max(1, Math.ceil(remainingMs / 1000));
    return {
      allowed: false,
      status: 429,
      retryAfterSec,
      message: `Force refresh rate limit exceeded for ${username}. Retry in ${retryAfterSec}s.`,
    };
  }

  forceRefreshTimestamps.set(bucketKey, nowMs);
  return { allowed: true };
}
