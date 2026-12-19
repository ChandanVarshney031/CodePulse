/**
 * gRPC Deadline Budget Propagator [NET-MESH-03]
 * Tracks remaining RPC timeout budgets across nested microservice hops
 * and rejects calls whose deadline has already expired.
 */

export class GrpcDeadlinePropagatorService {
  private readonly minHopBudgetMs: number;

  constructor(minHopBudgetMs = 15) {
    this.minHopBudgetMs = minHopBudgetMs;
  }

  public remainingBudgetMs(deadlineAtMs: number, nowMs = Date.now()): number {
    return Math.max(0, deadlineAtMs - nowMs);
  }

  public propagateForDownstream(
    incomingDeadlineMs: number,
    localOverheadMs = 10,
    nowMs = Date.now(),
  ): { allowed: boolean; downstreamDeadlineMs: number; remainingMs: number } {
    const remaining = incomingDeadlineMs - nowMs - localOverheadMs;
    if (remaining < this.minHopBudgetMs) {
      return { allowed: false, downstreamDeadlineMs: 0, remainingMs: Math.max(0, remaining) };
    }
    return {
      allowed: true,
      downstreamDeadlineMs: nowMs + remaining,
      remainingMs: remaining,
    };
  }
}
