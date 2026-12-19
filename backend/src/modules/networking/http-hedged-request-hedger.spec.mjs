import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HttpHedgedRequestHedgerService } from './http-hedged-request-hedger.service.ts';

describe('HttpHedgedRequestHedgerService (NET-MESH-07)', () => {
  it('issues speculative hedges only after delay and within budget ratio', () => {
    const hedger = new HttpHedgedRequestHedgerService(50, 0.2);
    for (let i = 0; i < 5; i++) hedger.recordPrimaryStart();

    assert.strictEqual(hedger.shouldIssueHedge(20), false);
    assert.strictEqual(hedger.shouldIssueHedge(60), true);  // 1/5 = 0.20
    assert.strictEqual(hedger.shouldIssueHedge(60), false); // 2/5 = 0.40 > 0.20
  });
});
