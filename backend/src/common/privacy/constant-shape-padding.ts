export interface PaddedBatch<T> {
  items: T[];
  realCount: number;
  bucketSize: number;
  paddedCount: number;
}

export class ConstantShapePadding {
  constructor(
    private readonly buckets: readonly number[] = [16, 32, 64, 128, 256],
  ) {
    if (buckets.length === 0 || buckets.some((b) => !Number.isInteger(b) || b <= 0)) {
      throw new Error('buckets must be non-empty positive integers');
    }
  }

  selectBucket(count: number): number {
    if (count < 0) {
      throw new Error('count must be non-negative');
    }
    const sorted = [...this.buckets].sort((a, b) => a - b);
    for (const bucket of sorted) {
      if (count <= bucket) return bucket;
    }
    const step = sorted[sorted.length - 1];
    return Math.ceil(count / step) * step;
  }

  pad<T>(items: readonly T[], createDummy: (index: number) => T): PaddedBatch<T> {
    const bucketSize = this.selectBucket(items.length);
    const paddedCount = bucketSize - items.length;
    const output = [...items];

    for (let i = 0; i < paddedCount; i++) {
      output.push(createDummy(i));
    }

    return {
      items: output,
      realCount: items.length,
      bucketSize,
      paddedCount,
    };
  }
}
