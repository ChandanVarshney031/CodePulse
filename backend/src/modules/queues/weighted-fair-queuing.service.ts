/**
 * Deficit Weighted Round-Robin (DWRR) Multi-Tenant Job Scheduler [QUEUE-SCHED-03]
 * Schedules queued jobs across tenant queues proportionally to assigned weights.
 */

export interface WeightedJob {
  id: string;
  cost: number;
}

export class WeightedFairQueuingService {
  private readonly queues = new Map<string, { weight: number; deficit: number; jobs: WeightedJob[] }>();
  private readonly order: string[] = [];
  private cursor = 0;
  private roundStarted = false;

  public registerTenant(tenantId: string, weight: number): void {
    if (!this.queues.has(tenantId)) {
      this.queues.set(tenantId, { weight: Math.max(1, weight), deficit: 0, jobs: [] });
      this.order.push(tenantId);
    }
  }

  public enqueue(tenantId: string, job: WeightedJob): void {
    const q = this.queues.get(tenantId);
    if (!q) throw new Error(`Unregistered tenant: ${tenantId}`);
    q.jobs.push(job);
  }

  public dequeueNext(): { tenantId: string; job: WeightedJob } | null {
    if (this.order.length === 0) return null;
    const totalJobs = Array.from(this.queues.values()).reduce((acc, q) => acc + q.jobs.length, 0);
    if (totalJobs === 0) return null;

    for (let spins = 0; spins < this.order.length * 10; spins++) {
      const tenantId = this.order[this.cursor];
      const q = this.queues.get(tenantId)!;
      if (q.jobs.length > 0) {
        if (!this.roundStarted) {
          q.deficit += q.weight;
          this.roundStarted = true;
        }
        if (q.jobs[0].cost <= q.deficit) {
          const job = q.jobs.shift()!;
          q.deficit -= job.cost;
          if (q.jobs.length === 0) {
            q.deficit = 0;
            this.cursor = (this.cursor + 1) % this.order.length;
            this.roundStarted = false;
          }
          return { tenantId, job };
        }
      } else {
        q.deficit = 0;
      }
      this.cursor = (this.cursor + 1) % this.order.length;
      this.roundStarted = false;
    }
    return null;
  }
}
