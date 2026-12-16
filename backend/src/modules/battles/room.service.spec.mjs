import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';

class RoomServiceTester {
  constructor() {
    this.rooms = new Map();
  }

  hashPasscode(passcode) {
    return crypto.createHash('sha256').update(passcode.trim()).digest('hex');
  }

  verifyPasscode(passcode, storedHash) {
    if (!passcode || !storedHash) return false;
    const candidateHash = this.hashPasscode(passcode);
    const candidateBuf = Buffer.from(candidateHash, 'utf8');
    const storedBuf = Buffer.from(storedHash, 'utf8');
    if (candidateBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(candidateBuf, storedBuf);
  }

  isStaleSocketDisconnect(activeSocketId, incomingSocketId) {
    return Boolean(incomingSocketId && activeSocketId && activeSocketId !== incomingSocketId);
  }

  async leaveRoom(roomCode, userId, socketId) {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { room: null, wasHost: false, closed: false };

    if (room.hostId === userId && room.status !== 'IN_PROGRESS') {
      if (this.isStaleSocketDisconnect(room.players[userId]?.socketId, socketId)) {
        return { room, wasHost: true, closed: false };
      }
      room.status = 'CLOSED';
      return { room, wasHost: true, closed: true };
    }

    if (room.players[userId]) {
      if (this.isStaleSocketDisconnect(room.players[userId].socketId, socketId)) {
        return { room, wasHost: false, closed: false };
      }
      delete room.players[userId];
      if (room.status === 'READY') room.status = 'WAITING';
      return { room, wasHost: false, closed: false };
    }

    if (room.spectators[userId]) {
      if (this.isStaleSocketDisconnect(room.spectators[userId].socketId, socketId)) {
        return { room, wasHost: false, closed: false };
      }
      delete room.spectators[userId];
      return { room, wasHost: false, closed: false };
    }

    return { room, wasHost: false, closed: false };
  }
}

describe('RoomService Stale Socket Disconnect & TimingSafe Passcode (Issue #7772)', () => {
  it('ignores stale socket disconnects for host, player, and spectator while honoring active disconnects', async () => {
    const svc = new RoomServiceTester();
    svc.rooms.set('BTL-892', {
      roomCode: 'BTL-892',
      hostId: 'host-1',
      status: 'WAITING',
      players: {
        'host-1': { userId: 'host-1', socketId: 'sock-host-new' },
        'player-2': { userId: 'player-2', socketId: 'sock-p2-new' },
      },
      spectators: {
        'spec-1': { userId: 'spec-1', socketId: 'sock-spec-new' },
      },
    });

    const staleHost = await svc.leaveRoom('BTL-892', 'host-1', 'sock-host-old');
    assert.equal(staleHost.closed, false);
    assert.equal(staleHost.room.status, 'WAITING');

    const stalePlayer = await svc.leaveRoom('BTL-892', 'player-2', 'sock-p2-old');
    assert.ok(stalePlayer.room.players['player-2']);

    const staleSpec = await svc.leaveRoom('BTL-892', 'spec-1', 'sock-spec-old');
    assert.ok(staleSpec.room.spectators['spec-1']);

    const activePlayer = await svc.leaveRoom('BTL-892', 'player-2', 'sock-p2-new');
    assert.equal(activePlayer.room.players['player-2'], undefined);

    const activeHost = await svc.leaveRoom('BTL-892', 'host-1', 'sock-host-new');
    assert.equal(activeHost.closed, true);
    assert.equal(activeHost.room.status, 'CLOSED');
  });

  it('verifies passcodes in constant time', () => {
    const svc = new RoomServiceTester();
    const hash = svc.hashPasscode('nexus2026');
    assert.equal(svc.verifyPasscode('nexus2026', hash), true);
    assert.equal(svc.verifyPasscode('wrongpass', hash), false);
    assert.equal(svc.verifyPasscode('short', 'abc'), false);
  });
});
