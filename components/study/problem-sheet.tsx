'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Pause,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type {
  QuestionStatus,
  QuestionType,
  StudyQuestion,
  StudySession,
  TablesUpdate,
} from '@/types/database'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  computeSessionQuestionCounts,
  createStudyQuestionRow,
  getSignedAttachmentUrl,
  removeQuestionAttachmentFromStorage,
  updateStudyQuestionRow,
  updateStudySessionRow,
  uploadQuestionAttachment,
} from '@/lib/study/session-queries'
import {
  type ActiveQuestionContext,
  type McqOptionItem,
  QUESTION_STATUS_LABELS,
  QUESTION_TYPE_OPTIONS,
  type QuestionAttachmentPreview,
  createDefaultMcqOptions,
  parseMcqOptions,
  serializeMcqOptions,
} from '@/lib/study/types'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export interface ProblemSheetProps {
  session: StudySession
  questions: StudyQuestion[]
  activeQuestionId: string | null
  attachmentsByQuestionId: Record<string, QuestionAttachmentPreview>
  onSelectQuestion: (questionId: string) => void
  onQuestionsChange: (nextQuestions: StudyQuestion[]) => void
  onSessionChange: (patch: Partial<StudySession>) => void
  onAttachmentChange: (
    questionId: string,
    preview: QuestionAttachmentPreview | null
  ) => void
  onActiveContextChange: (context: ActiveQuestionContext) => void
  onSessionTick: (deltaSeconds: number) => void
  sessionDurationSecondsRef: React.MutableRefObject<number>
}

type EditorViewMode = 'write' | 'split' | 'read'
type SaveBadgeState = 'idle' | 'saving' | 'saved' | 'error'

const LATEX_CHIPS = [
  { label: 'a/b', insert: '$\\frac{a}{b}$' },
  { label: 'x²', insert: '$x^2$' },
  { label: '√x', insert: '$\\sqrt{x}$' },
  { label: 'θ', insert: '$\\theta$' },
  { label: 'Δ', insert: '$\\Delta$' },
  { label: 'π', insert: '$\\pi$' },
  { label: '∫', insert: '$\\int_{a}^{b} f(x)\\,dx$' },
]

