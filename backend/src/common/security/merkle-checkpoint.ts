import { createHash, timingSafeEqual } from 'node:crypto';

export interface MerkleCheckpointRecord {
  epoch: number;
  root: string;
  leafCount: number;
  previousRoot: string | null;
  createdAt: string;
}

export interface MerkleProofStep {
  sibling: string;
  position: 'left' | 'right';
}

export class MerkleCheckpointService {
  private readonly checkpoints: MerkleCheckpointRecord[] = [];

  private hash(input: string): string {
    return createHash('sha256').update(input).digest('hex');
  }

  computeRoot(leaves: string[]): string {
    if (leaves.length === 0) {
      return this.hash('empty-merkle-tree');
    }
    let layer = leaves.map((l) => this.hash(`leaf:${l}`));
    while (layer.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        const left = layer[i];
        const right = layer[i + 1] ?? left;
        next.push(this.hash(`node:${left}:${right}`));
      }
      layer = next;
    }
    return layer[0];
  }

  generateProof(leaves: string[], index: number): MerkleProofStep[] {
    if (index < 0 || index >= leaves.length) {
      throw new Error('leaf index out of range');
    }
    const proof: MerkleProofStep[] = [];
    let layer = leaves.map((l) => this.hash(`leaf:${l}`));
    let idx = index;

    while (layer.length > 1) {
      const isRight = idx % 2 === 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1;
      const sibling = layer[siblingIdx] ?? layer[idx];
      proof.push({ sibling, position: isRight ? 'left' : 'right' });

      const next: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        const left = layer[i];
        const right = layer[i + 1] ?? left;
        next.push(this.hash(`node:${left}:${right}`));
      }
      layer = next;
      idx = Math.floor(idx / 2);
    }

    return proof;
  }

  verifyProof(leaf: string, proof: MerkleProofStep[], expectedRoot: string): boolean {
    let current = this.hash(`leaf:${leaf}`);
    for (const step of proof) {
      current =
        step.position === 'left'
          ? this.hash(`node:${step.sibling}:${current}`)
          : this.hash(`node:${current}:${step.sibling}`);
    }
    const a = Buffer.from(current, 'hex');
    const b = Buffer.from(expectedRoot, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  createCheckpoint(leaves: string[], now: Date = new Date()): MerkleCheckpointRecord {
    const previous = this.checkpoints[this.checkpoints.length - 1] ?? null;
    const root = this.computeRoot(leaves);
    const record: MerkleCheckpointRecord = {
      epoch: this.checkpoints.length + 1,
      root,
      leafCount: leaves.length,
      previousRoot: previous?.root ?? null,
      createdAt: now.toISOString(),
    };
    this.checkpoints.push(record);
    return { ...record };
  }

  getCheckpoints(): MerkleCheckpointRecord[] {
    return this.checkpoints.map((c) => ({ ...c }));
  }
}
