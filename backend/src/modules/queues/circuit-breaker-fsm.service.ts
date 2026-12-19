/**
 * Three-State Circuit Breaker FSM [QUEUE-SCHED-05]
 * Transitions between CLOSED, OPEN, and HALF_OPEN states to shed failing downstream calls.
 */

export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitBreakerFsmService {
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private state: BreakerState = 'CLOSED';
  private failures = 0;
  private openedAtMs = 0;

  constructor(failureThreshold = 3, resetTimeoutMs = 5000) {
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
  }

  public getState(nowMs = Date.now()): BreakerState {
    if (this.state === 'OPEN' && nowMs - this.openedAtMs >= this.resetTimeoutMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  public canExecute(nowMs = Date.now()): boolean {
    return this.getState(nowMs) !== 'OPEN';
  }

  public recordSuccess(): void {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  public recordFailure(nowMs = Date.now()): BreakerState {
    this.failures += 1;
    if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAtMs = nowMs;
    }
    return this.state;
  }
}
