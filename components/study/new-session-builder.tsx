'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  VolumeX,
  X,
} from 'lucide-react'
import type {
  EducationLevel,
  ExplanationStyle,
  Profile,
  QuestionType,
  Subject,
  ThinkingMode,
  Topic,
  UserPreferences,
} from '@/types/database'
import {
  BOARD_OR_EXAM_OPTIONS,
  THINKING_LANGUAGE_OPTIONS,
  getSubjectsForBoard,
} from '@/components/onboarding/onboarding-taxonomy'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  buildAutoSessionTitle,
  createStudySessionWithInitialQuestion,
  uploadQuestionAttachment,
  validateQuestionAttachment,
} from '@/lib/study/session-queries'
import {
  EDUCATION_LEVEL_LABELS,
  EXPLANATION_STYLE_OPTIONS,
  type McqOptionItem,
  QUESTION_TYPE_OPTIONS,
  THINKING_MODE_OPTIONS,
  TIME_BUDGET_PRESETS,
  createDefaultMcqOptions,
} from '@/lib/study/types'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export interface NewSessionBuilderProps {
  supabaseConfigured: boolean
  isAuthenticated: boolean
  userId: string | null
  profile: Profile | null
  preferences: UserPreferences | null
  subjects: Subject[]
  topics: Topic[]
}

const MODE_ICONS: Record<ThinkingMode, React.ComponentType<{ className?: string }>> = {
  cohesive: MessageSquare,
  deep_think_aloud: Brain,
  creative_ideation: Lightbulb,
  solo_focus: VolumeX,
}

const QUICK_LATEX_SNIPPETS = [
  { label: 'a/b', snippet: '$\\frac{a}{b}$' },
  { label: 'x²', snippet: '$x^2$' },
  { label: '√x', snippet: '$\\sqrt{x}$' },
  { label: 'θ', snippet: '$\\theta$' },
  { label: 'Δ', snippet: '$\\Delta$' },
  { label: '∫dx', snippet: '$\\int f(x)\\,dx$' },
]

function normalizeBoardChoice(
  board: string | null | undefined,
  level: EducationLevel
): string {
  if (!board) {
    if (level === 'competitive') return 'JEE'
    if (level === 'college') return 'College'
    return 'CBSE'
  }
  const lower = board.trim().toLowerCase()
  if (lower.includes('college') || lower.includes('university')) {
    return 'College'
  }
  if (lower.includes('icse') || lower.includes('isc')) {
    return 'ICSE'
  }
  if (lower.includes('state')) {
    return 'State Board'
  }
  if (lower.includes('jee')) {
    return 'JEE'
  }
  if (lower.includes('neet')) {
    return 'NEET'
  }
  if (lower.includes('upsc')) {
    return 'UPSC'
  }
  if (lower.includes('cbse')) {
    return 'CBSE'
  }
  return board
}

const SESSION_BOARD_CHOICES: Array<{
  value: string
  label: string
  levels: EducationLevel[]
}> = [
  { value: 'CBSE', label: 'CBSE', levels: ['school'] },
  { value: 'ICSE', label: 'ICSE / ISC', levels: ['school'] },
  { value: 'State Board', label: 'State Board', levels: ['school'] },
  { value: 'JEE', label: 'JEE (Main & Adv)', levels: ['competitive', 'school'] },
  { value: 'NEET', label: 'NEET UG', levels: ['competitive', 'school'] },
  { value: 'UPSC', label: 'UPSC CSE', levels: ['competitive', 'college'] },
  { value: 'College', label: 'College / University', levels: ['college'] },
]

