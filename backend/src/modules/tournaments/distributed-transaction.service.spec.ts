import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  DistributedTransactionCoordinator,
  TwoPhaseParticipant,
} from './distributed-transaction.service';

describe('DistributedTransactionCoordinator (2PC Distributed Payouts)', () => {
  let coordinator: DistributedTransactionCoordinator;

  beforeEach(() => {
    coordinator = new DistributedTransactionCoordinator();
  });

  it('successfully commits transaction when all participants prepare', async () => {
    const escrowParticipant: TwoPhaseParticipant = {
      name: 'EscrowVault',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const userBalanceParticipant: TwoPhaseParticipant = {
      name: 'UserBalanceService',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const xpLedgerParticipant: TwoPhaseParticipant = {
      name: 'XpLedgerService',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      tournamentId: 'tourney-100',
      context: { payoutAmount: 500, winnerId: 'user-777' },
      participants: [escrowParticipant, userBalanceParticipant, xpLedgerParticipant],
    });

    expect(result.success).toBe(true);
    expect(result.phase).toBe('COMMITTED');

    expect(escrowParticipant.prepare).toHaveBeenCalledOnce();
    expect(userBalanceParticipant.prepare).toHaveBeenCalledOnce();
    expect(xpLedgerParticipant.prepare).toHaveBeenCalledOnce();

    expect(escrowParticipant.commit).toHaveBeenCalledOnce();
    expect(userBalanceParticipant.commit).toHaveBeenCalledOnce();
    expect(xpLedgerParticipant.commit).toHaveBeenCalledOnce();

    expect(escrowParticipant.rollback).not.toHaveBeenCalled();

    const record = coordinator.getTransaction(result.txId);
    expect(record).toBeDefined();
    expect(record?.phase).toBe('COMMITTED');
    expect(record?.journal.some((j) => j.phase === 'COMMITTED')).toBe(true);
  });

  it('aborts and rolls back prepared participants if one participant declines prepare', async () => {
    const escrowParticipant: TwoPhaseParticipant = {
      name: 'EscrowVault',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const insufficientFundsParticipant: TwoPhaseParticipant = {
      name: 'UserBalanceService',
      prepare: vi.fn().mockResolvedValue(false), // Declines!
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      tournamentId: 'tourney-101',
      context: { payoutAmount: 10000, winnerId: 'user-888' },
      participants: [escrowParticipant, insufficientFundsParticipant],
    });

    expect(result.success).toBe(false);
    expect(result.phase).toBe('ABORTED');
    expect(result.error).toContain('declined prepare phase');

    // Escrow prepared, so it must be rolled back to prevent orphaned funds
    expect(escrowParticipant.commit).not.toHaveBeenCalled();
    expect(escrowParticipant.rollback).toHaveBeenCalledOnce();
  });

  it('aborts transaction if prepare times out', async () => {
    const slowParticipant: TwoPhaseParticipant = {
      name: 'SlowExternalBank',
      prepare: vi.fn().mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(true), 200))
      ),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      context: { amount: 50 },
      participants: [slowParticipant],
      timeoutMs: 50, // times out before 200ms
    });

    expect(result.success).toBe(false);
    expect(result.phase).toBe('ABORTED');
    expect(result.error).toContain('timed out');
  });

  it('clears the prepare timeout timer when transaction completes early', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fastParticipant: TwoPhaseParticipant = {
      name: 'FastParticipant',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      context: { amount: 10 },
      participants: [fastParticipant],
      timeoutMs: 30000,
    });

    expect(result.success).toBe(true);
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('rolls back a late-preparing participant that resolves after timeout', async () => {
    const slowParticipant: TwoPhaseParticipant = {
      name: 'LateParticipant',
      prepare: vi.fn().mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(true), 60))
      ),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      context: { amount: 25 },
      participants: [slowParticipant],
      timeoutMs: 15,
    });

    expect(result.success).toBe(false);
    expect(result.phase).toBe('ABORTED');

    // Wait for the late prepare() to settle and trigger late rollback
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(slowParticipant.rollback).toHaveBeenCalledOnce();
  });

  it('surfaces rollback failures in TransactionResult and journal', async () => {
    const p1: TwoPhaseParticipant = {
      name: 'EscrowVault',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockRejectedValue(new Error('vault offline')),
    };
    const p2: TwoPhaseParticipant = {
      name: 'FailingParticipant',
      prepare: vi.fn().mockResolvedValue(false),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    const result = await coordinator.executeTransaction({
      context: { amount: 100 },
      participants: [p1, p2],
    });

    expect(result.success).toBe(false);
    expect(result.phase).toBe('ABORTED');
    expect(result.error).toContain('rollback failures');
    expect(result.error).toContain('vault offline');
  });

  it('rejects empty or duplicate participant names and invalid timeoutMs', async () => {
    await expect(
      coordinator.executeTransaction({ context: {}, participants: [] })
    ).rejects.toThrow('At least one participant is required');

    const dup: TwoPhaseParticipant = {
      name: 'Dup',
      prepare: vi.fn().mockResolvedValue(true),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
    };

    await expect(
      coordinator.executeTransaction({ context: {}, participants: [dup, dup] })
    ).rejects.toThrow("Duplicate participant 'Dup'");

    await expect(
      coordinator.executeTransaction({ context: {}, participants: [dup], timeoutMs: -5 })
    ).rejects.toThrow('timeoutMs must be a positive finite number');
  });
});
