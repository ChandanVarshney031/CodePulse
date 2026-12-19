import { randomBytes } from 'node:crypto';

/**
 * W3C TraceContext (traceparent) Parser & Injector [TELEMETRY-PIPE-07]
 * Implements version-00 traceparent parsing and child span header generation.
 */

export interface TraceParentContext {
  version: string;
  traceId: string;
  parentId: string;
  traceFlags: string;
}

export class TraceContextPropagatorService {
  private static readonly TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;

  public parse(header: string): TraceParentContext | null {
    const match = TraceContextPropagatorService.TRACEPARENT_RE.exec(header.trim().toLowerCase());
    if (!match) return null;
    const [, version, traceId, parentId, traceFlags] = match;
    if (/^0+$/.test(traceId) || /^0+$/.test(parentId)) return null;
    return { version, traceId, parentId, traceFlags };
  }

  public createChildHeader(incomingHeader?: string): string {
    const parsed = incomingHeader ? this.parse(incomingHeader) : null;
    const traceId = parsed ? parsed.traceId : randomBytes(16).toString('hex');
    const spanId = randomBytes(8).toString('hex');
    const flags = parsed ? parsed.traceFlags : '01';
    return `00-${traceId}-${spanId}-${flags}`;
  }
}
