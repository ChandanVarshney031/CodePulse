import { describe, it, expect, vi } from "vitest";
import {
  computeStreaksFromDays,
  fetchGraphqlStreakFallback,
} from "./streak-fallback";

describe("streak-fallback", () => {
  it("computes peak and current streaks accurately", () => {
    const today = new Date().toISOString().split("T")[0];
    const result = computeStreaksFromDays([
      { date: "2026-01-01", contributionCount: 3 },
      { date: "2026-01-02", contributionCount: 2 },
      { date: "2026-01-03", contributionCount: 1 },
      { date: "2026-01-04", contributionCount: 0 },
      { date: today, contributionCount: 4 },
    ]);
    expect(result.peakStreak).toBe(3);
    expect(result.currentStreak).toBe(1);
  });

  it("falls back to GitHub GraphQL contribution calendar when token is available", async () => {
    const today = new Date().toISOString().split("T")[0];
    const fakeFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            user: {
              contributionsCollection: {
                contributionCalendar: {
                  weeks: [
                    {
                      contributionDays: [
                        { date: "2026-12-16", contributionCount: 2 },
                        { date: today, contributionCount: 5 },
                      ],
                    },
                  ],
                },
              },
            },
          },
        }),
        { status: 200 },
      ),
    );

    const res = await fetchGraphqlStreakFallback(
      "octo-cat",
      "ghp_token",
      fakeFetch as unknown as typeof fetch,
    );
    expect(res).toEqual({ currentStreak: 2, peakStreak: 2 });
  });

  it("returns null gracefully when token is missing or GraphQL fails", async () => {
    expect(await fetchGraphqlStreakFallback("octo-cat", undefined)).toBeNull();

    const failingFetch = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(
      await fetchGraphqlStreakFallback(
        "octo-cat",
        "ghp_token",
        failingFetch as unknown as typeof fetch,
      ),
    ).toBeNull();
  });
});
