import { createHash } from 'node:crypto';

/**
 * Merkle Tree Anti-Entropy State Diffing Engine [DIST-ENGINE-04]
 * Computes deterministic bucket hashes so replicas can pinpoint divergent
 * key ranges without transferring full dataset snapshots.
 */

export interface BucketDigest {
  bucketIndex: number;
  hash: string;
}

export class MerkleAntiEntropySyncService {
  private readonly bucketCount: number;

  constructor(bucketCount = 16) {
    if (bucketCount < 1) {
      throw new Error('bucketCount must be at least 1');
    }
    this.bucketCount = bucketCount;
  }

  private bucketForKey(key: string): number {
    const digest = createHash('sha256').update(key).digest();
    return digest.readUInt32BE(0) % this.bucketCount;
  }

  public computeDigests(entries: Record<string, string>): BucketDigest[] {
    const buckets: Array<Array<[string, string]>> = Array.from({ length: this.bucketCount }, () => []);
    for (const [key, value] of Object.entries(entries)) {
      buckets[this.bucketForKey(key)].push([key, value]);
    }

    return buckets.map((items, bucketIndex) => {
      items.sort((a, b) => a[0].localeCompare(b[0]));
      const hasher = createHash('sha256');
      for (const [k, v] of items) {
        hasher.update(`${k}=${v};`);
      }
      return { bucketIndex, hash: hasher.digest('hex') };
    });
  }

  public findDivergentBuckets(local: BucketDigest[], remote: BucketDigest[]): number[] {
    const remoteMap = new Map(remote.map((b) => [b.bucketIndex, b.hash]));
    const divergent: number[] = [];
    for (const b of local) {
      if (remoteMap.get(b.bucketIndex) !== b.hash) {
        divergent.push(b.bucketIndex);
      }
    }
    return divergent;
  }
}
