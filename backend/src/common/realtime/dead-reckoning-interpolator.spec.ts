import { DeadReckoningInterpolator } from './dead-reckoning-interpolator';

describe('DeadReckoningInterpolator', () => {
  it('clamps extrapolation time and speed within lag-compensation bounds', () => {
    const interp = new DeadReckoningInterpolator({
      maxExtrapolationMs: 200,
      maxSpeedUnitsPerSec: 100,
    });

    const out = interp.extrapolate(
      { x: 0, y: 0, vx: 500, vy: 0, timestampMs: 1000 },
      2000, // 1000ms ahead -> clamped to 200ms
    );

    expect(out.clampedByTime).toBe(true);
    expect(out.clampedBySpeed).toBe(true);
    expect(out.x).toBeCloseTo(20, 5); // 100 units/s * 0.2s
    expect(out.timestampMs).toBe(1200);
  });
});
