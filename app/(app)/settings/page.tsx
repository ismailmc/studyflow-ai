import { ShellPageHeader } from '@/components/shell';
import {
  SettingsWorkspace,
  type InitialSettingsData,
} from '@/components/settings/settings-workspace';
import type {
  AgeGroup,
  EducationLevel,
  ExplanationStyle,
  Subject,
  ThinkingMode,
  VoiceProvider,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const isConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  let initialData: InitialSettingsData = {
    userId: null,
    isConfigured,
    isAuthenticated: false,
    profile: {
      fullName: '',
      email: '',
      educationLevel: 'school',
      classOrYear: 'Grade 10',
      boardOrExam: 'CBSE',
      stateBoardName: '',
      ageGroup: '13_to_17',
      isMinor: true,
      minorPrivacyConsent: false,
      minorConsentTimestamp: null,
      currentStreakDays: 0,
      longestStreakDays: 0,
      lastStudyDate: null,
    },
    preferences: {
      preferredSubjects: [],
      preferredSubjectIds: [],
      thinkingLanguage: 'English',
      defaultThinkingMode: 'deep_think_aloud',
      defaultExplanationStyle: 'step_by_step',
      defaultTimeBudgetMinutes: 10,
      dailyGoalMinutes: 30,
      voiceProviderPreference: 'gemini_live',
      voiceAutoPlay: true,
      voiceSpeed: 1.0,
      retainTranscripts: true,
    },
    studySummaryCounts: {
      sessions: 0,
      notes: 0,
      flashcards: 0,
      mistakes: 0,
      documents: 0,
    },
  };

  let databaseSubjects: Subject[] = [];

  if (isConfigured) {
    try {
      const { createClient } = await import('@/lib/supabase/server');
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const [
          { data: profile },
          { data: prefs },
          { data: subjects },
          sessionsCount,
          notesCount,
          flashcardsCount,
          mistakesCount,
          documentsCount,
        ] = await Promise.all([
          supabase
            .from('profiles')
            .select(
              'full_name, email, education_level, class_or_year, board_or_exam, state_board_name, age_group, is_minor, minor_privacy_consent, minor_consent_timestamp, current_streak_days, longest_streak_days, last_study_date'
            )
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('user_preferences')
            .select(
              'preferred_subjects, preferred_subject_ids, thinking_language, default_thinking_mode, default_explanation_style, default_time_budget_minutes, daily_goal_minutes, voice_provider_preference, voice_auto_play, voice_speed, retain_transcripts'
            )
            .eq('user_id', user.id)
            .maybeSingle(),
          supabase
            .from('subjects')
            .select('*')
            .eq('is_official', true)
            .order('sort_order', { ascending: true }),
          supabase
            .from('study_sessions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id),
          supabase
            .from('study_notes')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id),
          supabase
            .from('flashcards')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id),
          supabase
            .from('mistake_records')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id),
          supabase
            .from('study_documents')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id),
        ]);

        if (subjects) {
          databaseSubjects = subjects;
        }

        initialData = {
          userId: user.id,
          isConfigured: true,
          isAuthenticated: true,
          profile: {
            fullName:
              profile?.full_name ??
              (typeof user.user_metadata?.full_name === 'string'
                ? user.user_metadata.full_name
                : ''),
            email: profile?.email ?? user.email ?? '',
            educationLevel:
              (profile?.education_level as EducationLevel | null) ?? 'school',
            classOrYear: profile?.class_or_year ?? 'Grade 10',
            boardOrExam: profile?.board_or_exam ?? 'CBSE',
            stateBoardName: profile?.state_board_name ?? '',
            ageGroup: (profile?.age_group as AgeGroup | null) ?? '13_to_17',
            isMinor: Boolean(profile?.is_minor),
            minorPrivacyConsent: Boolean(profile?.minor_privacy_consent),
            minorConsentTimestamp: profile?.minor_consent_timestamp ?? null,
            currentStreakDays: profile?.current_streak_days ?? 0,
            longestStreakDays: profile?.longest_streak_days ?? 0,
            lastStudyDate: profile?.last_study_date ?? null,
          },
          preferences: {
            preferredSubjects: prefs?.preferred_subjects ?? [],
            preferredSubjectIds: prefs?.preferred_subject_ids ?? [],
            thinkingLanguage: prefs?.thinking_language || 'English',
            defaultThinkingMode:
              (prefs?.default_thinking_mode as ThinkingMode | undefined) ??
              'deep_think_aloud',
            defaultExplanationStyle:
              (prefs?.default_explanation_style as
                | ExplanationStyle
                | undefined) ?? 'step_by_step',
            defaultTimeBudgetMinutes: prefs?.default_time_budget_minutes ?? 10,
            dailyGoalMinutes: prefs?.daily_goal_minutes ?? 30,
            voiceProviderPreference:
              (prefs?.voice_provider_preference as VoiceProvider | undefined) ??
              'gemini_live',
            voiceAutoPlay: prefs?.voice_auto_play ?? true,
            voiceSpeed: prefs?.voice_speed ?? 1.0,
            retainTranscripts: prefs?.retain_transcripts ?? true,
          },
          studySummaryCounts: {
            sessions: sessionsCount.count ?? 0,
            notes: notesCount.count ?? 0,
            flashcards: flashcardsCount.count ?? 0,
            mistakes: mistakesCount.count ?? 0,
            documents: documentsCount.count ?? 0,
          },
        };
      }
    } catch {
      // Safe fallback when unconfigured or offline
    }
  }

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="Account & Preferences"
        title="Settings"
        description="Manage your student profile, academic track, thinking language, voice assistant behaviour, AI guidance style, privacy controls, and account data."
        actionLabel="Update Onboarding Profile"
        actionHref="/onboarding"
      />

      <SettingsWorkspace
        initialData={initialData}
        databaseSubjects={databaseSubjects}
      />
    </div>
  );
}
