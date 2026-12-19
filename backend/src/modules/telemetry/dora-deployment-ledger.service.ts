/**
 * DORA Metrics Aggregator [TELEMETRY-PIPE-08]
 * Computes deployment frequency, mean lead time for changes, change failure rate, and MTTR.
 */

export interface DeploymentEvent {
  id: string;
  leadTimeMinutes: number;
  failed: boolean;
  recoveryMinutes?: number;
}

export interface DoraSummary {
  totalDeployments: number;
  meanLeadTimeMinutes: number;
  changeFailureRatePct: number;
  mttrMinutes: number;
}

export class DoraDeploymentLedgerService {
  private readonly deployments: DeploymentEvent[] = [];

  public recordDeployment(event: DeploymentEvent): void {
    this.deployments.push({ ...event });
  }

  public summarize(): DoraSummary {
    const total = this.deployments.length;
    if (total === 0) {
      return { totalDeployments: 0, meanLeadTimeMinutes: 0, changeFailureRatePct: 0, mttrMinutes: 0 };
    }
    const totalLead = this.deployments.reduce((acc, d) => acc + d.leadTimeMinutes, 0);
    const failures = this.deployments.filter((d) => d.failed);
    const recovered = failures.filter((d) => typeof d.recoveryMinutes === 'number');
    const totalRecovery = recovered.reduce((acc, d) => acc + (d.recoveryMinutes ?? 0), 0);

    return {
      totalDeployments: total,
      meanLeadTimeMinutes: totalLead / total,
      changeFailureRatePct: (failures.length / total) * 100,
      mttrMinutes: recovered.length > 0 ? totalRecovery / recovered.length : 0,
    };
  }
}
