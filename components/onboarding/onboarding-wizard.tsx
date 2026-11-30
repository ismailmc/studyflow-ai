'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Brain,
  Check,
  Clock,
  GraduationCap,
  Languages,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AuthAlert } from '@/components/auth/auth-alert';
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
  type CurriculumSubjectOption,
} from '@/components/onboarding/onboarding-taxonomy';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import type {
  AgeGroup,
  EducationLevel,
  ExplanationStyle,
  Profile,
  Subject,
  ThinkingMode,
  UserPreferences,
} from '@/types/database';

interface OnboardingWizardProps {
  userId: string | null;
  userEmail: string | null;
  defaultFullName: string;
  initialProfile: Profile | null;
  initialPreferences: UserPreferences | null;
  officialSubjects: Subject[];
  supabaseConfigured: boolean;
}

const STEPS = [
  {
    number: 1,
    title: 'Academic Profile',
    subtitle: 'Level, class & exam board',
    icon: GraduationCap,
  },
  {
    number: 2,
    title: 'Subjects & Language',
    titleShort: 'Subjects',
    subtitle: 'Curriculum & thinking language',
    icon: BookMarked,
  },
  {
    number: 3,
    title: 'Coaching Preferences',
    titleShort: 'Coaching',
    subtitle: 'Thinking mode & daily goal',
    icon: Brain,
  },
  {
    number: 4,
    title: 'Privacy & Consent',
    titleShort: 'Privacy',
    subtitle: 'Age group & voice safety',
    icon: ShieldCheck,
  },
] as const;