export function NewSessionBuilder({
  supabaseConfigured,
  isAuthenticated,
  userId,
  profile,
  preferences,
  subjects,
  topics,
}: NewSessionBuilderProps) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const initialLevel: EducationLevel =
    profile?.education_level ?? 'school'
  const initialBoard = normalizeBoardChoice(profile?.board_or_exam, initialLevel)

  const [educationLevel, setEducationLevel] =
    useState<EducationLevel>(initialLevel)
  const [boardOrExam, setBoardOrExam] = useState<string>(initialBoard)
  const [subjectId, setSubjectId] = useState<string>('')
  const [topicId, setTopicId] = useState<string>('')
  const [title, setTitle] = useState<string>('')

  const [thinkingMode, setThinkingMode] = useState<ThinkingMode>(
    preferences?.default_thinking_mode ?? 'deep_think_aloud'
  )
  const [explanationStyle, setExplanationStyle] = useState<ExplanationStyle>(
    preferences?.default_explanation_style ?? 'step_by_step'
  )
  const [thinkingLanguage, setThinkingLanguage] = useState<string>(
    preferences?.thinking_language ?? 'English'
  )
  const [timeBudgetMinutes, setTimeBudgetMinutes] = useState<number>(
    preferences?.default_time_budget_minutes ?? 10
  )

  const [questionType, setQuestionType] = useState<QuestionType>('subjective')
  const [questionText, setQuestionText] = useState<string>('')
  const [mcqOptions, setMcqOptions] = useState<McqOptionItem[]>(() =>
    createDefaultMcqOptions()
  )
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null)
  const [showLivePreview, setShowLivePreview] = useState<boolean>(true)

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [submitStepLabel, setSubmitStepLabel] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Boards filtered or prioritized by selected education level
  const visibleBoards = useMemo(() => {
    const matching = SESSION_BOARD_CHOICES.filter((b) =>
      b.levels.includes(educationLevel)
    )
    return matching.length > 0 ? matching : SESSION_BOARD_CHOICES
  }, [educationLevel])

  // Keep board aligned when switching education level
  const handleEducationLevelChange = (nextLevel: EducationLevel) => {
    setEducationLevel(nextLevel)
    const validForLevel = SESSION_BOARD_CHOICES.filter((b) =>
      b.levels.includes(nextLevel)
    )
    if (!validForLevel.some((b) => b.value === boardOrExam)) {
      const nextBoard = validForLevel[0]?.value ?? 'CBSE'
      setBoardOrExam(nextBoard)
    }
  }

  // Subjects dynamically filtered by selected board
  const filteredSubjects = useMemo(() => {
    const queryBoard =
      boardOrExam === 'College' ? 'College/University' : boardOrExam
    const resolved = getSubjectsForBoard(subjects, queryBoard)
    const preferredIds = new Set(preferences?.preferred_subject_ids ?? [])
    const preferredNames = new Set(
      (preferences?.preferred_subjects ?? []).map((s) => s.toLowerCase())
    )

    return [...resolved].sort((a, b) => {
      const aPref =
        preferredIds.has(a.id) || preferredNames.has(a.name.toLowerCase())
      const bPref =
        preferredIds.has(b.id) || preferredNames.has(b.name.toLowerCase())
      if (aPref && !bPref) return -1
      if (!aPref && bPref) return 1
      return 0
    })
  }, [subjects, boardOrExam, preferences])

  // Select default subject whenever board changes
  useEffect(() => {
    if (filteredSubjects.length === 0) {
      setSubjectId('')
      setTopicId('')
      return
    }
    const stillExists = filteredSubjects.some((s) => s.id === subjectId)
    if (!stillExists) {
      setSubjectId(filteredSubjects[0].id)
      setTopicId('')
    }
  }, [filteredSubjects, subjectId])

  const selectedSubject = useMemo(
    () => filteredSubjects.find((s) => s.id === subjectId) ?? null,
    [filteredSubjects, subjectId]
  )

  // Topics filtered dynamically by selected subject_id
  const filteredTopics = useMemo(() => {
    if (!subjectId) return []
    return topics.filter((t) => t.subject_id === subjectId)
  }, [topics, subjectId])

  useEffect(() => {
    if (
      topicId &&
      !filteredTopics.some((t) => t.id === topicId)
    ) {
      setTopicId('')
    }
  }, [filteredTopics, topicId])

  const selectedTopic = useMemo(
    () => filteredTopics.find((t) => t.id === topicId) ?? null,
    [filteredTopics, topicId]
  )

  const suggestedTitle = useMemo(
    () =>
      buildAutoSessionTitle({
        subjectName: selectedSubject?.name ?? null,
        topicName: selectedTopic?.name ?? null,
        boardOrExam,
      }),
    [selectedSubject, selectedTopic, boardOrExam]
  )

  // Clean up local object URL preview on unmount or file change
  useEffect(() => {
    return () => {
      if (filePreviewUrl) {
        URL.revokeObjectURL(filePreviewUrl)
      }
    }
  }, [filePreviewUrl])

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null)
    const file = event.target.files?.[0]
    if (!file) return

    const check = validateQuestionAttachment(file)
    if (!check.valid) {
      setErrorMessage(check.error)
      event.target.value = ''
      return
    }

    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl)
    }

    setSelectedFile(file)
    if (!check.isPdf) {
      setFilePreviewUrl(URL.createObjectURL(file))
    } else {
      setFilePreviewUrl(null)
    }
  }

  const clearSelectedFile = () => {
    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl)
    }
    setSelectedFile(null)
    setFilePreviewUrl(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleAddMcqOption = () => {
    if (mcqOptions.length >= 6) return
    const nextLabel = String.fromCharCode(65 + mcqOptions.length)
    setMcqOptions((prev) => [
      ...prev,
      { id: `opt-${nextLabel.toLowerCase()}-${Date.now()}`, label: nextLabel, text: '' },
    ])
  }

  const handleRemoveMcqOption = (id: string) => {
    if (mcqOptions.length <= 2) return
    setMcqOptions((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, idx) => ({
          ...item,
          label: String.fromCharCode(65 + idx),
        }))
    )
  }

  const handleMcqOptionTextChange = (id: string, value: string) => {
    setMcqOptions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, text: value } : item))
    )
  }

  const insertLatexSnippet = (snippet: string) => {
    setQuestionText((prev) =>
      prev.length > 0 && !prev.endsWith(' ') ? `${prev} ${snippet}` : `${prev}${snippet}`
    )
  }

  const activeQuestionTypeMeta =
    QUESTION_TYPE_OPTIONS.find((q) => q.value === questionType) ??
    QUESTION_TYPE_OPTIONS[2]

  const languageOptions = useMemo(() => {
    const base = [...THINKING_LANGUAGE_OPTIONS]
    if (
      thinkingLanguage &&
      !base.some((opt) => opt.value === thinkingLanguage)
    ) {
      base.unshift({
        value: thinkingLanguage,
        label: thinkingLanguage,
        description: 'Saved language preference',
      })
    }
    return base
  }, [thinkingLanguage])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!supabaseConfigured || !isSupabaseConfigured()) {
      setErrorMessage(
        'Supabase environment variables are not configured. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to launch real study sessions.'
      )
      return
    }

    if (!isAuthenticated || !userId) {
      setErrorMessage('Please sign in to create and persist your study session.')
      return
    }

    setIsSubmitting(true)
    try {
      const supabase = createClient()
      let uploadedPath: string | null = null
      let uploadedDocId: string | null = null

      if (selectedFile) {
        setSubmitStepLabel('Uploading question attachment...')
        const uploaded = await uploadQuestionAttachment(supabase, {
          userId,
          file: selectedFile,
          subjectId: selectedSubject?.isFromDatabase ? selectedSubject.id : null,
          topicId: selectedTopic?.id ?? null,
          titleHint: title.trim() || suggestedTitle,
        })
        uploadedPath = uploaded.storagePath
        uploadedDocId = uploaded.document?.id ?? null
      }

      setSubmitStepLabel('Creating study session workspace...')
      const storedBoard =
        boardOrExam === 'College'
          ? BOARD_OR_EXAM_OPTIONS.find((b) =>
              b.value.toLowerCase().includes('college')
            )?.value ?? 'College'
          : boardOrExam

      const { session } = await createStudySessionWithInitialQuestion(supabase, {
        userId,
        title,
        educationLevel,
        boardOrExam: storedBoard,
        subjectId: selectedSubject?.isFromDatabase ? selectedSubject.id : null,
        subjectName: selectedSubject?.name ?? null,
        topicId: selectedTopic?.id ?? null,
        topicName: selectedTopic?.name ?? null,
        thinkingMode,
        explanationStyle,
        thinkingLanguage,
        timeBudgetMinutes,
        questionText,
        questionType,
        mcqOptions,
        sourceImagePath: uploadedPath,
        sourceDocumentId: uploadedDocId,
      })

      router.push(`/study/${session.id}`)
      router.refresh()
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to start study session. Please try again.'
      setErrorMessage(message)
      setIsSubmitting(false)
      setSubmitStepLabel('')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {!supabaseConfigured && (
        <div className="flex items-start gap-3 rounded-xl border border-caramel/35 bg-parchment/80 p-4 text-sm text-roast">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-caramel" />
          <div className="space-y-1">
            <p className="font-medium text-espresso">
              Supabase connection required for session persistence
            </p>
            <p className="text-mocha">
              Set <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code>{' '}
              and{' '}
              <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
              in <code className="font-mono text-xs">.env.local</code> to create real
              study sessions and upload question files.
            </p>
          </div>
        </div>
      )}

      {supabaseConfigured && !isAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-caramel/35 bg-parchment/80 p-4 text-sm text-roast">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-caramel" />
            <div>
              <p className="font-medium text-espresso">
                Sign in to save your study session
              </p>
              <p className="text-mocha">
                Every StudyFlow session, voice transcript, and Socratic hint is tied
                to your personal student account.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/login?next=/study/new">Sign In</Link>
          </Button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-destructive/35 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="rounded p-0.5 hover:bg-destructive/10"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Curriculum, Thinking Mode & Session Preferences */}
        <div className="space-y-6 lg:col-span-7">
          {/* Step 1: Curriculum Context */}
          <Card className="border-sand bg-ivory shadow-warm">
            <CardHeader className="border-b border-sand/75 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-caramel" />
                  <CardTitle className="font-serif text-lg text-espresso">
                    1. Curriculum & Topic Scope
                  </CardTitle>
                </div>
                {profile?.board_or_exam && (
                  <Badge variant="secondary" className="text-[11px]">
                    Profile: {profile.board_or_exam}
                  </Badge>
                )}
              </div>
              <CardDescription className="text-mocha">
                Grounds formulas, notation conventions, and exam-level hints to your
                syllabus.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              {/* Education Level Pills */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                  Education Level
                </Label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(['school', 'competitive', 'college'] as EducationLevel[]).map(
                    (level) => {
                      const active = educationLevel === level
                      return (
                        <button
                          key={level}
                          type="button"
                          onClick={() => handleEducationLevelChange(level)}
                          className={cn(
                            'rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all',
                            active
                              ? 'border-caramel bg-caramel/10 font-semibold text-espresso shadow-warm'
                              : 'border-sand bg-ivory text-mocha hover:border-caramel/40 hover:bg-parchment/55'
                          )}
                        >
                          {EDUCATION_LEVEL_LABELS[level]}
                        </button>
                      )
                    }
                  )}
                </div>
              </div>

              {/* Board or Exam Pills */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                  Board or Examination
                </Label>
                <div className="flex flex-wrap gap-2">
                  {visibleBoards.map((board) => {
                    const active = boardOrExam === board.value
                    return (
                      <button
                        key={board.value}
                        type="button"
                        onClick={() => setBoardOrExam(board.value)}
                        className={cn(
                          'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all',
                          active
                            ? 'border-caramel bg-caramel text-ivory shadow-warm'
                            : 'border-sand bg-ivory text-roast hover:border-caramel/45 hover:bg-parchment'
                        )}
                      >
                        {board.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Subject & Topic Selectors */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="session-subject" className="text-espresso">
                    Subject
                  </Label>
                  <select
                    id="session-subject"
                    value={subjectId}
                    onChange={(e) => {
                      setSubjectId(e.target.value)
                      setTopicId('')
                    }}
                    className="flex h-10 w-full rounded-lg border border-sand bg-ivory px-3 py-2 text-sm text-espresso shadow-warm focus:border-caramel focus:outline-none focus:ring-2 focus:ring-caramel/25"
                  >
                    {filteredSubjects.length === 0 ? (
                      <option value="">General Study</option>
                    ) : (
                      filteredSubjects.map((subj) => (
                        <option key={subj.id} value={subj.id}>
                          {subj.name}
                          {subj.grade_range ? ` (${subj.grade_range})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="session-topic" className="text-espresso">
                    Topic / Chapter{' '}
                    <span className="text-xs font-normal text-mocha">
                      (optional)
                    </span>
                  </Label>
                  <select
                    id="session-topic"
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                    disabled={filteredTopics.length === 0}
                    className="flex h-10 w-full rounded-lg border border-sand bg-ivory px-3 py-2 text-sm text-espresso shadow-warm focus:border-caramel focus:outline-none focus:ring-2 focus:ring-caramel/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">
                      {filteredTopics.length > 0
                        ? 'All chapters / Mixed practice'
                        : 'Open topic scope'}
                    </option>
                    {filteredTopics.map((top) => (
                      <option key={top.id} value={top.id}>
                        {top.chapter_number ? `Ch ${top.chapter_number}: ` : ''}
                        {top.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Session Title */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="session-title" className="text-espresso">
                    Session Title
                  </Label>
                  <span className="text-xs text-mocha">
                    Auto-filled if left blank
                  </span>
                </div>
                <Input
                  id="session-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={suggestedTitle}
                  maxLength={140}
                  className="border-sand bg-ivory text-espresso placeholder:text-mocha/55"
                />
              </div>
            </CardContent>
          </Card>

          {/* Step 2: Thinking Mode & Pedagogical Style */}
          <Card className="border-sand bg-ivory shadow-warm">
            <CardHeader className="border-b border-sand/75 pb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-caramel" />
                <CardTitle className="font-serif text-lg text-espresso">
                  2. Thinking Mode & Co-Pilot Behaviour
                </CardTitle>
              </div>
              <CardDescription className="text-mocha">
                Choose how your AI study mentor listens, waits during pauses, and
                offers hints.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {THINKING_MODE_OPTIONS.map((mode) => {
                  const Icon = MODE_ICONS[mode.value]
                  const selected = thinkingMode === mode.value
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => setThinkingMode(mode.value)}
                      className={cn(
                        'flex flex-col items-start rounded-xl border p-4 text-left transition-all',
                        selected
                          ? 'border-caramel bg-parchment/75 shadow-warm ring-1 ring-caramel/35'
                          : 'border-sand bg-ivory hover:border-caramel/40 hover:bg-parchment/40'
                      )}
                    >
                      <div className="mb-2 flex w-full items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-8 w-8 items-center justify-center rounded-lg border',
                              selected
                                ? 'border-caramel bg-caramel text-ivory'
                                : 'border-sand bg-parchment text-caramel'
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="font-serif text-sm font-semibold text-espresso">
                            {mode.label}
                          </span>
                        </div>
                        <Badge
                          variant={mode.isAssisted ? 'secondary' : 'success'}
                          className="text-[10px]"
                        >
                          {mode.isAssisted ? 'Assisted' : 'Solo'}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-mocha">
                        {mode.description}
                      </p>
                    </button>
                  )
                })}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="explanation-style" className="text-espresso">
                    Preferred Explanation Style
                  </Label>
                  <select
                    id="explanation-style"
                    value={explanationStyle}
                    onChange={(e) =>
                      setExplanationStyle(e.target.value as ExplanationStyle)
                    }
                    className="flex h-10 w-full rounded-lg border border-sand bg-ivory px-3 py-2 text-sm text-espresso shadow-warm focus:border-caramel focus:outline-none focus:ring-2 focus:ring-caramel/25"
                  >
                    {EXPLANATION_STYLE_OPTIONS.map((style) => (
                      <option key={style.value} value={style.value}>
                        {style.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="thinking-language" className="text-espresso">
                    Thinking Language
                  </Label>
                  <select
                    id="thinking-language"
                    value={thinkingLanguage}
                    onChange={(e) => setThinkingLanguage(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-sand bg-ivory px-3 py-2 text-sm text-espresso shadow-warm focus:border-caramel focus:outline-none focus:ring-2 focus:ring-caramel/25"
                  >
                    {languageOptions.map((lang) => (
                      <option key={lang.value} value={lang.value}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Per-Question Time Budget */}
              <div className="space-y-2.5 rounded-xl border border-sand bg-parchment/45 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-caramel" />
                    <Label className="text-sm font-semibold text-espresso">
                      Per-Question Time Budget
                    </Label>
                  </div>
                  <span className="font-mono text-xs font-medium text-caramel">
                    {String(timeBudgetMinutes).padStart(2, '0')}:00 / question
                  </span>
                </div>
                <p className="text-xs text-mocha">
                  Before time expires, the AI stays quiet during normal calculation
                  pauses so you build independent stamina.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {TIME_BUDGET_PRESETS.map((mins) => {
                    const active = timeBudgetMinutes === mins
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setTimeBudgetMinutes(mins)}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-all',
                          active
                            ? 'border-caramel bg-caramel text-ivory shadow-warm'
                            : 'border-sand bg-ivory text-roast hover:border-caramel/45'
                        )}
                      >
                        {mins} min
                      </button>
                    )
                  })}
                  <div className="flex items-center gap-1.5 pl-1">
                    <Input
                      type="number"
                      min={1}
                      max={180}
                      value={timeBudgetMinutes}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10)
                        if (!Number.isNaN(parsed)) {
                          setTimeBudgetMinutes(Math.max(1, Math.min(180, parsed)))
                        }
                      }}
                      className="h-8 w-20 border-sand bg-ivory font-mono text-xs"
                      aria-label="Custom minutes"
                    />
                    <span className="text-xs text-mocha">min</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Optional Initial Question + Attachment + Launch */}
        <div className="space-y-6 lg:col-span-5">
          <Card className="border-sand bg-ivory shadow-warm">
            <CardHeader className="border-b border-sand/75 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-caramel" />
                  <CardTitle className="font-serif text-lg text-espresso">
                    3. First Question{' '}
                    <span className="font-sans text-xs font-normal text-mocha">
                      (optional)
                    </span>
                  </CardTitle>
                </div>
                <Badge variant="outline" className="font-mono text-[11px]">
                  LaTeX Ready
                </Badge>
              </div>
              <CardDescription className="text-mocha">
                Enter Question 1 now or jump straight into the workspace and add
                questions as you go.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {/* Question Type Selector */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                  Question Format
                </Label>
                <div className="flex flex-wrap gap-1.5">
                  {QUESTION_TYPE_OPTIONS.map((qType) => {
                    const active = questionType === qType.value
                    return (
                      <button
                        key={qType.value}
                        type="button"
                        onClick={() => setQuestionType(qType.value)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 text-xs font-medium transition-all',
                          active
                            ? 'border-roast bg-roast text-ivory'
                            : 'border-sand bg-ivory text-mocha hover:border-caramel/40 hover:text-espresso'
                        )}
                      >
                        {qType.label.split(' ')[0]}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Question Statement Input */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="initial-question" className="text-espresso">
                    Problem Statement
                  </Label>
                  <div className="flex flex-wrap items-center gap-1">
                    {QUICK_LATEX_SNIPPETS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => insertLatexSnippet(item.snippet)}
                        className="rounded border border-sand bg-parchment/75 px-1.5 py-0.5 font-mono text-[11px] text-roast hover:border-caramel hover:bg-parchment"
                        title={`Insert ${item.snippet}`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  id="initial-question"
                  rows={5}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder={activeQuestionTypeMeta.placeholder}
                  className="border-sand bg-ivory font-serif text-sm leading-relaxed text-espresso placeholder:font-sans placeholder:text-xs placeholder:text-mocha/55"
                />
              </div>

              {/* Live KaTeX Preview */}
              {questionText.trim().length > 0 && (
                <div className="rounded-xl border border-sand bg-parchment/45 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-caramel">
                      <Eye className="h-3.5 w-3.5" />
                      Live KaTeX Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLivePreview((prev) => !prev)}
                      className="text-xs text-mocha hover:text-espresso"
                    >
                      {showLivePreview ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {showLivePreview && (
                    <div className="font-serif text-sm leading-relaxed text-espresso">
                      <MathErrorBoundary fallbackText={questionText}>
                        <MathText text={questionText} />
                      </MathErrorBoundary>
                    </div>
                  )}
                </div>
              )}

              {/* MCQ Options Editor when question_type === 'mcq' */}
              {questionType === 'mcq' && (
                <div className="space-y-2.5 rounded-xl border border-sand bg-parchment/35 p-3.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                      Answer Choices (A–{String.fromCharCode(64 + mcqOptions.length)})
                    </Label>
                    {mcqOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={handleAddMcqOption}
                        className="inline-flex items-center gap-1 text-xs font-medium text-caramel hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Option
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {mcqOptions.map((opt) => (
                      <div key={opt.id} className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sand bg-ivory font-mono text-xs font-semibold text-roast">
                            {opt.label}
                          </span>
                          <Input
                            value={opt.text}
                            onChange={(e) =>
                              handleMcqOptionTextChange(opt.id, e.target.value)
                            }
                            placeholder={`Option ${opt.label} (supports $LaTeX$)`}
                            className="h-8 border-sand bg-ivory text-xs"
                          />
                          {mcqOptions.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMcqOption(opt.id)}
                              className="rounded p-1 text-mocha hover:bg-parchment hover:text-destructive"
                              aria-label={`Remove option ${opt.label}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        {opt.text.includes('$') && (
                          <div className="pl-9 font-serif text-xs text-mocha">
                            <MathErrorBoundary fallbackText={opt.text}>
                              <MathText text={opt.text} />
                            </MathErrorBoundary>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Image / PDF Question Attachment */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                  Question Diagram or PDF{' '}
                  <span className="font-normal lowercase">(max 25 MB)</span>
                </Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {!selectedFile ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-dashed border-sand bg-parchment/30 px-4 py-4 text-xs text-mocha transition-colors hover:border-caramel hover:bg-parchment/60 hover:text-espresso"
                  >
                    <Upload className="h-4 w-4 text-caramel" />
                    <span>Attach PNG, JPEG, WEBP image or PDF sheet</span>
                  </button>
                ) : (
                  <div className="rounded-xl border border-sand bg-parchment/45 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {selectedFile.type === 'application/pdf' ? (
                          <FileText className="h-4 w-4 shrink-0 text-caramel" />
                        ) : (
                          <ImageIcon className="h-4 w-4 shrink-0 text-caramel" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-espresso">
                            {selectedFile.name}
                          </p>
                          <p className="font-mono text-[11px] text-mocha">
                            {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={clearSelectedFile}
                        className="h-7 px-2 text-xs text-mocha hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    </div>
                    {filePreviewUrl && (
                      <div className="mt-2.5 overflow-hidden rounded-lg border border-sand bg-ivory">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={filePreviewUrl}
                          alt="Question attachment preview"
                          className="max-h-44 w-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Submit CTA */}
              <div className="space-y-2.5 border-t border-sand/80 pt-4">
                <Button
                  type="submit"
                  size="lg"
                  disabled={isSubmitting || !supabaseConfigured || !isAuthenticated}
                  className="w-full font-medium"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{submitStepLabel || 'Starting session...'}</span>
                    </>
                  ) : (
                    <>
                      <span>Launch Study Workspace</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
                <p className="text-center text-[11px] text-mocha">
                  Opens your 58% / 42% Problem Sheet & Voice Co-Pilot workspace
                  with microphone muted by default.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  )
}
