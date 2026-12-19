import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BandwidthFairAllocatorService } from './bandwidth-fair-allocator.service.ts';

describe('BandwidthFairAllocatorService (NET-MESH-09)', () => {
  it('computes exact max-min fair water-filling shares across tenants', () => {
    const alloc = new BandwidthFairAllocatorService();
    const res = alloc.allocate(100, { t1: 10, t2: 60, t3: 80 });
    assert.deepStrictEqual(res, { t1: 10, t2: 45, t3: 45 });
  });
});
