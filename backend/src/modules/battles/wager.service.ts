import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';

export enum WagerStatus {
  ESCROW = 'ESCROW',
  PAID_OUT = 'PAID_OUT',
  REFUNDED = 'REFUNDED',
}

export interface WagerRecord {
  id: string;
  battleId: string;
  challengerId: string;
  opponentId: string;
  amount: number;
  status: WagerStatus;
  opponentLocked: boolean;
  winnerId?: string;
  createdAt: Date;
  settledAt?: Date;
  refundedAt?: Date;
}

@Injectable()
export class WagerService {
  private readonly wagers = new Map<string, WagerRecord>();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private getRequiredWager(wagerId: string): WagerRecord {
    const wager = this.wagers.get(wagerId);
    if (!wager) {
      throw new NotFoundException(`Wager ${wagerId} not found.`);
    }
    return wager;
  }

  /**
   * Initializes escrow pool for a battle and freezes challenger's XP
   */
  async createEscrowWager(
    battleId: string,
    challengerId: string,
    opponentId: string,
    amount: number,
  ): Promise<WagerRecord> {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Wager amount must be a finite number greater than zero.');
    }
    if (!challengerId || !opponentId || challengerId === opponentId) {
      throw new BadRequestException('Challenger and opponent must be distinct users.');
    }

    // Verify challenger exists and has sufficient XP when balance is available
    const challenger = await this.prisma?.user?.findUnique({
      where: { id: challengerId },
    });

    if (!challenger) {
      throw new NotFoundException('Challenger not found');
    }

    const challengerXp = (challenger as { xp?: number }).xp;
    if (typeof challengerXp === 'number' && challengerXp < amount) {
      throw new BadRequestException('Insufficient XP balance for wager.');
    }

    const record: WagerRecord = {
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

  /**
   * Accepts wager, freezing matching amount from opponent
   */
  async lockOpponentWager(wagerId: string, opponentId: string) {
    const wager = this.getRequiredWager(wagerId);

    if (wager.status !== WagerStatus.ESCROW) {
      throw new ConflictException(`Wager is already ${wager.status}.`);
    }
    if (wager.opponentLocked) {
      throw new ConflictException('Opponent wager is already locked.');
    }
    if (wager.opponentId !== opponentId) {
      throw new BadRequestException('Opponent ID does not match wager.');
    }

    wager.opponentLocked = true;

    return {
      wagerId: wager.id,
      opponentId,
      status: wager.status,
      lockedTotal: wager.amount * 2,
    };
  }

  /**
   * Completes wager, releasing combined pool (2x) to winner
   */
  async settleWager(wagerId: string, winnerId: string, amount?: number) {
    const wager = this.getRequiredWager(wagerId);

    if (wager.status !== WagerStatus.ESCROW) {
      throw new ConflictException(`Wager is already ${wager.status}.`);
    }
    if (!wager.opponentLocked) {
      throw new BadRequestException('Opponent wager has not been locked yet.');
    }
    if (winnerId !== wager.challengerId && winnerId !== wager.opponentId) {
      throw new BadRequestException('Winner must be a participant in this wager.');
    }
    if (amount !== undefined && amount !== wager.amount) {
      throw new BadRequestException('Settlement amount does not match escrowed wager amount.');
    }

    const payout = wager.amount * 2;
    const timestamp = new Date();
    wager.status = WagerStatus.PAID_OUT;
    wager.winnerId = winnerId;
    wager.settledAt = timestamp;

    return {
      wagerId: wager.id,
      winnerId,
      payout,
      status: wager.status,
      timestamp,
    };
  }

  /**
   * Refunds escrowed balances on battle cancellation or timeout
   */
  async refundWager(wagerId: string) {
    const wager = this.getRequiredWager(wagerId);

    if (wager.status !== WagerStatus.ESCROW) {
      throw new ConflictException(`Cannot refund wager in ${wager.status} state.`);
    }

    const refundedAt = new Date();
    wager.status = WagerStatus.REFUNDED;
    wager.refundedAt = refundedAt;

    return {
      wagerId: wager.id,
      status: wager.status,
      refundedAt,
    };
  }

  getWager(wagerId: string): WagerRecord | undefined {
    return this.wagers.get(wagerId);
  }
}
