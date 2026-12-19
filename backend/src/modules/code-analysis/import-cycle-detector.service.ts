/**
 * Tarjan Strongly Connected Components (SCC) Import Cycle Detector [AST-ANALYZER-03]
 * Identifies circular dependency chains in module import graphs.
 */

export class ImportCycleDetectorService {
  public findCycles(graph: Record<string, string[]>): string[][] {
    let index = 0;
    const indices = new Map<string, number>();
    const lowlink = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const cycles: string[][] = [];

    const strongConnect = (v: string): void => {
      indices.set(v, index);
      lowlink.set(v, index);
      index += 1;
      stack.push(v);
      onStack.add(v);

      for (const w of graph[v] ?? []) {
        if (!indices.has(w)) {
          strongConnect(w);
          lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
        } else if (onStack.has(w)) {
          lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
        }
      }

      if (lowlink.get(v) === indices.get(v)) {
        const scc: string[] = [];
        while (true) {
          const w = stack.pop()!;
          onStack.delete(w);
          scc.push(w);
          if (w === v) break;
        }
        if (scc.length > 1 || (graph[v] ?? []).includes(v)) {
          cycles.push(scc.sort());
        }
      }
    };

    for (const node of Object.keys(graph)) {
      if (!indices.has(node)) strongConnect(node);
    }
    return cycles;
  }
}
