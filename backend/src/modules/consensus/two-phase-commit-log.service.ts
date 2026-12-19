/**
 * Persistent Two-Phase Commit (2PC) Coordinator [DIST-ENGINE-05]
 * Coordinates atomic distributed transactions across participants with
 * explicit PREPARE, COMMIT, and ABORT state transitions.
 */

export type TxState = 'INIT' | 'PREPARED' | 'COMMITTED' | 'ABORTED';

export interface DistributedTxRecord {
  txId: string;
  participants: string[];
  votes: Record<string, boolean>;
  state: TxState;
}

export class TwoPhaseCommitLogService {
  private readonly txs = new Map<string, DistributedTxRecord>();

  public begin(txId: string, participants: string[]): DistributedTxRecord {
    if (participants.length === 0) {
      throw new Error('Transaction requires at least one participant');
    }
    const record: DistributedTxRecord = {
      txId,
      participants: [...new Set(participants)],
      votes: {},
      state: 'INIT',
    };
    this.txs.set(txId, record);
    return { ...record };
  }

  public recordPrepareVote(txId: string, participant: string, commitVote: boolean): TxState {
    const tx = this.txs.get(txId);
    if (!tx) throw new Error(`Unknown transaction: ${txId}`);
    if (tx.state === 'COMMITTED' || tx.state === 'ABORTED') return tx.state;

    tx.votes[participant] = commitVote;
    if (!commitVote) {
      tx.state = 'ABORTED';
      return tx.state;
    }

    const allVotedYes = tx.participants.every((p) => tx.votes[p] === true);
    if (allVotedYes) {
      tx.state = 'PREPARED';
    }
    return tx.state;
  }

  public finalize(txId: string): TxState {
    const tx = this.txs.get(txId);
    if (!tx) throw new Error(`Unknown transaction: ${txId}`);
    tx.state = tx.state === 'PREPARED' ? 'COMMITTED' : 'ABORTED';
    return tx.state;
  }

  public getState(txId: string): TxState | null {
    return this.txs.get(txId)?.state ?? null;
  }
}
