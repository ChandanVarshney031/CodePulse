import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveSpanSamplerService } from './adaptive-span-sampler.service.ts';

describe('AdaptiveSpanSamplerService (TELEMETRY-PIPE-03)', () => {
  it('always retains error and slow traces while downsampling fast healthy traces', () => {
    const sampler = new AdaptiveSpanSamplerService(200, 0.2);
    assert.deepStrictEqual(sampler.shouldSample({ traceId: 't1', durationMs: 12, hasError: true }), {
      sample: true,
      reason: 'ERROR_TRACE',
    });
    assert.deepStrictEqual(sampler.shouldSample({ traceId: 't2', durationMs: 350, hasError: false }), {
      sample: true,
      reason: 'SLOW_TAIL_TRACE',
    });
  });
});
