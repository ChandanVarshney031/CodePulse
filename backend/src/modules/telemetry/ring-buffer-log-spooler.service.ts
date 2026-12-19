/**
 * Bounded Circular Ring-Buffer Log Spooler [TELEMETRY-PIPE-06]
 * Stores the most recent N log entries in fixed O(1) memory with drop-oldest backpressure.
 */

export class RingBufferLogSpoolerService<T = string> {
  private readonly capacity: number;
  private readonly buffer: Array<T | undefined>;
  private head = 0;
  private count = 0;
  private dropped = 0;

  constructor(capacity = 256) {
    if (capacity < 1) throw new Error('Capacity must be >= 1');
    this.capacity = capacity;
    this.buffer = new Array<T | undefined>(capacity);
  }

  public push(item: T): void {
    const writeIdx = (this.head + this.count) % this.capacity;
    if (this.count === this.capacity) {
      this.buffer[this.head] = item;
      this.head = (this.head + 1) % this.capacity;
      this.dropped += 1;
    } else {
      this.buffer[writeIdx] = item;
      this.count += 1;
    }
  }

  public drain(): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head + i) % this.capacity;
      const val = this.buffer[idx];
      if (val !== undefined) out.push(val);
      this.buffer[idx] = undefined;
    }
    this.head = 0;
    this.count = 0;
    return out;
  }

  public getDroppedCount(): number {
    return this.dropped;
  }
}
