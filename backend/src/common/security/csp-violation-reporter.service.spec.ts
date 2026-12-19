import { CspViolationReporterService } from './csp-violation-reporter.service';

describe('CspViolationReporterService', () => {
  it('uses cryptographic UUIDs, bounds field lengths, and flags XSS patterns', () => {
    const service = new CspViolationReporterService();
    const longUri = 'https://evil.example/' + 'a'.repeat(500);
    const violation = service.processReport({
      documentUri: 'https://codepulse.dev/',
      blockedUri: longUri,
      violatedDirective: 'script-src',
      effectiveDirective: 'script-src',
      originalPolicy: "default-src 'self'",
    });

    expect(violation.id).toMatch(
      /^csp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(violation.blockedUri.length).toBeLessThanOrEqual(256);
    expect(violation.severity).toBe('CRITICAL');
    expect(violation.isSuspiciousXss).toBe(true);
  });

  it('rate-limits excessive CSP report ingestion per source', () => {
    const service = new CspViolationReporterService();
    for (let i = 0; i < 60; i++) {
      service.processReport({
        documentUri: 'https://codepulse.dev/',
        blockedUri: `https://cdn-${i}.example/a.js`,
        violatedDirective: 'img-src',
        effectiveDirective: 'img-src',
        originalPolicy: "default-src 'self'",
        ipAddress: '203.0.113.9',
      });
    }

    expect(() =>
      service.processReport({
        documentUri: 'https://codepulse.dev/',
        blockedUri: 'https://cdn-61.example/a.js',
        violatedDirective: 'img-src',
        effectiveDirective: 'img-src',
        originalPolicy: "default-src 'self'",
        ipAddress: '203.0.113.9',
      }),
    ).toThrow(/rate limit/i);
  });
});
