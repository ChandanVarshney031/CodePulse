/**
 * Multi-Window SLO Burn-Rate Calculator [TELEMETRY-PIPE-05]
 * Computes remaining error budget and burn-rate multipliers against an availability target.
 */

export interface SloEvaluation {
  errorRate: number;
  errorBudgetRemainingPct: number;
  burnRate: number;
  alertSeverity: 'NONE' | 'WARN' | 'PAGE';
}

export class SloErrorBudgetTrackerService {
  private readonly sloTarget: number;

  constructor(sloTarget = 0.999) {
    if (sloTarget <= 0 || sloTarget >= 1) {
      throw new Error('SLO target must be strictly between 0 and 1');
    }
    this.sloTarget = sloTarget;
  }

  public evaluate(totalRequests: number, failedRequests: number): SloEvaluation {
    if (totalRequests <= 0) {
      return { errorRate: 0, errorBudgetRemainingPct: 100, burnRate: 0, alertSeverity: 'NONE' };
    }
    const allowedErrorRate = 1 - this.sloTarget;
    const errorRate = failedRequests / totalRequests;
    const burnRate = errorRate / allowedErrorRate;
    const remainingPct = Math.max(0, (1 - burnRate) * 100);

    let alertSeverity: 'NONE' | 'WARN' | 'PAGE' = 'NONE';
    if (burnRate >= 14.4) alertSeverity = 'PAGE';
    else if (burnRate >= 3.0) alertSeverity = 'WARN';

    return {
      errorRate,
      errorBudgetRemainingPct: remainingPct,
      burnRate,
      alertSeverity,
    };
  }
}
