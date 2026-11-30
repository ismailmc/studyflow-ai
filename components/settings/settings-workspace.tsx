'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Globe2,
  Loader2,
  LogOut,
  Mic,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  AGE_GROUP_OPTIONS,
  BOARD_OR_EXAM_OPTIONS,
  CLASS_OR_YEAR_BY_LEVEL,
  DAILY_GOAL_PRESETS,
  EDUCATION_LEVEL_OPTIONS,
  EXPLANATION_STYLE_OPTIONS,
  THINKING_LANGUAGE_OPTIONS,
  THINKING_MODE_OPTIONS,
  getSubjectsForBoard,
  isUuid,
} from '@/components/onboarding/onboarding-taxonomy';
import type {
  AgeGroup,
  Database,
  EducationLevel,
  ExplanationStyle,
  Subject,
  ThinkingMode,
  VoiceProvider,
} from '@/types/database';

export type SettingsTabId =
  | 'profile'
  | 'education'
  | 'language'
  | 'voice'
  | 'ai'
  | 'privacy'
  | 'account';

export interface InitialSettingsData {
  userId: string | null;
  isConfigured: boolean;
  isAuthenticated: boolean;
  profile: {
    fullName: string;
    email: string;
    educationLevel: EducationLevel;
    classOrYear: string;
    boardOrExam: string;
    stateBoardName: string;
    ageGroup: AgeGroup;
    isMinor: boolean;
    minorPrivacyConsent: boolean;
    minorConsentTimestamp: string | null;
    currentStreakDays: number;
    longestStreakDays: number;
    lastStudyDate: string | null;
  };
  preferences: {
    preferredSubjects: string[];
    preferredSubjectIds: string[];
    thinkingLanguage: string;
    defaultThinkingMode: ThinkingMode;
    defaultExplanationStyle: ExplanationStyle;
    defaultTimeBudgetMinutes: number;
    dailyGoalMinutes: number;
    voiceProviderPreference: VoiceProvider;
    voiceAutoPlay: boolean;
    voiceSpeed: number;
    retainTranscripts: boolean;
  };
  studySummaryCounts: {
    sessions: number;
    notes: number;
    flashcards: number;
    mistakes: number;
    documents: number;
  };
}

interface SettingsWorkspaceProps {
  initialData: InitialSettingsData;
  databaseSubjects: Subject[];
}

const SETTINGS_TABS: {
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'profile', label: 'Profile', icon: UserCircle2 },
  { id: 'education', label: 'Education', icon: BookOpen },
  { id: 'language', label: 'Language', icon: Globe2 },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'ai', label: 'AI Preferences', icon: Sliders },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
  { id: 'account', label: 'Account', icon: Trash2 },
];

const VOICE_PROVIDER_OPTIONS: {
  value: VoiceProvider;
  label: string;
  description: string;
}[] = [
  {
    value: 'gemini_live',
    label: 'Gemini Live Voice (Recommended)',
    description:
      'Low-latency bidirectional voice with natural pause handling and think-aloud coaching.',
  },
  {
    value: 'browser_speech',
    label: 'Browser Speech Fallback',
    description:
      'Uses Web Speech API recognition and speech synthesis when Gemini Live is unavailable.',
  },
  {
    value: 'text_only',
    label: 'Text Only (Silent Mode)',
    description:
      'Disables microphone and spoken audio; interact via typed reasoning and written hints.',
  },
];

const VOICE_SPEED_PRESETS = [0.75, 0.9, 1.0, 1.15, 1.25, 1.5] as const;
const TIME_BUDGET_PRESETS = [5, 10, 15, 20, 30, 45] as const;

