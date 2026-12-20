import { OnnxKvCacheEvictor } from './onnx-kv-cache-evictor';

describe('OnnxKvCacheEvictor', () => {
  it('quantizes cold blocks before evicting when over budget', () => {
    const evictor = new OnnxKvCacheEvictor(150, 0.5);
    const plan = evictor.plan([
      { blockId: 'b1', sizeBytes: 100, quantized: false, lastAccessMs: 10, hitCount: 1 },
      { blockId: 'b2', sizeBytes: 100, quantized: false, lastAccessMs: 20, hitCount: 5 },
    ]);

    expect(plan.quantize).toEqual(['b1']);
    expect(plan.evict).toEqual([]);
    expect(plan.projectedBytes).toBe(150);
  });
});
