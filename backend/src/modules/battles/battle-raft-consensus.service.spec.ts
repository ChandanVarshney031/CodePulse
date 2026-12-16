import { BadRequestException, ConflictException } from '@nestjs/common';
import { BattleRaftConsensusService } from './battle-raft-consensus.service';

describe('BattleRaftConsensusService Leader & WAL Invariants (Issue #7799)', () => {
  let service: BattleRaftConsensusService;

  beforeEach(() => {
    service = new BattleRaftConsensusService();
  });

  it('prevents split-brain by stepping down prior leader and advancing battle term', () => {
    const leaderA = service.electLeader('btl-raft-1', 'node-a');
    expect(leaderA.role).toBe('LEADER');
    expect(leaderA.currentTerm).toBe(2);

    const leaderB = service.electLeader('btl-raft-1', 'node-b');
    expect(leaderB.role).toBe('LEADER');
    expect(leaderB.currentTerm).toBe(3);

    const updatedA = service.getNodeState('btl-raft-1', 'node-a');
    expect(updatedA?.role).toBe('FOLLOWER');
    expect(updatedA?.currentTerm).toBe(3);
    expect(updatedA?.votedFor).toBe('node-b');
    expect(service.getActiveLeader('btl-raft-1')?.nodeId).toBe('node-b');
  });

  it('rejects stale-term WAL writes and non-positive WAL term/index values', async () => {
    const leaderB = service.electLeader('btl-raft-2', 'node-a');
    expect(leaderB.currentTerm).toBe(2);
    const leaderC = service.electLeader('btl-raft-2', 'node-b');
    expect(leaderC.currentTerm).toBe(3);

    await expect(
      service.appendWalEntry('btl-raft-2', 0, 1, 'SCORE', { score: 10 }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.appendWalEntry('btl-raft-2', 3, 0, 'SCORE', { score: 10 }),
    ).rejects.toThrow(BadRequestException);

    // Valid term 3 write succeeds
    const valid = await service.appendWalEntry('btl-raft-2', 3, 1, 'SCORE', {
      score: 100,
    });
    expect(valid.applied).toBe(true);

    // Stale term 2 write must be rejected
    await expect(
      service.appendWalEntry('btl-raft-2', 2, 1, 'SCORE', { score: 0 }),
    ).rejects.toThrow(ConflictException);
  });
});
