import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SocketKeepaliveReaperService } from './socket-keepalive-reaper.service.ts';

describe('SocketKeepaliveReaperService (NET-MESH-08)', () => {
  it('reaps idle sockets while preserving recently heartbeated connections', () => {
    const reaper = new SocketKeepaliveReaperService(1000);
    reaper.touch('s1', 100);
    reaper.touch('s2', 100);
    reaper.touch('s2', 800);

    assert.deepStrictEqual(reaper.reapStale(1200), ['s1']);
    assert.deepStrictEqual(reaper.reapStale(1900), ['s2']);
  });
});
