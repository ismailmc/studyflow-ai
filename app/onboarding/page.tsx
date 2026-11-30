import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BookOpen, LogOut } from 'lucide-react';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';
import { Button } from '@/components/ui/button';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import type { Profile, Subject, UserPreferences } from '@/types/database';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Personalise Your Study Workspace · StudyFlow',
  description:
    'Set up your academic level, curriculum board, preferred subjects, thinking language, and coaching style.',
};

export default async function OnboardingPage() {
  const configured = isSupabaseConfigured();

  let userId: string | null = null;
  let userEmail: string | null = null;
  let metadataFullName = '';
  let initialProfile: Profile | null = null;
  let initialPreferences: UserPreferences | null = null;
  let officialSubjects: Subject[] = [];

  if (configured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/login?next=/onboarding');
    }

    userId = user.id;
    userEmail = user.email ?? null;
    metadataFullName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name
        : '';

    const [profileRes, preferencesRes, subjectsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('subjects')
        .select('*')
        .eq('is_official', true)
        .order('sort_order', { ascending: true }),
    ]);

    if (!profileRes.error && profileRes.data) {
      initialProfile = profileRes.data;
    }

    if (!preferencesRes.error && preferencesRes.data) {
      initialPreferences = preferencesRes.data;
    }

    if (!subjectsRes.error && subjectsRes.data) {
      officialSubjects = subjectsRes.data;
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2A1C13]">
      {/* Header */}
      <header className="border-b border-[#E6DDD0] bg-[#FAF6F0]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3D281A] text-[#FFFDF9] shadow-warm">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <span className="block font-sans text-base font-bold tracking-tight text-[#2A1C13]">
                StudyFlow
              </span>
              <span className="block text-[11px] font-medium text-[#6B5344]">
                Student Workspace Setup
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {userEmail && (
              <span className="hidden text-xs text-[#6B5344] sm:inline">
                {userEmail}
              </span>
            )}
            <form action="/auth/signout" method="POST">
              <Button type="submit" variant="ghost" size="sm">
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </Button>
            </form>
          </div>
        </div>
      </header>

      {/* Wizard Container */}
      <main className="mx-auto max-w-4xl px-6 py-8 sm:py-10">
        <OnboardingWizard
          userId={userId}
          userEmail={userEmail}
          defaultFullName={metadataFullName}
          initialProfile={initialProfile}
          initialPreferences={initialPreferences}
          officialSubjects={officialSubjects}
          supabaseConfigured={configured}
        />
      </main>
    </div>
  );
}
