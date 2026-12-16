import { EventReplayService } from './event-replay.service';

describe('EventReplayService', () => {
  let replay: EventReplayService;

  beforeEach(() => {
    replay = new EventReplayService();
  });

  it('appends monotonically sequenced events and returns full match replay', () => {
    replay.appendEvent('m-1', 'MATCH_START', { arena: '3d-cyber' });
    replay.appendEvent('m-1', 'KEY_STROKE', { char: 'c' });
    replay.appendEvent('m-1', 'TEST_PASS', { duration: 120 });

    const events = replay.getFullMatchReplay('m-1');
    expect(events).toHaveLength(3);
    expect(events[0].sequenceNumber).toBe(1);
    expect(events[2].sequenceNumber).toBe(3);
    expect(events[1].payload).toEqual({ char: 'c' });
  });

  it('slices events starting at a given sequence number', () => {
    replay.appendEvent('m-2', 'MATCH_START', {});
    replay.appendEvent('m-2', 'KEY_STROKE', { char: 'a' });
    replay.appendEvent('m-2', 'KEY_STROKE', { char: 'b' });

    const partial = replay.replayFromSequence('m-2', 2);
    expect(partial.map((e) => e.sequenceNumber)).toEqual([2, 3]);
  });

  it('returns empty arrays for unknown matches and keeps returned arrays isolated', () => {
    expect(replay.getFullMatchReplay('unknown')).toEqual([]);
    expect(replay.replayFromSequence('unknown', 1)).toEqual([]);

    replay.appendEvent('m-3', 'INIT', {});
    const copy = replay.getFullMatchReplay('m-3');
    copy.pop();
    expect(replay.getFullMatchReplay('m-3')).toHaveLength(1);
  });
});
