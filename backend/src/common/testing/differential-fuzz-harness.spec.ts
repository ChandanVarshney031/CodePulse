import { DifferentialFuzzHarness } from './differential-fuzz-harness';

describe('DifferentialFuzzHarness', () => {
  it('detects divergence between baseline and candidate and grows corpus', () => {
    const harness = new DifferentialFuzzHarness<number, number>();
    const res = harness.run(
      [1, 2],
      (x) => x * 2,
      (x) => (x === 5 ? 99 : x * 2),
      (base, i) => base + i,
      { iterations: 6 },
    );

    expect(res.mismatches.length).toBeGreaterThanOrEqual(1);
    expect(res.corpusSize).toBeGreaterThan(2);
  });
});
