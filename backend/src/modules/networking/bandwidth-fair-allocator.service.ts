/**
 * Max-Min Fair Bandwidth Allocator [NET-MESH-09]
 * Distributes shared egress capacity across active tenant demands using water-filling.
 */

export class BandwidthFairAllocatorService {
  public allocate(totalCapacity: number, demands: Record<string, number>): Record<string, number> {
    const entries = Object.entries(demands).map(([tenant, demand]) => ({
      tenant,
      demand: Math.max(0, demand),
      allocated: 0,
    }));
    let remaining = Math.max(0, totalCapacity);

    while (remaining > 1e-9) {
      const active = entries.filter((e) => e.demand - e.allocated > 1e-9);
      if (active.length === 0) break;

      const share = remaining / active.length;
      let usedThisRound = 0;
      for (const item of active) {
        const grant = Math.min(share, item.demand - item.allocated);
        item.allocated += grant;
        usedThisRound += grant;
      }
      remaining -= usedThisRound;
      if (usedThisRound <= 1e-9) break;
    }

    const result: Record<string, number> = {};
    for (const e of entries) {
      result[e.tenant] = Number(e.allocated.toFixed(6));
    }
    return result;
  }
}
