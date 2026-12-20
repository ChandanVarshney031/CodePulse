import { ConstantShapePadding } from './constant-shape-padding';

describe('ConstantShapePadding', () => {
  it('pads batches to bucket boundaries without altering real items', () => {
    const padder = new ConstantShapePadding([4, 8, 16]);
    const batch = padder.pad(['a', 'b', 'c'], (i) => `dummy-${i}`);

    expect(batch.realCount).toBe(3);
    expect(batch.bucketSize).toBe(4);
    expect(batch.paddedCount).toBe(1);
    expect(batch.items).toEqual(['a', 'b', 'c', 'dummy-0']);
  });
});
