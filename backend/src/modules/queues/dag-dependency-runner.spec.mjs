import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DagDependencyRunnerService } from './dag-dependency-runner.service.ts';

describe('DagDependencyRunnerService (QUEUE-SCHED-09)', () => {
  it('computes valid topological order and throws on dependency cycles', () => {
    const dag = new DagDependencyRunnerService();
    dag.addTask('build', ['install']);
    dag.addTask('test', ['build']);
    dag.addTask('install', []);

    assert.deepStrictEqual(dag.executionOrder(), ['install', 'build', 'test']);

    dag.addTask('install', ['test']);
    assert.throws(() => dag.executionOrder(), /Cycle detected/);
  });
});
