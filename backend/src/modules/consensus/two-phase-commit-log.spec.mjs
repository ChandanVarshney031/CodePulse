import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TwoPhaseCommitLogService } from './two-phase-commit-log.service.ts';

describe('TwoPhaseCommitLogService (DIST-ENGINE-05)', () => {
  it('commits only when every participant votes yes in prepare phase', () => {
    const coord = new TwoPhaseCommitLogService();
    coord.begin('tx-1', ['db-a', 'db-b']);
    assert.strictEqual(coord.recordPrepareVote('tx-1', 'db-a', true), 'INIT');
    assert.strictEqual(coord.recordPrepareVote('tx-1', 'db-b', true), 'PREPARED');
    assert.strictEqual(coord.finalize('tx-1'), 'COMMITTED');
  });

  it('aborts immediately when any participant votes no', () => {
    const coord = new TwoPhaseCommitLogService();
    coord.begin('tx-2', ['db-a', 'db-b']);
    assert.strictEqual(coord.recordPrepareVote('tx-2', 'db-a', false), 'ABORTED');
    assert.strictEqual(coord.finalize('tx-2'), 'ABORTED');
  });
});
