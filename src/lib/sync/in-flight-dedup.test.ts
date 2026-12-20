import { describe, it, expect, vi } from 'vitest';
import { InFlightSyncDeduplicator } from './in-flight-dedup';

describe('InFlightSyncDeduplicator (#8573)', () => {
  it('shares a single in-flight promise for concurrent requests targeting the same owner/repo', async () => {
    const dedup = new InFlightSyncDeduplicator();
    let resolveTask: ((val: string) => void) | undefined;
    const task = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveTask = resolve;
        }),
    );

    const p1 = dedup.run('Owner/Repo', task);
    const p2 = dedup.run('owner/repo', task);

    expect(task).toHaveBeenCalledTimes(1);
    expect(dedup.isInFlight('OWNER/REPO')).toBe(true);
    expect(dedup.activeCount()).toBe(1);

    resolveTask?.('synced');
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe('synced');
    expect(r2).toBe('synced');
    expect(dedup.activeCount()).toBe(0);
  });

  it('cleans up in-flight entry after rejection so subsequent retries run', async () => {
    const dedup = new InFlightSyncDeduplicator();
    const failTask = vi.fn().mockRejectedValueOnce(new Error('network error'));

    await expect(dedup.run('org/api', failTask)).rejects.toThrow('network error');
    expect(dedup.isInFlight('org/api')).toBe(false);

    const okTask = vi.fn().mockResolvedValueOnce('recovered');
    expect(await dedup.run('org/api', okTask)).toBe('recovered');
  });
});
