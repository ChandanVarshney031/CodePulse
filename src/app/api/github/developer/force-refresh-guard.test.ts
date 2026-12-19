import { describe, it, expect, beforeEach } from "vitest";
import {
  checkForceRefreshPolicy,
  clearForceRefreshStore,
} from "./force-refresh-guard";

describe("checkForceRefreshPolicy", () => {
  beforeEach(() => {
    clearForceRefreshStore();
  });

  it("allows initial forced refresh and throttles repeated calls with Retry-After", () => {
    const first = checkForceRefreshPolicy({
      clientKey: "10.0.0.1",
      username: "octo-cat",
      hasAuthOrSession: true,
      cooldownMs: 60_000,
      nowMs: 1_000,
    });
    expect(first).toEqual({ allowed: true });

    const second = checkForceRefreshPolicy({
      clientKey: "10.0.0.1",
      username: "octo-cat",
      hasAuthOrSession: true,
      cooldownMs: 60_000,
      nowMs: 15_000,
    });
    expect(second.allowed).toBe(false);
    if (!second.allowed) {
      expect(second.status).toBe(429);
      expect(second.retryAfterSec).toBe(46);
    }

    const afterCooldown = checkForceRefreshPolicy({
      clientKey: "10.0.0.1",
      username: "octo-cat",
      hasAuthOrSession: true,
      cooldownMs: 60_000,
      nowMs: 62_000,
    });
    expect(afterCooldown).toEqual({ allowed: true });
  });

  it("rejects unauthenticated callers when requireSession is enabled", () => {
    const res = checkForceRefreshPolicy({
      clientKey: "10.0.0.2",
      username: "octo-cat",
      hasAuthOrSession: false,
      requireSession: true,
    });
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.status).toBe(401);
    }
  });
});