export function SettingsWorkspace({
  initialData,
  databaseSubjects,
}: SettingsWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<SettingsTabId>('profile');

  // Profile state
  const [fullName, setFullName] = React.useState(initialData.profile.fullName);

  // Education state
  const [educationLevel, setEducationLevel] = React.useState<EducationLevel>(
    initialData.profile.educationLevel
  );
  const [classOrYear, setClassOrYear] = React.useState(
    initialData.profile.classOrYear
  );
  const [boardOrExam, setBoardOrExam] = React.useState(
    initialData.profile.boardOrExam
  );
  const [stateBoardName, setStateBoardName] = React.useState(
    initialData.profile.stateBoardName
  );
  const [preferredSubjects, setPreferredSubjects] = React.useState<string[]>(
    initialData.preferences.preferredSubjects
  );

  // Language state
  const [thinkingLanguage, setThinkingLanguage] = React.useState(
    initialData.preferences.thinkingLanguage
  );

  // Voice state
  const [voiceProvider, setVoiceProvider] = React.useState<VoiceProvider>(
    initialData.preferences.voiceProviderPreference
  );
  const [voiceAutoPlay, setVoiceAutoPlay] = React.useState(
    initialData.preferences.voiceAutoPlay
  );
  const [voiceSpeed, setVoiceSpeed] = React.useState(
    initialData.preferences.voiceSpeed
  );

  // AI Preferences state
  const [defaultThinkingMode, setDefaultThinkingMode] =
    React.useState<ThinkingMode>(initialData.preferences.defaultThinkingMode);
  const [defaultExplanationStyle, setDefaultExplanationStyle] =
    React.useState<ExplanationStyle>(
      initialData.preferences.defaultExplanationStyle
    );
  const [defaultTimeBudgetMinutes, setDefaultTimeBudgetMinutes] =
    React.useState<number>(initialData.preferences.defaultTimeBudgetMinutes);
  const [dailyGoalMinutes, setDailyGoalMinutes] = React.useState<number>(
    initialData.preferences.dailyGoalMinutes
  );

  // Privacy state
  const [retainTranscripts, setRetainTranscripts] = React.useState(
    initialData.preferences.retainTranscripts
  );

  // Save & feedback state
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  // Account deletion state
  const [deleteConfirmation, setDeleteConfirmation] = React.useState('');
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = React.useState<
    string | null
  >(null);

  const availableClasses = CLASS_OR_YEAR_BY_LEVEL[educationLevel];
  const availableSubjects = React.useMemo(
    () => getSubjectsForBoard(databaseSubjects, boardOrExam),
    [boardOrExam, databaseSubjects]
  );

  const clearFeedback = () => {
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleTabChange = (tab: SettingsTabId) => {
    clearFeedback();
    setActiveTab(tab);
  };

  const toggleSubject = (subjectName: string) => {
    clearFeedback();
    setPreferredSubjects((prev) =>
      prev.includes(subjectName)
        ? prev.filter((item) => item !== subjectName)
        : [...prev, subjectName]
    );
  };

  const handleEducationLevelChange = (level: EducationLevel) => {
    clearFeedback();
    setEducationLevel(level);
    const nextClasses = CLASS_OR_YEAR_BY_LEVEL[level];
    if (!nextClasses.includes(classOrYear)) {
      setClassOrYear(nextClasses[0] ?? 'Grade 10');
    }
  };

  const persistSettings = async (
    scopeLabel: string,
    payload: {
      profile?: Database['public']['Tables']['profiles']['Update'];
      preferences?: Omit<
        Database['public']['Tables']['user_preferences']['Insert'],
        'user_id'
      >;
    }
  ) => {
    clearFeedback();

    if (!initialData.isConfigured || !isSupabaseConfigured()) {
      setSaveError(
        'Supabase is not configured in this environment. Connect NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to save settings.'
      );
      return;
    }

    if (!initialData.isAuthenticated || !initialData.userId) {
      setSaveError('Please sign in to save your settings.');
      return;
    }

    setIsSaving(true);
    try {
      const supabase = createClient();

      if (payload.profile) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update(payload.profile)
          .eq('id', initialData.userId);

        if (profileError) {
          throw new Error(profileError.message);
        }
      }

      if (payload.preferences) {
        const { error: prefsError } = await supabase
          .from('user_preferences')
          .upsert(
            {
              user_id: initialData.userId,
              ...payload.preferences,
            },
            { onConflict: 'user_id' }
          );

        if (prefsError) {
          throw new Error(prefsError.message);
        }
      }

      setSaveMessage(`${scopeLabel} saved.`);
      router.refresh();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveProfile = () =>
    persistSettings('Profile settings', {
      profile: {
        full_name: fullName.trim() || null,
      },
    });

  const handleSaveEducation = () => {
    const matchedIds = availableSubjects
      .filter(
        (subject) =>
          preferredSubjects.includes(subject.name) &&
          subject.isFromDatabase &&
          isUuid(subject.id)
      )
      .map((subject) => subject.id);

    return persistSettings('Education preferences', {
      profile: {
        education_level: educationLevel,
        class_or_year: classOrYear,
        board_or_exam: boardOrExam,
        state_board_name:
          boardOrExam === 'State Board'
            ? stateBoardName.trim() || null
            : null,
      },
      preferences: {
        preferred_subjects: preferredSubjects,
        preferred_subject_ids: matchedIds,
      },
    });
  };

  const handleSaveLanguage = () =>
    persistSettings('Language preference', {
      preferences: {
        thinking_language: thinkingLanguage,
      },
    });

  const handleSaveVoice = () =>
    persistSettings('Voice settings', {
      preferences: {
        voice_provider_preference: voiceProvider,
        voice_auto_play: voiceAutoPlay,
        voice_speed: Number(voiceSpeed.toFixed(2)),
      },
    });

  const handleSaveAiPreferences = () => {
    const clampedBudget = Math.min(
      120,
      Math.max(3, Math.round(defaultTimeBudgetMinutes || 10))
    );
    const clampedGoal = Math.min(
      240,
      Math.max(10, Math.round(dailyGoalMinutes || 30))
    );

    setDefaultTimeBudgetMinutes(clampedBudget);
    setDailyGoalMinutes(clampedGoal);

    return persistSettings('AI preferences', {
      preferences: {
        default_thinking_mode: defaultThinkingMode,
        default_explanation_style: defaultExplanationStyle,
        default_time_budget_minutes: clampedBudget,
        daily_goal_minutes: clampedGoal,
      },
    });
  };

  const handleSavePrivacy = () =>
    persistSettings('Privacy settings', {
      preferences: {
        retain_transcripts: retainTranscripts,
      },
    });

  const handleExportStudySummary = () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      application: 'StudyFlow',
      profile: {
        fullName: fullName.trim() || null,
        email: initialData.profile.email || null,
        educationLevel,
        classOrYear,
        boardOrExam,
        stateBoardName:
          boardOrExam === 'State Board' ? stateBoardName.trim() || null : null,
        ageGroup: initialData.profile.ageGroup,
        isMinor: initialData.profile.isMinor,
        minorPrivacyConsent: initialData.profile.minorPrivacyConsent,
        minorConsentTimestamp: initialData.profile.minorConsentTimestamp,
        currentStreakDays: initialData.profile.currentStreakDays,
        longestStreakDays: initialData.profile.longestStreakDays,
        lastStudyDate: initialData.profile.lastStudyDate,
      },
      preferences: {
        preferredSubjects,
        thinkingLanguage,
        defaultThinkingMode,
        defaultExplanationStyle,
        defaultTimeBudgetMinutes,
        dailyGoalMinutes,
        voiceProviderPreference: voiceProvider,
        voiceAutoPlay,
        voiceSpeed,
        retainTranscripts,
      },
      studyActivityCounts: initialData.studySummaryCounts,
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `studyflow-summary-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setSaveError(null);
    setSaveMessage('Personal study summary JSON downloaded.');
  };

  const handleDeleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    setDeleteSuccessMessage(null);

    if (deleteConfirmation.trim() !== 'DELETE MY ACCOUNT') {
      setDeleteError('Please type DELETE MY ACCOUNT exactly to confirm.');
      return;
    }

    setIsDeleting(true);
    try {
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: deleteConfirmation.trim() }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        message?: string;
      };

      if (!response.ok || !data.success) {
        throw new Error(
          data.error ?? 'Failed to delete account. Please try again.'
        );
      }

      setDeleteSuccessMessage(
        data.message ?? 'Your StudyFlow account and study data were deleted.'
      );
      setTimeout(() => {
        router.push('/login');
        router.refresh();
      }, 1200);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Account deletion failed.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const ageGroupLabel =
    AGE_GROUP_OPTIONS.find((opt) => opt.value === initialData.profile.ageGroup)
      ?.label ?? initialData.profile.ageGroup;

  return (
    <div className="space-y-6">
      {/* Horizontal 7-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#E6DDD0] bg-[#F3ECE1]/80 p-1.5"
      >
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                'relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]/35',
                isActive
                  ? 'font-semibold text-[#2A1C13]'
                  : 'font-medium text-[#6B5344] hover:text-[#2A1C13]',
                tab.id === 'account' &&
                  !isActive &&
                  'hover:text-[#9F3A2B]'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="settings-active-tab"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] shadow-warm"
                />
              )}
              <Icon
                className={cn(
                  'relative z-10 h-4 w-4 shrink-0',
                  isActive
                    ? tab.id === 'account'
                      ? 'text-[#B84A39]'
                      : 'text-[#B56532]'
                    : 'text-current'
                )}
              />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback Banner */}
      {(saveMessage || saveError) && (
        <div
          role="status"
          className={cn(
            'flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm',
            saveError
              ? 'border-[#D98276] bg-[#FDF2F0] text-[#8E2D20]'
              : 'border-[#B8CEB8] bg-[#F1F5F0] text-[#35533A]'
          )}
        >
          {saveError ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{saveError ?? saveMessage}</span>
        </div>
      )}

      {/* Tab Content Panel */}
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* 1. PROFILE */}
        {activeTab === 'profile' && (
          <Card>
            <CardHeader>
              <CardTitle>Student Profile</CardTitle>
              <CardDescription>
                Manage your display name and review your account identity and
                safety status.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="settings-full-name"
                    className="text-sm font-medium text-[#2A1C13]"
                  >
                    Full Name
                  </label>
                  <Input
                    id="settings-full-name"
                    value={fullName}
                    onChange={(e) => {
                      clearFeedback();
                      setFullName(e.target.value);
                    }}
                    placeholder="Enter your name"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="settings-email"
                    className="text-sm font-medium text-[#2A1C13]"
                  >
                    Email Address
                  </label>
                  <Input
                    id="settings-email"
                    value={initialData.profile.email || 'Not signed in'}
                    readOnly
                    disabled
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-4 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                    Age Group
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#2A1C13]">
                    {ageGroupLabel}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                    Minor Protection
                  </p>
                  <div className="mt-1">
                    <Badge
                      variant={
                        initialData.profile.isMinor ? 'secondary' : 'outline'
                      }
                    >
                      {initialData.profile.isMinor
                        ? 'Minor Safeguards Active'
                        : 'Standard Adult Account'}
                    </Badge>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                    Study Streak
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-[#2A1C13]">
                    {initialData.profile.currentStreakDays}d current ·{' '}
                    {initialData.profile.longestStreakDays}d best
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save Profile</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 2. EDUCATION */}
        {activeTab === 'education' && (
          <Card>
            <CardHeader>
              <CardTitle>Education & Curriculum</CardTitle>
              <CardDescription>
                Tune your academic level, board or exam track, and preferred
                subjects for tailored explanations and flashcards.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Education Level */}
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#2A1C13]">
                  Education Level
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {EDUCATION_LEVEL_OPTIONS.map((option) => {
                    const selected = educationLevel === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleEducationLevelChange(option.value)}
                        className={cn(
                          'rounded-xl border p-3.5 text-left transition-all',
                          selected
                            ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/30'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#CBBBA6]'
                        )}
                      >
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs text-[#6B5344]">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Class/Year + Board/Exam */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="settings-class-year"
                    className="text-sm font-medium text-[#2A1C13]"
                  >
                    Class / Year
                  </label>
                  <select
                    id="settings-class-year"
                    value={classOrYear}
                    onChange={(e) => {
                      clearFeedback();
                      setClassOrYear(e.target.value);
                    }}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]/30"
                  >
                    {availableClasses.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="settings-board-exam"
                    className="text-sm font-medium text-[#2A1C13]"
                  >
                    Board / Exam Track
                  </label>
                  <select
                    id="settings-board-exam"
                    value={boardOrExam}
                    onChange={(e) => {
                      clearFeedback();
                      setBoardOrExam(e.target.value);
                    }}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]/30"
                  >
                    {BOARD_OR_EXAM_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {boardOrExam === 'State Board' && (
                <div className="space-y-2">
                  <label
                    htmlFor="settings-state-board"
                    className="text-sm font-medium text-[#2A1C13]"
                  >
                    State Board Name
                  </label>
                  <Input
                    id="settings-state-board"
                    value={stateBoardName}
                    onChange={(e) => {
                      clearFeedback();
                      setStateBoardName(e.target.value);
                    }}
                    placeholder="e.g., Maharashtra HSC, Karnataka PUC, Tamil Nadu State Board"
                  />
                </div>
              )}

              {/* Preferred Subjects */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-[#2A1C13]">
                    Preferred Subjects
                  </p>
                  <span className="text-xs text-[#6B5344]">
                    {preferredSubjects.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableSubjects.map((subject) => {
                    const selected = preferredSubjects.includes(subject.name);
                    return (
                      <button
                        key={subject.id}
                        type="button"
                        onClick={() => toggleSubject(subject.name)}
                        className={cn(
                          'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all',
                          selected
                            ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9] shadow-warm'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344] hover:border-[#CBBBA6] hover:text-[#2A1C13]'
                        )}
                      >
                        {subject.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveEducation}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save Education Preferences</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 3. LANGUAGE */}
        {activeTab === 'language' && (
          <Card>
            <CardHeader>
              <CardTitle>Thinking Language</CardTitle>
              <CardDescription>
                Choose the natural language or bilingual blend StudyFlow uses
                for voice coaching and written explanations while keeping
                technical terms accurate.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {THINKING_LANGUAGE_OPTIONS.map((option) => {
                  const selected = thinkingLanguage === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setThinkingLanguage(option.value);
                      }}
                      className={cn(
                        'rounded-xl border p-3.5 text-left transition-all',
                        selected
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/30'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#CBBBA6]'
                      )}
                    >
                      <p className="text-sm font-semibold text-[#2A1C13]">
                        {option.label}
                      </p>
                      <p className="mt-1 text-xs text-[#6B5344]">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveLanguage}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save Language</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 4. VOICE */}
        {activeTab === 'voice' && (
          <Card>
            <CardHeader>
              <CardTitle>Voice Assistant & Audio</CardTitle>
              <CardDescription>
                Configure how StudyFlow listens to your think-aloud reasoning
                and speaks hints back to you.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#2A1C13]">
                  Voice Provider Preference
                </p>
                <div className="grid gap-3">
                  {VOICE_PROVIDER_OPTIONS.map((option) => {
                    const selected = voiceProvider === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setVoiceProvider(option.value);
                        }}
                        className={cn(
                          'rounded-xl border p-4 text-left transition-all',
                          selected
                            ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/30'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#CBBBA6]'
                        )}
                      >
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs text-[#6B5344]">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                {/* Auto-play toggle */}
                <div className="flex items-center justify-between rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                  <div className="pr-4">
                    <p className="text-sm font-semibold text-[#2A1C13]">
                      Auto-play AI Voice Replies
                    </p>
                    <p className="mt-0.5 text-xs text-[#6B5344]">
                      Speak hints aloud automatically during active voice
                      sessions.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={voiceAutoPlay}
                    onClick={() => {
                      clearFeedback();
                      setVoiceAutoPlay((prev) => !prev);
                    }}
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
                      voiceAutoPlay ? 'bg-[#4A6B50]' : 'bg-[#D6C9B8]'
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block h-4 w-4 transform rounded-full bg-[#FFFDF9] transition-transform',
                        voiceAutoPlay ? 'translate-x-6' : 'translate-x-1'
                      )}
                    />
                  </button>
                </div>

                {/* Voice Speed */}
                <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-[#2A1C13]">
                      Playback Speed
                    </p>
                    <span className="font-mono text-xs font-semibold text-[#B56532]">
                      {voiceSpeed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.5}
                    step={0.05}
                    value={voiceSpeed}
                    onChange={(e) => {
                      clearFeedback();
                      setVoiceSpeed(parseFloat(e.target.value));
                    }}
                    aria-label="Voice playback speed"
                    className="mt-3 w-full accent-[#B56532]"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {VOICE_SPEED_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setVoiceSpeed(preset);
                        }}
                        className={cn(
                          'rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors',
                          Math.abs(voiceSpeed - preset) < 0.01
                            ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]'
                        )}
                      >
                        {preset}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E6DDD0] bg-[#F1F5F0]/70 p-4 text-xs text-[#35533A]">
                <p className="font-semibold">Microphone & Audio Privacy</p>
                <p className="mt-1 leading-relaxed">
                  StudyFlow only captures microphone audio while you actively
                  unmute or hold-to-speak inside a study or flashcard session.
                  Raw audio is streamed ephemerally and is never stored on disk;
                  only text transcripts are saved when{' '}
                  <span className="font-semibold">Retain Transcripts</span> is
                  enabled in Privacy.
                </p>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveVoice}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save Voice Settings</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 5. AI PREFERENCES */}
        {activeTab === 'ai' && (
          <Card>
            <CardHeader>
              <CardTitle>AI Study Preferences</CardTitle>
              <CardDescription>
                Set your default thinking mode, explanation style, session time
                budget, and daily study goal.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Thinking Mode */}
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#2A1C13]">
                  Default Thinking Mode
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {THINKING_MODE_OPTIONS.map((option) => {
                    const selected = defaultThinkingMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setDefaultThinkingMode(option.value);
                        }}
                        className={cn(
                          'rounded-xl border p-3.5 text-left transition-all',
                          selected
                            ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/30'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#CBBBA6]'
                        )}
                      >
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs text-[#6B5344]">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Explanation Style */}
              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#2A1C13]">
                  Default Explanation Style
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {EXPLANATION_STYLE_OPTIONS.map((option) => {
                    const selected = defaultExplanationStyle === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setDefaultExplanationStyle(option.value);
                        }}
                        className={cn(
                          'rounded-xl border p-3.5 text-left transition-all',
                          selected
                            ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/30'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#CBBBA6]'
                        )}
                      >
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs text-[#6B5344]">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Budget & Daily Goal */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="settings-time-budget"
                      className="text-sm font-semibold text-[#2A1C13]"
                    >
                      Default Question Time Budget
                    </label>
                    <span className="font-mono text-xs font-semibold text-[#B56532]">
                      {defaultTimeBudgetMinutes} min
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TIME_BUDGET_PRESETS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setDefaultTimeBudgetMinutes(mins);
                        }}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors',
                          defaultTimeBudgetMinutes === mins
                            ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]'
                        )}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                  <Input
                    id="settings-time-budget"
                    type="number"
                    min={3}
                    max={120}
                    value={defaultTimeBudgetMinutes}
                    onChange={(e) => {
                      clearFeedback();
                      setDefaultTimeBudgetMinutes(Number(e.target.value) || 10);
                    }}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-2.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="settings-daily-goal"
                      className="text-sm font-semibold text-[#2A1C13]"
                    >
                      Daily Study Goal
                    </label>
                    <span className="font-mono text-xs font-semibold text-[#B56532]">
                      {dailyGoalMinutes} min/day
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DAILY_GOAL_PRESETS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          clearFeedback();
                          setDailyGoalMinutes(mins);
                        }}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors',
                          dailyGoalMinutes === mins
                            ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                            : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]'
                        )}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                  <Input
                    id="settings-daily-goal"
                    type="number"
                    min={10}
                    max={240}
                    value={dailyGoalMinutes}
                    onChange={(e) => {
                      clearFeedback();
                      setDailyGoalMinutes(Number(e.target.value) || 30);
                    }}
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveAiPreferences}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save AI Preferences</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 6. PRIVACY */}
        {activeTab === 'privacy' && (
          <Card>
            <CardHeader>
              <CardTitle>Privacy & Data Controls</CardTitle>
              <CardDescription>
                Control transcript retention, review minor consent records, and
                export your personal study summary.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                <div className="pr-4">
                  <p className="text-sm font-semibold text-[#2A1C13]">
                    Retain Voice & Reasoning Transcripts
                  </p>
                  <p className="mt-1 text-xs text-[#6B5344]">
                    When enabled, session reasoning messages are saved so you
                    can review mistakes and generate revision notes later.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={retainTranscripts}
                  onClick={() => {
                    clearFeedback();
                    setRetainTranscripts((prev) => !prev);
                  }}
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
                    retainTranscripts ? 'bg-[#4A6B50]' : 'bg-[#D6C9B8]'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-4 w-4 transform rounded-full bg-[#FFFDF9] transition-transform',
                      retainTranscripts ? 'translate-x-6' : 'translate-x-1'
                    )}
                  />
                </button>
              </div>

              <div className="grid gap-4 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                    Minor Privacy Consent
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge
                      variant={
                        initialData.profile.minorPrivacyConsent
                          ? 'success'
                          : 'outline'
                      }
                    >
                      {initialData.profile.minorPrivacyConsent
                        ? 'Consent Recorded'
                        : initialData.profile.isMinor
                          ? 'Pending Consent'
                          : 'Not Required (18+)'}
                    </Badge>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                    Consent Timestamp
                  </p>
                  <p className="mt-1.5 font-mono text-xs text-[#2A1C13]">
                    {initialData.profile.minorConsentTimestamp
                      ? new Date(
                          initialData.profile.minorConsentTimestamp
                        ).toLocaleString()
                      : 'N/A'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                <div>
                  <p className="text-sm font-semibold text-[#2A1C13]">
                    Export Personal Study Summary
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B5344]">
                    Download a JSON snapshot of your profile, preferences, and
                    study activity counts.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportStudySummary}
                >
                  <Download className="h-4 w-4" />
                  <span>Export JSON</span>
                </Button>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSavePrivacy}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>Save Privacy Settings</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 7. ACCOUNT MANAGEMENT & FULL DATA DELETION */}
        {activeTab === 'account' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Session & Sign Out</CardTitle>
                <CardDescription>
                  Sign out of your current StudyFlow session on this browser.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-4">
                <div className="text-sm text-[#6B5344]">
                  Signed in as{' '}
                  <span className="font-mono font-medium text-[#2A1C13]">
                    {initialData.profile.email || 'Guest'}
                  </span>
                </div>
                <form action="/auth/signout" method="POST">
                  <Button type="submit" variant="outline">
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-[#E5B8B0] bg-[#FFF9F8]">
              <CardHeader>
                <div className="flex items-center gap-2 text-[#8E2D20]">
                  <AlertTriangle className="h-5 w-5" />
                  <CardTitle className="text-[#8E2D20]">
                    Delete Account & All Study Data
                  </CardTitle>
                </div>
                <CardDescription className="text-[#7A443B]">
                  This permanently deletes your profile, study sessions,
                  transcripts, notes, flashcards, mistake logs, analytics, and
                  all uploaded files in storage. This action cannot be undone.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleDeleteAccount} className="space-y-4">
                  <div className="space-y-2">
                    <label
                      htmlFor="delete-account-confirmation"
                      className="text-sm font-medium text-[#2A1C13]"
                    >
                      Type{' '}
                      <span className="font-mono font-semibold text-[#8E2D20]">
                        DELETE MY ACCOUNT
                      </span>{' '}
                      to confirm
                    </label>
                    <Input
                      id="delete-account-confirmation"
                      value={deleteConfirmation}
                      onChange={(e) => {
                        setDeleteError(null);
                        setDeleteConfirmation(e.target.value);
                      }}
                      placeholder="DELETE MY ACCOUNT"
                      autoComplete="off"
                      className="border-[#E5B8B0] bg-[#FFFDF9] font-mono text-sm"
                    />
                  </div>

                  {deleteError && (
                    <div className="rounded-lg border border-[#D98276] bg-[#FDF2F0] px-3 py-2 text-xs text-[#8E2D20]">
                      {deleteError}
                    </div>
                  )}

                  {deleteSuccessMessage && (
                    <div className="rounded-lg border border-[#B8CEB8] bg-[#F1F5F0] px-3 py-2 text-xs text-[#35533A]">
                      {deleteSuccessMessage}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={
                        isDeleting ||
                        deleteConfirmation.trim() !== 'DELETE MY ACCOUNT'
                      }
                    >
                      {isDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>Permanently Delete Account</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </motion.div>
    </div>
  );
}
