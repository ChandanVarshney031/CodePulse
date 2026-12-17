import { RedisReentrantLeaseExtenderService } from './redis-reentrant-lease-extender.service';

describe('RedisReentrantLeaseExtenderService (#7962)', () => {
  let service: RedisReentrantLeaseExtenderService;

  beforeEach(() => {
    service = new RedisReentrantLeaseExtenderService();
  });

  it('allows reentrant acquire, extend, and release only for matching ownerToken', () => {
    const first = service.acquire('lock:job-1', 'owner-secret-token-123');
    expect(first.isHeld).toBe(true);
    expect(first.reentrantCount).toBe(1);

    const reentrant = service.acquire('lock:job-1', 'owner-secret-token-123');
    expect(reentrant.isHeld).toBe(true);
    expect(reentrant.reentrantCount).toBe(2);

    expect(
      service.extendHeartbeat('lock:job-1', 'owner-secret-token-123'),
    ).toBe(true);
    expect(service.release('lock:job-1', 'owner-secret-token-123')).toBe(true);
    expect(service.release('lock:job-1', 'owner-secret-token-123')).toBe(true);
  });

  it('rejects mismatched same-length and different-length tokens', () => {
    service.acquire('lock:job-2', 'owner-secret-token-123');

    const deniedSameLen = service.acquire(
      'lock:job-2',
      'owner-secret-token-124',
    );
    expect(deniedSameLen.isHeld).toBe(false);
    expect(
      service.extendHeartbeat('lock:job-2', 'owner-secret-token-124'),
    ).toBe(false);
    expect(service.release('lock:job-2', 'short')).toBe(false);
  });
});
