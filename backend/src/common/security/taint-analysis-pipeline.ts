export interface TaintFlowEdge {
  from: string;
  to: string;
  sanitized?: boolean;
}

export interface TaintFinding {
  source: string;
  sink: string;
  path: string[];
}

export class TaintAnalysisPipeline {
  analyze(
    sources: string[],
    sinks: string[],
    edges: TaintFlowEdge[],
  ): TaintFinding[] {
    const sinkSet = new Set(sinks);
    const adj = new Map<string, TaintFlowEdge[]>();

    for (const edge of edges) {
      if (edge.sanitized) continue;
      const list = adj.get(edge.from) ?? [];
      list.push(edge);
      adj.set(edge.from, list);
    }

    const findings: TaintFinding[] = [];
    for (const source of sources) {
      const queue: Array<{ node: string; path: string[] }> = [
        { node: source, path: [source] },
      ];
      const visited = new Set<string>([source]);

      while (queue.length > 0) {
        const current = queue.shift()!;
        if (sinkSet.has(current.node) && current.path.length > 1) {
          findings.push({
            source,
            sink: current.node,
            path: current.path,
          });
          continue;
        }

        for (const next of adj.get(current.node) ?? []) {
          if (!visited.has(next.to)) {
            visited.add(next.to);
            queue.push({ node: next.to, path: [...current.path, next.to] });
          }
        }
      }
    }

    return findings;
  }
}
