import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  isProtectedDashboardPath,
  sanitizeOAuthNextPath,
  updateSession,
} from "./middleware";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

describe("updateSession OAuth redirect sanitization (#7438)", () => {
  it("sanitizes unsafe open-redirect values to /dashboard", () => {
    expect(sanitizeOAuthNextPath(null)).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("https://evil.example/phish")).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("//evil.example/phish")).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("/battles?mode=1v1")).toBe("/battles?mode=1v1");
  });

  it("rewrites malicious next parameter to /dashboard during OAuth code forwarding", async () => {
    const req = new NextRequest(
      "http://localhost:3000/?code=abc123&next=//evil.example/steal"
    );
    const res = await updateSession(req);
    const location = res.headers.get("location");
    expect(res.status).toBe(307);
    expect(location).toBeTruthy();

    const parsed = new URL(location!);
    expect(parsed.pathname).toBe("/auth/callback");
    expect(parsed.searchParams.get("code")).toBe("abc123");
    expect(parsed.searchParams.get("next")).toBe("/dashboard");
  });

  it("preserves safe relative next paths when forwarding OAuth code", async () => {
    const req = new NextRequest(
      "http://localhost:3000/login?code=xyz789&next=/analytics/dora"
    );
    const res = await updateSession(req);
    const parsed = new URL(res.headers.get("location")!);
    expect(parsed.searchParams.get("next")).toBe("/analytics/dora");
  });
});

describe("updateSession protected routes & admin guards (#7437)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key";
  });

  it("matches all dashboard and admin routes", () => {
    for (const path of [
      "/admin",
      "/admin/finops",
      "/admin/disputes",
      "/bounties",
      "/battle-pass",
      "/bookmarks",
      "/certificates",
      "/guilds/leaderboard",
      "/mentorship",
      "/org/acme",
      "/topography",
      "/feed",
    ]) {
      expect(isProtectedDashboardPath(path)).toBe(true);
    }
    expect(isProtectedDashboardPath("/login")).toBe(false);
  });

  it("redirects unauthenticated requests on /admin/finops to /login", async () => {
    vi.mocked(createServerClient).mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
      },
    } as never);

    const req = new NextRequest("http://localhost:3000/admin/finops");
    const res = await updateSession(req);
    expect(res.status).toBe(307);
    const parsed = new URL(res.headers.get("location")!);
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("redirectTo")).toBe("/admin/finops");
  });

  it("redirects non-admin role claims away from /admin", async () => {
    vi.mocked(createServerClient).mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "u1", app_metadata: { role: "USER" } } },
        }),
      },
    } as never);

    const req = new NextRequest("http://localhost:3000/admin/disputes");
    const res = await updateSession(req);
    expect(res.status).toBe(307);
    const parsed = new URL(res.headers.get("location")!);
    expect(parsed.pathname).toBe("/dashboard");
  });
});
