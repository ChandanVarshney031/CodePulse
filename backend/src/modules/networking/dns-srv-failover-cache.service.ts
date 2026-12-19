/**
 * DNS SRV Resolver Cache with Health-Weighted Failover [NET-MESH-02]
 * Tracks endpoint health and priority/weight ordering with negative TTL caching.
 */

export interface SrvEndpoint {
  host: string;
  port: number;
  priority: number;
  weight: number;
  healthy: boolean;
  unhealthyUntilMs: number;
}

export class DnsSrvFailoverCacheService {
  private readonly records = new Map<string, SrvEndpoint[]>();

  public registerEndpoints(service: string, endpoints: SrvEndpoint[]): void {
    this.records.set(
      service,
      endpoints.map((e) => ({ ...e })),
    );
  }

  public markUnhealthy(service: string, host: string, port: number, cooldownMs = 5000, nowMs = Date.now()): void {
    const list = this.records.get(service) ?? [];
    for (const ep of list) {
      if (ep.host === host && ep.port === port) {
        ep.healthy = false;
        ep.unhealthyUntilMs = nowMs + cooldownMs;
      }
    }
  }

  public resolveBest(service: string, nowMs = Date.now()): SrvEndpoint | null {
    const list = this.records.get(service) ?? [];
    const available = list.filter((ep) => {
      if (!ep.healthy && nowMs >= ep.unhealthyUntilMs) {
        ep.healthy = true;
      }
      return ep.healthy;
    });
    if (available.length === 0) return null;
    available.sort((a, b) => a.priority - b.priority || b.weight - a.weight);
    return { ...available[0] };
  }
}
