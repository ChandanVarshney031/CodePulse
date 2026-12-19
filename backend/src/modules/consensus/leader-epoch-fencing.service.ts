export type FencingDecisionReason =
  | 'accepted'
  | 'invalid_epoch'
  | 'stale_epoch'
  | 'leader_mismatch';

export interface FencingValidationResult {
  accepted: boolean;
  reason: FencingDecisionReason;
  currentEpoch: number;
  currentLeaderId: string | null;
}

export class LeaderEpochFencingService {
  private currentEpoch: number = 0;
  private currentLeaderId: string | null = null;

  constructor(initialEpoch: number = 0, initialLeaderId: string | null = null) {
    if (!Number.isInteger(initialEpoch) || initialEpoch < 0) {
      throw new RangeError('initialEpoch must be a non-negative integer');
    }
    this.currentEpoch = initialEpoch;
    this.currentLeaderId = initialLeaderId;
  }

  public advanceEpoch(newEpoch: number, newLeaderId: string): boolean {
    if (!Number.isInteger(newEpoch) || newEpoch <= this.currentEpoch) {
      return false;
    }
    if (!newLeaderId) {
      throw new Error('newLeaderId must not be empty');
    }
    this.currentEpoch = newEpoch;
    this.currentLeaderId = newLeaderId;
    return true;
  }

  public validateWriteRequest(epoch: number, leaderId: string): FencingValidationResult {
    if (!Number.isInteger(epoch) || epoch < 0) {
      return {
        accepted: false,
        reason: 'invalid_epoch',
        currentEpoch: this.currentEpoch,
        currentLeaderId: this.currentLeaderId,
      };
    }

    if (epoch < this.currentEpoch) {
      return {
        accepted: false,
        reason: 'stale_epoch',
        currentEpoch: this.currentEpoch,
        currentLeaderId: this.currentLeaderId,
      };
    }

    if (epoch > this.currentEpoch) {
      if (!leaderId) {
        return {
          accepted: false,
          reason: 'leader_mismatch',
          currentEpoch: this.currentEpoch,
          currentLeaderId: this.currentLeaderId,
        };
      }
      this.currentEpoch = epoch;
      this.currentLeaderId = leaderId;
      return {
        accepted: true,
        reason: 'accepted',
        currentEpoch: this.currentEpoch,
        currentLeaderId: this.currentLeaderId,
      };
    }

    if (this.currentLeaderId !== null && leaderId !== this.currentLeaderId) {
      return {
        accepted: false,
        reason: 'leader_mismatch',
        currentEpoch: this.currentEpoch,
        currentLeaderId: this.currentLeaderId,
      };
    }

    if (this.currentLeaderId === null && leaderId) {
      this.currentLeaderId = leaderId;
    }

    return {
      accepted: true,
      reason: 'accepted',
      currentEpoch: this.currentEpoch,
      currentLeaderId: this.currentLeaderId,
    };
  }

  public getState(): { currentEpoch: number; currentLeaderId: string | null } {
    return {
      currentEpoch: this.currentEpoch,
      currentLeaderId: this.currentLeaderId,
    };
  }
}
