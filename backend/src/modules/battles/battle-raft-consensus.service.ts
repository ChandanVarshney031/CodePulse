import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export type RaftRole = 'LEADER' | 'FOLLOWER' | 'CANDIDATE';

export interface RaftState {
  battleId: string;
  nodeId: string;
  currentTerm: number;
  votedFor: string | null;
  role: RaftRole;
  commitIndex: number;
  lastApplied: number;
}

export interface AppendEntriesArgs {
  term: number;
  leaderId: string;
  prevLogIndex: number;
  prevLogTerm: number;
  entries: Array<{ index: number; term: number; command: string; payload: any }>;
  leaderCommit: number;
}

@Injectable()
export class BattleRaftConsensusService {
  private readonly logger = new Logger(BattleRaftConsensusService.name);
  private nodeStates: Map<string, RaftState> = new Map();
  private walLogs: Map<
    string,
    Map<number, { term: number; command: string; payload: any }>
  > = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private getBattleNodes(battleId: string): RaftState[] {
    const nodes: RaftState[] = [];
    const prefix = `${battleId}:`;
    for (const [key, state] of this.nodeStates.entries()) {
      if (key.startsWith(prefix)) {
        nodes.push(state);
      }
    }
    return nodes;
  }

  private getHighestBattleTerm(battleId: string): number {
    let highest = 0;
    for (const node of this.getBattleNodes(battleId)) {
      if (node.currentTerm > highest) {
        highest = node.currentTerm;
      }
    }
    return highest;
  }

  public initializeBattlePod(battleId: string, nodeId: string): RaftState {
    const state: RaftState = {
      battleId,
      nodeId,
      currentTerm: Math.max(1, this.getHighestBattleTerm(battleId)),
      votedFor: null,
      role: 'FOLLOWER',
      commitIndex: 0,
      lastApplied: 0,
    };
    this.nodeStates.set(`${battleId}:${nodeId}`, state);
    return state;
  }

  public electLeader(battleId: string, nodeId: string): RaftState {
    const key = `${battleId}:${nodeId}`;
    let state = this.nodeStates.get(key);
    if (!state) {
      state = this.initializeBattlePod(battleId, nodeId);
    }

    const nextTerm = this.getHighestBattleTerm(battleId) + 1;

    // Step down any prior leader / lower-term nodes to maintain single-leader-per-term invariant
    for (const peer of this.getBattleNodes(battleId)) {
      if (peer.nodeId !== nodeId) {
        peer.role = 'FOLLOWER';
        peer.currentTerm = nextTerm;
        peer.votedFor = nodeId;
      }
    }

    state.currentTerm = nextTerm;
    state.role = 'LEADER';
    state.votedFor = nodeId;
    this.logger.log(`[RAFT] Node ${nodeId} elected LEADER for Battle ${battleId} in Term ${state.currentTerm}`);
    return state;
  }

  public getNodeState(battleId: string, nodeId: string): RaftState | undefined {
    return this.nodeStates.get(`${battleId}:${nodeId}`);
  }

  public getActiveLeader(battleId: string): RaftState | undefined {
    return this.getBattleNodes(battleId).find((n) => n.role === 'LEADER');
  }

  public async appendWalEntry(
    battleId: string,
    term: number,
    index: number,
    command: string,
    payload: any,
  ) {
    if (!Number.isInteger(term) || term <= 0) {
      throw new BadRequestException('WAL term must be a positive integer');
    }
    if (!Number.isInteger(index) || index <= 0) {
      throw new BadRequestException('WAL index must be a positive integer');
    }

    const currentBattleTerm = this.getHighestBattleTerm(battleId);
    if (currentBattleTerm > 0 && term < currentBattleTerm) {
      throw new ConflictException(
        `Stale term ${term} rejected; active battle term is ${currentBattleTerm}`,
      );
    }

    let battleWal = this.walLogs.get(battleId);
    if (!battleWal) {
      battleWal = new Map();
      this.walLogs.set(battleId, battleWal);
    }

    const existing = battleWal.get(index);
    if (existing && existing.term > term) {
      throw new ConflictException(
        `Cannot overwrite WAL index ${index} from term ${existing.term} with older term ${term}`,
      );
    }

    battleWal.set(index, { term, command, payload });

    for (const node of this.getBattleNodes(battleId)) {
      if (index > node.commitIndex) {
        node.commitIndex = index;
        node.lastApplied = index;
      }
    }

    try {
      const prismaAny = this.prisma as any;
      if (prismaAny?.battleWalEntry) {
        return await prismaAny.battleWalEntry.upsert({
          where: {
            battleId_index: {
              battleId,
              index,
            },
          },
          create: {
            battleId,
            term,
            index,
            command,
            payload,
            applied: true,
          },
          update: {
            term,
            command,
            payload,
            applied: true,
          },
        });
      }
    } catch (err: any) {
      this.logger.warn(`Could not persist WAL entry: ${err?.message}`);
    }
    return { battleId, index, term, command, applied: true };
  }
}
