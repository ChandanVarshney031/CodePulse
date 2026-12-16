import { RoomMeshService } from './room-mesh.service';

describe('RoomMeshService', () => {
  let mesh: RoomMeshService;

  beforeEach(() => {
    mesh = new RoomMeshService();
  });

  it('routes cross-region events for pre-registered global-battle-1 excluding originRegion', () => {
    const res = mesh.routeCrossRegion({
      eventId: 'evt-1',
      roomId: 'global-battle-1',
      originRegion: 'aws-us-east',
      eventType: 'CODE_SUBMITTED',
      payload: { score: 100 },
      timestamp: Date.now(),
    });

    expect(res.deliveredRegions).toEqual(['aws-eu-west', 'gcp-asia-south']);
    expect(mesh.getEventCount()).toBe(1);
  });

  it('supports custom room registration and multi-region fanout', () => {
    mesh.registerRoom('room-1', [
      'aws-us-east',
      'aws-eu-west',
      'gcp-asia-south',
    ]);

    const res = mesh.routeCrossRegion({
      eventId: 'evt-2',
      roomId: 'room-1',
      originRegion: 'gcp-asia-south',
      eventType: 'MATCH_READY',
      payload: {},
      timestamp: Date.now(),
    });

    expect(res.deliveredRegions).toEqual(['aws-us-east', 'aws-eu-west']);
    expect(mesh.getEventCount()).toBe(1);
  });

  it('falls back to default aws-us-east target for unregistered rooms', () => {
    const res = mesh.routeCrossRegion({
      eventId: 'evt-3',
      roomId: 'unregistered-room',
      originRegion: 'aws-eu-west',
      eventType: 'PING',
      payload: {},
      timestamp: Date.now(),
    });

    expect(res.deliveredRegions).toEqual(['aws-us-east']);
  });
});
