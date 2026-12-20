/**
 * Webhook subscription event filtering and pause/resume delivery controller.
 *
 * Allows users and organizations to:
 * - Subscribe endpoints to exact event types (e.g. `push`, `battle.completed`)
 *   or prefix wildcards (e.g. `pull_request.*`, `*`).
 * - Pause and resume delivery without deleting the endpoint configuration.
 * - Audit why any subscription was skipped during event fan-out.
 */

export type WebhookSubscriptionStatus = 'active' | 'paused';

export interface WebhookSubscription {
  id: string;
  url: string;
  /** Subscribed event patterns (`*`, `domain.*`, or exact event name). */
  events: string[];
  status: WebhookSubscriptionStatus;
  pauseReason?: string;
  pausedAt?: string;
  updatedAt: string;
  createdAt: string;
}

export interface CreateWebhookSubscriptionInput {
  id: string;
  url: string;
  events: string[];
  status?: WebhookSubscriptionStatus;
}

export interface WebhookDispatchDecision {
  subscriptionId: string;
  url: string;
  deliver: boolean;
  reason: 'matched' | 'paused' | 'event_not_subscribed';
}

export interface WebhookDispatchPlan {
  eventType: string;
  deliverable: WebhookSubscription[];
  skipped: WebhookDispatchDecision[];
  decisions: WebhookDispatchDecision[];
}

const EVENT_PATTERN_REGEX = /^(\*|[a-z0-9_]+(\.[a-z0-9_*]+)*)$/i;

/**
 * Validates that a webhook target URL uses HTTPS (or localhost HTTP for dev/tests).
 */
export function isValidWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Normalizes and validates subscribed event patterns.
 */
export function normalizeEventPatterns(events: readonly string[]): string[] {
  const normalized = new Set<string>();
  for (const raw of events) {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) continue;
    if (!EVENT_PATTERN_REGEX.test(pattern)) {
      throw new Error(`Invalid webhook event pattern: "${raw}"`);
    }
    // Reject mid-string wildcards like `foo.*.bar`; only global `*` or trailing `.*` are supported.
    if (pattern !== '*' && pattern.includes('*') && !pattern.endsWith('.*')) {
      throw new Error(`Wildcard only allowed at the end of event pattern: "${raw}"`);
    }
    normalized.add(pattern);
  }
  if (normalized.size === 0) {
    throw new Error('At least one valid webhook event pattern is required');
  }
  return Array.from(normalized);
}

/**
 * Matches a concrete webhook event name against a single subscribed pattern.
 */
export function matchesEventPattern(eventType: string, pattern: string): boolean {
  const normalizedEvent = eventType.trim().toLowerCase();
  const normalizedPattern = pattern.trim().toLowerCase();
  if (!normalizedEvent || !normalizedPattern) return false;
  if (normalizedPattern === '*') return true;
  if (normalizedPattern.endsWith('.*')) {
    const prefix = normalizedPattern.slice(0, -1); // retains trailing dot
    return normalizedEvent.startsWith(prefix);
  }
  return normalizedEvent === normalizedPattern;
}

/**
 * Returns whether a subscription should receive the given event type.
 */
export function shouldDeliverToSubscription(
  subscription: Pick<WebhookSubscription, 'status' | 'events'>,
  eventType: string,
): { deliver: boolean; reason: WebhookDispatchDecision['reason'] } {
  if (subscription.status === 'paused') {
    return { deliver: false, reason: 'paused' };
  }
  const matched = subscription.events.some((pattern) => matchesEventPattern(eventType, pattern));
  return matched
    ? { deliver: true, reason: 'matched' }
    : { deliver: false, reason: 'event_not_subscribed' };
}

/**
 * In-memory manager supporting event filtering and pause/resume without deleting subscriptions.
 */
export class WebhookSubscriptionManager {
  private readonly subscriptions = new Map<string, WebhookSubscription>();

  public register(input: CreateWebhookSubscriptionInput): WebhookSubscription {
    const id = input.id.trim();
    if (!id) {
      throw new Error('Webhook subscription id is required');
    }
    if (!isValidWebhookUrl(input.url)) {
      throw new Error(`Invalid webhook endpoint URL: "${input.url}"`);
    }
    const events = normalizeEventPatterns(input.events);
    const now = new Date().toISOString();
    const record: WebhookSubscription = {
      id,
      url: input.url,
      events,
      status: input.status ?? 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.subscriptions.set(id, record);
    return { ...record, events: [...record.events] };
  }

  public get(id: string): WebhookSubscription | undefined {
    const sub = this.subscriptions.get(id);
    return sub ? { ...sub, events: [...sub.events] } : undefined;
  }

  public list(): WebhookSubscription[] {
    return Array.from(this.subscriptions.values()).map((sub) => ({
      ...sub,
      events: [...sub.events],
    }));
  }

  public updateEvents(id: string, events: readonly string[]): WebhookSubscription {
    const existing = this.subscriptions.get(id);
    if (!existing) {
      throw new Error(`Webhook subscription not found: ${id}`);
    }
    existing.events = normalizeEventPatterns(events);
    existing.updatedAt = new Date().toISOString();
    return { ...existing, events: [...existing.events] };
  }

  public pause(id: string, reason?: string): WebhookSubscription {
    const existing = this.subscriptions.get(id);
    if (!existing) {
      throw new Error(`Webhook subscription not found: ${id}`);
    }
    const now = new Date().toISOString();
    existing.status = 'paused';
    existing.pauseReason = reason?.trim() || undefined;
    existing.pausedAt = now;
    existing.updatedAt = now;
    return { ...existing, events: [...existing.events] };
  }

  public resume(id: string): WebhookSubscription {
    const existing = this.subscriptions.get(id);
    if (!existing) {
      throw new Error(`Webhook subscription not found: ${id}`);
    }
    existing.status = 'active';
    existing.pauseReason = undefined;
    existing.pausedAt = undefined;
    existing.updatedAt = new Date().toISOString();
    return { ...existing, events: [...existing.events] };
  }

  public planDispatch(eventType: string): WebhookDispatchPlan {
    const deliverable: WebhookSubscription[] = [];
    const skipped: WebhookDispatchDecision[] = [];
    const decisions: WebhookDispatchDecision[] = [];

    for (const sub of this.subscriptions.values()) {
      const outcome = shouldDeliverToSubscription(sub, eventType);
      const decision: WebhookDispatchDecision = {
        subscriptionId: sub.id,
        url: sub.url,
        deliver: outcome.deliver,
        reason: outcome.reason,
      };
      decisions.push(decision);
      if (outcome.deliver) {
        deliverable.push({ ...sub, events: [...sub.events] });
      } else {
        skipped.push(decision);
      }
    }

    return { eventType, deliverable, skipped, decisions };
  }
}
