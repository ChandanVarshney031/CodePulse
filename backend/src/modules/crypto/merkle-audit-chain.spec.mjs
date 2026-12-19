import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MerkleAuditChainService } from './merkle-audit-chain.service.ts';

describe('MerkleAuditChainService (CRYPTO-GUARD-07)', () => {
  it('detects any tampering in the chained audit log', () => {
    const ledger = new MerkleAuditChainService();
    const e0 = ledger.append('admin', 'CREATE_ORG');
    const e1 = ledger.append('admin', 'ROTATE_KEY');

    assert.strictEqual(ledger.verifyIntegrity([e0, e1]), true);
    const tampered = [e0, { ...e1, action: 'DELETE_ORG' }];
    assert.strictEqual(ledger.verifyIntegrity(tampered), false);
  });
});
