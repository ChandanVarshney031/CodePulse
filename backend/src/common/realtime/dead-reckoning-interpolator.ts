export interface KinematicState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  timestampMs: number;
}

export interface DeadReckoningOptions {
  maxExtrapolationMs?: number;
  maxSpeedUnitsPerSec?: number;
}

export interface ExtrapolatedState extends KinematicState {
  clampedByTime: boolean;
  clampedBySpeed: boolean;
}

export class DeadReckoningInterpolator {
  private readonly maxExtrapolationMs: number;
  private readonly maxSpeedUnitsPerSec: number;

  constructor(options: DeadReckoningOptions = {}) {
    this.maxExtrapolationMs = options.maxExtrapolationMs ?? 250;
    this.maxSpeedUnitsPerSec = options.maxSpeedUnitsPerSec ?? 1000;

    if (this.maxExtrapolationMs < 0) {
      throw new Error('maxExtrapolationMs must be non-negative');
    }
    if (this.maxSpeedUnitsPerSec <= 0) {
      throw new Error('maxSpeedUnitsPerSec must be positive');
    }
  }

  extrapolate(state: KinematicState, targetTimeMs: number): ExtrapolatedState {
    const rawDtMs = Math.max(0, targetTimeMs - state.timestampMs);
    const clampedByTime = rawDtMs > this.maxExtrapolationMs;
    const effectiveDtSec =
      Math.min(rawDtMs, this.maxExtrapolationMs) / 1000;

    const speed = Math.hypot(state.vx, state.vy);
    const clampedBySpeed = speed > this.maxSpeedUnitsPerSec;
    const scale = clampedBySpeed ? this.maxSpeedUnitsPerSec / speed : 1;

    const vx = state.vx * scale;
    const vy = state.vy * scale;

    return {
      x: state.x + vx * effectiveDtSec,
      y: state.y + vy * effectiveDtSec,
      vx,
      vy,
      timestampMs: state.timestampMs + Math.min(rawDtMs, this.maxExtrapolationMs),
      clampedByTime,
      clampedBySpeed,
    };
  }
}
