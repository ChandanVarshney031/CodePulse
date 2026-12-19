import {
  applySecurityHeaders,
  shouldEnableSwagger,
} from './security-bootstrap';

describe('security-bootstrap', () => {
  it('disables Swagger in production by default and enables it in non-production or when overridden', () => {
    expect(shouldEnableSwagger({ NODE_ENV: 'development' })).toBe(true);
    expect(shouldEnableSwagger({ NODE_ENV: 'production' })).toBe(false);
    expect(
      shouldEnableSwagger({ NODE_ENV: 'production', ENABLE_SWAGGER: 'true' }),
    ).toBe(true);
    expect(
      shouldEnableSwagger({ NODE_ENV: 'development', ENABLE_SWAGGER: 'false' }),
    ).toBe(false);
  });

  it('sets standard HTTP security headers including HSTS in production', () => {
    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
      },
    };

    applySecurityHeaders(mockRes, true);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(headers['Strict-Transport-Security']).toContain('max-age=31536000');
  });
});
