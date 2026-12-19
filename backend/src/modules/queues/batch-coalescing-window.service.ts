/**
 * Size- and Time-Bounded Micro-Batch Coalescer [QUEUE-SCHED-07]
 * Buffers incoming telemetry/write events until either maxBatchSize or maxWaitMs is reached.
 */

export class BatchCoalescingWindowService<T = unknown> {
  private readonly maxBatchSize: number;
  private readonly maxWaitMs: number;
  private buffer: T[] = [];
  private windowStartMs: number | null = null;

  constructor(maxBatchSize = 50, maxWaitMs = 250) {
    this.maxBatchSize = maxBatchSize;
    this.maxWaitMs = maxWaitMs;
  }

  public add(item: T, nowMs = Date.now()): T[] | null {
    if (this.windowStartMs === null) {
      this.windowStartMs = nowMs;
    }
    this.buffer.push(item);
    if (this.buffer.length >= this.maxBatchSize) {
      return this.flush();
    }
    return null;
  }

  public flushIfExpired(nowMs = Date.now()): T[] | null {
    if (this.windowStartMs !== null && this.buffer.length > 0 && nowMs - this.windowStartMs >= this.maxWaitMs) {
      return this.flush();
    }
    return null;
  }

  public flush(): T[] {
    const out = this.buffer;
    this.buffer = [];
    this.windowStartMs = null;
    return out;
  }
}
