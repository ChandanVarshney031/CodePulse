import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

export type TransactionPhase =
  | 'INIT'
  | 'PREPARING'
  | 'PREPARED'
  | 'COMMITTING'
  | 'COMMITTED'
  | 'ABORTING'
  | 'ABORTED';

export interface TwoPhaseParticipant {
  name: string;
  prepare(txId: string, context: Record<string, unknown>): Promise<boolean>;
  commit(txId: string): Promise<void>;
  rollback(txId: string): Promise<void>;
}

export interface TransactionJournalEntry {
  timestamp: number;
  phase: TransactionPhase;
  details?: string;
  error?: string;
}

export interface TransactionRecord {
  txId: string;
  tournamentId?: string;
  phase: TransactionPhase;
  participants: string[];
  preparedParticipants: string[];
  context: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  journal: TransactionJournalEntry[];
  error?: string;
}

export interface ExecuteTransactionOptions {
  tournamentId?: string;
  context: Record<string, unknown>;
  participants: TwoPhaseParticipant[];
  timeoutMs?: number;
}

export interface TransactionResult {
  txId: string;
  success: boolean;
  phase: TransactionPhase;
  error?: string;
  durationMs: number;
}

@Injectable()
export class DistributedTransactionCoordinator {
  private readonly logger = new Logger(DistributedTransactionCoordinator.name);
  private readonly transactions = new Map<string, TransactionRecord>();

  /**
   * Executes an ACID distributed transaction across registered participants using 2PC.
   */
  public async executeTransaction(
    options: ExecuteTransactionOptions
  ): Promise<TransactionResult> {
    if (!Array.isArray(options.participants) || options.participants.length === 0) {
      throw new Error('At least one participant is required for distributed transaction');
    }

    const seenParticipants = new Set<string>();
    for (const participant of options.participants) {
      if (!participant || typeof participant.name !== 'string' || participant.name.trim().length === 0) {
        throw new Error('All participants must have a non-empty name');
      }
      if (seenParticipants.has(participant.name)) {
        throw new Error(`Duplicate participant '${participant.name}' is not allowed in transaction`);
      }
      seenParticipants.add(participant.name);
    }

    const timeoutMs = options.timeoutMs ?? 5000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error('timeoutMs must be a positive finite number');
    }

    const txId = `tx-${randomUUID()}`;
    const startTime = Date.now();

    const record: TransactionRecord = {
      txId,
      tournamentId: options.tournamentId,
      phase: 'INIT',
      participants: options.participants.map((p) => p.name),
      preparedParticipants: [],
      context: options.context,
      createdAt: startTime,
      updatedAt: startTime,
      journal: [
        {
          timestamp: startTime,
          phase: 'INIT',
          details: `Transaction initialized with ${options.participants.length} participants`,
        },
      ],
    };

    this.transactions.set(txId, record);
    let aborted = false;
    const rolledBackParticipants = new Set<string>();

