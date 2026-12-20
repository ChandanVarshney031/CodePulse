import { ConsistentHashShardRebalancer } from './consistent-hash-rebalancer';

describe('ConsistentHashShardRebalancer', () => {
  it('computes minimal rebalance moves when adding a new shard', () => {
    const rebalancer = new ConsistentHashShardRebalancer(16);
    rebalancer.addShard('shard-a');
    rebalancer.addShard('shard-b');
    const keys = Array.from({ length: 40 }, (_, i) => `key-${i}`);
    const initial: Record<string, string> = {};
    for (const k of keys) initial[k] = rebalancer.getShard(k);

    rebalancer.addShard('shard-c');
    const moves = rebalancer.planRebalance(keys, initial);

    expect(moves.length).toBeGreaterThan(0);
    expect(moves.length).toBeLessThan(keys.length);
    expect(moves.every((m) => m.toShard === 'shard-c')).toBe(true);
  });
});
