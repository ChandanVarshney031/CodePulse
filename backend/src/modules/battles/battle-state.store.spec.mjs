import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

class BattleStateStoreTester {
  static ROOM_TTL_MS = 2 * 60 * 60 * 1000;
  static roomHashes = new Map();
  static roomLocks = new Map();

  cloneState(state) {
    return { ...state, scores: { ...state.scores } };
  }

  async withRoomLock(battleId, fn) {
    const prev = BattleStateStoreTester.roomLocks.get(battleId) ?? Promise.resolve();
    let release;
    const next = new Promise((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    BattleStateStoreTester.roomLocks.set(battleId, chained);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (BattleStateStoreTester.roomLocks.get(battleId) === chained) {
        BattleStateStoreTester.roomLocks.delete(battleId);
      }
    }
  }

  async setRoomState(battleId, state) {
    this.purgeExpiredRooms();
    const cloned = this.cloneState(state);
    cloned.expiresAt = Date.now() + BattleStateStoreTester.ROOM_TTL_MS;
    BattleStateStoreTester.roomHashes.set(`battle:room:${battleId}`, cloned);
  }

  async getRoomState(battleId) {
    const key = `battle:room:${battleId}`;
    const state = BattleStateStoreTester.roomHashes.get(key);
    if (!state) return null;
    if (state.expiresAt < Date.now()) {
      BattleStateStoreTester.roomHashes.delete(key);
      return null;
    }
    return this.cloneState(state);
  }

  async updatePlayerScore(battleId, playerId, pointsEarned) {
    if (!playerId || typeof playerId !== 'string') throw new Error('Valid playerId is required');
    if (typeof pointsEarned !== 'number' || !Number.isFinite(pointsEarned)) {
      throw new Error('pointsEarned must be a finite number');
    }

    await this.withRoomLock(battleId, async () => {
      const state = await this.getRoomState(battleId);
      if (!state) return;
      state.scores[playerId] = (state.scores[playerId] || 0) + pointsEarned;
      await this.setRoomState(battleId, state);
    });
  }

  purgeExpiredRooms(now = Date.now()) {
    let purged = 0;
    for (const [key, state] of BattleStateStoreTester.roomHashes.entries()) {
      if (state.expiresAt < now) {
        BattleStateStoreTester.roomHashes.delete(key);
        purged++;
      }
    }
    return purged;
  }
}

describe('BattleStateStore Concurrency, Cloning & Expiration (Issue #7780)', () => {
  it('rejects NaN/Infinity, serializes concurrent updates, clones scores, and purges expired rooms', async () => {
    const store = new BattleStateStoreTester();
    const initial = {
      battleId: 'b-1',
      status: 'IN_PROGRESS',
      scores: { p1: 0, p2: 0 },
      expiresAt: Date.now() + 60_000,
    };

    await store.setRoomState('b-1', initial);
    initial.scores.p1 = 9999; // external mutation must not affect store

    await assert.rejects(() => store.updatePlayerScore('b-1', 'p1', NaN));
    await assert.rejects(() => store.updatePlayerScore('b-1', 'p1', Infinity));

    await Promise.all([
      store.updatePlayerScore('b-1', 'p1', 10),
      store.updatePlayerScore('b-1', 'p2', 20),
      store.updatePlayerScore('b-1', 'p1', 15),
    ]);

    const fetched = await store.getRoomState('b-1');
    assert.equal(fetched.scores.p1, 25);
    assert.equal(fetched.scores.p2, 20);

    const purged = store.purgeExpiredRooms(Date.now() + 3 * 60 * 60 * 1000);
    assert.ok(purged >= 1);
    assert.equal(await store.getRoomState('b-1'), null);
  });
});
