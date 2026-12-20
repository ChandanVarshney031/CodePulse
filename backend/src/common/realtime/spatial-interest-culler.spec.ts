import { SpatialInterestCuller } from './spatial-interest-culler';

describe('SpatialInterestCuller', () => {
  const culler = new SpatialInterestCuller();

  it('culls entities outside radius and sorts by priority then distance', () => {
    const listener = { id: 'me', x: 0, y: 0, z: 0 };
    const result = culler.cull(
      listener,
      [
        { id: 'far', x: 100, y: 0, priority: 10 },
        { id: 'near-low', x: 2, y: 0, priority: 1 },
        { id: 'mid-high', x: 5, y: 0, priority: 5 },
        { id: 'me', x: 0, y: 0, priority: 99 },
      ],
      { radius: 10, maxEntities: 2 },
    );

    expect(result.map((e) => e.id)).toEqual(['mid-high', 'near-low']);
  });
});
