import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import nextConfig from '../../../next.config';
import { middleware } from '../../middleware';
import {
  buildCspDirectives,
  getStaticSecurityHeaders,
  resolveCspHeaderName,
  resolveCspMode,
} from './headers';
import {
  GET as getCspReports,
  POST as postCspReport,
  clearCollectedCspReports,
} from '../../app/api/security/csp-report/route';

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(),
}));

describe('Frontend CSP & Security Headers (#8662)', () => {
  const originalEnforce = process.env.CSP_ENFORCE;
  const originalMode = process.env.NEXT_PUBLIC_CSP_MODE;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    delete process.env.CSP_ENFORCE;
    delete process.env.NEXT_PUBLIC_CSP_MODE;
    process.env.NODE_ENV = 'production';
    clearCollectedCspReports();
  });

  afterEach(() => {
    if (originalEnforce === undefined) delete process.env.CSP_ENFORCE;
    else process.env.CSP_ENFORCE = originalEnforce;

    if (originalMode === undefined) delete process.env.NEXT_PUBLIC_CSP_MODE;
    else process.env.NEXT_PUBLIC_CSP_MODE = originalMode;

    process.env.NODE_ENV = originalNodeEnv;
  });

  it('starts in report-only mode and exposes security headers in next.config.ts without unsafe-inline scripts', async () => {
    expect(resolveCspMode()).toBe('report-only');
    expect(resolveCspHeaderName()).toBe('Content-Security-Policy-Report-Only');
    expect(typeof nextConfig.headers).toBe('function');

    const rules = await nextConfig.headers!();
    const rootRule = rules.find((r) => r.source === '/:path*');
    expect(rootRule).toBeDefined();

    const headerMap = new Map(
      rootRule!.headers.map((h) => [h.key.toLowerCase(), h.value]),
    );

    expect(headerMap.get('x-frame-options')).toBe('DENY');
    expect(headerMap.get('x-content-type-options')).toBe('nosniff');
    expect(headerMap.get('referrer-policy')).toBe(
      'strict-origin-when-cross-origin',
    );
    expect(headerMap.get('permissions-policy')).toContain('camera=()');
    expect(headerMap.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(headerMap.get('reporting-endpoints')).toContain(
      '/api/security/csp-report',
    );

    const csp = headerMap.get('content-security-policy-report-only');
    expect(csp).toBeTruthy();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('https://avatars.githubusercontent.com');
    expect(csp).toContain('https://api.github.com');
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain('report-uri /api/security/csp-report');

    // No inline script requires unsafe-inline; production avoids unsafe-eval
    const scriptDirective = csp!
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('script-src'));
    expect(scriptDirective).toBeDefined();
    expect(scriptDirective).not.toContain("'unsafe-inline'");
    expect(scriptDirective).not.toContain("'unsafe-eval'");
  });

  it('switches cleanly to enforcing Content-Security-Policy when CSP_ENFORCE=true', () => {
    process.env.CSP_ENFORCE = 'true';
    expect(resolveCspMode()).toBe('enforce');
    expect(resolveCspHeaderName()).toBe('Content-Security-Policy');

    const headers = getStaticSecurityHeaders({ nonce: 'test-nonce-123' });
    const csp = headers.find((h) => h.key === 'Content-Security-Policy');
    expect(csp?.value).toContain("script-src 'self' 'nonce-test-nonce-123' 'strict-dynamic'");
    expect(csp?.value).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it('emits unique per-request nonces in middleware.ts and omits unsafe-inline on scripts', async () => {
    const req1 = new NextRequest('http://localhost:3000/');
    const req2 = new NextRequest('http://localhost:3000/dashboard');

    const res1 = await middleware(req1);
    const res2 = await middleware(req2);

    const nonce1 = req1.headers.get('x-nonce');
    const nonce2 = req2.headers.get('x-nonce');

    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);

    const csp1 = res1.headers.get('Content-Security-Policy-Report-Only')!;
    const csp2 = res2.headers.get('Content-Security-Policy-Report-Only')!;

    expect(csp1).toContain(`'nonce-${nonce1}' 'strict-dynamic'`);
    expect(csp2).toContain(`'nonce-${nonce2}' 'strict-dynamic'`);
    expect(res1.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res1.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res1.headers.get('Referrer-Policy')).toBe(
      'strict-origin-when-cross-origin',
    );
  });

  it('collects violation reports in report-only mode via POST and summarizes via GET /api/security/csp-report', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const postReq = new NextRequest('http://localhost:3000/api/security/csp-report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: JSON.stringify({
        'csp-report': {
          'document-uri': 'http://localhost:3000/leaderboard',
          'violated-directive': 'script-src',
          'effective-directive': 'script-src',
          'blocked-uri': 'inline',
          disposition: 'report',
        },
      }),
    });

    const postRes = await postCspReport(postReq);
    expect(postRes.status).toBe(202);
    expect(await postRes.json()).toEqual({ accepted: true, count: 1 });

    // Also accepts Reporting API v1 array format
    const reportingReq = new NextRequest(
      'http://localhost:3000/api/security/csp-report',
      {
        method: 'POST',
        headers: { 'content-type': 'application/reports+json' },
        body: JSON.stringify([
          {
            type: 'csp-violation',
            body: {
              documentURL: 'http://localhost:3000/',
              effectiveDirective: 'img-src',
              blockedURL: 'https://untrusted.example/pixel.png',
              disposition: 'report',
            },
          },
        ]),
      },
    );
    const reportingRes = await postCspReport(reportingReq);
    expect(reportingRes.status).toBe(202);

    const summaryRes = await getCspReports();
    expect(summaryRes.status).toBe(200);
    const summary = await summaryRes.json();
    expect(summary.total).toBe(2);
    expect(summary.byDirective).toEqual({ 'script-src': 1, 'img-src': 1 });
    expect(warnSpy).toHaveBeenCalledTimes(2);

    warnSpy.mockRestore();
  });

  it('includes configured API/WebSocket origins in connect-src without duplicating or failing on invalid URLs', () => {
    const csp = buildCspDirectives({
      nonce: 'abc',
      apiOrigins: ['https://api.codepulse.example', 'not-a-valid-url'],
    });
    expect(csp).toContain('https://api.codepulse.example');
    expect(csp).toContain('wss://api.codepulse.example');
  });
});
