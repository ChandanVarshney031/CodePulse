import { OomProtectorService } from './oom-protector.service';

describe('OomProtectorService', () => {
  let protector: OomProtectorService;

  beforeEach(() => {
    protector = new OomProtectorService();
  });

  it('clamps oom_score_adj bounds and monitors critical memory pressure', () => {
    expect(protector.adjustOomScore(5001, 2000)).toBe(true);
    expect(protector.getOomProtectionMetrics().protectedPidsCount).toBe(1);

    const critical = protector.monitorMemoryPressure(
      '/sys/fs/cgroup/sandbox1',
      95 * 1024 * 1024,
      100 * 1024 * 1024,
    );
    expect(critical.isCritical).toBe(true);
    expect(critical.pressureRatio).toBe(0.95);

    const safe = protector.monitorMemoryPressure(
      '/sys/fs/cgroup/sandbox1',
      50 * 1024 * 1024,
      100 * 1024 * 1024,
    );
    expect(safe.isCritical).toBe(false);
  });

  it('triggers preemptive eviction when approaching cgroup memory cap', () => {
    const eviction = protector.triggerPreemptiveEviction('pod-abc');
    expect(eviction.evicted).toBe(true);
    expect(eviction.reclaimedBytes).toBe(128 * 1024 * 1024);
  });

  it('records OOM events and increments protection telemetry', () => {
    const oom = protector.recordOomEvent({
      pid: 5001,
      cgroup: '/sys/fs/cgroup/sandbox1',
      memoryRequested: 105 * 1024 * 1024,
      memoryLimit: 100 * 1024 * 1024,
    });

    expect(oom.pid).toBe(5001);
    expect(oom.id.startsWith('oom-')).toBe(true);
    expect(protector.getOomProtectionMetrics()).toEqual({
      totalOomEvents: 1,
      protectedPidsCount: 0,
    });
  });
});
