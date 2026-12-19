import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SloErrorBudgetTrackerService } from './slo-error-budget-tracker.service.ts';

describe('SloErrorBudgetTrackerService (TELEMETRY-PIPE-05)', () => {
  it('triggers PAGE alert when burn rate exceeds 14.4x error budget', () => {
    const tracker = new SloErrorBudgetTrackerService(0.999);
    const healthy = tracker.evaluate(10000, 5);
    assert.strictEqual(healthy.alertSeverity, 'NONE');

    const critical = tracker.evaluate(1000, 20); // 2% error vs 0.1% budget -> 20x burn
    assert.strictEqual(critical.alertSeverity, 'PAGE');
    assert.ok(critical.burnRate >= 14.4);
  });
});
