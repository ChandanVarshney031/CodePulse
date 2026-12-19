import { describe, it, expect, vi } from "vitest";
import { RequestQueue, queuedSearchFetch } from "./search-queue";

describe("GitHub search RequestQueue & queuedSearchFetch", () => {
  it("never exceeds configured concurrency across parallel calls", async () => {
    const queue = new RequestQueue(2);
    let active = 0;
    let maxObserved = 0;

    const fakeFetch = vi.fn(async () => {
      active++;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return new Response(JSON.stringify({ total_count: 1 }), { status: 200 });
    });

    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        queuedSearchFetch(`https://api.github.com/search/issues?q=${i}`, undefined, {
          queue,
          fetchFn: fakeFetch as unknown as typeof fetch,
        }),
      ),
    );

    expect(fakeFetch).toHaveBeenCalledTimes(6);
    expect(maxObserved).toBeLessThanOrEqual(2);
  });

  it("retries rate-limited 429 responses after Retry-After delay", async () => {
    const queue = new RequestQueue(2);
    let calls = 0;
    const fakeFetch = vi.fn(async () => {
      calls++;
      if (calls === 1) {
        return new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "0" },
        });
      }
      return new Response(JSON.stringify({ total_count: 42 }), { status: 200 });
    });

    const res = await queuedSearchFetch("https://api.github.com/search/commits?q=a", undefined, {
      queue,
      baseDelayMs: 1,
      fetchFn: fakeFetch as unknown as typeof fetch,
    });

    expect(res.status).toBe(200);
    expect(calls).toBe(2);
  });
});
