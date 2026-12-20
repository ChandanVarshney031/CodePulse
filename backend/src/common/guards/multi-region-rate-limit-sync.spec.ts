import { MultiRegionRateLimitSync } from './multi-region-rate-limit-sync';

describe('MultiRegionRateLimitSync', () => {
  it('merges per-region monotonic G-counters without double counting', () => {
    const sync = new MultiRegionRateLimitSync();
    sync.increment('us-east', 'user:1', 5);
    sync.mergeFrom({ regionId: 'eu-west', counters: { 'user:1': 3 } });
    sync.mergeFrom({ regionId: 'eu-west', counters: { 'user:1': 2 } }); // stale lower value ignored

    expect(sync.getGlobalCount('user:1')).toBe(8);
  });
});
