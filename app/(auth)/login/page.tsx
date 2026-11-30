import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { isSupabaseConfigured, sanitizeNextPath } from '@/lib/supabase/env';

export const metadata: Metadata = {
  title: 'Sign In · StudyFlow',
  description: 'Sign in to your StudyFlow voice-first adaptive study companion.',
};

interface LoginPageProps {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
    message?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const resolvedParams = await searchParams;
  const rawNext = firstParam(resolvedParams.next);
  const nextPath = rawNext ? sanitizeNextPath(rawNext, '/dashboard') : undefined;
  const initialError = firstParam(resolvedParams.error);
  const initialMessage = firstParam(resolvedParams.message);

  return (
    <LoginForm
      nextPath={nextPath}
      initialError={initialError}
      initialMessage={initialMessage}
      supabaseConfigured={isSupabaseConfigured()}
    />
  );
}
