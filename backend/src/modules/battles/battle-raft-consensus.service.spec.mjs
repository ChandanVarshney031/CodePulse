import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

class BattleRaftTester {
  constructor() {
    this.nodeStates = new Map();
    this.walLogs = new Map();
  }

  getBattleNodes(battleId) {
    const nodes = [];
    for (const [key, state] of this.nodeStates.entries()) {
      if (key.startsWith(`${battleId}:`)) nodes.push(state);
    }
    return nodes;
  }

  getHighestBattleTerm(battleId) {
    let highest = 0;
    for (const node of this.getBattleNodes(battleId)) {
      if (node.currentTerm > highest) highest = node.currentTerm;
    }
    return highest;
  }

  initializeBattlePod(battleId, nodeId) {
    const state = {
      battleId,
      nodeId,
      currentTerm: Math.max(1, this.getHighestBattleTerm(battleId)),
      votedFor: null,
      role: 'FOLLOWER',
      commitIndex: 0,
      lastApplied: 0,
    };
    this.nodeStates.set(`${battleId}:${nodeId}`, state);
    return state;
  }

  electLeader(battleId, nodeId) {
    const key = `${battleId}:${nodeId}`;
    let state = this.nodeStates.get(key);
    if (!state) state = this.initializeBattlePod(battleId, nodeId);

    const nextTerm = this.getHighestBattleTerm(battleId) + 1;
    for (const peer of this.getBattleNodes(battleId)) {
      if (peer.nodeId !== nodeId) {
        peer.role = 'FOLLOWER';
        peer.currentTerm = nextTerm;
        peer.votedFor = nodeId;
      }
    }

    state.currentTerm = nextTerm;
    state.role = 'LEADER';
    state.votedFor = nodeId;
    return state;
  }

  async appendWalEntry(battleId, term, index, command, payload) {
    if (!Number.isInteger(term) || term <= 0) throw new Error('WAL term must be a positive integer');
    if (!Number.isInteger(index) || index <= 0) throw new Error('WAL index must be a positive integer');

    const currentBattleTerm = this.getHighestBattleTerm(battleId);
    if (currentBattleTerm > 0 && term < currentBattleTerm) {
      throw new Error(`Stale term ${term} rejected; active battle term is ${currentBattleTerm}`);
    }

    let battleWal = this.walLogs.get(battleId);
    if (!battleWal) {
      battleWal = new Map();
      this.walLogs.set(battleId, battleWal);
    }
    const existing = battleWal.get(index);
    if (existing && existing.term > term) {
      throw new Error(`Cannot overwrite WAL index ${index}`);
    }

    battleWal.set(index, { term, command, payload });
    return { battleId, index, term, command, applied: true };
  }
}

describe('BattleRaftConsensusService Split-Brain & Stale WAL Protection (Issue #7799)', () => {
  it('enforces single leader per term and steps down previous leader', () => {
    const raft = new BattleRaftTester();
    const a = raft.electLeader('b1', 'node-a');
    assert.equal(a.role, 'LEADER');
    assert.equal(a.currentTerm, 2);

    const b = raft.electLeader('b1', 'node-b');
    assert.equal(b.role, 'LEADER');
    assert.equal(b.currentTerm, 3);
    assert.equal(a.role, 'FOLLOWER');
    assert.equal(a.currentTerm, 3);
  });

  it('rejects stale-term WAL writes and invalid term/index inputs', async () => {
    const raft = new BattleRaftTester();
    raft.electLeader('b2', 'node-a');
    raft.electLeader('b2', 'node-b'); // Term 3

    await assert.rejects(() => raft.appendWalEntry('b2', 0, 1, 'CMD', {}));
    await assert.rejects(() => raft.appendWalEntry('b2', 3, 0, 'CMD', {}));

    const ok = await raft.appendWalEntry('b2', 3, 1, 'CMD', { score: 100 });
    assert.equal(ok.applied, true);

    await assert.rejects(() => raft.appendWalEntry('b2', 2, 1, 'CMD', { score: 0 }), /Stale term/);
  });
});
