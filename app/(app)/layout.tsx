import * as React from 'react';
import { AppShell, type ShellUserSummary } from '@/components/shell';

export const dynamic = 'force-dynamic';

async function loadAuthenticatedShellUser(): Promise<ShellUserSummary | null> {
  const isConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (!isConfigured) {
    return null;
  }

  try {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select(
        'full_name, email, avatar_url, board_or_exam, class_or_year, education_level'
      )
      .eq('id', user.id)
      .maybeSingle();

    const fallbackMetadataName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name
        : null;

    return {
      fullName: profile?.full_name ?? fallbackMetadataName,
      email: profile?.email ?? user.email ?? null,
      avatarUrl: profile?.avatar_url ?? null,
      boardOrExam: profile?.board_or_exam ?? null,
      classOrYear: profile?.class_or_year ?? null,
      educationLevel: profile?.education_level ?? null,
    };
  } catch {
    return null;
  }
}

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const shellUser = await loadAuthenticatedShellUser();

  return <AppShell user={shellUser}>{children}</AppShell>;
}
