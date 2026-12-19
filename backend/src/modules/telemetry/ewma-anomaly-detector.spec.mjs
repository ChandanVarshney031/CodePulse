import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EwmaAnomalyDetectorService } from './ewma-anomaly-detector.service.ts';

describe('EwmaAnomalyDetectorService (TELEMETRY-PIPE-02)', () => {
  it('flags sudden spikes above Z-score threshold while ignoring baseline jitter', () => {
    const det = new EwmaAnomalyDetectorService(0.2, 3.0);
    for (let i = 0; i < 20; i++) {
      const r = det.observe(10 + (i % 2));
      assert.strictEqual(r.isAnomaly, false);
    }
    const spike = det.observe(250);
    assert.strictEqual(spike.isAnomaly, true);
    assert.ok(spike.zScore > 3.0);
  });
});
