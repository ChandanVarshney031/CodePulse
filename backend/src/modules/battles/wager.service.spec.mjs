import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const WagerStatus = {
  ESCROW: 'ESCROW',
  PAID_OUT: 'PAID_OUT',
  REFUNDED: 'REFUNDED',
};

class WagerServiceTester {
  constructor(prisma) {
    this.prisma = prisma;
    this.wagers = new Map();
  }

  getRequiredWager(wagerId) {
    const wager = this.wagers.get(wagerId);
    if (!wager) throw new Error(`Wager ${wagerId} not found.`);
    return wager;
  }

  async createEscrowWager(battleId, challengerId, opponentId, amount) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Wager amount must be a finite number greater than zero.');
    }
    if (!challengerId || !opponentId || challengerId === opponentId) {
      throw new Error('Challenger and opponent must be distinct users.');
    }
    const challenger = await this.prisma.user.findUnique({ where: { id: challengerId } });
    if (!challenger) throw new Error('Challenger not found');
    if (typeof challenger.xp === 'number' && challenger.xp < amount) {
      throw new Error('Insufficient XP balance for wager.');
    }

    const record = {
      id: `wager_${randomUUID()}`,
      battleId,
      challengerId,
      opponentId,
      amount,
      status: WagerStatus.ESCROW,
      opponentLocked: false,
      createdAt: new Date(),
    };
    this.wagers.set(record.id, record);
    return record;
  }

  async lockOpponentWager(wagerId, opponentId) {
    const wager = this.getRequiredWager(wagerId);
    if (wager.status !== WagerStatus.ESCROW) throw new Error(`Wager is already ${wager.status}.`);
    if (wager.opponentLocked) throw new Error('Opponent wager is already locked.');
    if (wager.opponentId !== opponentId) throw new Error('Opponent ID does not match wager.');
    wager.opponentLocked = true;
    return { wagerId: wager.id, opponentId, status: wager.status, lockedTotal: wager.amount * 2 };
  }

  async settleWager(wagerId, winnerId, amount) {
    const wager = this.getRequiredWager(wagerId);
    if (wager.status !== WagerStatus.ESCROW) throw new Error(`Wager is already ${wager.status}.`);
    if (!wager.opponentLocked) throw new Error('Opponent wager has not been locked yet.');
    if (winnerId !== wager.challengerId && winnerId !== wager.opponentId) {
      throw new Error('Winner must be a participant in this wager.');
    }
    if (amount !== undefined && amount !== wager.amount) {
      throw new Error('Settlement amount does not match escrowed wager amount.');
    }
    wager.status = WagerStatus.PAID_OUT;
    wager.winnerId = winnerId;
    return { wagerId: wager.id, winnerId, payout: wager.amount * 2, status: wager.status };
  }

  async refundWager(wagerId) {
    const wager = this.getRequiredWager(wagerId);
    if (wager.status !== WagerStatus.ESCROW) {
      throw new Error(`Cannot refund wager in ${wager.status} state.`);
    }
    wager.status = WagerStatus.REFUNDED;
    return { wagerId: wager.id, status: wager.status };
  }
}

describe('WagerService Escrow State Machine (Issue #7774)', () => {
  const prisma = {
    user: {
      findUnique: async ({ where }) => {
        if (where.id === 'poor') return { id: 'poor', xp: 50 };
        return { id: where.id, xp: 2000 };
      },
    },
  };

  it('rejects self-wagering, NaN amounts, and insufficient XP', async () => {
    const svc = new WagerServiceTester(prisma);
    await assert.rejects(() => svc.createEscrowWager('b1', 'u1', 'u2', NaN));
    await assert.rejects(() => svc.createEscrowWager('b1', 'u1', 'u1', 100));
    await assert.rejects(() => svc.createEscrowWager('b1', 'poor', 'u2', 500));
  });

  it('computes dynamic 2x lockedTotal and blocks double-payout and post-payout refund', async () => {
    const svc = new WagerServiceTester(prisma);
    const wager = await svc.createEscrowWager('b2', 'u1', 'u2', 500);
    const locked = await svc.lockOpponentWager(wager.id, 'u2');
    assert.equal(locked.lockedTotal, 1000);

    await assert.rejects(() => svc.settleWager(wager.id, 'attacker', 500));
    const settled = await svc.settleWager(wager.id, 'u1', 500);
    assert.equal(settled.payout, 1000);
    assert.equal(settled.status, 'PAID_OUT');

    await assert.rejects(() => svc.settleWager(wager.id, 'u1', 500));
    await assert.rejects(() => svc.refundWager(wager.id));
  });
});
