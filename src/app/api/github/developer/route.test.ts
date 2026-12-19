import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { revalidateTag } from "next/cache";
import { GET } from "./route";
import {
  buildGithubCacheKey,
  classifyGithubToken,
} from "./cache-policy";
import { clearGithubEtagCache } from "./etag-cache";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("GET /api/github/developer (#7435 & #7827)", () => {
  const originalGithubToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    clearGithubEtagCache();
    delete process.env.INTERNAL_API_URL;
    delete process.env.NEXT_PUBLIC_API_URL;
    delete process.env.GITHUB_TOKEN;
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

  it("sends If-None-Match on refresh, reuses cached bodies on 304, handles missing ETags, and reduces rate-limit usage", async () => {
    process.env.GITHUB_TOKEN = "ghp_server_etag_test";
    let clock = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => clock);

    let primaryRateLimitRemaining = 60;
    const seenIfNoneMatch: Array<{ url: string; ifNoneMatch?: string; status: number }> = [];

    const endpointEtags: Record<string, string | null> = {
      user: '"etag-user-1"',
      repos100: '"etag-repos100-1"',
      repos3: null, // Simulate an upstream response missing ETag
      searchPrs: '"etag-prs-1"',
      searchReviews: '"etag-reviews-1"',
      searchIssues: '"etag-issues-1"',
      searchCommits: '"etag-commits-1"',
      events: '"etag-events-1"',
    };

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("github-contributions-api")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      if (url.endsWith("/graphql")) {
        return new Response(JSON.stringify({ data: { user: null } }), { status: 200 });
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      const ifNoneMatch = headers["If-None-Match"];

      let key: keyof typeof endpointEtags = "events";
      let body: unknown = [];
      if (url.endsWith("/users/etag-dev")) {
        key = "user";
        body = { id: 9, login: "etag-dev", name: "ETag Dev", followers: 18, public_repos: 2 };
      } else if (url.includes("/users/etag-dev/repos?per_page=100")) {
        key = "repos100";
        body = [{ name: "alpha", stargazers_count: 14, language: "TypeScript", fork: false, private: false }];
      } else if (url.includes("/users/etag-dev/repos?per_page=3")) {
        key = "repos3";
        body = [];
      } else if (url.includes("reviewed-by")) {
        key = "searchReviews";
        body = { total_count: 4 };
      } else if (url.includes("type%3Apr")) {
        key = "searchPrs";
        body = { total_count: 12 };
      } else if (url.includes("type%3Aissue")) {
        key = "searchIssues";
        body = { total_count: 3 };
      } else if (url.includes("/search/commits")) {
        key = "searchCommits";
        body = { total_count: 250 };
      }

      const currentEtag = endpointEtags[key];
      // GitHub returns 304 Not Modified WITHOUT decrementing X-RateLimit-Remaining when ETag matches
      if (currentEtag && ifNoneMatch === currentEtag) {
        seenIfNoneMatch.push({ url, ifNoneMatch, status: 304 });
        return new Response(null, {
          status: 304,
          headers: {
            ETag: currentEtag,
            "X-RateLimit-Remaining": String(primaryRateLimitRemaining),
          },
        });
      }

      // Unconditional 200 or cache-miss costs 1 unit of primary rate limit
      primaryRateLimitRemaining -= 1;
      seenIfNoneMatch.push({ url, ifNoneMatch, status: 200 });
      const resHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "X-RateLimit-Remaining": String(primaryRateLimitRemaining),
      };
      if (currentEtag) {
        resHeaders.ETag = currentEtag;
      }
      return new Response(JSON.stringify(body), { status: 200, headers: resHeaders });
    });

    try {
      // 1. Initial population: 8 GitHub endpoints return 200 -> spends 8 primary rate-limit units (60 -> 52)
      const firstRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=etag-dev"),
      );
      expect(firstRes.status).toBe(200);
      const firstBody = await firstRes.json();
      expect(firstBody.stats.totalStars).toBe(14);
      expect(firstBody.stats.totalCommits).toBe(250);
      expect(firstRes.headers.get("X-GitHub-304-Hits")).toBe("0");
      expect(firstRes.headers.get("X-GitHub-ETag-Revalidated")).toBe("false");
      const firstFreshUntil = firstRes.headers.get("X-GitHub-Cache-Fresh-Until");
      expect(firstFreshUntil).toBeTruthy();

      const rateLimitAfterInitial = primaryRateLimitRemaining;
      expect(rateLimitAfterInitial).toBe(52);

      // 2. Refresh 30 minutes later with force=true:
      // 7 endpoints with ETags send If-None-Match and get 304 (0 rate limit spent);
      // 1 endpoint missing an ETag sends no If-None-Match and gets 200 (spends 1 rate limit unit instead of 8!)
      clock += 1_800_000;
      seenIfNoneMatch.length = 0;

      const refreshRes = await GET(
        new Request("http://localhost:3000/api/github/developer?username=etag-dev&force=true"),
      );
      expect(refreshRes.status).toBe(200);
      const refreshBody = await refreshRes.json();
      expect(refreshBody.stats.totalStars).toBe(14);
      expect(refreshBody.stats.totalCommits).toBe(250);

      expect(refreshRes.headers.get("X-GitHub-304-Hits")).toBe("7");
      expect(refreshRes.headers.get("X-GitHub-RateLimit-Saved")).toBe("7");
      expect(refreshRes.headers.get("X-GitHub-ETag-Revalidated")).toBe("true");

      // Freshness timestamp extended forward by 30 minutes
      const extendedFreshUntil = refreshRes.headers.get("X-GitHub-Cache-Fresh-Until");
      expect(new Date(extendedFreshUntil!).getTime()).toBeGreaterThan(
        new Date(firstFreshUntil!).getTime(),
      );

      // Rate-limit spent during refresh dropped from 8 units (without ETag) to 1 unit (7 saved via 304)
      const rateLimitSpentOnRefresh = rateLimitAfterInitial - primaryRateLimitRemaining;
      expect(rateLimitSpentOnRefresh).toBe(1);

      const missingEtagCall = seenIfNoneMatch.find((c) => c.url.includes("per_page=3"));
      expect(missingEtagCall?.ifNoneMatch).toBeUndefined();
      expect(missingEtagCall?.status).toBe(200);

      const revalidatedCalls = seenIfNoneMatch.filter((c) => c.status === 304);
      expect(revalidatedCalls).toHaveLength(7);
    } finally {
      fetchSpy.mockRestore();
      nowSpy.mockRestore();
    }
  });
});
