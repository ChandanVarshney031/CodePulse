import { PresenceBroadcastService } from './presence-broadcast.service';

describe('PresenceBroadcastService', () => {
  let presence: PresenceBroadcastService;

  beforeEach(() => {
    presence = new PresenceBroadcastService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('tracks room presence and throttles cursor updates within the 33ms (30Hz) window', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));

    const initial = {
      userId: 'u1',
      roomId: 'r1',
      line: 12,
      column: 4,
      updatedAt: Date.now(),
    };

    expect(presence.updateCursor(initial)).toBe(true);
    expect(
      presence.updateCursor({ ...initial, line: 13, updatedAt: Date.now() }),
    ).toBe(false);

    jest.advanceTimersByTime(34);
    expect(
      presence.updateCursor({ ...initial, line: 14, updatedAt: Date.now() }),
    ).toBe(true);

    const cursors = presence.getRoomPresence('r1');
    expect(cursors).toHaveLength(1);
    expect(cursors[0]).toMatchObject({ userId: 'u1', line: 14, column: 4 });
  });

  it('removes users cleanly and handles empty/missing rooms', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));

    presence.updateCursor({
      userId: 'u1',
      roomId: 'r1',
      line: 1,
      column: 1,
      updatedAt: Date.now(),
    });

    expect(presence.removeUser('r1', 'u1')).toBe(true);
    expect(presence.getRoomPresence('r1')).toEqual([]);
    expect(presence.removeUser('missing-room', 'u1')).toBe(false);
    expect(presence.getRoomPresence('missing-room')).toEqual([]);
  });

  it('isolates presence throttles and cursors per user and room', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));

    expect(
      presence.updateCursor({
        userId: 'u1',
        roomId: 'r1',
        line: 5,
        column: 2,
        updatedAt: Date.now(),
      }),
    ).toBe(true);
    expect(
      presence.updateCursor({
        userId: 'u2',
        roomId: 'r1',
        line: 9,
        column: 8,
        updatedAt: Date.now(),
      }),
    ).toBe(true);
    expect(presence.getRoomPresence('r1')).toHaveLength(2);
  });
});
