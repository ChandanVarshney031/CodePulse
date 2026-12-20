import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { revalidateTag } from "next/cache";
import { GET } from "./route";
import {
  buildGithubCacheKey,
  classifyGithubToken,
} from "./cache-policy";
import { clearGithubNegativeCache } from "./negative-cache";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("GET /api/github/developer (#7435 & #7827)", () => {
  const originalGithubToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    clearGithubNegativeCache();
    delete process.env.INTERNAL_API_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_NEGATIVE_CACHE_TTL_MS;
    delete process.env.GITHUB_NOT_FOUND_TTL_SEC;
  });

  afterEach(() => {
    if (originalGithubToken !== undefined) {
      process.env.GITHUB_TOKEN = originalGithubToken;
    } else {
      delete process.env.GITHUB_TOKEN;
    }
  });

  it("rejects malformed or path-injecting usernames with 400 before external fetches", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");

    for (const bad of ["../orgs", "alice?role=admin", "-badhandle", "user&per_page=1"]) {
      const res = await GET(
        new Request(`http://localhost:3000/api/github/developer?username=${encodeURIComponent(bad)}`)
      );
      expect(res.status).toBe(400);
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("calls Next 16 revalidateTag with expire profile on force=true and encodes upstream queries", async () => {
    process.env.GITHUB_TOKEN = "ghp_server_token_123";
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({ id: 1, login: "octo-cat", name: "Octo", followers: 10, public_repos: 1 }),
          { status: 200 }
        );
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 3 }), { status: 200 });
      }
      if (url.includes("github-contributions-api")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat&force=true")
      );
      expect(res.status).toBe(200);
      expect(revalidateTag).toHaveBeenCalledWith("github-octo-cat", { expire: 0 });
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://api.github.com/users/octo-cat",
        expect.objectContaining({
          next: { revalidate: 3600, tags: ["github-octo-cat", "github-octo-cat:server"] },
        })
      );
      expect(res.headers.get("Cache-Control")).toContain("s-maxage=3600");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("separates cache keys by token class and hashes user tokens privately", () => {
    const userA = classifyGithubToken("Bearer token-alpha", "server-tok", "Octo-Cat");
    const userB = classifyGithubToken("Bearer token-beta", "server-tok", "Octo-Cat");
    const server = classifyGithubToken(null, "server-tok", "Octo-Cat");

    expect(userA.tokenClass).toBe("user");
    expect(userB.tokenClass).toBe("user");
    expect(server.tokenClass).toBe("server");

    expect(userA.cacheKey).not.toBe(userB.cacheKey);
    expect(userA.cacheKey).not.toBe(server.cacheKey);
    expect(userA.cacheKey).not.toContain("token-alpha");
    expect(buildGithubCacheKey("octo-cat", "server")).toBe("github:octo-cat:server");
  });

  it("isolates responses across two different tokens, skips shared cache for user tokens, and excludes private repos", async () => {
    process.env.GITHUB_TOKEN = "ghp_server_shared";

    const calls: Array<{ url: string; auth?: string; cache?: RequestCache; next?: unknown }> = [];

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const auth = headers.Authorization;
      calls.push({ url, auth, cache: init?.cache, next: (init as { next?: unknown } | undefined)?.next });

      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({
            id: 1,
            login: "octo-cat",
            name: auth === "Bearer ghp_user_A" ? "Octo Private Scope" : "Octo Public",
            followers: 10,
            public_repos: 1,
          }),
          { status: 200 }
        );
      }
      if (url.includes("/users/octo-cat/repos")) {
        if (auth === "Bearer ghp_user_A") {
          return new Response(
            JSON.stringify([
              { name: "public-repo", stargazers_count: 5, language: "TypeScript", fork: false, private: false },
              { name: "secret-repo", stargazers_count: 999, language: "Rust", fork: false, private: true },
            ]),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify([
            { name: "public-repo", stargazers_count: 5, language: "TypeScript", fork: false, private: false },
          ]),
          { status: 200 }
        );
      }
      if (url.includes("/search/commits")) {
        const count = auth === "Bearer ghp_user_A" ? 500 : auth === "Bearer ghp_user_B" ? 120 : 40;
        return new Response(JSON.stringify({ total_count: count }), { status: 200 });
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 2 }), { status: 200 });
      }
      if (url.includes("github-contributions-api")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      // 1. Visitor A calls with user token A (even with force=true, must not touch shared server tag)
      const resA = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat&force=true", {
          headers: { Authorization: "Bearer ghp_user_A" },
        })
      );
      const bodyA = await resA.json();

      expect(resA.status).toBe(200);
      expect(resA.headers.get("Cache-Control")).toBe("private, no-store, max-age=0");
      expect(resA.headers.get("Vary")).toBe("Authorization");
      expect(revalidateTag).not.toHaveBeenCalled();
      expect(bodyA.stats.totalCommits).toBe(500);
      // Private repo stars (999) and language (Rust) must not leak
      expect(bodyA.stats.totalStars).toBe(5);
      expect(bodyA.topLanguages).toEqual([{ name: "TypeScript", count: 1 }]);

      // All upstream calls for user A used cache: 'no-store' and no shared next.revalidate
      const userACalls = calls.filter((c) => c.url.includes("api.github.com"));
      expect(userACalls.length).toBeGreaterThan(0);
      for (const call of userACalls) {
        expect(call.auth).toBe("Bearer ghp_user_A");
        expect(call.cache).toBe("no-store");
        expect(call.next).toBeUndefined();
      }
      // Third-party streak service must never receive the user's GitHub Bearer token
      const streakCall = calls.find((c) => c.url.includes("github-contributions-api"));
      expect(streakCall?.auth).toBeUndefined();
      expect(streakCall?.cache).toBe("no-store");

      // 2. Visitor B calls with a different user token B -> gets B's data, never A's
      calls.length = 0;
      const resB = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat", {
          headers: { Authorization: "Bearer ghp_user_B" },
        })
      );
      const bodyB = await resB.json();

      expect(resB.status).toBe(200);
      expect(resB.headers.get("Cache-Control")).toBe("private, no-store, max-age=0");
      expect(bodyB.name).toBe("Octo Public");
      expect(bodyB.stats.totalCommits).toBe(120);
      expect(calls.some((c) => c.auth === "Bearer ghp_user_B" && c.cache === "no-store")).toBe(true);

      // 3. Anonymous/server-token caller -> uses shared 1-hour cache and server token
      calls.length = 0;
      const resServer = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat")
      );
      const bodyServer = await resServer.json();

      expect(resServer.status).toBe(200);
      expect(resServer.headers.get("Cache-Control")).toContain("s-maxage=3600");
      expect(bodyServer.stats.totalCommits).toBe(40);
      const serverCalls = calls.filter((c) => c.url.includes("api.github.com"));
      for (const call of serverCalls) {
        expect(call.auth).toBe("Bearer ghp_server_shared");
        expect(call.cache).toBeUndefined();
        expect(call.next).toEqual({
          revalidate: 3600,
          tags: ["github-octo-cat", "github-octo-cat:server"],
        });
      }
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("logs and surfaces partial warnings when secondary upstream fetches fail", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({ id: 1, login: "octo-cat", followers: 5, public_repos: 2 }),
          { status: 200 }
        );
      }
      throw new Error("Upstream rate limit");
    });

    try {
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=octo-cat")
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.warnings).toEqual(
        expect.arrayContaining(["repos", "prs", "reviews", "issues", "commits", "events"])
      );
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("excludes forks, archived, and template repositories by default and includes them when requested (#8649)", async () => {
    const sampleRepos = [
      { name: "core-lib", stargazers_count: 25, language: "TypeScript", fork: false, archived: false, is_template: false, private: false },
      { name: "forked-tool", stargazers_count: 500, language: "Python", fork: true, archived: false, is_template: false, private: false },
      { name: "legacy-app", stargazers_count: 80, language: "Go", fork: false, archived: true, is_template: false, private: false },
      { name: "starter-kit", stargazers_count: 40, language: "Rust", fork: false, archived: false, is_template: true, private: false },
      { name: "hidden-repo", stargazers_count: 999, language: "Zig", fork: false, archived: false, is_template: false, private: true },
    ];

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/filter-dev")) {
        return new Response(
          JSON.stringify({ id: 22, login: "filter-dev", followers: 10, public_repos: 4 }),
          { status: 200 },
        );
      }
      if (url.includes("/users/filter-dev/repos")) {
        return new Response(JSON.stringify(sampleRepos), { status: 200 });
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 2 }), { status: 200 });
  it("filters automated bot events out of habit and recent activity calculations (#8650)", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/human-dev")) {
        return new Response(
          JSON.stringify({ id: 10, login: "human-dev", followers: 5, public_repos: 1 }),
          { status: 200 },
        );
      }
      if (url.includes("/events/public")) {
        return new Response(
          JSON.stringify([
            { type: "PushEvent", created_at: "2026-06-01T01:00:00Z", actor: { login: "dependabot[bot]" } },
            { type: "PushEvent", created_at: "2026-06-02T01:30:00Z", actor: { login: "renovate[bot]" } },
            { type: "PushEvent", created_at: "2026-06-03T02:00:00Z", actor: { login: "github-actions[bot]" } },
            { type: "PushEvent", created_at: "2026-06-04T02:30:00Z", actor: { login: "mergify" } },
            { type: "PushEvent", created_at: "2026-06-05T08:30:00Z", actor: { login: "human-dev" } },
            { type: "PushEvent", created_at: "2026-06-06T09:15:00Z", actor: { login: "human-dev" } },
            { type: "CreateEvent", created_at: "2026-06-07T10:00:00Z", actor: { login: "human-dev" } },
          ]),
  it("serves confirmed 404s from negative cache for the configured TTL and re-fetches after expiry", async () => {
    process.env.GITHUB_NEGATIVE_CACHE_TTL_MS = "60000";
    let clock = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => clock);

    let upstreamCalls = 0;
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      upstreamCalls += 1;
      const url = String(input);
      if (upstreamCalls <= 1 && url.endsWith("/users/missing-dev")) {
        return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
      }
      if (url.endsWith("/users/missing-dev")) {
        return new Response(
          JSON.stringify({ id: 77, login: "missing-dev", name: "Now Registered", followers: 2, public_repos: 1 }),
          { status: 200 },
        );
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 1 }), { status: 200 });
        return new Response(JSON.stringify({ total_count: 0 }), { status: 200 });
      }
      if (url.includes("github-contributions-api")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const defaultRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=filter-dev"),
      );
      expect(defaultRes.status).toBe(200);
      const defaultData = await defaultRes.json();
      expect(defaultData.stats.repos).toBe(1);
      expect(defaultData.stats.totalStars).toBe(25);
      expect(defaultData.topLanguages).toEqual([{ name: "TypeScript", count: 1 }]);
      expect(defaultData.repoFilter).toEqual({
        excludedCount: 3,
        excludedBreakdown: { forks: 1, archived: 1, templates: 1 },
        includeForks: false,
        includeArchived: false,
        includeTemplates: false,
      });

      const includedRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=filter-dev&includeExcluded=true"),
      );
      expect(includedRes.status).toBe(200);
      const includedData = await includedRes.json();
      expect(includedData.stats.repos).toBe(4);
      expect(includedData.stats.totalStars).toBe(645);
      expect(includedData.repoFilter).toEqual({
        excludedCount: 0,
        excludedBreakdown: { forks: 0, archived: 0, templates: 0 },
        includeForks: true,
        includeArchived: true,
        includeTemplates: true,
      });
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=human-dev"),
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.recentActivityCount).toBe(3);
      expect(data.habit).toEqual({ title: "Early Bird", iconName: "Sun" });
      // 1. First request hits upstream -> 404 recorded in negative cache
      const res1 = await GET(
        new Request("http://localhost:3000/api/github/developer?username=missing-dev"),
      );
      expect(res1.status).toBe(404);
      expect(res1.headers.get("X-GitHub-Negative-Cache")).toBe("miss-stored");
      expect(upstreamCalls).toBe(1);

      // 2. Second request within TTL -> served locally from negative cache with zero upstream calls
      clock += 30_000;
      const res2 = await GET(
        new Request("http://localhost:3000/api/github/developer?username=missing-dev"),
      );
      expect(res2.status).toBe(404);
      expect(res2.headers.get("X-GitHub-Negative-Cache")).toBe("hit");
      expect(res2.headers.get("X-GitHub-Negative-Cache-TTL")).toBe("30");
      expect(upstreamCalls).toBe(1);

      // 3. After TTL expires -> re-checks upstream cleanly
      clock += 31_000;
      const res3 = await GET(
        new Request("http://localhost:3000/api/github/developer?username=missing-dev"),
      );
      expect(res3.status).toBe(200);
      expect(upstreamCalls).toBeGreaterThan(1);
    } finally {
      fetchSpy.mockRestore();
      nowSpy.mockRestore();
    }
  });

  it("never caches rate-limit, server, or network errors in the negative cache", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      // Attempt 1: GitHub primary rate limit (403 with remaining=0)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
          status: 403,
          headers: { "x-ratelimit-remaining": "0" },
        }),
      )
      // Attempt 2: Transient 503 service unavailable
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      // Attempt 3: Network failure
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      // Attempt 4: Upstream recovers with 200
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/users/flaky-user")) {
          return new Response(
            JSON.stringify({ id: 55, login: "flaky-user", followers: 3, public_repos: 1 }),
            { status: 200 },
          );
        }
        if (url.includes("/search/")) {
          return new Response(JSON.stringify({ total_count: 1 }), { status: 200 });
        }
        if (url.includes("github-contributions-api")) {
          return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      });

    try {
      const rateLimitRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=flaky-user"),
      );
      expect(rateLimitRes.status).toBe(429);

      const unavailableRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=flaky-user"),
      );
      expect(unavailableRes.status).toBe(503);

      const netErrRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=flaky-user"),
      );
      expect(netErrRes.status).toBe(500);

      // Recovery request must NOT be blocked by a negative cache entry
      const recoveredRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=flaky-user"),
      );
      expect(recoveredRes.status).toBe(200);
      const data = await recoveredRes.json();
      expect(data.username).toBe("flaky-user");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
