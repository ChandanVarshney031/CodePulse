import { describe, it, expect } from 'vitest';
import { RouteLatencyHistogram } from './latency-histogram';

describe('RouteLatencyHistogram (#8577)', () => {
  it('computes p50, p95, and p99 percentiles per route', () => {
    const hist = new RouteLatencyHistogram(200);
    for (let i = 1; i <= 100; i++) {
      hist.record('/api/v1/leaderboard', i);
    }

    const summary = hist.getSummary('/api/v1/leaderboard');
    expect(summary).toEqual({
      route: '/api/v1/leaderboard',
      count: 100,
      minMs: 1,
      maxMs: 100,
      p50Ms: 50,
      p95Ms: 95,
      p99Ms: 99,
    });
    expect(Object.keys(hist.getSnapshot())).toEqual(['/api/v1/leaderboard']);
  });

  it('bounds memory using a rolling window and ignores invalid durations', () => {
    const hist = new RouteLatencyHistogram(10);
    for (let i = 1; i <= 25; i++) {
      hist.record('/api/v1/compare', i * 10);
    }
    hist.record('/api/v1/compare', -5);
    hist.record('/api/v1/compare', Number.NaN);

    const summary = hist.getSummary('/api/v1/compare');
    expect(summary?.count).toBe(10);
    expect(summary?.minMs).toBe(160);
    expect(summary?.maxMs).toBe(250);
  });
});
