/**
 * V8 GC Pause & Heap-Growth Telemetry Aggregator [TELEMETRY-PIPE-09]
 * Detects sustained monotonic heap growth slopes indicative of memory leaks.
 */

export interface HeapSample {
  timestampMs: number;
  heapUsedMb: number;
  gcPauseMs: number;
}

export class GcPauseTelemetryService {
  private readonly samples: HeapSample[] = [];

  public recordSample(sample: HeapSample): void {
    this.samples.push({ ...sample });
  }

  public detectSustainedLeak(minConsecutiveIncreases = 4): boolean {
    if (this.samples.length < minConsecutiveIncreases + 1) return false;
    let streak = 0;
    for (let i = 1; i < this.samples.length; i++) {
      if (this.samples[i].heapUsedMb > this.samples[i - 1].heapUsedMb) {
        streak += 1;
        if (streak >= minConsecutiveIncreases) return true;
      } else {
        streak = 0;
      }
    }
    return false;
  }

  public maxGcPauseMs(): number {
    return this.samples.reduce((max, s) => Math.max(max, s.gcPauseMs), 0);
  }
}
