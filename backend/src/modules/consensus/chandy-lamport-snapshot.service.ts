/**
 * Distributed Chandy-Lamport Global Snapshot Marker Coordinator [DIST-ENGINE-06]
 * Captures consistent global cuts across asynchronous FIFO channels by recording
 * in-flight messages between marker arrivals.
 */

export interface ChannelSnapshot {
  fromNode: string;
  closed: boolean;
  inFlightMessages: unknown[];
}

export interface NodeSnapshot {
  snapshotId: string;
  localState: Record<string, unknown>;
  channels: Record<string, ChannelSnapshot>;
  completed: boolean;
}

export class ChandyLamportSnapshotService {
  private readonly snapshots = new Map<string, NodeSnapshot>();

  public initiate(
    snapshotId: string,
    localState: Record<string, unknown>,
    incomingPeers: string[],
  ): NodeSnapshot {
    const channels: Record<string, ChannelSnapshot> = {};
    for (const peer of incomingPeers) {
      channels[peer] = { fromNode: peer, closed: false, inFlightMessages: [] };
    }
    const snap: NodeSnapshot = {
      snapshotId,
      localState: { ...localState },
      channels,
      completed: incomingPeers.length === 0,
    };
    this.snapshots.set(snapshotId, snap);
    return snap;
  }

  public recordInFlight(snapshotId: string, fromNode: string, message: unknown): void {
    const snap = this.snapshots.get(snapshotId);
    const channel = snap?.channels[fromNode];
    if (channel && !channel.closed) {
      channel.inFlightMessages.push(message);
    }
  }

  public receiveMarker(snapshotId: string, fromNode: string): boolean {
    const snap = this.snapshots.get(snapshotId);
    if (!snap) return false;
    const channel = snap.channels[fromNode];
    if (channel) {
      channel.closed = true;
    }
    snap.completed = Object.values(snap.channels).every((c) => c.closed);
    return snap.completed;
  }
}
