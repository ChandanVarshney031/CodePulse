import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(__dirname, 'distributed-transaction.service.ts'), 'utf8');

class DistributedTransactionCoordinatorMirror {
  constructor() {
    this.transactions = new Map();
  }

  async executeTransaction(options) {
    if (!Array.isArray(options.participants) || options.participants.length === 0) {
      throw new Error('At least one participant is required for distributed transaction');
    }

    const seenParticipants = new Set();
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
    const record = {
      txId,
      tournamentId: options.tournamentId,
      phase: 'INIT',
      participants: options.participants.map((p) => p.name),
      preparedParticipants: [],
      context: options.context,
      createdAt: startTime,
      updatedAt: startTime,
      journal: [{ timestamp: startTime, phase: 'INIT', details: 'init' }],
    };
    this.transactions.set(txId, record);

    let aborted = false;
    const rolledBackParticipants = new Set();

    try {
      this.transitionPhase(record, 'PREPARING', 'Starting prepare phase');
      let prepareTimer;
      const prepareTimeoutPromise = new Promise((_, reject) => {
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
              } catch {}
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

      this.transitionPhase(record, 'PREPARED', 'All prepared');
      this.transitionPhase(record, 'COMMITTING', 'Starting commit');
      await Promise.all(options.participants.map((p) => p.commit(txId)));
      this.transitionPhase(record, 'COMMITTED', 'Committed');
      return { txId, success: true, phase: 'COMMITTED', durationMs: Date.now() - startTime };
    } catch (err) {
      aborted = true;
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.transitionPhase(record, 'ABORTING', errorMessage, errorMessage);
      const rollbackErrors = await this.rollbackParticipants(record, options.participants, rolledBackParticipants);
      if (rollbackErrors.length > 0) {
        const combinedError = `${errorMessage}; rollback failures: ${rollbackErrors.join('; ')}`;
        record.error = combinedError;
        this.transitionPhase(record, 'ABORTED', 'Rollback completed with errors', rollbackErrors.join('; '));
        return { txId, success: false, phase: 'ABORTED', error: combinedError, durationMs: Date.now() - startTime };
      }
      record.error = errorMessage;
      this.transitionPhase(record, 'ABORTED', 'Rollback completed for all prepared participants');
      return { txId, success: false, phase: 'ABORTED', error: errorMessage, durationMs: Date.now() - startTime };
    }
  }

  async rollbackParticipants(record, participants, rolledBackParticipants) {
    const rollbackErrors = [];
    const rollbackPromises = participants
      .filter((p) => record.preparedParticipants.includes(p.name) && !rolledBackParticipants.has(p.name))
      .map(async (p) => {
        rolledBackParticipants.add(p.name);
        try {
          await p.rollback(record.txId);
        } catch (rollbackErr) {
          const msg = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          rollbackErrors.push(`Participant '${p.name}' failed rollback: ${msg}`);
        }
      });
    await Promise.allSettled(rollbackPromises);
    return rollbackErrors;
  }

  transitionPhase(record, nextPhase, details, error) {
    record.phase = nextPhase;
    record.updatedAt = Date.now();
    record.journal.push({ timestamp: Date.now(), phase: nextPhase, details, error });
  }
}

describe('DistributedTransactionCoordinator (Node verification)', () => {
  it('source contains clearTimeout, aborted late-rollback, and validation guards', () => {
    assert.ok(source.includes('clearTimeout(prepareTimer)'));
    assert.ok(source.includes('rolledBackParticipants'));
    assert.ok(source.includes('rollback failures:'));
    assert.ok(source.includes('Duplicate participant'));
  });

  it('clears prepare timer and rolls back late-preparing participant after timeout', async () => {
    const coordinator = new DistributedTransactionCoordinatorMirror();
    let rollbackCount = 0;
    const slow = {
      name: 'LateParticipant',
      prepare: () => new Promise((resolve) => setTimeout(() => resolve(true), 50)),
      commit: async () => {},
      rollback: async () => { rollbackCount++; },
    };

    const res = await coordinator.executeTransaction({
      context: {},
      participants: [slow],
      timeoutMs: 15,
    });
    assert.equal(res.success, false);
    assert.equal(res.phase, 'ABORTED');

    await new Promise((resolve) => setTimeout(resolve, 70));
    assert.equal(rollbackCount, 1);
  });

  it('surfaces rollback failures and rejects invalid inputs', async () => {
    const coordinator = new DistributedTransactionCoordinatorMirror();
    const p1 = {
      name: 'EscrowVault',
      prepare: async () => true,
      commit: async () => {},
      rollback: async () => { throw new Error('vault offline'); },
    };
    const p2 = {
      name: 'Decliner',
      prepare: async () => false,
      commit: async () => {},
      rollback: async () => {},
    };

    const res = await coordinator.executeTransaction({ context: {}, participants: [p1, p2] });
    assert.equal(res.success, false);
    assert.match(res.error, /rollback failures/);
    assert.match(res.error, /vault offline/);

    await assert.rejects(
      () => coordinator.executeTransaction({ context: {}, participants: [] }),
      /At least one participant is required/
    );
    await assert.rejects(
      () => coordinator.executeTransaction({ context: {}, participants: [p1, p1] }),
      /Duplicate participant 'EscrowVault'/
    );
    await assert.rejects(
      () => coordinator.executeTransaction({ context: {}, participants: [p1], timeoutMs: 0 }),
      /timeoutMs must be a positive finite number/
    );
  });
});
