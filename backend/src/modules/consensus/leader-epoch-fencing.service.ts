/**
 * Monotonic Leader Epoch Fencing Validator [DIST-ENGINE-10]
 * Guards storage partitions against zombie-leader writes by rejecting any
 * mutation carrying an epoch older than the highest observed term.
 */

export interface EpochWriteRequest {
  partitionId: string;
  leaderId: string;
  epoch: number;
}

export class LeaderEpochFencingService {
  private readonly partitionEpochs = new Map<string, { epoch: number; leaderId: string }>();

  public advanceEpoch(partitionId: string, leaderId: string, newEpoch: number): boolean {
    const current = this.partitionEpochs.get(partitionId);
    if (current && newEpoch <= current.epoch) {
      return false;
    }
    this.partitionEpochs.set(partitionId, { epoch: newEpoch, leaderId });
    return true;
  }

  public authorizeWrite(req: EpochWriteRequest): { allowed: boolean; reason?: string } {
    const current = this.partitionEpochs.get(req.partitionId);
    if (!current) {
      this.partitionEpochs.set(req.partitionId, { epoch: req.epoch, leaderId: req.leaderId });
      return { allowed: true };
    }
    if (req.epoch < current.epoch) {
      return { allowed: false, reason: `Stale epoch ${req.epoch} < active ${current.epoch}` };
    }
    if (req.epoch === current.epoch && req.leaderId !== current.leaderId) {
      return { allowed: false, reason: `Conflicting leader ${req.leaderId} for epoch ${req.epoch}` };
    }
    if (req.epoch > current.epoch) {
      this.partitionEpochs.set(req.partitionId, { epoch: req.epoch, leaderId: req.leaderId });
    }
    return { allowed: true };
  }
}
