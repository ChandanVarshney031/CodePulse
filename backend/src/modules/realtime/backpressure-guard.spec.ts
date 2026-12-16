import { BackpressureGuardService } from './backpressure-guard.service';

describe('BackpressureGuardService', () => {
  let guard: BackpressureGuardService;

  beforeEach(() => {
    guard = new BackpressureGuardService();
  });

  it('pauses publishers when lag reaches 500ms or buffered bytes reach 1MB', () => {
    const safe = guard.evaluateBackpressure('sock-1', 50_000, 100);
    expect(safe.isPaused).toBe(false);
    expect(guard.shouldPausePublisher('sock-1')).toBe(false);

    const lagging = guard.evaluateBackpressure('sock-1', 50_000, 550);
    expect(lagging.isPaused).toBe(true);
    expect(guard.shouldPausePublisher('sock-1')).toBe(true);

    const saturated = guard.evaluateBackpressure('sock-2', 1024 * 1024, 10);
    expect(saturated.isPaused).toBe(true);
  });

  it('clears buffered watermark state when drainBuffer runs', () => {
    guard.evaluateBackpressure('sock-drain', 2 * 1024 * 1024, 600);
    expect(guard.shouldPausePublisher('sock-drain')).toBe(true);

    guard.drainBuffer('sock-drain');
    expect(guard.shouldPausePublisher('sock-drain')).toBe(false);
  });

  it('returns false for unknown sockets in shouldPausePublisher', () => {
    expect(guard.shouldPausePublisher('unknown-sock')).toBe(false);
  });
});
