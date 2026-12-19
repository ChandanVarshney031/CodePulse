import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HdrLatencyHistogramService } from './hdr-latency-histogram.service.ts';

describe('HdrLatencyHistogramService (TELEMETRY-PIPE-01)', () => {
  it('computes accurate p50, p95, and p99 latencies', () => {
    const hist = new HdrLatencyHistogramService(500);
    for (let i = 1; i <= 100; i++) {
      hist.record(i);
    }
    const report = hist.summary();
    assert.strictEqual(report.count, 100);
    assert.strictEqual(report.p50, 50);
    assert.strictEqual(report.p95, 95);
    assert.strictEqual(report.p99, 99);
  });
});
