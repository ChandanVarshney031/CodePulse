import { SpectatorFanoutService } from './spectator-fanout.service';

describe('SpectatorFanoutService', () => {
  let fanout: SpectatorFanoutService;

  beforeEach(() => {
    fanout = new SpectatorFanoutService();
  });

  it('broadcasts battle updates across registered fanout tree nodes', () => {
    fanout.registerNode({
      nodeId: 'node-1',
      roomId: 'world-cup',
      viewerCount: 5000,
      capacity: 10000,
    });
    fanout.registerNode({
      nodeId: 'node-2',
      roomId: 'world-cup',
      viewerCount: 6500,
      capacity: 10000,
    });

    const res = fanout.broadcastToSpectators('world-cup', { leaderboard: [] });
    expect(res).toEqual({
      totalViewersReached: 11500,
      nodesCount: 2,
    });
    expect(fanout.getViewerCount('world-cup')).toBe(11500);
  });

  it('isolates viewer counts per roomId', () => {
    fanout.registerNode({
      nodeId: 'node-a',
      roomId: 'room-a',
      viewerCount: 420,
      capacity: 1000,
    });
    fanout.registerNode({
      nodeId: 'node-b',
      roomId: 'room-b',
      viewerCount: 80,
      capacity: 1000,
    });

    expect(fanout.getViewerCount('room-a')).toBe(420);
    expect(fanout.getViewerCount('room-b')).toBe(80);
  });

  it('returns zero counts for rooms without registered nodes', () => {
    expect(fanout.getViewerCount('missing-room')).toBe(0);
    expect(fanout.broadcastToSpectators('missing-room', {})).toEqual({
      totalViewersReached: 0,
      nodesCount: 0,
    });
  });
});
