import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  OG_IMAGE_SIZE,
  OG_CACHE_HEADERS,
  sanitizeOgText,
  fetchProfileOgData,
  createProfileOgResponse,
  createCompareOgResponse,
} from "./og-card";

vi.mock("next/og", () => ({
  ImageResponse: class MockImageResponse extends Response {
    constructor(_element: unknown, init?: ResponseInit) {
      super("png-binary", init);
    }
  },
}));

describe("og-card helpers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("escapes HTML/XML characters and strips control characters", () => {
    expect(sanitizeOgText(`<script>alert("x")</script>\n`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );
  });

  it("returns default fallback profile for invalid or unknown users", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      }),
    );

    const invalid = await fetchProfileOgData("bad user!");
    expect(invalid.isFallback).toBe(true);
    expect(invalid.username).toBe("developer");

    const unknown = await fetchProfileOgData("nonexistent-user-xyz");
    expect(unknown.isFallback).toBe(true);
  });

  it("creates 1200x630 cached 200 responses for profile and compare cards", async () => {
    expect(OG_IMAGE_SIZE).toEqual({ width: 1200, height: 630 });

    const profile = await fetchProfileOgData("bad");
    const profileRes = createProfileOgResponse(profile);
    expect(profileRes.status).toBe(200);
    expect(profileRes.headers.get("Cache-Control")).toBe(
      OG_CACHE_HEADERS["Cache-Control"],
    );

    const compareRes = createCompareOgResponse(profile, profile);
    expect(compareRes.status).toBe(200);
    expect(compareRes.headers.get("Cache-Control")).toBe(
      OG_CACHE_HEADERS["Cache-Control"],
    );
  });
});
