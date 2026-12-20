import { describe, it, expect } from 'vitest';
import { ZkDeveloperCredentialPipeline, ZkProofReplayGuard } from './zk-proof-pipeline';

describe('ZkProofReplayGuard (#8580)', () => {
  it('accepts a valid proof once and rejects replayed nonces deterministically', async () => {
    const guard = new ZkProofReplayGuard();
    const payload = await ZkDeveloperCredentialPipeline.generateEloCredentialProof({
      userElo: 1950,
      userSecretSeed: 'test-seed-8580',
    });

    const first = guard.verifyAndConsume(payload, 'nonce-session-1');
    expect(first).toEqual({ valid: true, replayed: false });
    expect(guard.hasNonce('nonce-session-1')).toBe(true);

    const replay = guard.verifyAndConsume(payload, 'nonce-session-1');
    expect(replay.valid).toBe(false);
    expect(replay.replayed).toBe(true);
  });

  it('rejects tampered proof payloads without consuming the nonce', async () => {
    const guard = new ZkProofReplayGuard();
    const payload = await ZkDeveloperCredentialPipeline.generateEloCredentialProof({
      userElo: 1950,
      userSecretSeed: 'test-seed-8580-tampered',
    });
    const tampered = {
      ...payload,
      proof: {
        ...payload.proof,
        pi_a: ['0x0', payload.proof.pi_a[1], payload.proof.pi_a[2]] as [string, string, string?],
      },
    };

    const res = guard.verifyAndConsume(tampered, 'nonce-fresh');
    expect(res.valid).toBe(false);
    expect(res.replayed).toBe(false);
    expect(guard.hasNonce('nonce-fresh')).toBe(false);
  });
});
