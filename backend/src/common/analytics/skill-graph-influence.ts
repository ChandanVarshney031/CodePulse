export interface SkillEdge {
  from: string;
  to: string;
  weight: number;
}

export class IncrementalSkillGraphInfluence {
  private readonly edges = new Map<string, SkillEdge[]>();
  private readonly scores = new Map<string, number>();

  addEdge(edge: SkillEdge): void {
    const list = this.edges.get(edge.from) ?? [];
    list.push(edge);
    this.edges.set(edge.from, list);
    if (!this.scores.has(edge.from)) this.scores.set(edge.from, 1);
    if (!this.scores.has(edge.to)) this.scores.set(edge.to, 1);
  }

  recomputeFrom(changedNodes: string[], damping = 0.85): Map<string, number> {
    const queue = [...changedNodes];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const node = queue.shift()!;
      if (visited.has(node)) continue;
      visited.add(node);

      const base = this.scores.get(node) ?? 1;
      for (const edge of this.edges.get(node) ?? []) {
        const nextScore = (1 - damping) + damping * base * edge.weight;
        this.scores.set(edge.to, nextScore);
        queue.push(edge.to);
      }
    }

    return new Map(this.scores);
  }
}
