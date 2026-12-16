import { BadRequestException } from '@nestjs/common';
import { BattleStateStore, BattleRoomState } from './battle-state.store';

describe('BattleStateStore Concurrency & Lifecycle (Issue #7780)', () => {
  let store: BattleStateStore;

  const makeState = (battleId: string): BattleRoomState => ({
    battleId,
    status: 'IN_PROGRESS',
    currentRound: 1,
    totalRounds: 3,
    challengerId: 'p1',
    opponentId: 'p2',
    scores: { p1: 0, p2: 0 },
    roundStartedAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  });

  beforeEach(async () => {
    store = new BattleStateStore();
    await store.removeRoom('btl-race');
    await store.removeRoom('btl-clone');
    await store.removeRoom('btl-expired');
  });

  it('rejects non-finite pointsEarned values (NaN / Infinity) without corrupting scores', async () => {
    await store.setRoomState('btl-race', makeState('btl-race'));

    await expect(store.updatePlayerScore('btl-race', 'p1', NaN)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      store.updatePlayerScore('btl-race', 'p1', Infinity),
    ).rejects.toThrow(BadRequestException);

    const state = await store.getRoomState('btl-race');
    expect(state?.scores.p1).toBe(0);
  });

  it('serializes concurrent updatePlayerScore calls without losing updates', async () => {
    await store.setRoomState('btl-race', makeState('btl-race'));

    await Promise.all([
      store.updatePlayerScore('btl-race', 'p1', 10),
      store.updatePlayerScore('btl-race', 'p2', 20),
      store.updatePlayerScore('btl-race', 'p1', 15),
    ]);

    const state = await store.getRoomState('btl-race');
    expect(state?.scores.p1).toBe(25);
    expect(state?.scores.p2).toBe(20);
  });

  it('clones scores on set/get so external mutations do not corrupt stored state', async () => {
    const initial = makeState('btl-clone');
    await store.setRoomState('btl-clone', initial);

    initial.scores.p1 = 9999;
    const fetched = await store.getRoomState('btl-clone');
    expect(fetched?.scores.p1).toBe(0);

    fetched!.scores.p2 = 8888;
    const fetchedAgain = await store.getRoomState('btl-clone');
    expect(fetchedAgain?.scores.p2).toBe(0);
  });

  it('purges expired rooms via purgeExpiredRooms', async () => {
    await store.setRoomState('btl-expired', makeState('btl-expired'));
    const futureMs = Date.now() + 3 * 60 * 60 * 1000;
    const purged = store.purgeExpiredRooms(futureMs);
    expect(purged).toBeGreaterThanOrEqual(1);
    expect(await store.getRoomState('btl-expired')).toBeNull();
  });
});
