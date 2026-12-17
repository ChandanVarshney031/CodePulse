import type { Socket } from 'socket.io';
import { BattlesGateway } from './battles.gateway';

interface CheckpointPayload {
  battleId: string;
  userId: string;
  sequence: number;
  hash: string;
  timestamp: number;
}

interface CheckpointTestGateway {
  p2pStateCheckpoints: Map<string, Map<number, Map<string, string>>>;
  logger: { warn: jest.Mock };
  server: { to: (room: string) => { emit: jest.Mock } };
  handleWebRtcStateCheckpoint: (
    client: Socket,
    payload: CheckpointPayload,
  ) => void;
}

describe('BattlesGateway handleWebRtcStateCheckpoint (#7958)', () => {
  it('emits verified when hashes match and desync when same-length hashes differ', () => {
    const mockEmit = jest.fn();
    const proto = BattlesGateway.prototype as unknown as CheckpointTestGateway;
    const gateway: CheckpointTestGateway = {
      p2pStateCheckpoints: new Map(),
      logger: { warn: jest.fn() },
      server: {
        to: jest.fn().mockReturnValue({ emit: mockEmit }),
      },
      handleWebRtcStateCheckpoint: proto.handleWebRtcStateCheckpoint,
    };

    const dummySocket = {} as Socket;
    const validHash = 'a'.repeat(64);

    gateway.handleWebRtcStateCheckpoint(dummySocket, {
      battleId: 'battle-1',
      userId: 'u1',
      sequence: 1,
      hash: validHash,
      timestamp: 100,
    });
    gateway.handleWebRtcStateCheckpoint(dummySocket, {
      battleId: 'battle-1',
      userId: 'u2',
      sequence: 1,
      hash: validHash,
      timestamp: 101,
    });

    expect(mockEmit).toHaveBeenCalledWith(
      'webrtc:p2p_state_verified',
      expect.objectContaining({
        battleId: 'battle-1',
        sequence: 1,
        verified: true,
      }),
    );

    mockEmit.mockClear();

    gateway.handleWebRtcStateCheckpoint(dummySocket, {
      battleId: 'battle-1',
      userId: 'u1',
      sequence: 2,
      hash: validHash,
      timestamp: 200,
    });
    gateway.handleWebRtcStateCheckpoint(dummySocket, {
      battleId: 'battle-1',
      userId: 'u2',
      sequence: 2,
      hash: 'b' + validHash.slice(1),
      timestamp: 201,
    });

    expect(mockEmit).toHaveBeenCalledWith(
      'webrtc:p2p_state_desync',
      expect.objectContaining({
        battleId: 'battle-1',
        sequence: 2,
        verified: false,
      }),
    );
  });
});
