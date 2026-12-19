import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { revalidateTag } from "next/cache";
import { GET } from "./route";
import {
  buildGithubCacheKey,
  classifyGithubToken,
} from "./cache-policy";
import { clearLanguageAggregationCache } from "./languages";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("GET /api/github/developer (#7435 & #7827)", () => {
  const originalGithubToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    vi.clearAllMocks();
    clearLanguageAggregationCache();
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

  it("computes byte-weighted language percentages summing to 100% via /repos/{owner}/{repo}/languages (#8648)", async () => {
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/polyglot")) {
        return new Response(
          JSON.stringify({ id: 33, login: "polyglot", followers: 10, public_repos: 2 }),
          { status: 200 },
        );
      }
      if (url.includes("/users/polyglot/repos?per_page=100")) {
        return new Response(
          JSON.stringify([
            { name: "ml-frontend", stargazers_count: 50, language: "Python", fork: false, private: false },
            { name: "tiny-script", stargazers_count: 2, language: "Shell", fork: false, private: false },
          ]),
          { status: 200 },
        );
      }
      if (url.endsWith("/repos/polyglot/ml-frontend/languages")) {
        return new Response(
          JSON.stringify({ TypeScript: 60000, Python: 30000 }),
          { status: 200 },
        );
      }
      if (url.endsWith("/repos/polyglot/tiny-script/languages")) {
        return new Response(
          JSON.stringify({ Shell: 10000 }),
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
      const res = await GET(
        new Request("http://localhost:3000/api/github/developer?username=polyglot"),
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.languageStats).toEqual({ source: "bytes", totalBytes: 100000 });
      expect(data.topLanguages).toEqual([
        { name: "TypeScript", count: 60, bytes: 60000, percentage: 60 },
        { name: "Python", count: 30, bytes: 30000, percentage: 30 },
        { name: "Shell", count: 10, bytes: 10000, percentage: 10 },
      ]);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
