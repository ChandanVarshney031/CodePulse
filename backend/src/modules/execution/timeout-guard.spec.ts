import { TimeoutGuardService } from './timeout-guard.service';

describe('TimeoutGuardService', () => {
  let guard: TimeoutGuardService;

  beforeEach(() => {
    guard = new TimeoutGuardService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('arms watchdogs, tracks running status, and supports disarming', () => {
    const timer = guard.armWatchdog('task-1', 500, 200);
    expect(timer.status).toBe('ARMED');
    expect(guard.checkProcessHealth('task-1').status).toBe('RUNNING');
    expect(guard.checkProcessHealth('unknown').status).toBe('NOT_FOUND');

    expect(guard.disarmWatchdog('task-1')).toBe(true);
    expect(guard.disarmWatchdog('task-1')).toBe(false);
  });

  it('transitions armed timers to TIMED_OUT once wall-clock timeout elapses', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));

    guard.armWatchdog('task-timeout', 500, 200);
    jest.advanceTimersByTime(600);

    const health = guard.checkProcessHealth('task-timeout');
    expect(health.status).toBe('TIMED_OUT');
    expect(health.elapsedMs).toBe(600);
  });

  it('terminates zombie process trees and records termination history', () => {
    const report = guard.terminateZombieTree(9999, 'CPU_DEADLINE_EXCEEDED');

    expect(report).toMatchObject({
      processId: 'proc-9999',
      rootPid: 9999,
      terminatedPids: [9999, 10000, 10001],
      reason: 'CPU_DEADLINE_EXCEEDED',
    });
    expect(guard.getTerminationHistory()).toHaveLength(1);
  });
});
