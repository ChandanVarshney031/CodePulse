import { IncrementalSkillGraphInfluence } from './skill-graph-influence';

describe('IncrementalSkillGraphInfluence', () => {
  it('recomputes downstream skill influence incrementally', () => {
    const graph = new IncrementalSkillGraphInfluence();
    graph.addEdge({ from: 'ts', to: 'nestjs', weight: 0.8 });
    graph.addEdge({ from: 'nestjs', to: 'microservices', weight: 0.5 });

    const scores = graph.recomputeFrom(['ts']);
    expect(scores.get('nestjs')).toBeCloseTo(0.83, 2);
    expect(scores.get('microservices')).toBeCloseTo(0.50275, 2);
  });
});