function formatTimerClock(totalSeconds: number): string {
  const abs = Math.max(0, Math.floor(Math.abs(totalSeconds)))
  const hours = Math.floor(abs / 3600)
  const mins = Math.floor((abs % 3600) / 60)
  const secs = abs % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function getStatusDotClass(status: QuestionStatus): string {
  switch (status) {
    case 'completed':
      return 'bg-sage'
    case 'needs_review':
      return 'bg-amber-600'
    case 'skipped':
      return 'bg-mocha/45'
    case 'in_progress':
    default:
      return 'bg-caramel'
  }
}

export function ProblemSheet({
  session,
  questions,
  activeQuestionId,
  attachmentsByQuestionId,
  onSelectQuestion,
  onQuestionsChange,
  onSessionChange,
  onAttachmentChange,
  onActiveContextChange,
  onSessionTick,
  sessionDurationSecondsRef,
}: ProblemSheetProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const activeIndex = useMemo(() => {
    if (questions.length === 0) return -1
    if (!activeQuestionId) return 0
    const found = questions.findIndex((q) => q.id === activeQuestionId)
    return found >= 0 ? found : 0
  }, [questions, activeQuestionId])

  const activeQuestion =
    activeIndex >= 0 ? (questions[activeIndex] ?? null) : null

  // Draft fields synced when switching activeQuestion.id
  const [questionText, setQuestionText] = useState<string>(
    activeQuestion?.question_text ?? ''
  )
  const [questionType, setQuestionType] = useState<QuestionType>(
    activeQuestion?.question_type ?? 'subjective'
  )
  const [mcqOptions, setMcqOptions] = useState<McqOptionItem[]>(() => {
    const parsed = parseMcqOptions(activeQuestion?.options)
    return parsed.length > 0 ? parsed : createDefaultMcqOptions()
  })
  const [studentAnswer, setStudentAnswer] = useState<string>(
    activeQuestion?.student_answer ?? ''
  )
  const [correctAnswer, setCorrectAnswer] = useState<string>(
    activeQuestion?.correct_answer ?? ''
  )
  const [showAnswerCheck, setShowAnswerCheck] = useState<boolean>(
    Boolean(activeQuestion?.correct_answer)
  )
  const [editorMode, setEditorMode] = useState<EditorViewMode>(() =>
    activeQuestion?.question_text?.trim() ? 'split' : 'write'
  )

  // Timer state for current question
  const [timeSpentSeconds, setTimeSpentSeconds] = useState<number>(
    activeQuestion?.time_spent_seconds ?? 0
  )
  const [timeBudgetSeconds, setTimeBudgetSeconds] = useState<number>(
    activeQuestion?.time_budget_seconds ?? session.time_budget_minutes * 60
  )
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(
    session.status === 'active'
  )

  // Previous attempts map keyed by question ID
  const [attemptsByQuestionId, setAttemptsByQuestionId] = useState<
    Record<string, string[]>
  >({})

  // Save & upload state
  const [saveState, setSaveState] = useState<SaveBadgeState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isAddingQuestion, setIsAddingQuestion] = useState<boolean>(false)
  const [isUploadingFile, setIsUploadingFile] = useState<boolean>(false)
  const [isRefreshingUrl, setIsRefreshingUrl] = useState<boolean>(false)

  // Mutable refs for debounced save and interval timer persistence
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingPatchRef = useRef<{
    questionId: string
    patch: TablesUpdate<'study_questions'>
  } | null>(null)
  const timeSpentRef = useRef<number>(timeSpentSeconds)
  timeSpentRef.current = timeSpentSeconds

  const questionsRef = useRef<StudyQuestion[]>(questions)
  questionsRef.current = questions

  const sessionRef = useRef<StudySession>(session)
  sessionRef.current = session

  const computeSolvedIndependently = useCallback(
    (
      status: QuestionStatus,
      usedHintsCount: number,
      mode = sessionRef.current.thinking_mode
    ): boolean => {
      return (
        status === 'completed' && usedHintsCount === 0 && mode === 'solo_focus'
      )
    },
    []
  )

  const flushPendingSave = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }

    const pending = pendingPatchRef.current
    if (!pending) return
    pendingPatchRef.current = null

    try {
      setSaveState('saving')
      setSaveError(null)
      const supabase = createClient()
      const updated = await updateStudyQuestionRow(
        supabase,
        pending.questionId,
        sessionRef.current.user_id,
        {
          ...pending.patch,
          ...(pending.questionId === activeQuestion?.id
            ? { time_spent_seconds: timeSpentRef.current }
            : {}),
        }
      )

      const nextList = questionsRef.current.map((q) =>
        q.id === pending.questionId
          ? (updated ?? { ...q, ...(pending.patch as Partial<StudyQuestion>) })
          : q
      )
      questionsRef.current = nextList
      onQuestionsChange(nextList)

      const counts = computeSessionQuestionCounts(nextList)
      if (
        counts.questionsAttempted !== sessionRef.current.questions_attempted ||
        counts.questionsCompleted !== sessionRef.current.questions_completed
      ) {
        await updateStudySessionRow(
          supabase,
          sessionRef.current.id,
          sessionRef.current.user_id,
          {
            questions_attempted: counts.questionsAttempted,
            questions_completed: counts.questionsCompleted,
            duration_seconds: sessionDurationSecondsRef.current,
          }
        )
        onSessionChange({
          questions_attempted: counts.questionsAttempted,
          questions_completed: counts.questionsCompleted,
        })
      }

      setSaveState('saved')
    } catch (err) {
      setSaveState('error')
      setSaveError(
        err instanceof Error ? err.message : 'Auto-save failed. Try again.'
      )
    }
  }, [
    activeQuestion?.id,
    onQuestionsChange,
    onSessionChange,
    sessionDurationSecondsRef,
  ])

  const scheduleDebouncedSave = useCallback(
    (questionId: string, patch: TablesUpdate<'study_questions'>) => {
      const existing =
        pendingPatchRef.current?.questionId === questionId
          ? pendingPatchRef.current.patch
          : {}

      pendingPatchRef.current = {
        questionId,
        patch: { ...existing, ...patch },
      }

      // Optimistically reflect in local questions array so pills & counts feel instant
      const optimisticList = questionsRef.current.map((q) =>
        q.id === questionId ? { ...q, ...(patch as Partial<StudyQuestion>) } : q
      )
      questionsRef.current = optimisticList
      onQuestionsChange(optimisticList)

      setSaveState('saving')
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
      debounceTimerRef.current = setTimeout(() => {
        void flushPendingSave()
      }, 800)
    },
    [flushPendingSave, onQuestionsChange]
  )

  // Pause/resume timer automatically when session status transitions
  useEffect(() => {
    if (session.status !== 'active') {
      setIsTimerRunning(false)
    }
  }, [session.status])

  // Sync draft state when activeQuestion?.id changes
  const prevQuestionIdRef = useRef<string | null>(activeQuestion?.id ?? null)
  useEffect(() => {
    const nextId = activeQuestion?.id ?? null
    if (prevQuestionIdRef.current === nextId) {
      return
    }
    prevQuestionIdRef.current = nextId

    if (!activeQuestion) {
      setQuestionText('')
      setStudentAnswer('')
      setCorrectAnswer('')
      setTimeSpentSeconds(0)
      return
    }

    setQuestionText(activeQuestion.question_text ?? '')
    setQuestionType(activeQuestion.question_type ?? 'subjective')
    const parsedOpts = parseMcqOptions(activeQuestion.options)
    setMcqOptions(parsedOpts.length > 0 ? parsedOpts : createDefaultMcqOptions())
    setStudentAnswer(activeQuestion.student_answer ?? '')
    setCorrectAnswer(activeQuestion.correct_answer ?? '')
    setShowAnswerCheck(Boolean(activeQuestion.correct_answer))
    setTimeSpentSeconds(activeQuestion.time_spent_seconds ?? 0)
    setTimeBudgetSeconds(
      activeQuestion.time_budget_seconds ||
        sessionRef.current.time_budget_minutes * 60
    )
    setEditorMode(activeQuestion.question_text?.trim() ? 'split' : 'write')
    setSaveState('idle')
    setSaveError(null)
  }, [activeQuestion])

  // Persist current timer snapshot helper
  const persistTimerSnapshot = useCallback(
    async (qId: string, spent: number) => {
      try {
        const supabase = createClient()
        await Promise.all([
          updateStudyQuestionRow(supabase, qId, sessionRef.current.user_id, {
            time_spent_seconds: spent,
          }),
          updateStudySessionRow(
            supabase,
            sessionRef.current.id,
            sessionRef.current.user_id,
            {
              duration_seconds: sessionDurationSecondsRef.current,
            }
          ),
        ])
      } catch {
        // Silent timer background sync
      }
    },
    [sessionDurationSecondsRef]
  )

  // 1-second timer tick + 15-second Supabase auto-persist
  const activeQuestionIdValue = activeQuestion?.id ?? null
  useEffect(() => {
    if (
      !activeQuestionIdValue ||
      !isTimerRunning ||
      session.status !== 'active'
    ) {
      return
    }

    let ticksSincePersist = 0
    const interval = setInterval(() => {
      setTimeSpentSeconds((prev) => {
        const next = prev + 1
        timeSpentRef.current = next
        return next
      })
      onSessionTick(1)
      ticksSincePersist += 1

      if (ticksSincePersist >= 15) {
        ticksSincePersist = 0
        void persistTimerSnapshot(activeQuestionIdValue, timeSpentRef.current)
      }
    }, 1000)

    return () => {
      clearInterval(interval)
      void persistTimerSnapshot(activeQuestionIdValue, timeSpentRef.current)
    }
  }, [
    activeQuestionIdValue,
    isTimerRunning,
    session.status,
    onSessionTick,
    persistTimerSnapshot,
  ])

  // Flush pending edits on unmount
  useEffect(() => {
    return () => {
      if (pendingPatchRef.current) {
        void flushPendingSave()
      }
    }
  }, [flushPendingSave])

  // Broadcast live ActiveQuestionContext to Right Co-Pilot
  const previousAttempts = useMemo(
    () =>
      activeQuestion ? (attemptsByQuestionId[activeQuestion.id] ?? []) : [],
    [activeQuestion, attemptsByQuestionId]
  )

  useEffect(() => {
    const liveQuestion: StudyQuestion | null = activeQuestion
      ? {
          ...activeQuestion,
          question_text: questionText,
          question_type: questionType,
          options:
            questionType === 'mcq' ? serializeMcqOptions(mcqOptions) : null,
          student_answer: studentAnswer || null,
          correct_answer: correctAnswer || null,
          time_spent_seconds: timeSpentSeconds,
          time_budget_seconds: timeBudgetSeconds,
        }
      : null

    onActiveContextChange({
      question: liveQuestion,
      mcqOptions: questionType === 'mcq' ? mcqOptions : [],
      timeSpentSeconds,
      timeBudgetSeconds,
      isTimerRunning: isTimerRunning && session.status === 'active',
      previousAttempts,
    })
  }, [
    activeQuestion,
    questionText,
    questionType,
    mcqOptions,
    studentAnswer,
    correctAnswer,
    timeSpentSeconds,
    timeBudgetSeconds,
    isTimerRunning,
    session.status,
    previousAttempts,
    onActiveContextChange,
  ])

  const handleSwitchQuestion = async (targetQuestionId: string) => {
    if (targetQuestionId === activeQuestion?.id) return
    if (activeQuestion) {
      // Save current time_spent_seconds locally in list before switching
      const currentSpent = timeSpentRef.current
      const synced = questionsRef.current.map((q) =>
        q.id === activeQuestion.id
          ? { ...q, time_spent_seconds: currentSpent }
          : q
      )
      questionsRef.current = synced
      onQuestionsChange(synced)
      await flushPendingSave()
      void persistTimerSnapshot(activeQuestion.id, currentSpent)
    }
    onSelectQuestion(targetQuestionId)
  }

  const handleAddQuestion = async () => {
    setIsAddingQuestion(true)
    setSaveError(null)
    try {
      await flushPendingSave()
      const supabase = createClient()
      const nextIdx =
        questionsRef.current.length > 0
          ? Math.max(...questionsRef.current.map((q) => q.question_index)) + 1
          : 0

      const created = await createStudyQuestionRow(supabase, {
        sessionId: session.id,
        userId: session.user_id,
        subjectId: session.subject_id,
        topicId: session.topic_id,
        questionIndex: nextIdx,
        timeBudgetSeconds: Math.max(60, session.time_budget_minutes * 60),
      })

      const nextQuestions = [...questionsRef.current, created]
      questionsRef.current = nextQuestions
      onQuestionsChange(nextQuestions)
      onSelectQuestion(created.id)
    } catch (err) {
      setSaveState('error')
      setSaveError(
        err instanceof Error ? err.message : 'Could not add a new question.'
      )
    } finally {
      setIsAddingQuestion(false)
    }
  }

  const handleQuestionTextChange = (value: string) => {
    setQuestionText(value)
    if (!activeQuestion) return
    scheduleDebouncedSave(activeQuestion.id, { question_text: value })
  }

  const handleQuestionTypeChange = (nextType: QuestionType) => {
    setQuestionType(nextType)
    if (!activeQuestion) return
    const nextOpts =
      nextType === 'mcq'
        ? mcqOptions.length > 0
          ? mcqOptions
          : createDefaultMcqOptions()
        : mcqOptions
    if (nextType === 'mcq' && mcqOptions.length === 0) {
      setMcqOptions(nextOpts)
    }
    scheduleDebouncedSave(activeQuestion.id, {
      question_type: nextType,
      options: nextType === 'mcq' ? serializeMcqOptions(nextOpts) : null,
    })
  }

  const handleMcqOptionEdit = (optId: string, text: string) => {
    if (!activeQuestion) return
    const updated = mcqOptions.map((item) =>
      item.id === optId ? { ...item, text } : item
    )
    setMcqOptions(updated)
    scheduleDebouncedSave(activeQuestion.id, {
      options: serializeMcqOptions(updated),
    })
  }

  const handleAddMcqOption = () => {
    if (!activeQuestion || mcqOptions.length >= 6) return
    const label = String.fromCharCode(65 + mcqOptions.length)
    const updated = [
      ...mcqOptions,
      { id: `opt-${label.toLowerCase()}-${Date.now()}`, label, text: '' },
    ]
    setMcqOptions(updated)
    scheduleDebouncedSave(activeQuestion.id, {
      options: serializeMcqOptions(updated),
    })
  }

  const handleRemoveMcqOption = (optId: string) => {
    if (!activeQuestion || mcqOptions.length <= 2) return
    const updated = mcqOptions
      .filter((o) => o.id !== optId)
      .map((o, idx) => ({ ...o, label: String.fromCharCode(65 + idx) }))
    setMcqOptions(updated)
    scheduleDebouncedSave(activeQuestion.id, {
      options: serializeMcqOptions(updated),
    })
  }

  const recordAttemptEntry = (qId: string, entry: string) => {
    const clean = entry.trim()
    if (!clean) return
    setAttemptsByQuestionId((prev) => {
      const existing = prev[qId] ?? []
      if (existing[existing.length - 1] === clean) {
        return prev
      }
      return {
        ...prev,
        [qId]: [...existing.slice(-7), clean],
      }
    })
  }

  const handleSelectMcqAnswer = (label: string) => {
    if (!activeQuestion) return
    const nextAnswer = studentAnswer === label ? '' : label
    if (studentAnswer && studentAnswer !== nextAnswer) {
      const prevOpt = mcqOptions.find((o) => o.label === studentAnswer)
      recordAttemptEntry(
        activeQuestion.id,
        prevOpt?.text
          ? `Option ${studentAnswer}: ${prevOpt.text}`
          : `Option ${studentAnswer}`
      )
    }
    setStudentAnswer(nextAnswer)

    const computedCorrect =
      correctAnswer.trim().length > 0 && nextAnswer.trim().length > 0
        ? nextAnswer.trim().toUpperCase() === correctAnswer.trim().toUpperCase()
        : null

    scheduleDebouncedSave(activeQuestion.id, {
      student_answer: nextAnswer || null,
      is_correct: computedCorrect,
    })
  }

  const handleStudentAnswerTextChange = (value: string) => {
    setStudentAnswer(value)
    if (!activeQuestion) return
    const computedCorrect =
      correctAnswer.trim().length > 0 && value.trim().length > 0
        ? value.trim().toLowerCase() === correctAnswer.trim().toLowerCase()
        : null

    scheduleDebouncedSave(activeQuestion.id, {
      student_answer: value || null,
      is_correct: computedCorrect,
    })
  }

  const handleLogWorkingAttempt = () => {
    if (!activeQuestion || !studentAnswer.trim()) return
    recordAttemptEntry(activeQuestion.id, studentAnswer.trim())
    void flushPendingSave()
  }

  const handleCorrectAnswerChange = (value: string) => {
    setCorrectAnswer(value)
    if (!activeQuestion) return
    const computedCorrect =
      value.trim().length > 0 && studentAnswer.trim().length > 0
        ? studentAnswer.trim().toLowerCase() === value.trim().toLowerCase()
        : null

    scheduleDebouncedSave(activeQuestion.id, {
      correct_answer: value || null,
      is_correct: computedCorrect,
    })
  }

  const handleStatusChange = async (nextStatus: QuestionStatus) => {
    if (!activeQuestion) return
    const nextSolvedIndependently = computeSolvedIndependently(
      nextStatus,
      activeQuestion.used_hints_count
    )

    // Flush immediately so session counts update right away
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    const pendingExtra =
      pendingPatchRef.current?.questionId === activeQuestion.id
        ? pendingPatchRef.current.patch
        : {}
    pendingPatchRef.current = null

    setSaveState('saving')
    setSaveError(null)
    try {
      const supabase = createClient()
      const updated = await updateStudyQuestionRow(
        supabase,
        activeQuestion.id,
        session.user_id,
        {
          ...pendingExtra,
          status: nextStatus,
          solved_independently: nextSolvedIndependently,
          time_spent_seconds: timeSpentRef.current,
        }
      )

      const nextList = questionsRef.current.map((q) =>
        q.id === activeQuestion.id
          ? (updated ?? {
              ...q,
              status: nextStatus,
              solved_independently: nextSolvedIndependently,
              time_spent_seconds: timeSpentRef.current,
            })
          : q
      )
      questionsRef.current = nextList
      onQuestionsChange(nextList)

      const counts = computeSessionQuestionCounts(nextList)
      await updateStudySessionRow(supabase, session.id, session.user_id, {
        questions_attempted: counts.questionsAttempted,
        questions_completed: counts.questionsCompleted,
        duration_seconds: sessionDurationSecondsRef.current,
      })
      onSessionChange({
        questions_attempted: counts.questionsAttempted,
        questions_completed: counts.questionsCompleted,
      })

      setSaveState('saved')
    } catch (err) {
      setSaveState('error')
      setSaveError(
        err instanceof Error ? err.message : 'Unable to update question status.'
      )
    }
  }

  const handleBudgetMinutesChange = (minutes: number) => {
    if (!activeQuestion) return
    const clampedSeconds = Math.max(60, Math.min(180 * 60, minutes * 60))
    setTimeBudgetSeconds(clampedSeconds)
    scheduleDebouncedSave(activeQuestion.id, {
      time_budget_seconds: clampedSeconds,
    })
  }

  const handleAttachmentUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !activeQuestion) return

    setIsUploadingFile(true)
    setSaveError(null)
    try {
      const supabase = createClient()
      const previousAttachment = attachmentsByQuestionId[activeQuestion.id]

      const uploaded = await uploadQuestionAttachment(supabase, {
        userId: session.user_id,
        file,
        subjectId: session.subject_id,
        topicId: session.topic_id,
        titleHint: `${session.title} — Q${activeIndex + 1}`,
      })

      const updated = await updateStudyQuestionRow(
        supabase,
        activeQuestion.id,
        session.user_id,
        {
          source_image_path: uploaded.storagePath,
          source_document_id: uploaded.document?.id ?? null,
        }
      )

      if (previousAttachment?.storagePath) {
        try {
          await removeQuestionAttachmentFromStorage(supabase, {
            userId: session.user_id,
            storagePath: previousAttachment.storagePath,
            documentId: previousAttachment.document?.id ?? null,
          })
        } catch {
          // Non-fatal cleanup of replaced object
        }
      }

      onAttachmentChange(activeQuestion.id, {
        storagePath: uploaded.storagePath,
        signedUrl: uploaded.signedUrl,
        document: uploaded.document,
      })

      const nextList = questionsRef.current.map((q) =>
        q.id === activeQuestion.id
          ? (updated ?? {
              ...q,
              source_image_path: uploaded.storagePath,
              source_document_id: uploaded.document?.id ?? null,
            })
          : q
      )
      questionsRef.current = nextList
      onQuestionsChange(nextList)

      const counts = computeSessionQuestionCounts(nextList)
      await updateStudySessionRow(supabase, session.id, session.user_id, {
        questions_attempted: counts.questionsAttempted,
        questions_completed: counts.questionsCompleted,
      })
      onSessionChange({
        questions_attempted: counts.questionsAttempted,
        questions_completed: counts.questionsCompleted,
      })

      setSaveState('saved')
    } catch (err) {
      setSaveState('error')
      setSaveError(
        err instanceof Error ? err.message : 'Failed to upload attachment.'
      )
    } finally {
      setIsUploadingFile(false)
    }
  }

  const handleRemoveAttachment = async () => {
    if (!activeQuestion) return
    const currentAttachment = attachmentsByQuestionId[activeQuestion.id]
    setIsUploadingFile(true)
    setSaveError(null)
    try {
      const supabase = createClient()
      const updated = await updateStudyQuestionRow(
        supabase,
        activeQuestion.id,
        session.user_id,
        {
          source_image_path: null,
          source_document_id: null,
        }
      )

      await removeQuestionAttachmentFromStorage(supabase, {
        userId: session.user_id,
        storagePath:
          currentAttachment?.storagePath ?? activeQuestion.source_image_path,
        documentId:
          currentAttachment?.document?.id ?? activeQuestion.source_document_id,
      })

      onAttachmentChange(activeQuestion.id, null)
      const nextList = questionsRef.current.map((q) =>
        q.id === activeQuestion.id
          ? (updated ?? {
              ...q,
              source_image_path: null,
              source_document_id: null,
            })
          : q
      )
      questionsRef.current = nextList
      onQuestionsChange(nextList)
      setSaveState('saved')
    } catch (err) {
      setSaveState('error')
      setSaveError(
        err instanceof Error ? err.message : 'Failed to remove attachment.'
      )
    } finally {
      setIsUploadingFile(false)
    }
  }

  const handleRefreshSignedUrl = async () => {
    if (!activeQuestion) return
    const current = attachmentsByQuestionId[activeQuestion.id]
    const path = current?.storagePath ?? activeQuestion.source_image_path
    if (!path) return

    setIsRefreshingUrl(true)
    try {
      const supabase = createClient()
      const freshUrl = await getSignedAttachmentUrl(supabase, path)
      onAttachmentChange(activeQuestion.id, {
        storagePath: path,
        signedUrl: freshUrl,
        document: current?.document ?? null,
      })
    } finally {
      setIsRefreshingUrl(false)
    }
  }

  // Empty question list guard
  if (!activeQuestion) {
    return (
      <Card className="border-sand bg-ivory shadow-warm">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <p className="font-serif text-lg font-semibold text-espresso">
            Your Problem Sheet is Ready
          </p>
          <p className="mt-1.5 max-w-md text-sm text-mocha">
            Add your first problem to start the per-question timer, typeset
            equations with KaTeX, and pair with your Voice Co-Pilot.
          </p>
          <Button
            type="button"
            onClick={handleAddQuestion}
            disabled={isAddingQuestion}
            className="mt-5"
          >
            {isAddingQuestion ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Add Question 1</span>
          </Button>
        </CardContent>
      </Card>
    )
  }

  const attachment = attachmentsByQuestionId[activeQuestion.id] ?? null
  const hasAttachment = Boolean(
    attachment?.storagePath || activeQuestion.source_image_path
  )
  const isPdfAttachment =
    attachment?.document?.file_type === 'pdf' ||
    attachment?.document?.mime_type === 'application/pdf' ||
    Boolean(
      (attachment?.storagePath ?? activeQuestion.source_image_path ?? '')
        .toLowerCase()
        .endsWith('.pdf')
    )

  const remainingSeconds = timeBudgetSeconds - timeSpentSeconds
  const isOverBudget = remainingSeconds <= 0
  const progressRatio =
    timeBudgetSeconds > 0
      ? Math.min(1, timeSpentSeconds / timeBudgetSeconds)
      : 0
  const ringCircumference = 2 * Math.PI * 15
  const ringDashOffset = ringCircumference * (1 - progressRatio)

  const activeTypeMeta =
    QUESTION_TYPE_OPTIONS.find((t) => t.value === questionType) ??
    QUESTION_TYPE_OPTIONS[2]

  return (
    <Card className="border-sand bg-ivory shadow-warm">
      {/* 1. Question Navigation Bar + Save Status */}
      <CardHeader className="space-y-3.5 border-b border-sand/85 bg-parchment/35 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeIndex <= 0}
              onClick={() => {
                const prev = questions[activeIndex - 1]
                if (prev) void handleSwitchQuestion(prev.id)
              }}
              className="h-8 w-8 p-0"
              aria-label="Previous question"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <div className="flex flex-wrap items-center gap-1.5">
              {questions.map((q, idx) => {
                const selected = q.id === activeQuestion.id
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => void handleSwitchQuestion(q.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-medium transition-all',
                      selected
                        ? 'border-caramel bg-caramel text-ivory shadow-warm'
                        : 'border-sand bg-ivory text-roast hover:border-caramel/45 hover:bg-parchment'
                    )}
                  >
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        selected
                          ? 'bg-ivory'
                          : getStatusDotClass(q.status)
                      )}
                    />
                    <span>Q{idx + 1}</span>
                  </button>
                )
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeIndex >= questions.length - 1}
              onClick={() => {
                const next = questions[activeIndex + 1]
                if (next) void handleSwitchQuestion(next.id)
              }}
              className="h-8 w-8 p-0"
              aria-label="Next question"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isAddingQuestion}
              onClick={handleAddQuestion}
              className="h-8 gap-1 px-2.5 text-xs"
            >
              {isAddingQuestion ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Add Question</span>
            </Button>
          </div>

          {/* Live Save Indicator */}
          <div className="flex items-center gap-2">
            {saveState === 'saving' && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sand bg-ivory px-2.5 py-0.5 font-mono text-[11px] text-mocha">
                <Loader2 className="h-3 w-3 animate-spin text-caramel" />
                Saving...
              </span>
            )}
            {saveState === 'saved' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sage/25 bg-sage-surface px-2.5 py-0.5 font-mono text-[11px] text-sage">
                <Check className="h-3 w-3" />
                Saved
              </span>
            )}
            {saveState === 'error' && (
              <button
                type="button"
                onClick={() => void flushPendingSave()}
                className="inline-flex items-center gap-1 rounded-full border border-destructive/35 bg-destructive/10 px-2.5 py-0.5 font-mono text-[11px] text-destructive hover:bg-destructive/15"
              >
                <AlertCircle className="h-3 w-3" />
                Retry save
              </button>
            )}
          </div>
        </div>

        {/* 2. Per-Question Time-Budget Countdown Bar */}
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
            isOverBudget
              ? 'border-caramel/45 bg-caramel/10'
              : 'border-sand bg-ivory'
          )}
        >
          <div className="flex items-center gap-3">
            {/* Progress Ring */}
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
              <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke="#E6DDD0"
                  strokeWidth="3"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke={isOverBudget ? '#B56532' : '#4A6B50'}
                  strokeWidth="3"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  strokeLinecap="round"
                />
              </svg>
              <Clock className="absolute h-3.5 w-3.5 text-roast" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'font-mono text-sm font-semibold tracking-tight',
                    isOverBudget ? 'text-caramel' : 'text-espresso'
                  )}
                >
                  {isOverBudget
                    ? `+${formatTimerClock(Math.abs(remainingSeconds))} overtime`
                    : `${formatTimerClock(remainingSeconds)} remaining`}
                </span>
                <span className="font-mono text-xs text-mocha">
                  ({formatTimerClock(timeSpentSeconds)} /{' '}
                  {formatTimerClock(timeBudgetSeconds)})
                </span>
              </div>
              <p className="text-[11px] text-mocha">
                {isOverBudget
                  ? 'Time budget reached — continue working freely or ask your Co-Pilot for a gentle nudge.'
                  : 'Independent focus window — normal calculation pauses will not be interrupted.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Question time budget"
              value={Math.round(timeBudgetSeconds / 60)}
              onChange={(e) =>
                handleBudgetMinutesChange(Number.parseInt(e.target.value, 10))
              }
              className="h-8 rounded-lg border border-sand bg-ivory px-2 font-mono text-xs text-roast focus:border-caramel focus:outline-none"
            >
              {[5, 10, 15, 20, 30, 45].map((m) => (
                <option key={m} value={m}>
                  {m}m budget
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant={isTimerRunning ? 'secondary' : 'default'}
              size="sm"
              disabled={session.status !== 'active'}
              onClick={() => setIsTimerRunning((prev) => !prev)}
              className="h-8 gap-1.5 font-mono text-xs"
            >
              {isTimerRunning ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {saveError && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span>{saveError}</span>
            <button
              type="button"
              onClick={() => setSaveError(null)}
              aria-label="Dismiss save error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-6 p-4 sm:p-6">
        {/* 3. Question Type + View Toggle Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUESTION_TYPE_OPTIONS.map((item) => {
              const active = questionType === item.value
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => handleQuestionTypeChange(item.value)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-xs font-medium transition-all',
                    active
                      ? 'border-roast bg-roast text-ivory'
                      : 'border-sand bg-ivory text-mocha hover:border-caramel/40 hover:text-espresso'
                  )}
                >
                  {item.label.split(' ')[0]}
                </button>
              )
            })}
          </div>

          <div className="inline-flex rounded-lg border border-sand bg-parchment/55 p-0.5">
            {(
              [
                { id: 'write', label: 'Edit', icon: PenLine },
                { id: 'split', label: 'Split', icon: SplitSquareHorizontal },
                { id: 'read', label: 'Read', icon: Eye },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = editorMode === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditorMode(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'bg-ivory text-espresso shadow-warm'
                      : 'text-mocha hover:text-espresso'
                  )}
                >
                  <Icon className="h-3 w-3" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Question Statement Editor & Rendered KaTeX Sheet */}
        <div className="space-y-3">
          {editorMode !== 'read' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label
                  htmlFor="problem-sheet-statement"
                  className="text-xs font-semibold uppercase tracking-wider text-mocha"
                >
                  Question {activeIndex + 1} Statement
                </Label>
                <div className="flex flex-wrap items-center gap-1">
                  {LATEX_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        const appended =
                          questionText.length > 0 && !questionText.endsWith(' ')
                            ? `${questionText} ${chip.insert}`
                            : `${questionText}${chip.insert}`
                        handleQuestionTextChange(appended)
                      }}
                      className="rounded border border-sand bg-parchment/75 px-1.5 py-0.5 font-mono text-[11px] text-roast hover:border-caramel hover:bg-parchment"
                      title={`Insert ${chip.insert}`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                id="problem-sheet-statement"
                rows={editorMode === 'write' ? 6 : 4}
                value={questionText}
                onChange={(e) => handleQuestionTextChange(e.target.value)}
                placeholder={activeTypeMeta.placeholder}
                className="border-sand bg-ivory font-serif text-sm leading-relaxed text-espresso placeholder:font-sans placeholder:text-xs placeholder:text-mocha/55"
              />
            </div>
          )}

          {(editorMode === 'read' ||
            (editorMode === 'split' && questionText.trim().length > 0)) && (
            <div className="rounded-xl border border-sand bg-[#FFFDF9] p-4 shadow-warm sm:p-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-caramel">
                  Typeset Problem View
                </span>
                {activeQuestion.used_hints_count > 0 && (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {activeQuestion.used_hints_count}{' '}
                    {activeQuestion.used_hints_count === 1 ? 'hint' : 'hints'}{' '}
                    used
                  </Badge>
                )}
              </div>
              {questionText.trim().length > 0 ? (
                <div className="font-serif text-base leading-relaxed text-espresso sm:text-[17px]">
                  <MathErrorBoundary fallbackText={questionText}>
                    <MathText text={questionText} />
                  </MathErrorBoundary>
                </div>
              ) : (
                <p className="text-sm italic text-mocha">
                  No question text entered yet — switch to Edit mode or attach a
                  question image/PDF below.
                </p>
              )}
            </div>
          )}
        </div>

        {/* 4. Image / PDF Question Attachment */}
        <div className="space-y-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={handleAttachmentUpload}
            className="hidden"
          />

          {!hasAttachment ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-sand bg-parchment/25 px-3.5 py-2.5">
              <span className="text-xs text-mocha">
                Have a diagram, circuit figure, or printed PDF problem?
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUploadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="h-8 gap-1.5 text-xs"
              >
                {isUploadingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-caramel" />
                )}
                <span>Attach Image / PDF</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-sand bg-parchment/35 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {isPdfAttachment ? (
                    <FileText className="h-4 w-4 shrink-0 text-caramel" />
                  ) : (
                    <ImageIcon className="h-4 w-4 shrink-0 text-caramel" />
                  )}
                  <span className="truncate text-xs font-medium text-espresso">
                    {attachment?.document?.file_name ?? 'Attached Question File'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isRefreshingUrl}
                    onClick={handleRefreshSignedUrl}
                    className="h-7 px-2 text-xs"
                    title="Refresh private storage signed URL"
                  >
                    <RefreshCw
                      className={cn(
                        'h-3.5 w-3.5',
                        isRefreshingUrl && 'animate-spin'
                      )}
                    />
                  </Button>
                  {attachment?.signedUrl && (
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                    >
                      <a
                        href={attachment.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open</span>
                      </a>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 px-2.5 text-xs"
                  >
                    Replace
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isUploadingFile}
                    onClick={handleRemoveAttachment}
                    className="h-7 px-2 text-xs text-mocha hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {attachment?.signedUrl ? (
                isPdfAttachment ? (
                  <iframe
                    src={attachment.signedUrl}
                    title="Attached question PDF"
                    className="h-80 w-full rounded-lg border border-sand bg-ivory"
                  />
                ) : (
                  <div className="overflow-hidden rounded-lg border border-sand bg-ivory p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={attachment.signedUrl}
                      alt="Question figure"
                      className="max-h-80 w-full object-contain"
                    />
                  </div>
                )
              ) : (
                <div className="flex items-center justify-between rounded-lg border border-sand bg-ivory px-3 py-2 text-xs text-mocha">
                  <span>Signed preview link expired or loading.</span>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={handleRefreshSignedUrl}
                    className="h-auto p-0 text-xs"
                  >
                    Generate fresh preview link
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. MCQ Option Selector OR Structured Working & Student Answer Box */}
        {questionType === 'mcq' ? (
          <div className="space-y-3 rounded-xl border border-sand bg-parchment/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-mocha">
                Answer Choices — Click Letter to Select Your Choice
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

            <div className="space-y-2.5">
              {mcqOptions.map((opt) => {
                const isSelected = studentAnswer === opt.label
                const hasKey = correctAnswer.trim().length > 0
                const isKeyMatch =
                  hasKey &&
                  correctAnswer.trim().toUpperCase() === opt.label.toUpperCase()

                return (
                  <div
                    key={opt.id}
                    className={cn(
                      'rounded-xl border p-2.5 transition-all',
                      isSelected
                        ? hasKey
                          ? isKeyMatch
                            ? 'border-sage bg-sage-surface'
                            : 'border-caramel bg-caramel/10'
                          : 'border-caramel bg-caramel/10 shadow-warm'
                        : 'border-sand bg-ivory'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleSelectMcqAnswer(opt.label)}
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors',
                          isSelected
                            ? 'border-caramel bg-caramel text-ivory'
                            : 'border-sand bg-parchment text-roast hover:border-caramel'
                        )}
                        title={`Select Option ${opt.label}`}
                      >
                        {opt.label}
                      </button>

                      {editorMode === 'read' ? (
                        <button
                          type="button"
                          onClick={() => handleSelectMcqAnswer(opt.label)}
                          className="flex-1 text-left font-serif text-sm text-espresso"
                        >
                          {opt.text.trim() ? (
                            <MathErrorBoundary fallbackText={opt.text}>
                              <MathText text={opt.text} />
                            </MathErrorBoundary>
                          ) : (
                            <span className="italic text-mocha/65">
                              Option {opt.label}
                            </span>
                          )}
                        </button>
                      ) : (
                        <Input
                          value={opt.text}
                          onChange={(e) =>
                            handleMcqOptionEdit(opt.id, e.target.value)
                          }
                          placeholder={`Enter Option ${opt.label} text or $LaTeX$`}
                          className="h-8 flex-1 border-sand bg-ivory text-xs"
                        />
                      )}

                      {editorMode !== 'read' && mcqOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMcqOption(opt.id)}
                          className="rounded p-1 text-mocha hover:text-destructive"
                          aria-label={`Delete option ${opt.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {editorMode !== 'read' && opt.text.trim().length > 0 && (
                      <div className="mt-1.5 pl-10 font-serif text-xs text-espresso">
                        <MathErrorBoundary fallbackText={opt.text}>
                          <MathText text={opt.text} />
                        </MathErrorBoundary>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Optional Self-Check Answer Key */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand/75 pt-2.5">
              <button
                type="button"
                onClick={() => setShowAnswerCheck((prev) => !prev)}
                className="text-xs font-medium text-mocha hover:text-espresso"
              >
                {showAnswerCheck
                  ? 'Hide answer-key self check'
                  : 'Have the official answer key? Check when ready'}
              </button>

              {showAnswerCheck && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-mocha">Correct option:</span>
                  <div className="flex gap-1">
                    {mcqOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          handleCorrectAnswerChange(
                            correctAnswer === opt.label ? '' : opt.label
                          )
                        }
                        className={cn(
                          'h-6 w-6 rounded border font-mono text-xs font-semibold',
                          correctAnswer === opt.label
                            ? 'border-sage bg-sage text-ivory'
                            : 'border-sand bg-ivory text-roast hover:border-sage'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-sand bg-parchment/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor="student-working-box"
                className="text-xs font-semibold uppercase tracking-wider text-mocha"
              >
                Your Working & Final Answer
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!studentAnswer.trim()}
                onClick={handleLogWorkingAttempt}
                className="h-7 gap-1.5 px-2.5 text-xs"
              >
                <History className="h-3 w-3 text-caramel" />
                <span>Snapshot Attempt</span>
              </Button>
            </div>

            <Textarea
              id="student-working-box"
              rows={4}
              value={studentAnswer}
              onChange={(e) => handleStudentAnswerTextChange(e.target.value)}
              placeholder={
                questionType === 'numerical'
                  ? 'Show your formula setup and final numerical value with units (e.g. $W = 8.03 \\text{ kJ}$)...'
                  : 'Write your steps, equations, or key argument here (supports $LaTeX$)...'
              }
              className="border-sand bg-ivory font-serif text-sm leading-relaxed text-espresso placeholder:font-sans placeholder:text-xs placeholder:text-mocha/55"
            />

            {studentAnswer.trim().length > 0 && (
              <div className="rounded-lg border border-sand bg-ivory p-3 font-serif text-sm text-espresso">
                <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-mocha">
                  Typeset Working Preview
                </div>
                <MathErrorBoundary fallbackText={studentAnswer}>
                  <MathText text={studentAnswer} />
                </MathErrorBoundary>
              </div>
            )}

            {questionType === 'numerical' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand/75 pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowAnswerCheck((prev) => !prev)}
                  className="text-xs font-medium text-mocha hover:text-espresso"
                >
                  {showAnswerCheck
                    ? 'Hide reference answer key'
                    : 'Optional: Enter reference answer key for self-check'}
                </button>
                {showAnswerCheck && (
                  <Input
                    value={correctAnswer}
                    onChange={(e) => handleCorrectAnswerChange(e.target.value)}
                    placeholder="Official answer key"
                    className="h-8 w-44 border-sand bg-ivory font-mono text-xs"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Previous Attempt History Pills (shared with Co-Pilot) */}
        {previousAttempts.length > 0 && (
          <div className="rounded-xl border border-sand/80 bg-parchment/35 px-3.5 py-2.5">
            <p className="mb-1.5 font-mono text-[11px] uppercase tracking-wider text-mocha">
              Logged Attempts ({previousAttempts.length}) — Shared with Co-Pilot
            </p>
            <div className="flex flex-wrap gap-1.5">
              {previousAttempts.map((attempt, idx) => (
                <span
                  key={`${idx}-${attempt.slice(0, 18)}`}
                  className="max-w-full truncate rounded-md border border-sand bg-ivory px-2 py-0.5 font-serif text-xs text-roast"
                >
                  #{idx + 1}: <MathText text={attempt} />
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 6. Question Status Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sand pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                'in_progress',
                'completed',
                'needs_review',
                'skipped',
              ] as QuestionStatus[]
            ).map((st) => {
              const active = activeQuestion.status === st
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => void handleStatusChange(st)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all',
                    active
                      ? st === 'completed'
                        ? 'border-sage bg-sage text-ivory'
                        : 'border-roast bg-roast text-ivory'
                      : 'border-sand bg-ivory text-mocha hover:border-caramel/45 hover:text-espresso'
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      active ? 'bg-ivory' : getStatusDotClass(st)
                    )}
                  />
                  <span>{QUESTION_STATUS_LABELS[st]}</span>
                </button>
              )
            })}
          </div>

          <Button
            type="button"
            variant={
              activeQuestion.status === 'completed' ? 'outline' : 'success'
            }
            size="sm"
            onClick={() =>
              void handleStatusChange(
                activeQuestion.status === 'completed'
                  ? 'in_progress'
                  : 'completed'
              )
            }
            className="gap-1.5"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {activeQuestion.status === 'completed'
                ? 'Completed — Reopen'
                : 'Mark Question Completed'}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
