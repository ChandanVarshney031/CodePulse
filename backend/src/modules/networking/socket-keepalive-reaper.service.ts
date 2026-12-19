/**
 * Idle TCP/WebSocket Keepalive Reaper [NET-MESH-08]
 * Tracks socket heartbeat timestamps and evicts stale half-open connections.
 */

export class SocketKeepaliveReaperService {
  private readonly idleTimeoutMs: number;
  private readonly sockets = new Map<string, number>();

  constructor(idleTimeoutMs = 30_000) {
    this.idleTimeoutMs = idleTimeoutMs;
  }

  public touch(socketId: string, nowMs = Date.now()): void {
    this.sockets.set(socketId, nowMs);
  }

  public remove(socketId: string): void {
    this.sockets.delete(socketId);
  }

  public reapStale(nowMs = Date.now()): string[] {
    const stale: string[] = [];
    for (const [id, lastSeen] of this.sockets.entries()) {
      if (nowMs - lastSeen >= this.idleTimeoutMs) {
        this.sockets.delete(id);
        stale.push(id);
      }
    }
    return stale.sort();
  }
}
