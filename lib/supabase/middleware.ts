import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/database';
import { getSupabaseConfig, isSupabaseConfigured } from './env';

const APP_ROUTE_PREFIXES = [
  '/dashboard',
  '/study',
  '/learning',
  '/progress',
  '/settings',
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // Pass through cleanly when Supabase env vars are not yet configured
  // so local builds and previews never crash before .env.local is added.
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });
  const { url, anonKey } = getSupabaseConfig();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[]
      ) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  }) as unknown as SupabaseClient<Database>;

  const redirectWithCookies = (targetUrl: URL): NextResponse => {
    const redirectResponse = NextResponse.redirect(targetUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      const { name, value, ...options } = cookie;
      redirectResponse.cookies.set(name, value, options);
    });
    return redirectResponse;
  };

  // Refresh auth token and verify user with Supabase Auth server
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAppRoute = APP_ROUTE_PREFIXES.some((prefix) =>
    matchesPrefix(pathname, prefix)
  );
  const isOnboardingRoute = matchesPrefix(pathname, '/onboarding');
  const isProtectedRoute = isAppRoute || isOnboardingRoute;
  const isGuestAuthRoute = pathname === '/login' || pathname === '/signup';

  // 1. Unauthenticated users visiting protected routes -> /login?next=<pathname>
  if (!user) {
    if (isProtectedRoute) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      loginUrl.searchParams.set('next', pathname);
      return redirectWithCookies(loginUrl);
    }
    return supabaseResponse;
  }

  // 2. Authenticated users visiting /login, /signup, or app routes:
  //    check profiles.onboarding_completed to route appropriately.
  if (isGuestAuthRoute || isAppRoute) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('onboarding_completed')
      .eq('id', user.id)
      .maybeSingle();

    if (!profileError) {
      const onboardingCompleted = Boolean(profile?.onboarding_completed);

      if (isGuestAuthRoute) {
        const destinationUrl = request.nextUrl.clone();
        destinationUrl.pathname = onboardingCompleted
          ? '/dashboard'
          : '/onboarding';
        destinationUrl.search = '';
        return redirectWithCookies(destinationUrl);
      }

      if (isAppRoute && !onboardingCompleted) {
        const onboardingUrl = request.nextUrl.clone();
        onboardingUrl.pathname = '/onboarding';
        onboardingUrl.search = '';
        return redirectWithCookies(onboardingUrl);
      }
    } else if (isGuestAuthRoute) {
      const dashboardUrl = request.nextUrl.clone();
      dashboardUrl.pathname = '/dashboard';
      dashboardUrl.search = '';
      return redirectWithCookies(dashboardUrl);
    }
  }

  return supabaseResponse;
}
