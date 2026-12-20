import { MerkleCheckpointService } from './merkle-checkpoint';

describe('MerkleCheckpointService', () => {
  it('chains checkpoints and verifies inclusion proofs with timing-safe equality', () => {
    const svc = new MerkleCheckpointService();
    const leaves = ['p1', 'p2', 'p3'];
    const cp1 = svc.createCheckpoint(leaves);
    const cp2 = svc.createCheckpoint([...leaves, 'p4']);

    expect(cp1.epoch).toBe(1);
    expect(cp2.previousRoot).toBe(cp1.root);

    const proof = svc.generateProof(leaves, 1);
    expect(svc.verifyProof('p2', proof, cp1.root)).toBe(true);
    expect(svc.verifyProof('tampered', proof, cp1.root)).toBe(false);
  });
});
