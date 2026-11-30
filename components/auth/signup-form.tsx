'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, MailCheck, UserPlus } from 'lucide-react';
import { AuthAlert } from '@/components/auth/auth-alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';

interface SignupFormProps {
  supabaseConfigured: boolean;
}

export function SignupForm({ supabaseConfigured }: SignupFormProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(
    null
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError(
        'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to create an account.'
      );
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please check both password fields.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const origin = window.location.origin;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
          },
          emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setSubmitting(false);
        return;
      }

      // Supabase returns empty identities array when email is already registered
      // and email enumeration protection is active.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError(
          'An account with this email already exists. Please sign in or reset your password.'
        );
        setSubmitting(false);
        return;
      }

      // Immediate session state (email confirmation disabled in Supabase)
      if (data.session && data.user) {
        await supabase.from('profiles').upsert(
          {
            id: data.user.id,
            email: trimmedEmail,
            full_name: trimmedName,
          },
          { onConflict: 'id' }
        );
        router.push('/onboarding');
        router.refresh();
        return;
      }

      // Email confirmation required state
      setConfirmationEmail(trimmedEmail);
      setSubmitting(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while creating your account.'
      );
      setSubmitting(false);
    }
  }

  if (confirmationEmail) {
    return (
      <div className="space-y-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#C6D8C8] bg-[#F1F5F0] text-[#4A6B50]">
          <MailCheck className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <h2 className="font-serif text-2xl font-semibold text-[#2A1C13]">
            Check your inbox
          </h2>
          <p className="text-sm leading-relaxed text-[#6B5344]">
            We sent a confirmation link to{' '}
            <span className="font-semibold text-[#2A1C13]">
              {confirmationEmail}
            </span>
            . Click the link in your email to verify your account and continue
            straight to your StudyFlow onboarding setup.
          </p>
        </div>

        <AuthAlert
          variant="success"
          title="Verification email sent"
          message="Didn't see it within a minute? Check your spam or promotions folder."
        />

        <div className="flex flex-col gap-2.5 pt-1">
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Go to Sign in</Link>
          </Button>
          <button
            type="button"
            onClick={() => {
              setConfirmationEmail(null);
              setPassword('');
              setConfirmPassword('');
            }}
            className="text-xs font-medium text-[#6B5344] hover:text-[#2A1C13] underline-offset-4 hover:underline"
          >
            Use a different email address
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#2A1C13]">
          Create your study workspace
        </h2>
        <p className="text-sm text-[#6B5344]">
          Personalised to your curriculum, exam target, and preferred thinking
          language.
        </p>
      </div>

      {!supabaseConfigured && (
        <AuthAlert
          variant="info"
          title="Environment setup required"
          message="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to enable registration."
        />
      )}

      {error && <AuthAlert variant="error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="signup-name">Full name</Label>
          <Input
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="Aarav Sharma"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-email">Email address</Label>
          <Input
            id="signup-email"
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
          <Label htmlFor="signup-password">Password</Label>
          <div className="relative">
            <Input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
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

        <div className="space-y-2">
          <Label htmlFor="signup-confirm-password">Confirm password</Label>
          <Input
            id="signup-confirm-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={submitting}
            required
          />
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
              <span>Creating account…</span>
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4" />
              <span>Create account</span>
            </>
          )}
        </Button>
      </form>

      <div className="border-t border-[#E6DDD0] pt-4 text-center text-sm text-[#6B5344]">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-semibold text-[#B56532] hover:text-[#3D281A] hover:underline"
        >
          Sign in
        </Link>
      </div>
    </div>
  );
}
