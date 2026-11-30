import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured, sanitizeNextPath } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

const VALID_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type');
  const rawNext = searchParams.get('next');
  const providerError =
    searchParams.get('error_description') || searchParams.get('error');

  if (providerError) {
    const errorLoginUrl = new URL('/login', origin);
    errorLoginUrl.searchParams.set('error', providerError);
    return NextResponse.redirect(errorLoginUrl);
  }

  if (!isSupabaseConfigured()) {
    const unconfiguredUrl = new URL('/login', origin);
    unconfiguredUrl.searchParams.set(
      'error',
      'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.'
    );
    return NextResponse.redirect(unconfiguredUrl);
  }

  const supabase = await createClient();
  let authError: string | null = null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      authError = error.message;
    }
  } else if (
    tokenHash &&
    rawType &&
    VALID_OTP_TYPES.has(rawType as EmailOtpType)
  ) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    if (error) {
      authError = error.message;
    }
  } else {
    authError = 'Invalid or expired authentication callback link.';
  }

  if (authError) {
    const errorUrl = new URL('/login', origin);
    errorUrl.searchParams.set('error', authError);
    return NextResponse.redirect(errorUrl);
  }

  // Password recovery links always proceed directly to /reset-password
  if (rawType === 'recovery' || rawNext === '/reset-password') {
    return NextResponse.redirect(new URL('/reset-password', origin));
  }

  const safeNext = sanitizeNextPath(rawNext, '/dashboard');

  // If landing on default /dashboard, inspect onboarding status to avoid an extra hop
  if (safeNext === '/dashboard') {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('onboarding_completed')
        .eq('id', user.id)
        .maybeSingle();

      if (!profileError && !profile?.onboarding_completed) {
        return NextResponse.redirect(new URL('/onboarding', origin));
      }
    }
  }

  return NextResponse.redirect(new URL(safeNext, origin));
}
