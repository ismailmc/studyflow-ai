'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { AuthAlert } from '@/components/auth/auth-alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { sanitizeNextPath } from '@/lib/supabase/env';

interface LoginFormProps {
  nextPath?: string;
  initialError?: string;
  initialMessage?: string;
  supabaseConfigured: boolean;
}

export function LoginForm({
  nextPath,
  initialError,
  initialMessage,
  supabaseConfigured,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError(
        'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to sign in.'
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        setError(signInError.message);
        setSubmitting(false);
        return;
      }

      if (!data.user) {
        setError('Unable to verify your session. Please try signing in again.');
        setSubmitting(false);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('onboarding_completed')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!profileError && !profile?.onboarding_completed) {
        router.push('/onboarding');
        router.refresh();
        return;
      }

      const targetPath = sanitizeNextPath(nextPath, '/dashboard');
      router.push(targetPath);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while signing in.'
      );
      setSubmitting(false);
    }
  }

  const signupHref = nextPath
    ? `/signup?next=${encodeURIComponent(nextPath)}`
    : '/signup';

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#2A1C13]">
          Welcome back
        </h2>
        <p className="text-sm text-[#6B5344]">
          Sign in to continue your study sessions, notes, and revision streak.
        </p>
      </div>

      {!supabaseConfigured && (
        <AuthAlert
          variant="info"
          title="Environment setup required"
          message="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to enable authentication."
        />
      )}

      {initialMessage && !error && (
        <AuthAlert variant="success" message={initialMessage} />
      )}

      {error && <AuthAlert variant="error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="login-email">Email address</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-[#B56532] hover:text-[#3D281A] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B5344] hover:text-[#2A1C13] focus-visible:outline-none"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full"
          size="lg"
          disabled={submitting}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in…</span>
            </>
          ) : (
            <>
              <LogIn className="h-4 w-4" />
              <span>Sign in to StudyFlow</span>
            </>
          )}
        </Button>
      </form>

      <div className="border-t border-[#E6DDD0] pt-4 text-center text-sm text-[#6B5344]">
        New to StudyFlow?{' '}
        <Link
          href={signupHref}
          className="font-semibold text-[#B56532] hover:text-[#3D281A] hover:underline"
        >
          Create your student account
        </Link>
      </div>
    </div>
  );
}
