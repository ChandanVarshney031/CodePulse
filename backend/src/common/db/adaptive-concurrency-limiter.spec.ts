import {
  AdaptiveConcurrencyLimiter,
  ConcurrencyLimitExceededError,
} from './adaptive-concurrency-limiter';

describe('AdaptiveConcurrencyLimiter', () => {
  it('increases limit on fast tasks and decreases on errors/high latency', async () => {
    const limiter = new AdaptiveConcurrencyLimiter({
      initialLimit: 10,
      minLimit: 2,
      maxLimit: 20,
      targetLatencyMs: 50,
    });

    let t = 0;
    const fastClock = () => {
      t += 10;
      return t;
    };

    await limiter.run(async () => 'ok', fastClock);
    expect(limiter.getSnapshot().limit).toBe(11);

    await expect(
      limiter.run(async () => {
        throw new Error('db timeout');
      }, fastClock),
    ).rejects.toThrow('db timeout');

    expect(limiter.getSnapshot().limit).toBe(8);
  });

  it('rejects requests when in-flight reaches current limit', async () => {
    const limiter = new AdaptiveConcurrencyLimiter({
      initialLimit: 2,
      minLimit: 1,
      maxLimit: 5,
    });

    let releaseFirst!: () => void;
    const first = limiter.run(
      () => new Promise<void>((resolve) => (releaseFirst = resolve)),
    );
    const second = limiter.run(
      () => new Promise<void>((resolve) => setTimeout(resolve, 20)),
    );

    await expect(limiter.run(async () => 'overflow')).rejects.toThrow(
      ConcurrencyLimitExceededError,
    );

    releaseFirst();
    await Promise.all([first, second]);
    expect(limiter.getSnapshot().rejected).toBe(1);
  });
});
