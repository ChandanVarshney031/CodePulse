import { describe, it, expect, vi } from "vitest";
import {
  escapeXml,
  generateBadgeSvg,
  generateFallbackSvg,
  type DeveloperBadgeData,
} from "@/lib/badge/badge-svg";
import { GET, resetBadgeCacheForTests } from "./route";

describe("Developer Badge SVG API", () => {
  it("escapeXml should sanitize HTML and XML special characters", () => {
    expect(escapeXml('<script>alert("xss&test")</script>')).toBe(
      "&lt;script&gt;alert(&quot;xss&amp;test&quot;)&lt;/script&gt;"
    );
    expect(escapeXml("O'Reilly & Associates")).toBe(
      "O&apos;Reilly &amp; Associates"
    );
    expect(escapeXml("")).toBe("");
  });

  it("generateBadgeSvg should render standard developer badge SVG correctly", () => {
    const testDev: DeveloperBadgeData = {
      username: "alexchen",
      name: "Alex Chen",
      score: 94,
      rankTitle: "Top 0.1% Worldwide",
      personaTitle: "Open Source Hero",
      tier: "LEGENDARY",
      totalCommits: 1420,
      totalStars: 2850,
      totalPRs: 84,
      streak: 21,
    };

    const svg = generateBadgeSvg(testDev);

    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg.includes('xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.includes('width="495" height="195"')).toBe(true);
    expect(svg.includes("Alex Chen")).toBe(true);
    expect(svg.includes("@alexchen")).toBe(true);
    expect(svg.includes("94")).toBe(true);
    expect(svg.includes("Top 0.1% Worldwide")).toBe(true);
    expect(svg.includes("Open Source Hero")).toBe(true);
    expect(svg.includes("1.4K")).toBe(true);
    expect(svg.includes("2.9K") || svg.includes("2.8K")).toBe(true);
    expect(svg.includes("84")).toBe(true);
    expect(svg.includes("21 days")).toBe(true);
    expect(svg.includes("Tier: LEGENDARY")).toBe(true);
  });

  it("generateBadgeSvg should calculate correct stroke-dashoffset for score gauge", () => {
    const testDev: DeveloperBadgeData = {
      username: "alexchen",
      name: "Alex Chen",
      score: 50,
      rankTitle: "Top 10% Worldwide",
      personaTitle: "Frontend Dev",
      tier: "GOLD",
      totalCommits: 500,
      totalStars: 200,
      totalPRs: 30,
      streak: 10,
    };

    const svg50 = generateBadgeSvg(testDev);
    expect(svg50.includes('stroke-dashoffset="106.8"')).toBe(true);
  });

  it("generateBadgeSvg should prevent XSS by escaping dangerous characters", () => {
    const dangerousDev: DeveloperBadgeData = {
      username: "user<script>",
      name: 'Jane "Hacker" & Co <svg>',
      score: 80,
      rankTitle: "Rank < 1%",
      personaTitle: "Coder & Maker",
      tier: "DIAMOND",
      totalCommits: 100,
      totalStars: 50,
      totalPRs: 10,
      streak: 5,
    };

    const safeSvg = generateBadgeSvg(dangerousDev);
    expect(safeSvg.includes("<script>")).toBe(false);
    expect(safeSvg.includes("&lt;script&gt;")).toBe(true);
    expect(safeSvg.includes("&amp; Co")).toBe(true);
    expect(safeSvg.includes("Rank &lt; 1%")).toBe(true);
  });

  it("generateFallbackSvg should render not found state cleanly", () => {
    const fallbackSvg = generateFallbackSvg("ghost-dev");
    expect(fallbackSvg.startsWith("<svg")).toBe(true);
    expect(fallbackSvg.endsWith("</svg>")).toBe(true);
    expect(fallbackSvg.includes("Developer Not Found")).toBe(true);
    expect(fallbackSvg.includes("@ghost-dev")).toBe(true);
    expect(fallbackSvg.includes("User Not Found")).toBe(true);
  });

  it("GET route handler should return fallback SVG badge with 200 for empty username", async () => {
    const req = new Request("http://localhost:3000/api/badge/unknown");
    const res = await GET(req, { params: Promise.resolve({ username: "" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/svg+xml; charset=utf-8");
    expect(res.headers.get("Cache-Control")?.includes("public")).toBe(true);
  });

  it("logs warnings and emits X-Badge-Warnings header when secondary metric fetches fail", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/users/octo-cat")) {
        return new Response(
          JSON.stringify({ login: "octo-cat", name: "Octo", followers: 10 }),
          { status: 200 }
        );
      }
      throw new Error("Upstream API unavailable");
    });

    try {
      const req = new Request("http://localhost:3000/api/badge/octo-cat");
      const res = await GET(req, { params: Promise.resolve({ username: "octo-cat" }) });
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Badge-Warnings")).toBe(
        "repos,prs,commits,streak"
      );
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("caches clean badge payloads across burst requests and honors GITHUB_API_BASE_URL", async () => {
    resetBadgeCacheForTests();
    const prevApiBase = process.env.GITHUB_API_BASE_URL;
    const prevContribBase = process.env.GITHUB_CONTRIBUTIONS_API_URL;
    process.env.GITHUB_API_BASE_URL = "http://mock-github.local:4010";
    process.env.GITHUB_CONTRIBUTIONS_API_URL = "http://mock-github.local:4010";

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "http://mock-github.local:4010/users/cached-dev") {
        return new Response(
          JSON.stringify({ login: "cached-dev", name: "Cached Dev", followers: 12 }),
          { status: 200 }
        );
      }
      if (url.includes("/repos")) {
        return new Response(JSON.stringify([{ stargazers_count: 15 }]), { status: 200 });
      }
      if (url.includes("/search/")) {
        return new Response(JSON.stringify({ total_count: 20 }), { status: 200 });
      }
      if (url.endsWith("/cached-dev.json")) {
        return new Response(JSON.stringify({ contributions: [] }), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    try {
      const first = await GET(new Request("http://localhost:3000/api/badge/cached-dev"), {
        params: Promise.resolve({ username: "cached-dev" }),
      });
      expect(first.status).toBe(200);
      expect(first.headers.get("X-Badge-Cache")).toBe("MISS");

      const callsAfterFirst = fetchSpy.mock.calls.length;
      const second = await GET(
        new Request("http://localhost:3000/api/badge/cached-dev?theme=light"),
        { params: Promise.resolve({ username: "cached-dev" }) }
      );
      expect(second.status).toBe(200);
      expect(second.headers.get("X-Badge-Cache")).toBe("HIT");
      expect(fetchSpy.mock.calls.length).toBe(callsAfterFirst);
    } finally {
      fetchSpy.mockRestore();
      if (prevApiBase === undefined) delete process.env.GITHUB_API_BASE_URL;
      else process.env.GITHUB_API_BASE_URL = prevApiBase;
      if (prevContribBase === undefined) delete process.env.GITHUB_CONTRIBUTIONS_API_URL;
      else process.env.GITHUB_CONTRIBUTIONS_API_URL = prevContribBase;
      resetBadgeCacheForTests();
    }
  });
});
