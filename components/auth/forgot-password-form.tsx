'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Mail } from 'lucide-react';
import { AuthAlert } from '@/components/auth/auth-alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';

interface ForgotPasswordFormProps {
  supabaseConfigured: boolean;
}

export function ForgotPasswordForm({
  supabaseConfigured,
}: ForgotPasswordFormProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentToEmail, setSentToEmail] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError(
        'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.'
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter the email address associated with your account.');
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const origin = window.location.origin;

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: `${origin}/auth/callback?next=/reset-password`,
        }
      );

      if (resetError) {
        setError(resetError.message);
        setSubmitting(false);
        return;
      }

      setSentToEmail(trimmedEmail);
      setSubmitting(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while sending the reset email.'
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#2A1C13]">
          Reset your password
        </h2>
        <p className="text-sm text-[#6B5344]">
          Enter your email address and we&apos;ll send you a secure link to set
          a new password.
        </p>
      </div>

      {!supabaseConfigured && (
        <AuthAlert
          variant="info"
          title="Environment setup required"
          message="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to send password reset emails."
        />
      )}

      {error && <AuthAlert variant="error" message={error} />}

      {sentToEmail ? (
        <div className="space-y-4">
          <AuthAlert
            variant="success"
            title="Password reset link sent"
            message={`If an account exists for ${sentToEmail}, a password reset link is on its way. Click the link in that email to choose a new password.`}
          />
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setSentToEmail(null)}
          >
            Send to a different email
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
                <span>Sending reset link…</span>
              </>
            ) : (
              <>
                <Mail className="h-4 w-4" />
                <span>Send password reset link</span>
              </>
            )}
          </Button>
        </form>
      )}

      <div className="border-t border-[#E6DDD0] pt-4 text-center">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6B5344] hover:text-[#2A1C13]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sign in</span>
        </Link>
      </div>
    </div>
  );
}
