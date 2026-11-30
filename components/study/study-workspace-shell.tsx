'use client'

import React, { useCallback, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowUpRight,
  BookMarked,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import type {
  ExplanationStyle,
  StudyQuestion,
  StudySession,
  StudySessionMessage,
  StudySessionStatus,
  ThinkingMode,
  VoiceTranscript,
} from '@/types/database'
import { VoiceCopilotPanel } from '@/components/study/copilot/voice-copilot-panel'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { ProblemSheet } from '@/components/study/problem-sheet'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  updateStudyQuestionRow,
  updateStudySessionRow,
} from '@/lib/study/session-queries'
import {
  type ActiveQuestionContext,
  type QuestionAttachmentPreview,
  SESSION_STATUS_LABELS,
  THINKING_MODE_OPTIONS,
  parseMcqOptions,
} from '@/lib/study/types'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export interface StudyWorkspaceShellProps {
  initialSession: StudySession
  subjectName: string | null
  topicName: string | null
  initialQuestions: StudyQuestion[]
  initialMessages: StudySessionMessage[]
  initialTranscripts: VoiceTranscript[]
  initialAttachments: Record<string, QuestionAttachmentPreview>
  initialQuestionId?: string | null
}

function formatTotalDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function getStatusBadgeVariant(
  status: StudySessionStatus
): 'success' | 'secondary' | 'outline' | 'roast' {
  switch (status) {
    case 'active':
      return 'success'
    case 'completed':
      return 'roast'
    case 'paused':
      return 'secondary'
    default:
      return 'outline'
  }
}

