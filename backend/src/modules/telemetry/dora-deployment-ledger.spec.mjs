import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DoraDeploymentLedgerService } from './dora-deployment-ledger.service.ts';

describe('DoraDeploymentLedgerService (TELEMETRY-PIPE-08)', () => {
  it('computes accurate DORA lead time, failure rate, and MTTR', () => {
    const ledger = new DoraDeploymentLedgerService();
    ledger.recordDeployment({ id: 'd1', leadTimeMinutes: 30, failed: false });
    ledger.recordDeployment({ id: 'd2', leadTimeMinutes: 60, failed: true, recoveryMinutes: 20 });
    ledger.recordDeployment({ id: 'd3', leadTimeMinutes: 90, failed: false });
    ledger.recordDeployment({ id: 'd4', leadTimeMinutes: 20, failed: false });

    const s = ledger.summarize();
    assert.strictEqual(s.totalDeployments, 4);
    assert.strictEqual(s.meanLeadTimeMinutes, 50);
    assert.strictEqual(s.changeFailureRatePct, 25);
    assert.strictEqual(s.mttrMinutes, 20);
  });
});
