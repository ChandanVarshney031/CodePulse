export interface StatsRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  fetchFn?: typeof fetch;
}

export interface StatsFetchResult {
  response: Response | null;
  calculating: boolean;
}

/**
 * Fetches GitHub /stats/contributors with bounded backoff retries when GitHub
 * returns 202 Accepted while computing repository statistics.
 */
export async function fetchStatsWithRetry(
  url: string,
  init?: RequestInit,
  options: StatsRetryOptions = {},
): Promise<StatsFetchResult> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 300;
  const fetchFn = options.fetchFn ?? fetch;

  let lastResponse: Response | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetchFn(url, init);
    lastResponse = res;
    if (res.status !== 202) {
      return { response: res, calculating: false };
    }
    if (attempt < maxRetries && baseDelayMs > 0) {
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }

  return { response: lastResponse, calculating: true };
}
