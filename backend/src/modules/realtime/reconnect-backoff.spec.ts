import { ReconnectBackoffService } from './reconnect-backoff.service';

describe('ReconnectBackoffService', () => {
  let service: ReconnectBackoffService;

  beforeEach(() => {
    service = new ReconnectBackoffService();
  });

  it('computes exponential backoff with jitter capped at 30s base', () => {
    const b1 = service.getNextBackoffMs('client-1');
    expect(b1).toBeGreaterThanOrEqual(1000);
    expect(b1).toBeLessThan(1200);

    const b2 = service.getNextBackoffMs('client-1');
    expect(b2).toBeGreaterThanOrEqual(2000);
    expect(b2).toBeLessThan(2200);

    for (let i = 0; i < 6; i++) {
      service.getNextBackoffMs('client-cap');
    }
    const capped = service.getNextBackoffMs('client-cap');
    expect(capped).toBeGreaterThanOrEqual(30000);
    expect(capped).toBeLessThan(30200);
  });

  it('buffers offline messages and resets attempt counters on flush', () => {
    service.getNextBackoffMs('client-2');
    service.getNextBackoffMs('client-2');
    expect(service.enqueueMessage('client-2', 'msg-1')).toBe(1);
    expect(service.enqueueMessage('client-2', 'msg-2')).toBe(2);

    const flushed = service.flushMessageQueue('client-2');
    expect(flushed).toEqual(['msg-1', 'msg-2']);
    expect(service.flushMessageQueue('client-2')).toEqual([]);

    const resetBackoff = service.getNextBackoffMs('client-2');
    expect(resetBackoff).toBeGreaterThanOrEqual(1000);
    expect(resetBackoff).toBeLessThan(1200);
  });

  it('returns an empty queue when flushing an unknown client', () => {
    expect(service.flushMessageQueue('unknown-client')).toEqual([]);
  });
});
