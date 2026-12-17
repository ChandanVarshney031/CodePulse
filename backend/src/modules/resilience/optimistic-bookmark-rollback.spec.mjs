import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { OptimisticBookmarkRollbackService } from './optimistic-bookmark-rollback.service.ts';

describe('OptimisticBookmarkRollbackService [L2-ERROR-RETRY-OFFLINE-059]', () => {
  const service = new OptimisticBookmarkRollbackService();

  test('applies instant optimistic update and toggles status', () => {
    service.initialize([{ id: 'c1', title: 'Two Sum', bookmarked: false }]);
    const res = service.toggleBookmarkOptimistic('c1');
    assert.equal(res.previousState?.bookmarked, false);
    assert.equal(res.optimisticState.bookmarked, true);
    assert.equal(service.getBookmark('c1')?.bookmarked, true);
  });

  test('rolls back to previous state on mutation error', () => {
    service.initialize([{ id: 'c2', title: 'Binary Search', bookmarked: true }]);
    const res = service.toggleBookmarkOptimistic('c2');
    assert.equal(res.optimisticState.bookmarked, false);

    // Simulate mutation failure and rollback
    service.rollback('c2', res.previousState);
    assert.equal(service.getBookmark('c2')?.bookmarked, true);
  });

  test('handles edge case when toggling non-existent item in empty dataset', () => {
    service.initialize([]);
    const res = service.toggleBookmarkOptimistic('c3');
    assert.equal(res.previousState, null);
    assert.equal(res.optimisticState.bookmarked, true);

    service.rollback('c3', res.previousState);
    assert.equal(service.getBookmark('c3'), undefined);
  });

  test('skips stale rollback when a newer optimistic toggle has superseded it (Issue #8183)', () => {
    const svc = new OptimisticBookmarkRollbackService();
    svc.initialize([{ id: 'c4', title: 'Merge Sort', bookmarked: false }]);

    const t1 = svc.toggleBookmarkOptimistic('c4'); // v1 -> true
    const t2 = svc.toggleBookmarkOptimistic('c4'); // v2 -> false

    // Stale failure from t1 (expectedVersion = v1) must be skipped
    const rolledBackStale = svc.rollback('c4', t1.previousState, t1.mutationVersion);
    assert.equal(rolledBackStale, false);
    assert.equal(svc.getBookmark('c4')?.bookmarked, false);

    // Rollback matching latest version (t2) succeeds
    const rolledBackLatest = svc.rollback('c4', t2.previousState, t2.mutationVersion);
    assert.equal(rolledBackLatest, true);
    assert.equal(svc.getBookmark('c4')?.bookmarked, true);
  });

  test('clones returned items and rejects empty bookmark IDs (Issue #8183)', () => {
    const svc = new OptimisticBookmarkRollbackService();
    svc.initialize([{ id: 'c5', title: 'Graph BFS', bookmarked: false }]);

    const snap = svc.getBookmark('c5');
    snap.bookmarked = true;
    assert.equal(svc.getBookmark('c5')?.bookmarked, false);

    assert.throws(() => svc.toggleBookmarkOptimistic('   '), /non-empty string/);
  });
});
