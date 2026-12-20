export type CspMode = 'report-only' | 'enforce';

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

export interface BuildCspOptions {
  nonce?: string;
  isDev?: boolean;
  apiOrigins?: string[];
  reportUri?: string;
}

const DEFAULT_REPORT_URI = '/api/security/csp-report';

const STATIC_IMG_SOURCES = [
  "'self'",
  'data:',
  'blob:',
  'https://avatars.githubusercontent.com',
  'https://github.com',
  'https://images.unsplash.com',
  'https://grainy-gradients.vercel.app',
];

const STATIC_CONNECT_SOURCES = [
  "'self'",
  'https://api.github.com',
  'https://github.com',
  'https://*.supabase.co',
  'wss://*.supabase.co',
];

/**
 * Generates a 128-bit cryptographic nonce encoded in base64 using Web Crypto APIs
 * (compatible with Edge middleware, Node.js SSR, and Next config runtime).
 */
export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);

  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }

  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Starts in report-only mode so violations can be audited via `/api/security/csp-report`
 * before flipping `CSP_ENFORCE=true` (or `NEXT_PUBLIC_CSP_MODE=enforce`).
 */
export function resolveCspMode(
  env: Record<string, string | undefined> = process.env,
): CspMode {
  if (
    env.CSP_ENFORCE === 'true' ||
    env.NEXT_PUBLIC_CSP_MODE?.toLowerCase() === 'enforce'
  ) {
    return 'enforce';
  }
  return 'report-only';
}

export function resolveCspHeaderName(mode: CspMode = resolveCspMode()): string {
  return mode === 'enforce'
    ? 'Content-Security-Policy'
    : 'Content-Security-Policy-Report-Only';
}

function collectConfiguredConnectOrigins(
  env: Record<string, string | undefined> = process.env,
  extraOrigins: string[] = [],
  isDev = env.NODE_ENV === 'development',
): string[] {
  const origins = new Set<string>(STATIC_CONNECT_SOURCES);
  const candidates = [
    env.NEXT_PUBLIC_API_URL,
    env.NEXT_PUBLIC_WS_URL,
    env.NEXT_PUBLIC_SUPABASE_URL,
    ...extraOrigins,
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      origins.add(parsed.origin);
      if (parsed.protocol === 'https:') {
        origins.add(`wss://${parsed.host}`);
      } else if (parsed.protocol === 'http:') {
        origins.add(`ws://${parsed.host}`);
      }
    } catch {
      // Ignore malformed env URL strings
    }
  }

  if (isDev) {
    origins.add('http://localhost:3001');
    origins.add('ws://localhost:3001');
    origins.add('http://127.0.0.1:3001');
    origins.add('ws://127.0.0.1:3001');
  }

  return Array.from(origins);
}

/**
 * Builds the frontend Content-Security-Policy directive string without `unsafe-inline` for scripts.
 * Supports avatars (GitHub/Unsplash/data/blob), charts (SVG/Canvas/workers), and the 3D hero.
 */
export function buildCspDirectives(options: BuildCspOptions = {}): string {
  const isDev = options.isDev ?? process.env.NODE_ENV === 'development';
  const reportUri = options.reportUri ?? DEFAULT_REPORT_URI;

  const scriptSources = ["'self'"];
  if (options.nonce) {
    scriptSources.push(`'nonce-${options.nonce}'`, "'strict-dynamic'");
  }
  // Dev HMR / source-map evaluation only; never emitted in production
  if (isDev) {
    scriptSources.push("'unsafe-eval'");
  }

  const connectSources = collectConfiguredConnectOrigins(
    process.env,
    options.apiOrigins,
    isDev,
  );

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    // Tailwind CSS, Radix, Recharts/ECharts and Framer Motion apply runtime style attributes
    "style-src 'self' 'unsafe-inline'",
    `img-src ${STATIC_IMG_SOURCES.join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `report-uri ${reportUri}`,
    'report-to csp-endpoint',
  ];

  return directives.join('; ');
}

/**
 * Static security headers configured in `next.config.ts`.
 * `src/middleware.ts` replaces the CSP header on page requests with a per-request nonce variant.
 */
export function getStaticSecurityHeaders(
  options: BuildCspOptions = {},
): SecurityHeaderEntry[] {
  const mode = resolveCspMode();
  const reportUri = options.reportUri ?? DEFAULT_REPORT_URI;

  return [
    {
      key: resolveCspHeaderName(mode),
      value: buildCspDirectives(options),
    },
    {
      key: 'Reporting-Endpoints',
      value: `csp-endpoint="${reportUri}"`,
    },
    {
      key: 'X-Frame-Options',
      value: 'DENY',
    },
    {
      key: 'X-Content-Type-Options',
      value: 'nosniff',
    },
    {
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin',
    },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    },
    {
      key: 'Cross-Origin-Opener-Policy',
      value: 'same-origin',
    },
  ];
}
