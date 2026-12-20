import { describe, it, expect, beforeEach } from 'vitest';
import {
  WebhookSubscriptionManager,
  isValidWebhookUrl,
  matchesEventPattern,
  normalizeEventPatterns,
} from './subscription-filter';

describe('WebhookSubscriptionManager (#8571)', () => {
  let manager: WebhookSubscriptionManager;

  beforeEach(() => {
    manager = new WebhookSubscriptionManager();
  });

  it('validates webhook URLs and event patterns strictly', () => {
    expect(isValidWebhookUrl('https://hooks.example.com/codepulse')).toBe(true);
    expect(isValidWebhookUrl('http://localhost:3000/webhook')).toBe(true);
    expect(isValidWebhookUrl('http://evil.example.com/hook')).toBe(false);
    expect(isValidWebhookUrl('ftp://example.com/hook')).toBe(false);

    expect(normalizeEventPatterns(['PUSH', 'pull_request.*', 'push'])).toEqual([
      'push',
      'pull_request.*',
    ]);
    expect(() => normalizeEventPatterns([])).toThrow('At least one valid webhook event pattern');
    expect(() => normalizeEventPatterns(['repo.*.created'])).toThrow('Wildcard only allowed at the end');
  });

  it('matches exact, prefix wildcard, and global wildcard event types', () => {
    expect(matchesEventPattern('battle.completed', 'battle.completed')).toBe(true);
    expect(matchesEventPattern('pull_request.opened', 'pull_request.*')).toBe(true);
    expect(matchesEventPattern('pull_request_review.submitted', 'pull_request.*')).toBe(false);
    expect(matchesEventPattern('achievement.unlocked', '*')).toBe(true);
    expect(matchesEventPattern('push', 'issues.*')).toBe(false);
  });

  it('dispatches only matching active subscriptions and skips paused ones cleanly', () => {
    manager.register({
      id: 'sub-pr',
      url: 'https://hooks.example.com/pr',
      events: ['pull_request.*'],
    });
    manager.register({
      id: 'sub-all',
      url: 'https://hooks.example.com/all',
      events: ['*'],
    });
    manager.register({
      id: 'sub-push',
      url: 'https://hooks.example.com/push',
      events: ['push'],
    });

    manager.pause('sub-all', 'Scheduled maintenance');

    const plan = manager.planDispatch('pull_request.merged');
    expect(plan.deliverable.map((s) => s.id)).toEqual(['sub-pr']);
    expect(plan.skipped).toEqual([
      {
        subscriptionId: 'sub-all',
        url: 'https://hooks.example.com/all',
        deliver: false,
        reason: 'paused',
      },
      {
        subscriptionId: 'sub-push',
        url: 'https://hooks.example.com/push',
        deliver: false,
        reason: 'event_not_subscribed',
      },
    ]);

    // Pausing preserves endpoint config; resuming restores delivery without re-registering.
    const resumed = manager.resume('sub-all');
    expect(resumed.status).toBe('active');
    expect(resumed.pauseReason).toBeUndefined();

    const afterResume = manager.planDispatch('pull_request.merged');
    expect(afterResume.deliverable.map((s) => s.id)).toEqual(['sub-pr', 'sub-all']);
  });

  it('updates subscribed events in place and throws for unknown subscriptions', () => {
    manager.register({
      id: 'sub-1',
      url: 'https://hooks.example.com/one',
      events: ['push'],
    });

    const updated = manager.updateEvents('sub-1', ['battle.completed', 'battle.started']);
    expect(updated.events).toEqual(['battle.completed', 'battle.started']);
    expect(manager.planDispatch('push').deliverable).toHaveLength(0);
    expect(manager.planDispatch('battle.completed').deliverable).toHaveLength(1);

    expect(() => manager.pause('missing')).toThrow('Webhook subscription not found: missing');
    expect(() => manager.resume('missing')).toThrow('Webhook subscription not found: missing');
    expect(() => manager.updateEvents('missing', ['*'])).toThrow(
      'Webhook subscription not found: missing',
    );
  });
});
