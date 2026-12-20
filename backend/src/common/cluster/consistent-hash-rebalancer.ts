import { createHash } from 'node:crypto';

export interface RebalanceMove {
  key: string;
  fromShard: string;
  toShard: string;
}

export class ConsistentHashShardRebalancer {
  private readonly ring: Array<{ hash: number; shard: string }> = [];

  constructor(private readonly virtualNodes = 32) {}

  private hashInt(value: string): number {
    return createHash('sha256').update(value).digest().readUInt32BE(0);
  }

  addShard(shardId: string): void {
    for (let i = 0; i < this.virtualNodes; i++) {
      this.ring.push({ hash: this.hashInt(`${shardId}#${i}`), shard: shardId });
    }
    this.ring.sort((a, b) => a.hash - b.hash);
  }

  removeShard(shardId: string): void {
    for (let i = this.ring.length - 1; i >= 0; i--) {
      if (this.ring[i].shard === shardId) {
        this.ring.splice(i, 1);
      }
    }
  }

  getShard(key: string): string {
    if (this.ring.length === 0) throw new Error('No shards configured');
    const h = this.hashInt(key);
    for (const node of this.ring) {
      if (node.hash >= h) return node.shard;
    }
    return this.ring[0].shard;
  }

  planRebalance(keys: string[], previousAssignment: Record<string, string>): RebalanceMove[] {
    const moves: RebalanceMove[] = [];
    for (const key of keys) {
      const nextShard = this.getShard(key);
      const prevShard = previousAssignment[key];
      if (prevShard && prevShard !== nextShard) {
        moves.push({ key, fromShard: prevShard, toShard: nextShard });
      }
    }
    return moves;
  }
}
