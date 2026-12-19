/**
 * SWIM-Style Gossip Cluster Membership Detector [DIST-ENGINE-02]
 * Tracks peer liveness transitions (ALIVE -> SUSPECT -> DEAD) using
 * incarnation numbers to refute false-positive suspicions.
 */

export type PeerHealthState = 'ALIVE' | 'SUSPECT' | 'DEAD';

export interface PeerMember {
  nodeId: string;
  address: string;
  incarnation: number;
  state: PeerHealthState;
  stateChangedAtMs: number;
}

export class GossipMembershipRingService {
  private readonly suspicionTimeoutMs: number;
  private readonly members = new Map<string, PeerMember>();

  constructor(suspicionTimeoutMs = 3000) {
    this.suspicionTimeoutMs = suspicionTimeoutMs;
  }

  public join(nodeId: string, address: string, nowMs = Date.now()): PeerMember {
    const member: PeerMember = {
      nodeId,
      address,
      incarnation: 1,
      state: 'ALIVE',
      stateChangedAtMs: nowMs,
    };
    this.members.set(nodeId, member);
    return { ...member };
  }

  public markSuspect(nodeId: string, incarnation: number, nowMs = Date.now()): boolean {
    const member = this.members.get(nodeId);
    if (!member || member.state === 'DEAD' || incarnation < member.incarnation) {
      return false;
    }
    if (member.state === 'ALIVE') {
      member.state = 'SUSPECT';
      member.stateChangedAtMs = nowMs;
    }
    return true;
  }

  public refuteSuspicion(nodeId: string, newIncarnation: number, nowMs = Date.now()): boolean {
    const member = this.members.get(nodeId);
    if (!member || newIncarnation <= member.incarnation) {
      return false;
    }
    member.incarnation = newIncarnation;
    member.state = 'ALIVE';
    member.stateChangedAtMs = nowMs;
    return true;
  }

  public reapExpiredSuspects(nowMs = Date.now()): string[] {
    const declaredDead: string[] = [];
    for (const member of this.members.values()) {
      if (member.state === 'SUSPECT' && nowMs - member.stateChangedAtMs >= this.suspicionTimeoutMs) {
        member.state = 'DEAD';
        member.stateChangedAtMs = nowMs;
        declaredDead.push(member.nodeId);
      }
    }
    return declaredDead;
  }

  public getAlivePeers(): PeerMember[] {
    return Array.from(this.members.values())
      .filter((m) => m.state === 'ALIVE')
      .map((m) => ({ ...m }));
  }
}
