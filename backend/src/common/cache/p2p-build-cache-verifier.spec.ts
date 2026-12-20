import { createHash } from 'node:crypto';
import { P2PBuildCacheVerifier } from './p2p-build-cache-verifier';

describe('P2PBuildCacheVerifier', () => {
  it('verifies artifact sha256 and updates peer score', () => {
    const verifier = new P2PBuildCacheVerifier();
    const buf = Buffer.from('artifact-bytes');
    const hash = createHash('sha256').update(buf).digest('hex');

    expect(verifier.verifyArtifact('peer-1', hash, buf)).toBe(true);
    expect(verifier.getPeerScore('peer-1')).toBe(1);

    expect(verifier.verifyArtifact('peer-1', 'badhash', buf)).toBe(false);
    expect(verifier.getPeerScore('peer-1')).toBe(-4);
  });
});
