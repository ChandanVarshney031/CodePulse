/**
 * Topological DAG Task Scheduler [QUEUE-SCHED-09]
 * Resolves multi-stage job dependencies and rejects cyclic graphs.
 */

export class DagDependencyRunnerService {
  private readonly dependencies = new Map<string, Set<string>>();

  public addTask(taskId: string, dependsOn: string[] = []): void {
    if (!this.dependencies.has(taskId)) {
      this.dependencies.set(taskId, new Set());
    }
    for (const dep of dependsOn) {
      if (!this.dependencies.has(dep)) {
        this.dependencies.set(dep, new Set());
      }
      this.dependencies.get(taskId)!.add(dep);
    }
  }

  public executionOrder(): string[] {
    const inDegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();

    for (const [task, deps] of this.dependencies.entries()) {
      inDegree.set(task, deps.size);
      for (const dep of deps) {
        const list = dependents.get(dep) ?? [];
        list.push(task);
        dependents.set(dep, list);
      }
    }

    const queue = Array.from(inDegree.entries())
      .filter(([, deg]) => deg === 0)
      .map(([task]) => task)
      .sort();

    const order: string[] = [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      order.push(curr);
      for (const next of dependents.get(curr) ?? []) {
        const nextDeg = (inDegree.get(next) ?? 1) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) {
          queue.push(next);
          queue.sort();
        }
      }
    }

    if (order.length !== this.dependencies.size) {
      throw new Error('Cycle detected in task DAG');
    }
    return order;
  }
}
