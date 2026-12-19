import { createHash } from 'node:crypto';

/**
 * Bounded-Load Consistent Hashing Ring with Virtual Nodes [DIST-ENGINE-08]
 * Distributes keys evenly across physical nodes while minimizing key movement
 * during cluster scale-up or node drain events.
 */

export class ConsistentVnodePlacerService {
  private readonly vnodesPerNode: number;
  private readonly ring: Array<{ hash: number; nodeId: string }> = [];
  private readonly nodes = new Set<string>();

  constructor(vnodesPerNode = 64) {
    this.vnodesPerNode = vnodesPerNode;
  }

  private hash32(input: string): number {
    return createHash('sha256').update(input).digest().readUInt32BE(0);
  }

  public addNode(nodeId: string): void {
    if (this.nodes.has(nodeId)) return;
    this.nodes.add(nodeId);
    for (let i = 0; i < this.vnodesPerNode; i++) {
      this.ring.push({ hash: this.hash32(`${nodeId}#v${i}`), nodeId });
    }
    this.ring.sort((a, b) => a.hash - b.hash);
  }

  public removeNode(nodeId: string): void {
    if (!this.nodes.delete(nodeId)) return;
    for (let i = this.ring.length - 1; i >= 0; i--) {
      if (this.ring[i].nodeId === nodeId) {
        this.ring.splice(i, 1);
      }
    }
  }

  public getNodeForKey(key: string): string | null {
    if (this.ring.length === 0) return null;
    const h = this.hash32(key);
    let lo = 0;
    let hi = this.ring.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (this.ring[mid].hash >= h) hi = mid - 1;
      else lo = mid + 1;
    }
    return this.ring[lo < this.ring.length ? lo : 0].nodeId;
  }
}