export function OnboardingWizard({
  userId,
  userEmail,
  defaultFullName,
  initialProfile,
  initialPreferences,
  officialSubjects,
  supabaseConfigured,
}: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Step 1 — Academic Profile
  const [fullName, setFullName] = useState<string>(
    initialProfile?.full_name ?? defaultFullName ?? ''
  );
  const [educationLevel, setEducationLevel] = useState<EducationLevel>(
    initialProfile?.education_level ?? 'school'
  );
  const [classOrYear, setClassOrYear] = useState<string>(
    initialProfile?.class_or_year ?? 'Grade 11'
  );
  const [boardOrExam, setBoardOrExam] = useState<string>(
    initialProfile?.board_or_exam ?? 'CBSE'
  );
  const [stateBoardName, setStateBoardName] = useState<string>(
    initialProfile?.state_board_name ?? ''
  );

  // Step 2 — Subjects & Thinking Language
  const availableSubjects = useMemo(
    () => getSubjectsForBoard(officialSubjects, boardOrExam),
    [officialSubjects, boardOrExam]
  );

  const [selectedSubjectNames, setSelectedSubjectNames] = useState<string[]>(
    () => initialPreferences?.preferred_subjects ?? []
  );
  const [thinkingLanguage, setThinkingLanguage] = useState<string>(
    initialPreferences?.thinking_language ?? 'English'
  );

  // Step 3 — Learning & Coaching Preferences
  const [defaultThinkingMode, setDefaultThinkingMode] = useState<ThinkingMode>(
    initialPreferences?.default_thinking_mode ?? 'deep_think_aloud'
  );
  const [defaultExplanationStyle, setDefaultExplanationStyle] =
    useState<ExplanationStyle>(
      initialPreferences?.default_explanation_style ?? 'step_by_step'
    );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<string>(
    String(initialPreferences?.daily_goal_minutes ?? 30)
  );

  // Step 4 — Age Group & Privacy Consent
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(
    initialProfile?.age_group ?? '18_plus'
  );
  const [minorPrivacyConsent, setMinorPrivacyConsent] = useState<boolean>(
    Boolean(initialProfile?.minor_privacy_consent)
  );
  const [adultPrivacyConsent, setAdultPrivacyConsent] = useState<boolean>(
    Boolean(
      initialProfile?.onboarding_completed &&
        initialProfile?.age_group === '18_plus'
    )
  );

  const isMinor = ageGroup !== '18_plus';

  const classOptionsForLevel = useMemo(() => {
    const base = CLASS_OR_YEAR_BY_LEVEL[educationLevel];
    if (classOrYear && !base.includes(classOrYear)) {
      return [classOrYear, ...base];
    }
    return base;
  }, [educationLevel, classOrYear]);

  function handleEducationLevelChange(nextLevel: EducationLevel) {
    setEducationLevel(nextLevel);
    const validClasses = CLASS_OR_YEAR_BY_LEVEL[nextLevel];
    if (!validClasses.includes(classOrYear)) {
      setClassOrYear(validClasses[0]);
    }

    // Suggest matching default board/exam when switching education levels
    if (
      nextLevel === 'college' &&
      boardOrExam !== 'College/University' &&
      boardOrExam !== 'UPSC'
    ) {
      handleBoardChange('College/University');
    } else if (
      nextLevel === 'competitive' &&
      !['JEE', 'NEET', 'UPSC'].includes(boardOrExam)
    ) {
      handleBoardChange('JEE');
    } else if (
      nextLevel === 'school' &&
      !['CBSE', 'ICSE', 'State Board', 'JEE', 'NEET'].includes(boardOrExam)
    ) {
      handleBoardChange('CBSE');
    }
  }

  function handleBoardChange(nextBoard: string) {
    setBoardOrExam(nextBoard);
    const nextBoardSubjects = getSubjectsForBoard(officialSubjects, nextBoard);
    const allowedNames = new Set(nextBoardSubjects.map((s) => s.name));
    setSelectedSubjectNames((prev) =>
      prev.filter((name) => allowedNames.has(name))
    );
  }

  function toggleSubject(subject: CurriculumSubjectOption) {
    setSelectedSubjectNames((prev) =>
      prev.includes(subject.name)
        ? prev.filter((item) => item !== subject.name)
        : [...prev, subject.name]
    );
  }

  function validateStep(targetStep: number): string | null {
    if (targetStep === 1) {
      if (fullName.trim().length < 2) {
        return 'Please enter your full name (at least 2 characters).';
      }
      if (!educationLevel) {
        return 'Please choose your education level.';
      }
      if (!classOrYear) {
        return 'Please select your current class or academic year.';
      }
      if (!boardOrExam) {
        return 'Please select your curriculum board or target examination.';
      }
    }

    if (targetStep === 2) {
      if (selectedSubjectNames.length === 0) {
        return 'Please select at least one preferred subject to personalise your study sessions.';
      }
      if (!thinkingLanguage) {
        return 'Please select your preferred thinking language.';
      }
    }

    if (targetStep === 3) {
      const parsedGoal = Number.parseInt(dailyGoalMinutes, 10);
      if (!Number.isFinite(parsedGoal) || parsedGoal < 10 || parsedGoal > 360) {
        return 'Please choose a daily study goal between 10 and 360 minutes.';
      }
    }

    if (targetStep === 4) {
      if (!ageGroup) {
        return 'Please select your age group.';
      }
      if (isMinor && !minorPrivacyConsent) {
        return 'Parent or legal guardian privacy consent is required for students under 18.';
      }
      if (!isMinor && !adultPrivacyConsent) {
        return 'Please confirm the StudyFlow voice & learning data privacy agreement to continue.';
      }
    }

    return null;
  }

  function handleNextStep() {
    const validationError = validateStep(step);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setStep((prev) => Math.min(prev + 1, 4));
  }

  function handlePreviousStep() {
    setError(null);
    setStep((prev) => Math.max(prev - 1, 1));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (step < 4) {
      handleNextStep();
      return;
    }

    for (const s of [1, 2, 3, 4]) {
      const stepError = validateStep(s);
      if (stepError) {
        setStep(s);
        setError(stepError);
        return;
      }
    }

    if (!supabaseConfigured) {
      setError(
        'Supabase is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to save your onboarding profile.'
      );
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      let activeUserId = userId;
      let activeEmail = userEmail;

      if (!activeUserId) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          router.push('/login?next=/onboarding');
          return;
        }
        activeUserId = user.id;
        activeEmail = user.email ?? null;
      }

      const selectedSubjectObjects = availableSubjects.filter((subj) =>
        selectedSubjectNames.includes(subj.name)
      );
      const preferredSubjectIds = selectedSubjectObjects
        .map((subj) => subj.id)
        .filter((id) => isUuid(id));
      const preferredSubjects = Array.from(new Set(selectedSubjectNames));

      const parsedDailyGoal = Number.parseInt(dailyGoalMinutes, 10);
      const nowIso = new Date().toISOString();

      const { error: profileUpsertError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: activeUserId,
            email: activeEmail,
            full_name: fullName.trim(),
            education_level: educationLevel,
            class_or_year: classOrYear,
            board_or_exam: boardOrExam,
            state_board_name:
              boardOrExam === 'State Board' && stateBoardName.trim().length > 0
                ? stateBoardName.trim()
                : null,
            age_group: ageGroup,
            is_minor: isMinor,
            minor_privacy_consent: isMinor ? minorPrivacyConsent : false,
            minor_consent_timestamp:
              isMinor && minorPrivacyConsent ? nowIso : null,
            onboarding_completed: true,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );

      if (profileUpsertError) {
        setError(profileUpsertError.message);
        setSubmitting(false);
        return;
      }

      const { error: preferencesUpsertError } = await supabase
        .from('user_preferences')
        .upsert(
          {
            user_id: activeUserId,
            preferred_subject_ids: preferredSubjectIds,
            preferred_subjects: preferredSubjects,
            thinking_language: thinkingLanguage,
            default_thinking_mode: defaultThinkingMode,
            default_explanation_style: defaultExplanationStyle,
            daily_goal_minutes: parsedDailyGoal,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        );

      if (preferencesUpsertError) {
        setError(preferencesUpsertError.message);
        setSubmitting(false);
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while saving your profile.'
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Stepper Header */}
      <nav aria-label="Onboarding steps" className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {STEPS.map((item) => {
            const Icon = item.icon;
            const isActive = step === item.number;
            const isCompleted = step > item.number;

            return (
              <button
                key={item.number}
                type="button"
                onClick={() => {
                  if (item.number < step) {
                    setError(null);
                    setStep(item.number);
                  }
                }}
                disabled={item.number > step || submitting}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl border p-3 text-left transition-all',
                  isActive
                    ? 'border-[#B56532] bg-[#FFFDF9] shadow-warm'
                    : isCompleted
                      ? 'cursor-pointer border-[#C6D8C8] bg-[#F1F5F0]/80 hover:bg-[#F1F5F0]'
                      : 'cursor-default border-[#E6DDD0] bg-[#F3ECE1]/45 opacity-75'
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold',
                    isActive
                      ? 'bg-[#B56532] text-[#FFFDF9]'
                      : isCompleted
                        ? 'bg-[#4A6B50] text-[#FFFDF9]'
                        : 'bg-[#E6DDD0] text-[#6B5344]'
                  )}
                >
                  {isCompleted ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#2A1C13]">
                    {item.title}
                  </p>
                  <p className="truncate text-[11px] text-[#6B5344]">
                    {item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6DDD0]/70">
          <div
            className="h-full rounded-full bg-[#B56532] transition-all duration-300"
            style={{ width: `${(step / STEPS.length) * 100}%` }}
          />
        </div>
      </nav>

      {/* Main Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-6 shadow-warm-md sm:p-8 space-y-7"
        noValidate
      >
        {!supabaseConfigured && (
          <AuthAlert
            variant="info"
            title="Supabase environment variables not configured"
            message="You can preview every onboarding step below. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to persist your setup."
          />
        )}

        {error && <AuthAlert variant="error" message={error} />}

        {/* STEP 1: Academic Profile */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[#B56532]">
                Step 1 of 4
              </span>
              <h2 className="font-serif text-2xl font-semibold text-[#2A1C13]">
                Tell us about your academic path
              </h2>
              <p className="text-sm text-[#6B5344]">
                StudyFlow tailors concept depth, formulas, and problem hints to
                your exact grade and examination standard.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="onboarding-full-name">Student full name</Label>
              <Input
                id="onboarding-full-name"
                type="text"
                placeholder="Enter your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2.5">
              <Label>Education level</Label>
              <div className="grid gap-3 sm:grid-cols-3">
                {EDUCATION_LEVEL_OPTIONS.map((option) => {
                  const active = educationLevel === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleEducationLevelChange(option.value)}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-4 text-left transition-all',
                        active
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/40'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/50 hover:bg-[#FAF6F0]/60'
                      )}
                    >
                      <span className="text-sm font-semibold text-[#2A1C13]">
                        {option.label}
                      </span>
                      <span className="mt-1 text-xs leading-relaxed text-[#6B5344]">
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <Label>Class or academic year</Label>
              <div className="flex flex-wrap gap-2">
                {classOptionsForLevel.map((yearOption) => {
                  const active = classOrYear === yearOption;
                  return (
                    <button
                      key={yearOption}
                      type="button"
                      onClick={() => setClassOrYear(yearOption)}
                      className={cn(
                        'rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all',
                        active
                          ? 'border-[#3D281A] bg-[#3D281A] text-[#FFFDF9] shadow-warm'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#2A1C13] hover:bg-[#F3ECE1]'
                      )}
                    >
                      {yearOption}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <Label>Board or target examination</Label>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {BOARD_OR_EXAM_OPTIONS.map((board) => {
                  const active = boardOrExam === board.value;
                  return (
                    <button
                      key={board.value}
                      type="button"
                      onClick={() => handleBoardChange(board.value)}
                      className={cn(
                        'flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all',
                        active
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/40'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/50'
                      )}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {board.label}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B5344]">
                          {board.subtitle}
                        </p>
                      </div>
                      {active && (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#B56532] text-[#FFFDF9]">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {boardOrExam === 'State Board' && (
              <div className="space-y-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                <Label htmlFor="state-board-name">
                  State Board name{' '}
                  <span className="font-normal text-[#6B5344]">(optional)</span>
                </Label>
                <Input
                  id="state-board-name"
                  type="text"
                  placeholder="e.g., Maharashtra State Board, Kerala DHSE, Tamil Nadu State Board"
                  value={stateBoardName}
                  onChange={(e) => setStateBoardName(e.target.value)}
                />
              </div>
            )}
          </div>
        )}

        {/* STEP 2: Subjects & Thinking Language */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[#B56532]">
                Step 2 of 4
              </span>
              <h2 className="font-serif text-2xl font-semibold text-[#2A1C13]">
                Choose your subjects &amp; thinking language
              </h2>
              <p className="text-sm text-[#6B5344]">
                Select the subjects you are actively studying for{' '}
                <span className="font-semibold text-[#2A1C13]">
                  {boardOrExam}
                </span>{' '}
                and the language you naturally reason in.
              </p>
            </div>

            {/* Preferred Subjects */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Official {boardOrExam} subjects</Label>
                <span className="font-mono text-xs font-medium text-[#6B5344]">
                  {selectedSubjectNames.length} selected
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {availableSubjects.map((subj) => {
                  const selected = selectedSubjectNames.includes(subj.name);
                  return (
                    <button
                      key={subj.code}
                      type="button"
                      onClick={() => toggleSubject(subj)}
                      className={cn(
                        'flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all',
                        selected
                          ? 'border-[#4A6B50] bg-[#F1F5F0] ring-1 ring-[#4A6B50]/35'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/50 hover:bg-[#FAF6F0]/60'
                      )}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#2A1C13]">
                            {subj.name}
                          </span>
                          {subj.grade_range && (
                            <span className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#6B5344]">
                              {subj.grade_range}
                            </span>
                          )}
                        </div>
                        {subj.description && (
                          <p className="text-xs text-[#6B5344]">
                            {subj.description}
                          </p>
                        )}
                      </div>
                      <span
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                          selected
                            ? 'border-[#4A6B50] bg-[#4A6B50] text-[#FFFDF9]'
                            : 'border-[#E6DDD0] bg-[#FFFDF9]'
                        )}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Thinking Language */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2">
                <Languages className="h-4 w-4 text-[#B56532]" />
                <Label>Preferred thinking language</Label>
              </div>
              <p className="text-xs text-[#6B5344]">
                Speak naturally in mixed or regional languages while keeping
                scientific and mathematical terminology clear.
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {THINKING_LANGUAGE_OPTIONS.map((lang) => {
                  const active = thinkingLanguage === lang.value;
                  return (
                    <button
                      key={lang.value}
                      type="button"
                      onClick={() => setThinkingLanguage(lang.value)}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                        active
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/40'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/45'
                      )}
                    >
                      <span className="text-sm font-semibold text-[#2A1C13]">
                        {lang.label}
                      </span>
                      <span className="mt-0.5 text-[11px] leading-snug text-[#6B5344]">
                        {lang.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Learning & Coaching Preferences */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[#B56532]">
                Step 3 of 4
              </span>
              <h2 className="font-serif text-2xl font-semibold text-[#2A1C13]">
                Personalise how StudyFlow coaches you
              </h2>
              <p className="text-sm text-[#6B5344]">
                You can switch modes anytime inside a study session—these set
                your comfortable defaults.
              </p>
            </div>

            {/* Default Thinking Mode */}
            <div className="space-y-2.5">
              <Label>Default thinking mode</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {THINKING_MODE_OPTIONS.map((mode) => {
                  const active = defaultThinkingMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => setDefaultThinkingMode(mode.value)}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-4 text-left transition-all',
                        active
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/40'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/45'
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-sm font-semibold text-[#2A1C13]">
                          {mode.label}
                        </span>
                        {active && (
                          <Sparkles className="h-3.5 w-3.5 text-[#B56532]" />
                        )}
                      </div>
                      <span className="mt-1 text-xs leading-relaxed text-[#6B5344]">
                        {mode.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Default Explanation Style */}
            <div className="space-y-2.5">
              <Label>Preferred explanation style</Label>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {EXPLANATION_STYLE_OPTIONS.map((style) => {
                  const active = defaultExplanationStyle === style.value;
                  return (
                    <button
                      key={style.value}
                      type="button"
                      onClick={() => setDefaultExplanationStyle(style.value)}
                      className={cn(
                        'flex items-start justify-between gap-2.5 rounded-xl border p-3.5 text-left transition-all',
                        active
                          ? 'border-[#3D281A] bg-[#F3ECE1] ring-1 ring-[#3D281A]/30'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/45'
                      )}
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#2A1C13]">
                          {style.label}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B5344]">
                          {style.description}
                        </p>
                      </div>
                      {active && (
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3D281A]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Daily Study Goal */}
            <div className="space-y-3 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#B56532]" />
                  <Label htmlFor="daily-goal-input">
                    Daily study goal (minutes)
                  </Label>
                </div>
                <span className="font-mono text-sm font-semibold text-[#3D281A]">
                  {dailyGoalMinutes || '0'} min / day
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {DAILY_GOAL_PRESETS.map((mins) => {
                  const active = Number(dailyGoalMinutes) === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDailyGoalMinutes(String(mins))}
                      className={cn(
                        'rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-all',
                        active
                          ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#2A1C13] hover:bg-[#F3ECE1]'
                      )}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>

              <div className="max-w-[200px]">
                <Input
                  id="daily-goal-input"
                  type="number"
                  min={10}
                  max={360}
                  step={5}
                  value={dailyGoalMinutes}
                  onChange={(e) => setDailyGoalMinutes(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Age Group & Privacy Consent */}
        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-1">
              <span className="font-mono text-xs font-medium uppercase tracking-wider text-[#B56532]">
                Step 4 of 4
              </span>
              <h2 className="font-serif text-2xl font-semibold text-[#2A1C13]">
                Age group &amp; privacy confirmation
              </h2>
              <p className="text-sm text-[#6B5344]">
                StudyFlow protects student privacy by design—raw microphone
                audio is never stored, and you control your study transcripts at
                all times.
              </p>
            </div>

            {/* Age Group Selector */}
            <div className="space-y-2.5">
              <Label>Student age group</Label>
              <div className="grid gap-3 sm:grid-cols-3">
                {AGE_GROUP_OPTIONS.map((option) => {
                  const active = ageGroup === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setAgeGroup(option.value)}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-4 text-left transition-all',
                        active
                          ? 'border-[#B56532] bg-[#FAF6F0] ring-1 ring-[#B56532]/40'
                          : 'border-[#E6DDD0] bg-[#FFFDF9] hover:border-[#B56532]/45'
                      )}
                    >
                      <span className="text-sm font-semibold text-[#2A1C13]">
                        {option.label}
                      </span>
                      <span className="mt-1 text-xs text-[#6B5344]">
                        {option.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conditional Consent Box */}
            {isMinor ? (
              <div className="space-y-4 rounded-xl border border-[#B56532]/45 bg-[#FAF6F0] p-5">
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-[#2A1C13]">
                    Parental / Legal Guardian Consent Required (Under 18)
                  </p>
                  <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[#6B5344]">
                    <li>
                      The voice microphone activates only when explicitly
                      started by the student with a visible live status
                      indicator.
                    </li>
                    <li>
                      Raw audio recordings are never saved; text transcripts and
                      notes are used strictly to power the student&apos;s
                      personal learning workspace.
                    </li>
                    <li>
                      Parents/guardians and students can delete transcripts,
                      notes, or the account at any time from Settings.
                    </li>
                  </ul>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] p-3.5">
                  <input
                    type="checkbox"
                    checked={minorPrivacyConsent}
                    onChange={(e) => setMinorPrivacyConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#E6DDD0] accent-[#4A6B50]"
                  />
                  <span className="text-xs leading-relaxed text-[#2A1C13]">
                    I am the parent or legal guardian of{' '}
                    <span className="font-semibold">
                      {fullName.trim() || 'this student'}
                    </span>
                    , or I have reviewed StudyFlow with my parent/legal guardian
                    and have their explicit consent to use voice-assisted
                    learning and save study progress.
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#C6D8C8] bg-[#F1F5F0] p-5">
                <p className="text-sm font-semibold text-[#2F4B34]">
                  Voice &amp; Study Data Privacy Guarantee
                </p>
                <p className="text-xs leading-relaxed text-[#2F4B34]/90">
                  StudyFlow never records audio in the background. Live speech
                  is processed only when you turn on the microphone, raw audio
                  is discarded immediately, and your notes, documents, and
                  progress remain private to your account under strict row-level
                  security.
                </p>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[#C6D8C8] bg-[#FFFDF9] p-3.5">
                  <input
                    type="checkbox"
                    checked={adultPrivacyConsent}
                    onChange={(e) => setAdultPrivacyConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#E6DDD0] accent-[#4A6B50]"
                  />
                  <span className="text-xs leading-relaxed text-[#2A1C13]">
                    I understand how StudyFlow handles voice sessions and study
                    data, and I consent to storing my learning profile and study
                    records.
                  </span>
                </label>
              </div>
            )}

            {/* Personalised Setup Summary */}
            <div className="rounded-xl border border-[#E6DDD0] bg-[#F3ECE1]/60 p-4 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#6B5344]">
                Your StudyFlow Configuration Summary
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#2A1C13]">
                  {fullName.trim() || 'Student'}
                </span>
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#2A1C13]">
                  {classOrYear} · {boardOrExam}
                  {boardOrExam === 'State Board' && stateBoardName.trim()
                    ? ` (${stateBoardName.trim()})`
                    : ''}
                </span>
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#2A1C13]">
                  {selectedSubjectNames.length} Subject
                  {selectedSubjectNames.length === 1 ? '' : 's'}
                </span>
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#2A1C13]">
                  Language: {thinkingLanguage}
                </span>
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 font-mono font-medium text-[#3D281A]">
                  {dailyGoalMinutes}m/day
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between border-t border-[#E6DDD0] pt-5">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              onClick={handlePreviousStep}
              disabled={submitting}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Previous</span>
            </Button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <Button type="button" onClick={handleNextStep} size="lg">
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              variant="success"
              size="lg"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving your workspace…</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Complete Setup &amp; Open Dashboard</span>
                </>
              )}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
