import { AdaptiveTailOtelSampler } from './adaptive-tail-sampler';

describe('AdaptiveTailOtelSampler', () => {
  it('always samples errors and slow traces, and samples fast traces probabilistically', () => {
    const sampler = new AdaptiveTailOtelSampler(500, 0.1);
    expect(sampler.shouldSample({ traceId: 't1', durationMs: 10, hasError: true }, 0.99)).toBe(true);
    expect(sampler.shouldSample({ traceId: 't2', durationMs: 600, hasError: false }, 0.99)).toBe(true);
    expect(sampler.shouldSample({ traceId: 't3', durationMs: 20, hasError: false }, 0.5)).toBe(false);
  });
});
