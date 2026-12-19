import { randomUUID } from 'node:crypto';

export interface CspViolationReport {
  documentUri: string;
  referrer?: string;
  blockedUri: string;
  violatedDirective: string;
  effectiveDirective: string;
  originalPolicy: string;
  disposition?: string;
  statusCode?: number;
  sample?: string;
  ipAddress?: string;
}

export interface SanitizedViolation {
  id: string;
  timestamp: number;
  blockedUri: string;
  directive: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  isSuspiciousXss: boolean;
  count: number;
}

/**
 * CspViolationReporterService
 * Ingests application/csp-report payloads, sanitizes, deduplicates and flags active XSS attacks.
 */
export class CspViolationReporterService {
  private readonly reports = new Map<string, SanitizedViolation>();
  private readonly maxStored = 5000;
  private readonly maxFieldLength = 256;
  private readonly rateWindowMs = 60_000;
  private readonly maxReportsPerWindow = 60;
  private readonly ingestTimestamps = new Map<string, number[]>();

  /**
   * Processes an incoming CSP violation report with bounded payload sizes,
   * cryptographic UUIDs, and per-source rate limiting.
   */
  processReport(raw: CspViolationReport): SanitizedViolation {
    const blocked = String(raw.blockedUri || 'unknown')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .slice(0, this.maxFieldLength);
    const directive = String(
      raw.effectiveDirective || raw.violatedDirective || 'unknown',
    )
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .slice(0, this.maxFieldLength);
    const key = `${directive}:${blocked}`;

    const isSuspiciousXss =
      blocked.startsWith('data:') ||
      blocked.startsWith('javascript:') ||
      blocked.includes('<script>') ||
      directive.includes('script-src');

    const severity = isSuspiciousXss ? 'CRITICAL' : directive.includes('connect-src') ? 'WARNING' : 'INFO';

    const now = Date.now();
    const rateKey = raw.ipAddress || key;
    const recent = (this.ingestTimestamps.get(rateKey) ?? []).filter(
      (ts) => now - ts < this.rateWindowMs,
    );
    const existing = this.reports.get(key);
    if (recent.length >= this.maxReportsPerWindow) {
      if (existing) return existing;
      throw new Error('CSP violation report rate limit exceeded');
    }
    recent.push(now);
    this.ingestTimestamps.set(rateKey, recent);

    if (existing) {
      existing.count += 1;
      return existing;
    }

    const violation: SanitizedViolation = {
      id: `csp-${randomUUID()}`,
      timestamp: now,
      blockedUri: blocked,
      directive,
      severity,
      isSuspiciousXss,
      count: 1
    };

    if (this.reports.size >= this.maxStored) {
      const oldestKey = this.reports.keys().next().value;
      if (oldestKey) this.reports.delete(oldestKey);
    }

    this.reports.set(key, violation);
    return violation;
  }

  getViolations(): SanitizedViolation[] {
    return Array.from(this.reports.values()).sort((a, b) => b.count - a.count);
  }

  getCriticalCount(): number {
    return Array.from(this.reports.values()).filter(v => v.severity === 'CRITICAL').length;
  }
}
