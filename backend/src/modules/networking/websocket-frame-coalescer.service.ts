/**
 * WebSocket Outbound Frame Coalescer [NET-MESH-04]
 * Aggregates small telemetry frames per socket channel to reduce syscall overhead.
 */

export class WebsocketFrameCoalescerService {
  private readonly maxBytes: number;
  private readonly queues = new Map<string, string[]>();
  private readonly byteCounts = new Map<string, number>();

  constructor(maxBytes = 4096) {
    this.maxBytes = maxBytes;
  }

  public enqueueFrame(channelId: string, payload: string): string[] | null {
    const frames = this.queues.get(channelId) ?? [];
    const currentBytes = this.byteCounts.get(channelId) ?? 0;
    const nextBytes = currentBytes + Buffer.byteLength(payload, 'utf8');

    frames.push(payload);
    this.queues.set(channelId, frames);
    this.byteCounts.set(channelId, nextBytes);

    if (nextBytes >= this.maxBytes) {
      return this.flushChannel(channelId);
    }
    return null;
  }

  public flushChannel(channelId: string): string[] {
    const frames = this.queues.get(channelId) ?? [];
    this.queues.delete(channelId);
    this.byteCounts.delete(channelId);
    return frames;
  }
}