    try {
      // PHASE 1: PREPARE
      this.transitionPhase(record, 'PREPARING', 'Starting prepare phase across participants');

      let prepareTimer: ReturnType<typeof setTimeout> | undefined;
      const prepareTimeoutPromise = new Promise<never>((_, reject) => {
        prepareTimer = setTimeout(
          () => reject(new Error(`Transaction prepare timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      });

      const prepareExecutions = options.participants.map(async (participant) => {
        const preparePromise = participant.prepare(txId, options.context).then(async (canPrepare) => {
          if (aborted) {
            if (canPrepare && !rolledBackParticipants.has(participant.name)) {
              rolledBackParticipants.add(participant.name);
              try {
                await participant.rollback(txId);
              } catch (lateRollbackErr) {
                const msg = lateRollbackErr instanceof Error ? lateRollbackErr.message : String(lateRollbackErr);
                this.logger.error(`Late rollback failed for '${participant.name}' in ${txId}: ${msg}`);
              }
            }
            return canPrepare;
          }

          if (canPrepare) {
            record.preparedParticipants.push(participant.name);
          }
          return canPrepare;
        });

        const canPrepare = await Promise.race([preparePromise, prepareTimeoutPromise]);
        if (!canPrepare) {
          throw new Error(`Participant '${participant.name}' declined prepare phase`);
        }

        return participant.name;
      });

      try {
        await Promise.all(prepareExecutions);
      } finally {
        if (prepareTimer !== undefined) {
          clearTimeout(prepareTimer);
        }
      }

      this.transitionPhase(record, 'PREPARED', 'All participants prepared successfully');

      // PHASE 2: COMMIT
      this.transitionPhase(record, 'COMMITTING', 'Starting commit phase');
      const commitExecutions = options.participants.map((participant) =>
        participant.commit(txId)
      );

      await Promise.all(commitExecutions);
      this.transitionPhase(record, 'COMMITTED', 'All participants committed successfully');

      return {
        txId,
        success: true,
        phase: 'COMMITTED',
        durationMs: Date.now() - startTime,
      };
    } catch (err) {
      aborted = true;
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(`Transaction ${txId} failed: ${errorMessage}`);

      // ROLLBACK PHASE: Abort all prepared participants
      this.transitionPhase(record, 'ABORTING', `Aborting transaction: ${errorMessage}`, errorMessage);
      const rollbackErrors = await this.rollbackParticipants(record, options.participants, rolledBackParticipants);

      if (rollbackErrors.length > 0) {
        const combinedError = `${errorMessage}; rollback failures: ${rollbackErrors.join('; ')}`;
        record.error = combinedError;
        this.transitionPhase(record, 'ABORTED', 'Rollback completed with errors', rollbackErrors.join('; '));
        return {
          txId,
          success: false,
          phase: 'ABORTED',
          error: combinedError,
          durationMs: Date.now() - startTime,
        };
      }

      record.error = errorMessage;
      this.transitionPhase(record, 'ABORTED', 'Rollback completed for all prepared participants');

      return {
        txId,
        success: false,
        phase: 'ABORTED',
        error: errorMessage,
        durationMs: Date.now() - startTime,
      };
    }
  }

  private async rollbackParticipants(
    record: TransactionRecord,
    participants: TwoPhaseParticipant[],
    rolledBackParticipants: Set<string>
  ): Promise<string[]> {
    const rollbackErrors: string[] = [];
    const rollbackPromises = participants
      .filter((p) => record.preparedParticipants.includes(p.name) && !rolledBackParticipants.has(p.name))
      .map(async (p) => {
        rolledBackParticipants.add(p.name);
        try {
          await p.rollback(record.txId);
        } catch (rollbackErr) {
          const msg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          this.logger.error(
            `Participant '${p.name}' failed rollback in ${record.txId}: ${msg}`
          );
          rollbackErrors.push(`Participant '${p.name}' failed rollback: ${msg}`);
        }
      });

    await Promise.allSettled(rollbackPromises);
    return rollbackErrors;
  }

  private transitionPhase(
    record: TransactionRecord,
    nextPhase: TransactionPhase,
    details?: string,
    error?: string
  ): void {
    record.phase = nextPhase;
    record.updatedAt = Date.now();
    record.journal.push({
      timestamp: Date.now(),
      phase: nextPhase,
      details,
      error,
    });
  }

  public getTransaction(txId: string): TransactionRecord | undefined {
    return this.transactions.get(txId);
  }

  public getActiveTransactions(): TransactionRecord[] {
    return Array.from(this.transactions.values()).filter(
      (tx) => tx.phase !== 'COMMITTED' && tx.phase !== 'ABORTED'
    );
  }

  public getTransactionsByTournament(tournamentId: string): TransactionRecord[] {
    return Array.from(this.transactions.values()).filter(
      (tx) => tx.tournamentId === tournamentId
    );
  }
}
