import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GcPauseTelemetryService } from './gc-pause-telemetry.service.ts';

describe('GcPauseTelemetryService (TELEMETRY-PIPE-09)', () => {
  it('flags sustained monotonic heap growth as a potential leak', () => {
    const svc = new GcPauseTelemetryService();
    [100, 110, 125, 140, 155].forEach((mb, idx) => {
      svc.recordSample({ timestampMs: idx * 1000, heapUsedMb: mb, gcPauseMs: 8 });
    });
    assert.strictEqual(svc.detectSustainedLeak(4), true);
    assert.strictEqual(svc.maxGcPauseMs(), 8);
  });
});
