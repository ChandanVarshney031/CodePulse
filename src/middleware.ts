import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import {
  generateCspNonce,
  getStaticSecurityHeaders,
  resolveCspHeaderName,
} from '@/lib/security/headers';

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const nonce = generateCspNonce();
  const cspHeaderName = resolveCspHeaderName();
  const securityHeaders = getStaticSecurityHeaders({ nonce });
  const cspEntry = securityHeaders.find((h) => h.key === cspHeaderName);

  // Forward nonce and active CSP header to Next.js App Router SSR so scripts receive matching nonces
  request.headers.set('x-nonce', nonce);
  if (cspEntry) {
    request.headers.set(cspHeaderName, cspEntry.value);
  }

  const response = await updateSession(request);

  for (const header of securityHeaders) {
    response.headers.set(header.key, header.value);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - static image and font extensions
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