export function StudyWorkspaceShell({
  initialSession,
  subjectName,
  topicName,
  initialQuestions,
  initialMessages,
  initialTranscripts,
  initialAttachments,
  initialQuestionId,
}: StudyWorkspaceShellProps) {
  const [session, setSession] = useState<StudySession>(initialSession)
  const [questions, setQuestions] = useState<StudyQuestion[]>(initialQuestions)
  const [attachmentsByQuestionId, setAttachmentsByQuestionId] = useState<
    Record<string, QuestionAttachmentPreview>
  >(initialAttachments)

  const resolvedStartingQuestionId = useMemo(() => {
    if (initialQuestions.length === 0) return null
    if (
      initialQuestionId &&
      initialQuestions.some((q) => q.id === initialQuestionId)
    ) {
      return initialQuestionId
    }
    const firstIncomplete = initialQuestions.find(
      (q) => q.status === 'in_progress' || q.status === 'needs_review'
    )
    return (firstIncomplete ?? initialQuestions[0]).id
  }, [initialQuestions, initialQuestionId])

  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
    resolvedStartingQuestionId
  )

  const sessionDurationSecondsRef = useRef<number>(
    initialSession.duration_seconds ?? 0
  )
  const [durationSeconds, setDurationSeconds] = useState<number>(
    initialSession.duration_seconds ?? 0
  )

  // Editable session title
  const [isEditingTitle, setIsEditingTitle] = useState<boolean>(false)
  const [titleDraft, setTitleDraft] = useState<string>(initialSession.title)
  const [isSavingStatus, setIsSavingStatus] = useState<boolean>(false)

  // Learning takeaway drawer/card
  const [isTakeawayOpen, setIsTakeawayOpen] = useState<boolean>(
    Boolean(initialSession.learning_takeaway?.trim()) ||
      initialSession.status === 'completed'
  )
  const [takeawayDraft, setTakeawayDraft] = useState<string>(
    initialSession.learning_takeaway ?? ''
  )
  const [takeawayState, setTakeawayState] = useState<
    'idle' | 'saving' | 'saved'
  >('idle')
  const [draftingNoteState, setDraftingNoteState] = useState<
    'idle' | 'drafting' | 'done' | 'error'
  >('idle')
  const [draftingNoteError, setDraftingNoteError] = useState<string | null>(null)
  const [draftedMistakeLogged, setDraftedMistakeLogged] = useState<boolean>(false)

  const initialActiveQuestion = useMemo(
    () =>
      initialQuestions.find((q) => q.id === resolvedStartingQuestionId) ??
      initialQuestions[0] ??
      null,
    [initialQuestions, resolvedStartingQuestionId]
  )

  const [activeQuestionContext, setActiveQuestionContext] =
    useState<ActiveQuestionContext>(() => ({
      question: initialActiveQuestion,
      mcqOptions: initialActiveQuestion
        ? parseMcqOptions(initialActiveQuestion.options)
        : [],
      timeSpentSeconds: initialActiveQuestion?.time_spent_seconds ?? 0,
      timeBudgetSeconds:
        initialActiveQuestion?.time_budget_seconds ??
        initialSession.time_budget_minutes * 60,
      isTimerRunning: initialSession.status === 'active',
      previousAttempts: [],
    }))

  const handleSessionTick = useCallback((deltaSeconds: number) => {
    setDurationSeconds((prev) => {
      const next = prev + deltaSeconds
      sessionDurationSecondsRef.current = next
      return next
    })
  }, [])

  const handleSessionLocalPatch = useCallback(
    (patch: Partial<StudySession>) => {
      setSession((prev) => ({ ...prev, ...patch }))
    },
    []
  )

  const handleAttachmentChange = useCallback(
    (questionId: string, preview: QuestionAttachmentPreview | null) => {
      setAttachmentsByQuestionId((prev) => {
        const next = { ...prev }
        if (preview) {
          next[questionId] = preview
        } else {
          delete next[questionId]
        }
        return next
      })
    },
    []
  )

  const commitTitleEdit = async () => {
    setIsEditingTitle(false)
    const cleaned = titleDraft.trim()
    if (!cleaned || cleaned === session.title) {
      setTitleDraft(session.title)
      return
    }

    setSession((prev) => ({ ...prev, title: cleaned }))
    try {
      const supabase = createClient()
      await updateStudySessionRow(supabase, session.id, session.user_id, {
        title: cleaned,
      })
    } catch {
      // Keep optimistic title
    }
  }

  const handleSessionStatusChange = async (nextStatus: StudySessionStatus) => {
    setIsSavingStatus(true)
    const nowIso = new Date().toISOString()
    const endedAt = nextStatus === 'completed' ? nowIso : null

    setSession((prev) => ({
      ...prev,
      status: nextStatus,
      ended_at: endedAt,
      duration_seconds: sessionDurationSecondsRef.current,
    }))

    if (nextStatus === 'completed') {
      setIsTakeawayOpen(true)
    }

    try {
      const supabase = createClient()
      await updateStudySessionRow(supabase, session.id, session.user_id, {
        status: nextStatus,
        ended_at: endedAt,
        duration_seconds: sessionDurationSecondsRef.current,
      })
    } finally {
      setIsSavingStatus(false)
    }
  }

  const handleSaveTakeaway = async () => {
    setTakeawayState('saving')
    const cleaned = takeawayDraft.trim() || null
    setSession((prev) => ({ ...prev, learning_takeaway: cleaned }))

    try {
      const supabase = createClient()
      await updateStudySessionRow(supabase, session.id, session.user_id, {
        learning_takeaway: cleaned,
      })
      setTakeawayState('saved')
    } catch {
      setTakeawayState('idle')
    }
  }

  const handleDraftStructuredNote = async () => {
    setDraftingNoteState('drafting')
    setDraftingNoteError(null)
    setDraftedMistakeLogged(false)

    try {
      const res = await fetch('/api/ai/takeaway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          questionId: activeQuestionContext.question?.id,
          saveToDatabase: true,
        }),
      })

      const data = (await res.json()) as {
        ok?: boolean
        saved?: { noteId?: string | null; mistakeId?: string | null }
        error?: { message?: string }
      }

      if (!res.ok || !data.ok) {
        setDraftingNoteState('error')
        setDraftingNoteError(
          data.error?.message ?? 'Unable to draft structured note.'
        )
        return
      }

      setDraftedMistakeLogged(Boolean(data.saved?.mistakeId))
      setDraftingNoteState('done')
    } catch (err) {
      setDraftingNoteState('error')
      setDraftingNoteError(
        err instanceof Error ? err.message : 'Network error drafting note.'
      )
    }
  }

  const handleSessionModeChange = useCallback(
    async (nextMode: ThinkingMode, nextStyle: ExplanationStyle) => {
      let nextAssisted = true
      setSession((prev) => {
        nextAssisted = prev.is_assisted || nextMode !== 'solo_focus'
        return {
          ...prev,
          thinking_mode: nextMode,
          explanation_style: nextStyle,
          is_assisted: nextAssisted,
        }
      })

      try {
        const supabase = createClient()
        await updateStudySessionRow(supabase, session.id, session.user_id, {
          thinking_mode: nextMode,
          explanation_style: nextStyle,
          is_assisted: nextAssisted,
        })
      } catch {
        // Non-fatal mode sync
      }
    },
    [session.id, session.user_id]
  )

  const handleHintReceived = useCallback(
    async (questionId: string) => {
      if (!questionId) return

      let previousCount = 0
      setQuestions((prev) =>
        prev.map((q) => {
          if (q.id !== questionId) return q
          previousCount = q.used_hints_count ?? 0
          return {
            ...q,
            used_hints_count: previousCount + 1,
            solved_independently: false,
          }
        })
      )

      setSession((prev) => ({ ...prev, is_assisted: true }))

      try {
        const supabase = createClient()
        const { data: freshRow } = await supabase
          .from('study_questions')
          .select('used_hints_count, solved_independently')
          .eq('id', questionId)
          .eq('user_id', session.user_id)
          .maybeSingle()

        const serverCount = freshRow?.used_hints_count ?? 0
        const targetCount = Math.max(previousCount + 1, serverCount)

        if (
          serverCount < targetCount ||
          freshRow?.solved_independently !== false
        ) {
          await updateStudyQuestionRow(supabase, questionId, session.user_id, {
            used_hints_count: targetCount,
            solved_independently: false,
          })
        } else if (serverCount > previousCount + 1) {
          setQuestions((prev) =>
            prev.map((q) =>
              q.id === questionId
                ? {
                    ...q,
                    used_hints_count: serverCount,
                    solved_independently: false,
                  }
                : q
            )
          )
        }

        await updateStudySessionRow(supabase, session.id, session.user_id, {
          is_assisted: true,
        })
      } catch {
        // Non-fatal hint counter sync
      }
    },
    [session.id, session.user_id]
  )

  const activeModeMeta =
    THINKING_MODE_OPTIONS.find((m) => m.value === session.thinking_mode) ??
    THINKING_MODE_OPTIONS[0]

  return (
    <div className="space-y-5">
      {/* Workspace Session Header Bar */}
      <div className="rounded-2xl border border-sand bg-ivory p-4 shadow-warm sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="-ml-2 h-7 gap-1.5 px-2 text-xs"
              >
                <Link href="/study/history">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Study History</span>
                </Link>
              </Button>

              <Badge variant={getStatusBadgeVariant(session.status)}>
                {SESSION_STATUS_LABELS[session.status]}
              </Badge>

              <Badge variant="secondary">{activeModeMeta.label}</Badge>

              {subjectName && <Badge variant="outline">{subjectName}</Badge>}
              {topicName && (
                <Badge
                  variant="outline"
                  className="max-w-[220px] truncate text-mocha"
                >
                  {topicName}
                </Badge>
              )}
              {session.board_or_exam && (
                <span className="font-mono text-[11px] text-mocha">
                  {session.board_or_exam}
                </span>
              )}
            </div>

            {/* Editable Session Title */}
            {isEditingTitle ? (
              <div className="flex max-w-xl items-center gap-2">
                <Input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void commitTitleEdit()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void commitTitleEdit()
                    }
                    if (e.key === 'Escape') {
                      setTitleDraft(session.title)
                      setIsEditingTitle(false)
                    }
                  }}
                  maxLength={140}
                  className="h-9 border-caramel bg-ivory font-serif text-lg font-semibold text-espresso"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void commitTitleEdit()}
                  className="h-9"
                >
                  Save
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(session.title)
                  setIsEditingTitle(true)
                }}
                className="group inline-flex max-w-full items-center gap-2 text-left"
                title="Click to rename study session"
              >
                <h1 className="truncate font-serif text-xl font-semibold text-espresso sm:text-2xl">
                  {session.title}
                </h1>
                <Pencil className="h-3.5 w-3.5 shrink-0 text-mocha/60 opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            )}
          </div>

          {/* Right Header Controls: Session Duration + Takeaway + Pause / Complete */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-sand bg-parchment/55 px-3 py-1.5 font-mono text-xs text-roast">
              <Clock className="h-3.5 w-3.5 text-caramel" />
              <span>{formatTotalDuration(durationSeconds)}</span>
              <span className="text-mocha/70">·</span>
              <span>
                {session.questions_completed}/{Math.max(questions.length, session.questions_attempted)}{' '}
                done
              </span>
            </div>

            <Button
              type="button"
              variant={isTakeawayOpen ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setIsTakeawayOpen((prev) => !prev)}
              className="gap-1.5 text-xs"
            >
              <BookMarked className="h-3.5 w-3.5 text-caramel" />
              <span>Learning Takeaway</span>
            </Button>

            {session.status === 'active' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSavingStatus}
                  onClick={() => void handleSessionStatusChange('paused')}
                  className="gap-1.5 text-xs"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </Button>
                <Button
                  type="button"
                  variant="roast"
                  size="sm"
                  disabled={isSavingStatus}
                  onClick={() => void handleSessionStatusChange('completed')}
                  className="gap-1.5 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Complete Session</span>
                </Button>
              </>
            )}

            {session.status === 'paused' && (
              <>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={isSavingStatus}
                  onClick={() => void handleSessionStatusChange('active')}
                  className="gap-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume Session</span>
                </Button>
                <Button
                  type="button"
                  variant="roast"
                  size="sm"
                  disabled={isSavingStatus}
                  onClick={() => void handleSessionStatusChange('completed')}
                  className="gap-1.5 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Complete</span>
                </Button>
              </>
            )}

            {(session.status === 'completed' ||
              session.status === 'abandoned') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSavingStatus}
                onClick={() => void handleSessionStatusChange('active')}
                className="gap-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reopen Session</span>
              </Button>
            )}
          </div>
        </div>

        {/* Collapsible Learning Takeaway Card */}
        {isTakeawayOpen && (
          <Card className="mt-4 border-sand bg-parchment/45 shadow-none">
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-sm font-semibold text-espresso">
                    Session Learning Takeaway
                  </h2>
                  <p className="text-xs text-mocha">
                    Capture the single key insight, formula trap, or concept
                    shift you want your future self to remember.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {takeawayState === 'saved' && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-sage">
                      <Check className="h-3 w-3" />
                      Saved to session
                    </span>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={draftingNoteState === 'drafting'}
                    onClick={() => void handleDraftStructuredNote()}
                    className="h-8 text-xs"
                  >
                    {draftingNoteState === 'drafting' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Drafting...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                        <span>Draft Structured Note &amp; Mistake</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={takeawayState === 'saving'}
                    onClick={() => void handleSaveTakeaway()}
                    className="h-8 text-xs"
                  >
                    {takeawayState === 'saving' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save Takeaway</span>
                    )}
                  </Button>
                </div>
              </div>

              {draftingNoteState === 'done' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage/30 bg-[#F1F5F0] px-3 py-2 text-xs text-sage">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Check className="h-3.5 w-3.5" />
                    Structured study note saved
                    {draftedMistakeLogged
                      ? ' & mistake pattern logged.'
                      : '.'}
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      href="/learning/notes"
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>View Study Notes</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                    {draftedMistakeLogged && (
                      <Link
                        href="/learning/mistakes"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        <span>View Mistake Tracker</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {draftingNoteState === 'error' && draftingNoteError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {draftingNoteError}
                </div>
              )}

              <Textarea
                rows={2}
                value={takeawayDraft}
                onChange={(e) => {
                  setTakeawayDraft(e.target.value)
                  if (takeawayState === 'saved') setTakeawayState('idle')
                }}
                placeholder="e.g. For rolling without slipping down an incline, static friction does zero net work, and solid cylinder moment of inertia is $\frac{1}{2}MR^2$, not $MR^2$."
                className="border-sand bg-ivory font-serif text-sm text-espresso"
              />

              {takeawayDraft.trim().length > 0 &&
                takeawayDraft.includes('$') && (
                  <div className="rounded-lg border border-sand bg-ivory px-3 py-2 font-serif text-xs text-espresso">
                    <MathErrorBoundary fallbackText={takeawayDraft}>
                      <MathText text={takeawayDraft} />
                    </MathErrorBoundary>
                  </div>
                )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Section 4 Responsive 2-Column Split: 58% Problem Sheet / 42% Voice Co-Pilot */}
      <div
        className={cn(
          'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]'
        )}
      >
        {/* Left 58% — Problem Sheet */}
        <div className="min-w-0">
          <ProblemSheet
            session={session}
            questions={questions}
            activeQuestionId={activeQuestionId}
            attachmentsByQuestionId={attachmentsByQuestionId}
            onSelectQuestion={setActiveQuestionId}
            onQuestionsChange={setQuestions}
            onSessionChange={handleSessionLocalPatch}
            onAttachmentChange={handleAttachmentChange}
            onActiveContextChange={setActiveQuestionContext}
            onSessionTick={handleSessionTick}
            sessionDurationSecondsRef={sessionDurationSecondsRef}
          />
        </div>

        {/* Right 42% — Voice Co-Pilot & Socratic Mentor Stream */}
        <div className="min-w-0 lg:sticky lg:top-20">
          <VoiceCopilotPanel
            session={session}
            subjectName={subjectName}
            topicName={topicName}
            activeQuestionContext={activeQuestionContext}
            initialMessages={initialMessages}
            initialTranscripts={initialTranscripts}
            onSessionModeChange={handleSessionModeChange}
            onHintReceived={handleHintReceived}
          />
        </div>
      </div>
    </div>
  )
}
