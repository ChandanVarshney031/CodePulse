import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getOptionalSupabaseConfig } from './config';

export const PROTECTED_ROUTES = [
  '/dashboard',
  '/analytics',
  '/repositories',
  '/compare',
  '/battles',
  '/leaderboard',
  '/challenges',
  '/achievements',
  '/profile',
  '/settings',
  '/admin',
  '/bounties',
  '/battle-pass',
  '/bookmarks',
  '/certificates',
  '/guilds',
  '/mentorship',
  '/org',
  '/topography',
  '/feed',
] as const;

export function isProtectedDashboardPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function sanitizeOAuthNextPath(rawNext: string | null): string {
  if (!rawNext) return '/dashboard';
  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\r\n]/.test(trimmed)
  ) {
    return '/dashboard';
  }
  return trimmed;
}

export async function updateSession(request: NextRequest) {
  // If OAuth code arrives on root or any page outside /auth/callback, forward to callback handler
  const code = request.nextUrl.searchParams.get('code');
  if (code && request.nextUrl.pathname !== '/auth/callback') {
    const callbackUrl = new URL('/auth/callback', request.url);
    request.nextUrl.searchParams.forEach((val, key) => {
      if (key !== 'next') {
        callbackUrl.searchParams.set(key, val);
      }
    });
    callbackUrl.searchParams.set(
      'next',
      sanitizeOAuthNextPath(request.nextUrl.searchParams.get('next'))
    );
    return NextResponse.redirect(callbackUrl);
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const { supabaseUrl, supabaseAnonKey: supabaseKey } =
    getOptionalSupabaseConfig();

  // If Supabase credentials are not set yet or are placeholders, skip redirection to prevent breaking dev server
  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('your-project-ref')) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANT: DO NOT USE getSession() — getUser() validates JWT against Supabase Auth
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  const isProtectedRoute = isProtectedDashboardPath(pathname);
  const isAuthRoute = pathname.startsWith('/login') || pathname.startsWith('/signup');

  // If user is not authenticated and trying to access protected route -> redirect to login
  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirectTo', pathname);
    return NextResponse.redirect(url);
  }

  // Enforce admin role when Supabase JWT carries an explicit non-admin role claim
  if (user && isAdminPath(pathname)) {
    const claimRole = user.app_metadata?.role;
    if (
      typeof claimRole === 'string' &&
      claimRole.length > 0 &&
      claimRole.toUpperCase() !== 'ADMIN' &&
      claimRole.toUpperCase() !== 'SUPER_ADMIN'
    ) {
      const url = request.nextUrl.clone();
      url.pathname = '/dashboard';
      return NextResponse.redirect(url);
    }
  }

  // If user is authenticated and trying to access login/signup -> redirect to dashboard
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

