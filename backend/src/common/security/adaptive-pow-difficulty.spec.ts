import { AdaptivePowDifficultyScaler } from './adaptive-pow-difficulty';

describe('AdaptivePowDifficultyScaler', () => {
  it('scales PoW difficulty with abuse score and verifies valid solutions', () => {
    const scaler = new AdaptivePowDifficultyScaler({
      baseDifficulty: 2,
      minDifficulty: 2,
      maxDifficulty: 6,
      abuseThreshold: 0.5,
    });

    expect(scaler.computeDifficulty(0.1)).toBe(2);
    expect(scaler.computeDifficulty(0.8)).toBeGreaterThan(2);
    expect(scaler.computeDifficulty(10)).toBe(6);

    let nonce = 0;
    while (!scaler.verifySolution('chal-1', String(nonce), 2)) {
      nonce++;
    }
    expect(scaler.verifySolution('chal-1', String(nonce), 2)).toBe(true);
  });
});
