import { RetryJitterService } from './retry-jitter.service';

describe('RetryJitterService (#8579)', () => {
  let service: RetryJitterService;

  beforeEach(() => {
    service = new RetryJitterService();
  });

  it('retries transient HTTP 429/502/503/504 errors up to maxRetries', async () => {
    let calls = 0;
    const sleep = jest.fn().mockResolvedValue(undefined);

    const result = await service.executeWithRetry(
      async () => {
        calls++;
        if (calls < 3) {
          const err = new Error('Upstream busy') as Error & { status: number };
          err.status = calls === 1 ? 429 : 503;
          throw err;
        }
        return 'ok';
      },
      { maxRetries: 3, baseDelayMs: 10, sleep },
    );

    expect(result).toBe('ok');
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('does not retry 4xx client errors', async () => {
    let calls = 0;
    const sleep = jest.fn().mockResolvedValue(undefined);

    await expect(
      service.executeWithRetry(
        async () => {
          calls++;
          const err = new Error('Bad Request') as Error & { status: number };
          err.status = 400;
          throw err;
        },
        { maxRetries: 3, sleep },
      ),
    ).rejects.toThrow('Bad Request');

    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('does not retry non-idempotent operations unless explicitly enabled', async () => {
    let calls = 0;
    const sleep = jest.fn().mockResolvedValue(undefined);

    await expect(
      service.executeWithRetry(
        async () => {
          calls++;
          const err = new Error('Gateway Timeout') as Error & { status: number };
          err.status = 504;
          throw err;
        },
        { maxRetries: 2, isIdempotent: false, sleep },
      ),
    ).rejects.toThrow('Gateway Timeout');

    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
