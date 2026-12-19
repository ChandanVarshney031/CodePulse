export function shouldEnableSwagger(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.ENABLE_SWAGGER === 'true') return true;
  if (env.ENABLE_SWAGGER === 'false') return false;
  return env.NODE_ENV !== 'production';
}

export interface HeaderResponseLike {
  setHeader: (name: string, value: string) => void;
}

export function applySecurityHeaders(
  res: HeaderResponseLike,
  isProduction: boolean,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (isProduction) {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
}
