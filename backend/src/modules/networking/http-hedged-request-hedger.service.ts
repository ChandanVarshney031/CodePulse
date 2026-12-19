/**
 * Tail-Latency Hedged Request Coordinator [NET-MESH-07]
 * Tracks hedge budget ratio to prevent retry amplification storms while
 * allowing speculative backup requests for slow tail RPCs.
 */

export class HttpHedgedRequestHedgerService {
  private readonly hedgeDelayMs: number;
  private readonly maxHedgeRatio: number;
  private totalRequests = 0;
  private hedgedRequests = 0;

  constructor(hedgeDelayMs = 45, maxHedgeRatio = 0.1) {
    this.hedgeDelayMs = hedgeDelayMs;
    this.maxHedgeRatio = maxHedgeRatio;
  }

  public recordPrimaryStart(): void {
    this.totalRequests += 1;
  }

  public shouldIssueHedge(elapsedMs: number): boolean {
    if (elapsedMs < this.hedgeDelayMs || this.totalRequests === 0) {
      return false;
    }
    const nextRatio = (this.hedgedRequests + 1) / this.totalRequests;
    if (nextRatio > this.maxHedgeRatio) {
      return false;
    }
    this.hedgedRequests += 1;
    return true;
  }
}
