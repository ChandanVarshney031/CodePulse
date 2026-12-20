import { createHash } from 'node:crypto';

export class P2PBuildCacheVerifier {
  private readonly peerScores = new Map<string, number>();

  verifyArtifact(peerId: string, expectedSha256: string, payload: Buffer): boolean {
    const actual = createHash('sha256').update(payload).digest('hex');
    const valid = actual === expectedSha256;
    const prev = this.peerScores.get(peerId) ?? 0;
    this.peerScores.set(peerId, valid ? prev + 1 : prev - 5);
    return valid;
  }

  getPeerScore(peerId: string): number {
    return this.peerScores.get(peerId) ?? 0;
  }
}
