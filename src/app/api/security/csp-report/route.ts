import { NextRequest, NextResponse } from 'next/server';

export interface CspViolationRecord {
  id: string;
  documentUri: string;
  violatedDirective: string;
  effectiveDirective: string;
  blockedUri: string;
  sourceFile?: string;
  lineNumber?: number;
  disposition: string;
  receivedAt: string;
}

const MAX_STORED_REPORTS = 500;
const reportStore: CspViolationRecord[] = [];
let reportSequence = 0;

function sanitizeReportField(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, 500);
}

function normalizeReports(payload: unknown): CspViolationRecord[] {
  const now = new Date().toISOString();
  const entries = Array.isArray(payload) ? payload : [payload];
  const normalized: CspViolationRecord[] = [];

  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;

    // Supports both legacy `application/csp-report` (`csp-report` wrapper)
    // and Reporting API v1 (`{ type: 'csp-violation', body: { ... } }`)
    const body =
      (record['csp-report'] as Record<string, unknown> | undefined) ??
      (record.body as Record<string, unknown> | undefined) ??
      record;

    const documentUri = sanitizeReportField(
      body['document-uri'] ?? body.documentURL ?? body.documentUri,
      'unknown',
    );
    const effectiveDirective = sanitizeReportField(
      body['effective-directive'] ??
        body.effectiveDirective ??
        body['violated-directive'] ??
        body.violatedDirective,
      'unknown',
    );
    const violatedDirective = sanitizeReportField(
      body['violated-directive'] ??
        body.violatedDirective ??
        effectiveDirective,
      effectiveDirective,
    );
    const blockedUri = sanitizeReportField(
      body['blocked-uri'] ?? body.blockedURL ?? body.blockedUri,
      'inline',
    );

    if (
      documentUri === 'unknown' &&
      effectiveDirective === 'unknown' &&
      blockedUri === 'inline'
    ) {
      continue;
    }

    reportSequence += 1;
    normalized.push({
      id: `csp-fe-${reportSequence}`,
      documentUri,
      violatedDirective,
      effectiveDirective,
      blockedUri,
      sourceFile: sanitizeReportField(
        body['source-file'] ?? body.sourceFile,
      ) || undefined,
      lineNumber:
        typeof body['line-number'] === 'number'
          ? body['line-number']
          : typeof body.lineNumber === 'number'
            ? body.lineNumber
            : undefined,
      disposition: sanitizeReportField(body.disposition, 'report'),
      receivedAt: now,
    });
  }

  return normalized;
}

export function getCollectedCspReports(): CspViolationRecord[] {
  return [...reportStore];
}

export function clearCollectedCspReports(): void {
  reportStore.length = 0;
  reportSequence = 0;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { accepted: false, error: 'Malformed CSP report JSON' },
      { status: 400 },
    );
  }

  const parsed = normalizeReports(payload);
  for (const violation of parsed) {
    reportStore.unshift(violation);
    if (reportStore.length > MAX_STORED_REPORTS) {
      reportStore.length = MAX_STORED_REPORTS;
    }
    console.warn(
      JSON.stringify({
        event: 'csp_violation_report',
        id: violation.id,
        directive: violation.effectiveDirective,
        blockedUri: violation.blockedUri,
        documentUri: violation.documentUri,
        disposition: violation.disposition,
      }),
    );
  }

  return NextResponse.json(
    { accepted: true, count: parsed.length },
    { status: 202 },
  );
}

export async function GET(): Promise<NextResponse> {
  const byDirective: Record<string, number> = {};
  for (const report of reportStore) {
    byDirective[report.effectiveDirective] =
      (byDirective[report.effectiveDirective] ?? 0) + 1;
  }

  return NextResponse.json({
    total: reportStore.length,
    byDirective,
    recent: reportStore.slice(0, 50),
  });
}
