import {
  FencingTokenGuard,
  InMemoryFencingLockStore,
  StaleFencingTokenError,
} from './fencing-token-lock';

describe('InMemoryFencingLockStore & FencingTokenGuard', () => {
  it('issues monotonically increasing fencing tokens and prevents concurrent acquisition', async () => {
    const store = new InMemoryFencingLockStore();
    const lease1 = await store.acquire('job:nightly-sync', 'worker-1', 5000, 1000);
    expect(lease1?.fencingToken).toBe(1);

    const blocked = await store.acquire('job:nightly-sync', 'worker-2', 5000, 2000);
    expect(blocked).toBeNull();

    // After TTL expires, worker-2 acquires with higher fencing token
    const lease2 = await store.acquire('job:nightly-sync', 'worker-2', 5000, 7000);
    expect(lease2?.fencingToken).toBe(2);
  });

  it('renews and releases only for matching owner and fencing token', async () => {
    const store = new InMemoryFencingLockStore();
    const lease = await store.acquire('job:cleanup', 'worker-1', 1000, 1000);
    expect(lease).not.toBeNull();

    const renewed = await store.renew('job:cleanup', 'worker-1', lease!.fencingToken, 2000, 1500);
    expect(renewed?.expiresAtMs).toBe(3500);

    expect(await store.release('job:cleanup', 'worker-2', lease!.fencingToken)).toBe(false);
    expect(await store.release('job:cleanup', 'worker-1', lease!.fencingToken)).toBe(true);
  });

  it('rejects stale fencing tokens in FencingTokenGuard', () => {
    const guard = new FencingTokenGuard();
    guard.validate('job:nightly-sync', 2);
    expect(() => guard.validate('job:nightly-sync', 1)).toThrow(StaleFencingTokenError);
    expect(() => guard.validate('job:nightly-sync', 2)).not.toThrow();
  });
});
