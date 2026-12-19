export interface SearchQueueOptions {
  maxConcurrency?: number;
  maxRetries?: number;
  baseDelayMs?: number;
}

export class RequestQueue {
  private readonly maxConcurrency: number;
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(maxConcurrency = 2) {
    this.maxConcurrency = Math.max(1, maxConcurrency);
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrency) {
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      const next = this.waiting.shift();
      if (next) next();
    }
  }
}

/** Shared limiter across parallel developer profile / comparison requests. */
export const sharedGithubSearchQueue = new RequestQueue(2);

function parseRetryAfterMs(headerVal: string | null, fallbackMs: number): number {
  if (!headerVal) return fallbackMs;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  const dateMs = Date.parse(headerVal);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 10_000);
  }
  return fallbackMs;
}

export async function queuedSearchFetch(
  url: string,
  init?: RequestInit,
  options: SearchQueueOptions & { queue?: RequestQueue; fetchFn?: typeof fetch } = {},
): Promise<Response> {
  const queue = options.queue ?? sharedGithubSearchQueue;
  const fetchFn = options.fetchFn ?? fetch;
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 500;

  return queue.run(async () => {
    let attempt = 0;
    while (true) {
      const res = await fetchFn(url, init);
      const isRateLimited =
        res.status === 429 ||
        (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0");

      if (!isRateLimited || attempt >= maxRetries) {
        return res;
      }

      const delayMs = parseRetryAfterMs(
        res.headers.get("retry-after"),
        baseDelayMs * Math.pow(2, attempt),
      );
      attempt++;
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  });
}
