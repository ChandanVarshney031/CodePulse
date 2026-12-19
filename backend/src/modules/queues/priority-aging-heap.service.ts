/**
 * Starvation-Free Priority Queue with Age-Based Promotion [QUEUE-SCHED-06]
 * Boosts effective priority of long-waiting jobs so low-priority tasks never starve.
 */

export interface AgedTask<T = unknown> {
  id: string;
  basePriority: number; // higher = more urgent
  enqueuedAtMs: number;
  payload: T;
}

export class PriorityAgingHeapService<T = unknown> {
  private readonly agingRatePerSec: number;
  private readonly tasks: Array<AgedTask<T>> = [];

  constructor(agingRatePerSec = 1) {
    this.agingRatePerSec = agingRatePerSec;
  }

  public enqueue(task: AgedTask<T>): void {
    this.tasks.push(task);
  }

  private effectiveScore(task: AgedTask<T>, nowMs: number): number {
    const waitedSec = Math.max(0, (nowMs - task.enqueuedAtMs) / 1000);
    return task.basePriority + waitedSec * this.agingRatePerSec;
  }

  public popNext(nowMs = Date.now()): AgedTask<T> | null {
    if (this.tasks.length === 0) return null;
    let bestIdx = 0;
    let bestScore = this.effectiveScore(this.tasks[0], nowMs);
    for (let i = 1; i < this.tasks.length; i++) {
      const score = this.effectiveScore(this.tasks[i], nowMs);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return this.tasks.splice(bestIdx, 1)[0];
  }
}
