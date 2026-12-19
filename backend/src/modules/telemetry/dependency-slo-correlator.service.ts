/**
 * Service Dependency DAG Root-Cause Correlator [TELEMETRY-PIPE-10]
 * Traces unhealthy downstream dependencies to isolate root-cause services
 * rather than paging on cascading upstream symptom alerts.
 */

export class DependencySloCorrelatorService {
  private readonly deps = new Map<string, Set<string>>();
  private readonly unhealthy = new Set<string>();

  public addDependency(caller: string, callee: string): void {
    let set = this.deps.get(caller);
    if (!set) {
      set = new Set<string>();
      this.deps.set(caller, set);
    }
    set.add(callee);
  }

  public setServiceHealth(service: string, isHealthy: boolean): void {
    if (isHealthy) this.unhealthy.delete(service);
    else this.unhealthy.add(service);
  }

  public findRootCauses(): string[] {
    const roots: string[] = [];
    for (const svc of this.unhealthy) {
      const callees = Array.from(this.deps.get(svc) ?? []);
      const hasUnhealthyDependency = callees.some((c) => this.unhealthy.has(c));
      if (!hasUnhealthyDependency) {
        roots.push(svc);
      }
    }
    return roots.sort();
  }
}
