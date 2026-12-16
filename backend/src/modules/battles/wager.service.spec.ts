import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { WagerService, WagerStatus } from './wager.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('WagerService Escrow State Machine (Issue #7774)', () => {
  let service: WagerService;
  let prismaMock: any;

  beforeEach(() => {
    prismaMock = {
      user: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id === 'user-poor') {
            return { id: 'user-poor', xp: 50 };
          }
          if (where.id === 'user-missing') {
            return null;
          }
          return { id: where.id, xp: 2000 };
        }),
      },
    };
    service = new WagerService(prismaMock as PrismaService);
  });

  it('rejects non-finite, non-positive amounts, self-wagering, and insufficient XP', async () => {
    await expect(
      service.createEscrowWager('btl-1', 'user-1', 'user-2', NaN),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createEscrowWager('btl-1', 'user-1', 'user-1', 100),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createEscrowWager('btl-1', 'user-missing', 'user-2', 100),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.createEscrowWager('btl-1', 'user-poor', 'user-2', 500),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes lockedTotal dynamically and prevents duplicate lock or settlement', async () => {
    const wager = await service.createEscrowWager('btl-2', 'user-1', 'user-2', 500);
    expect(wager.status).toBe(WagerStatus.ESCROW);

    await expect(service.settleWager(wager.id, 'user-1')).rejects.toThrow(
      BadRequestException,
    );

    const locked = await service.lockOpponentWager(wager.id, 'user-2');
    expect(locked.lockedTotal).toBe(1000);

    await expect(service.lockOpponentWager(wager.id, 'user-2')).rejects.toThrow(
      ConflictException,
    );

    await expect(
      service.settleWager(wager.id, 'attacker-99', 500),
    ).rejects.toThrow(BadRequestException);

    const settled = await service.settleWager(wager.id, 'user-1', 500);
    expect(settled.status).toBe(WagerStatus.PAID_OUT);
    expect(settled.payout).toBe(1000);

    // Prevent double-payout or post-payout refund
    await expect(service.settleWager(wager.id, 'user-1', 500)).rejects.toThrow(
      ConflictException,
    );
    await expect(service.refundWager(wager.id)).rejects.toThrow(
      ConflictException,
    );
  });

  it('prevents settlement or duplicate refund after wager is refunded', async () => {
    const wager = await service.createEscrowWager('btl-3', 'user-1', 'user-2', 300);
    await service.lockOpponentWager(wager.id, 'user-2');

    const refunded = await service.refundWager(wager.id);
    expect(refunded.status).toBe(WagerStatus.REFUNDED);

    await expect(service.refundWager(wager.id)).rejects.toThrow(ConflictException);
    await expect(service.settleWager(wager.id, 'user-1')).rejects.toThrow(
      ConflictException,
    );
  });
});
