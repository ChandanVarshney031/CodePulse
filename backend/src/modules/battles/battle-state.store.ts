import { BadRequestException, Injectable, Logger } from '@nestjs/common';

export interface BattleRoomState {
  battleId: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'PAUSED';
  currentRound: number;
  totalRounds: number;
  challengerId: string;
  opponentId: string;
  scores: Record<string, number>;
  roundStartedAt: number;
  expiresAt: number;
}

@Injectable()
export class BattleStateStore {
  private static readonly ROOM_TTL_MS = 2 * 60 * 60 * 1000;
  private readonly logger = new Logger(BattleStateStore.name);

  // In-memory Redis Hash mirror
  private static roomHashes = new Map<string, BattleRoomState>();
  private static roomLocks = new Map<string, Promise<void>>();

  private cloneState(state: BattleRoomState): BattleRoomState {
    return {
      ...state,
      scores: { ...state.scores },
    };
  }

  private async withRoomLock<T>(battleId: string, fn: () => Promise<T>): Promise<T> {
    const prev = BattleStateStore.roomLocks.get(battleId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => next);
    BattleStateStore.roomLocks.set(battleId, chained);

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (BattleStateStore.roomLocks.get(battleId) === chained) {
        BattleStateStore.roomLocks.delete(battleId);
      }
    }
  }

  async setRoomState(battleId: string, state: BattleRoomState): Promise<void> {
    this.purgeExpiredRooms();
    const key = `battle:room:${battleId}`;
    const cloned = this.cloneState(state);
    cloned.expiresAt = Date.now() + BattleStateStore.ROOM_TTL_MS;
    BattleStateStore.roomHashes.set(key, cloned);
    this.logger.log(`[Redis State Store] Saved battle state for room #${battleId}`);
  }

  async getRoomState(battleId: string): Promise<BattleRoomState | null> {
    const key = `battle:room:${battleId}`;
    const state = BattleStateStore.roomHashes.get(key);
    if (!state) return null;

    if (state.expiresAt < Date.now()) {
      BattleStateStore.roomHashes.delete(key);
      return null;
    }

    return this.cloneState(state);
  }

  async updatePlayerScore(battleId: string, playerId: string, pointsEarned: number): Promise<void> {
    if (!playerId || typeof playerId !== 'string') {
      throw new BadRequestException('Valid playerId is required');
    }
    if (typeof pointsEarned !== 'number' || !Number.isFinite(pointsEarned)) {
      throw new BadRequestException('pointsEarned must be a finite number');
    }

    await this.withRoomLock(battleId, async () => {
      const state = await this.getRoomState(battleId);
      if (!state) return;

      state.scores[playerId] = (state.scores[playerId] || 0) + pointsEarned;
      await this.setRoomState(battleId, state);
    });
  }

  async removeRoom(battleId: string): Promise<void> {
    const key = `battle:room:${battleId}`;
    BattleStateStore.roomHashes.delete(key);
    this.logger.log(`[Redis State Store] Expired battle room #${battleId}`);
  }

  purgeExpiredRooms(now = Date.now()): number {
    let purged = 0;
    for (const [key, state] of BattleStateStore.roomHashes.entries()) {
      if (state.expiresAt < now) {
        BattleStateStore.roomHashes.delete(key);
        purged++;
      }
    }
    return purged;
  }

  getActiveRoomCount(): number {
    this.purgeExpiredRooms();
    return BattleStateStore.roomHashes.size;
  }
}
