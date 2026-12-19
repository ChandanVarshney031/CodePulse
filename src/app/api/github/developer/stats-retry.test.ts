import { describe, it, expect, vi } from "vitest";
import { fetchStatsWithRetry } from "./stats-retry";

describe("fetchStatsWithRetry", () => {
  it("retries 202 Accepted and succeeds when 200 is returned", async () => {
    let calls = 0;
    const fakeFetch = vi.fn(async () => {
      calls++;
      if (calls === 1) {
        return new Response(null, { status: 202 });
      }
      return new Response(JSON.stringify([{ author: { login: "octo" }, weeks: [] }]), {
        status: 200,
      });
    });

    const result = await fetchStatsWithRetry(
      "https://api.github.com/repos/octo/repo/stats/contributors",
      undefined,
      { maxRetries: 2, baseDelayMs: 1, fetchFn: fakeFetch as unknown as typeof fetch },
    );

    expect(calls).toBe(2);
    expect(result.calculating).toBe(false);
    expect(result.response?.status).toBe(200);
  });

  it("stops after bounded retries and flags calculating=true on persistent 202", async () => {
    const fakeFetch = vi.fn(async () => new Response(null, { status: 202 }));

    const result = await fetchStatsWithRetry(
      "https://api.github.com/repos/octo/repo/stats/contributors",
      undefined,
      { maxRetries: 2, baseDelayMs: 1, fetchFn: fakeFetch as unknown as typeof fetch },
    );

    expect(fakeFetch).toHaveBeenCalledTimes(3);
    expect(result.calculating).toBe(true);
    expect(result.response?.status).toBe(202);
  });
});
