'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  HelpCircle,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  submitFlashcardReview,
  type FlashcardWithMeta,
} from '@/lib/learning/flashcards-queries'
import { getRatingPreviewIntervals } from '@/lib/srs/sm2'
import type { FlashcardRating, FlashcardResponseMode } from '@/types/database'
import { MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

interface AiEvaluationPayload {
  isCorrect: boolean
  scorePercent: number
  suggestedRating: FlashcardRating
  feedback: string
  missingConcepts: string[]
  detailedExplanation: string
}

interface ReviewedSummaryItem {
  cardId: string
  front: string
  rating: FlashcardRating
  newIntervalDays: number
  scorePercent?: number
}

interface AudioDrillPlayerProps {
  userId: string | null
  initialCards: FlashcardWithMeta[]
  totalDeckCount: number
  initialVoiceAutoPlay?: boolean
  initialVoiceSpeed?: number
  practiceAllMode?: boolean
}

interface BrowserSpeechRecognitionInstance {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

interface SpeechRecognitionResultEvent {
  resultIndex: number
  results: ArrayLike<{
    isFinal: boolean
    0: { transcript: string }
  }>
}

function getSpeechRecognitionConstructor():
  | (new () => BrowserSpeechRecognitionInstance)
  | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognitionInstance
    webkitSpeechRecognition?: new () => BrowserSpeechRecognitionInstance
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function stripLatexForSpeech(text: string): string {
  return text
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$]*?)\$/g, ' $1 ')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1 over $2')
    .replace(/\\sqrt\{([^}]*)\}/g, 'square root of $1')
    .replace(/\\cdot|\\times/g, ' times ')
    .replace(/\\pi/g, 'pi')
    .replace(/\\theta/g, 'theta')
    .replace(/\\alpha/g, 'alpha')
    .replace(/\\beta/g, 'beta')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const RATING_OPTIONS: Array<{
  rating: FlashcardRating
  label: string
  description: string
  buttonClass: string
}> = [
  {
    rating: 'review_again',
    label: 'Review Again',
    description: 'Missed it',
    buttonClass:
      'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20',
  },
  {
    rating: 'hard',
    label: 'Hard',
    description: 'Struggled',
    buttonClass:
      'border-[#B56532]/40 bg-[#F3ECE1] text-[#3D281A] hover:bg-[#EAE0D1]',
  },
  {
    rating: 'good',
    label: 'Good',
    description: 'Recalled well',
    buttonClass:
      'border-[#B56532] bg-[#B56532] text-[#FFFDF9] hover:bg-[#9E5629]',
  },
  {
    rating: 'mastered',
    label: 'Mastered',
    description: 'Instant recall',
    buttonClass:
      'border-[#4A6B50] bg-[#4A6B50] text-[#FFFDF9] hover:bg-[#3E5B43]',
  },
]

export function AudioDrillPlayer({
  userId,
  initialCards,
  totalDeckCount,
  initialVoiceAutoPlay = false,
  initialVoiceSpeed = 1.0,
  practiceAllMode = false,
}: AudioDrillPlayerProps) {
  const [queue] = React.useState<FlashcardWithMeta[]>(initialCards)
  const [currentIndex, setCurrentIndex] = React.useState(0)
  const [reviewedItems, setReviewedItems] = React.useState<ReviewedSummaryItem[]>([])

  // Card reveal & hint state
  const [showHint, setShowHint] = React.useState(false)
  const [isRevealed, setIsRevealed] = React.useState(false)

  // Answer & AI evaluation state
  const [studentAnswer, setStudentAnswer] = React.useState('')
  const [responseMode, setResponseMode] =
    React.useState<FlashcardResponseMode>('text')
  const [isEvaluating, setIsEvaluating] = React.useState(false)
  const [evaluation, setEvaluation] = React.useState<AiEvaluationPayload | null>(
    null
  )
  const [evalNotice, setEvalNotice] = React.useState<string | null>(null)
  const [isSavingRating, setIsSavingRating] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  // TTS Audio controls
  const [ttsSupported, setTtsSupported] = React.useState(false)
  const [ttsState, setTtsState] = React.useState<'idle' | 'speaking' | 'paused'>(
    'idle'
  )
  const [speechRate, setSpeechRate] = React.useState<number>(
    [0.75, 1, 1.25, 1.5].includes(initialVoiceSpeed) ? initialVoiceSpeed : 1
  )

  // SpeechRecognition (Voice Answer)
  const [speechRecSupported, setSpeechRecSupported] = React.useState(false)
  const [isListening, setIsListening] = React.useState(false)
  const recognitionRef = React.useRef<BrowserSpeechRecognitionInstance | null>(
    null
  )

  // Thinking Countdown Timer
  const [timerPresetSeconds, setTimerPresetSeconds] = React.useState<number>(30)
  const [secondsRemaining, setSecondsRemaining] = React.useState<number>(30)
  const [timerRunning, setTimerRunning] = React.useState<boolean>(true)
  const cardStartedAtRef = React.useRef<number>(Date.now())

  const currentCard = queue[currentIndex] ?? null
  const isSessionComplete = queue.length > 0 && currentIndex >= queue.length

  // Detect browser TTS & SpeechRecognition support on mount
  React.useEffect(() => {
    setTtsSupported(
      typeof window !== 'undefined' && 'speechSynthesis' in window
    )
    setSpeechRecSupported(getSpeechRecognitionConstructor() !== null)

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop()
        } catch {
          // ignore
        }
      }
    }
  }, [])

  // Countdown tick
  React.useEffect(() => {
    if (!currentCard || isRevealed || !timerRunning) return
    const id = window.setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [currentCard, isRevealed, timerRunning])

  const speakText = React.useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return
      }
      window.speechSynthesis.cancel()
      const clean = stripLatexForSpeech(text)
      if (!clean) return

      const utterance = new SpeechSynthesisUtterance(clean)
      utterance.rate = speechRate
      utterance.onstart = () => setTtsState('speaking')
      utterance.onend = () => setTtsState('idle')
      utterance.onerror = () => setTtsState('idle')
      window.speechSynthesis.speak(utterance)
    },
    [speechRate]
  )

  // Reset per-card state when moving to a new card
  React.useEffect(() => {
    if (!currentCard) return
    setShowHint(false)
    setIsRevealed(false)
    setStudentAnswer('')
    setResponseMode('text')
    setEvaluation(null)
    setEvalNotice(null)
    setErrorMessage(null)
    setSecondsRemaining(timerPresetSeconds)
    setTimerRunning(true)
    cardStartedAtRef.current = Date.now()

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setTtsState('idle')
    }
    if (initialVoiceAutoPlay) {
      speakText(currentCard.front)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, currentCard?.id])

  function handleTtsPlayOrResume() {
    if (!currentCard || !ttsSupported) return
    if (ttsState === 'paused') {
      window.speechSynthesis.resume()
      setTtsState('speaking')
      return
    }
    speakText(currentCard.front)
  }

  function handleTtsPause() {
    if (!ttsSupported) return
    if (ttsState === 'speaking') {
      window.speechSynthesis.pause()
      setTtsState('paused')
    }
  }

  function handleTtsRepeat() {
    if (!currentCard || !ttsSupported) return
    speakText(currentCard.front)
  }

  function toggleVoiceRecording() {
    if (!speechRecSupported) return

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // ignore
      }
      setIsListening(false)
      return
    }

    const RecognitionCtor = getSpeechRecognitionConstructor()
    if (!RecognitionCtor) return

    const recognition = new RecognitionCtor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    const baseAnswer = studentAnswer.trim()

    recognition.onresult = (event) => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0]?.transcript ?? ''
      }
      const combined = [baseAnswer, transcript.trim()].filter(Boolean).join(' ')
      setStudentAnswer(combined)
      setResponseMode('voice')
    }

    recognition.onerror = () => {
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    setIsListening(true)
    recognition.start()
  }

  async function handleEvaluateAnswer(e: React.FormEvent) {
    e.preventDefault()
    if (!currentCard) return

    const trimmed = studentAnswer.trim()
    if (!trimmed) {
      setIsRevealed(true)
      setResponseMode('self_rated')
      setTimerRunning(false)
      return
    }

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // ignore
      }
      setIsListening(false)
    }

    setIsEvaluating(true)
    setErrorMessage(null)
    setEvalNotice(null)
    setTimerRunning(false)

    const elapsed = Math.max(
      1,
      Math.round((Date.now() - cardStartedAtRef.current) / 1000)
    )

    try {
      const res = await fetch('/api/ai/evaluate-flashcard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          flashcardId: currentCard.id,
          front: currentCard.front,
          back: currentCard.back,
          studentAnswer: trimmed,
          responseMode,
          timeTakenSeconds: elapsed,
        }),
      })

      const data = await res.json()

      if (res.status === 503 && data?.error?.code === 'AI_UNCONFIGURED') {
        setEvalNotice(
          'AI evaluation is not configured (GEMINI_API_KEY missing). Compare your answer below and self-rate!'
        )
        setIsRevealed(true)
        return
      }

      if (!res.ok || !data.ok) {
        throw new Error(
          data?.error?.message || 'Unable to evaluate answer right now.'
        )
      }

      setEvaluation(data.evaluation as AiEvaluationPayload)
      setIsRevealed(true)
    } catch (err) {
      setEvalNotice(
        err instanceof Error
          ? `${err.message} Card revealed for self-rating.`
          : 'Card revealed for self-rating.'
      )
      setIsRevealed(true)
    } finally {
      setIsEvaluating(false)
    }
  }

  function handleRevealSelfRate() {
    setTimerRunning(false)
    setResponseMode(studentAnswer.trim() ? responseMode : 'self_rated')
    setIsRevealed(true)
  }

  async function handleRateCard(rating: FlashcardRating) {
    if (!currentCard || !userId || isSavingRating) return
    setIsSavingRating(true)
    setErrorMessage(null)

    const elapsed = Math.max(
      1,
      Math.round((Date.now() - cardStartedAtRef.current) / 1000)
    )

    try {
      const supabase = createClient()
      const result = await submitFlashcardReview(supabase, {
        card: currentCard,
        userId,
        rating,
        responseMode: studentAnswer.trim() ? responseMode : 'self_rated',
        studentAnswer: studentAnswer.trim() || null,
        aiEvaluation: evaluation ? evaluation.feedback : null,
        timeTakenSeconds: elapsed,
      })

      setReviewedItems((prev) => [
        ...prev,
        {
          cardId: currentCard.id,
          front: currentCard.front,
          rating,
          newIntervalDays: result.sm2.intervalDays,
          scorePercent: evaluation?.scorePercent,
        },
      ])

      setCurrentIndex((prev) => prev + 1)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save review.'
      )
    } finally {
      setIsSavingRating(false)
    }
  }

  // Empty queue state (0 due cards)
  if (queue.length === 0) {
    return (
      <Card className="border-dashed border-[#E6DDD0] bg-[#FFFDF9]">
        <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F1F5F0] text-[#4A6B50]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="font-serif text-xl font-semibold text-[#2A1C13]">
            {totalDeckCount === 0
              ? 'No flashcards in your deck yet'
              : '0 due cards — you’re all caught up!'}
          </h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-[#6B5344]">
            {totalDeckCount === 0
              ? 'Create flashcards manually or generate them from your Study Notes to start spaced repetition.'
              : 'All scheduled cards have been reviewed for now. Come back when your next SM-2 intervals become due, or practice your full deck.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/learning/flashcards">
                <Layers className="h-4 w-4" />
                <span>Manage Flashcards</span>
              </Link>
            </Button>
            {totalDeckCount > 0 && !practiceAllMode && (
              <Button asChild variant="outline">
                <Link href="/learning/flashcards/review?mode=all">
                  <span>Practice All ({totalDeckCount})</span>
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  // Session completion summary
  if (isSessionComplete) {
    const masteredCount = reviewedItems.filter(
      (r) => r.rating === 'mastered'
    ).length
    const goodCount = reviewedItems.filter((r) => r.rating === 'good').length
    const againCount = reviewedItems.filter(
      (r) => r.rating === 'review_again'
    ).length

    return (
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardContent className="flex flex-col items-center px-6 py-12 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#4A6B50]/30 bg-[#F1F5F0] text-[#4A6B50]">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h3 className="font-serif text-2xl font-semibold text-[#2A1C13]">
            Revision Drill Complete
          </h3>
          <p className="mt-2 max-w-md text-sm text-[#6B5344]">
            You reviewed {reviewedItems.length} flashcard
            {reviewedItems.length === 1 ? '' : 's'} and updated their SM-2
            spaced repetition schedules.
          </p>

          <div className="mt-6 grid w-full max-w-lg grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3">
              <p className="text-xs text-[#6B5344]">Mastered</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#4A6B50]">
                {masteredCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3">
              <p className="text-xs text-[#6B5344]">Good</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#B56532]">
                {goodCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3">
              <p className="text-xs text-[#6B5344]">Review Again</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#3D281A]">
                {againCount}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/learning/flashcards">
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Flashcards</span>
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard">
                <span>Return to Dashboard</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const previewIntervals = getRatingPreviewIntervals({
    easeFactor: currentCard.ease_factor,
    intervalDays: currentCard.interval_days,
    repetitions: currentCard.repetitions,
    lapses: currentCard.lapses,
    status: currentCard.status,
  })
  const progressPct = Math.round(((currentIndex + 1) / queue.length) * 100)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Progress & Timer Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] px-4 py-3 shadow-warm">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link href="/learning/flashcards">
              <ArrowLeft className="h-4 w-4" />
              <span>Deck</span>
            </Link>
          </Button>
          <div className="h-4 w-px bg-[#E6DDD0]" />
          <span className="font-mono text-xs font-medium text-[#3D281A]">
            Card {currentIndex + 1} / {queue.length}
          </span>
          <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-[#F3ECE1] sm:block">
            <div
              className="h-full bg-[#B56532] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Thinking Countdown Timer */}
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-[#B56532]" />
          <span
            className={cn(
              'font-mono text-sm font-semibold tabular-nums',
              secondsRemaining === 0 ? 'text-[#B56532]' : 'text-[#2A1C13]'
            )}
          >
            {String(Math.floor(secondsRemaining / 60)).padStart(2, '0')}:
            {String(secondsRemaining % 60).padStart(2, '0')}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setTimerRunning((r) => !r)}
            aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
          >
            {timerRunning ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </Button>
          <select
            aria-label="Thinking timer duration"
            value={timerPresetSeconds}
            onChange={(e) => {
              const next = Number(e.target.value)
              setTimerPresetSeconds(next)
              setSecondsRemaining(next)
            }}
            className="h-7 rounded border border-[#E6DDD0] bg-[#FAF6F0] px-1.5 font-mono text-xs text-[#6B5344]"
          >
            <option value={15}>15s</option>
            <option value={30}>30s</option>
            <option value={60}>60s</option>
          </select>
        </div>
      </div>

      {/* Tactile Cream Index Card (#FFFDF9 ivory, ruled #E6DDD0 sand lines, Lora serif) */}
      <div
        className="overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] shadow-warm"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(230, 221, 208, 0.55) 32px)',
          backgroundPosition: '0 56px',
        }}
      >
        {/* Index card top ruled margin bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#B56532]/35 bg-[#FFFDF9]/95 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {currentCard.subject_name && (
              <Badge variant="secondary">{currentCard.subject_name}</Badge>
            )}
            {currentCard.topic_name && (
              <Badge variant="outline">{currentCard.topic_name}</Badge>
            )}
            <Badge variant="outline" className="font-mono text-[11px]">
              EF {currentCard.ease_factor.toFixed(2)} · Rep{' '}
              {currentCard.repetitions}
            </Badge>
          </div>

          {/* TTS Readout Controls */}
          <div className="flex items-center gap-1.5">
            {ttsSupported ? (
              <>
                {ttsState === 'speaking' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleTtsPause}
                  >
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pause</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleTtsPlayOrResume}
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[#B56532]" />
                    <span>{ttsState === 'paused' ? 'Resume' : 'Read Aloud'}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  onClick={handleTtsRepeat}
                  aria-label="Repeat question audio"
                  title="Repeat"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
                <select
                  aria-label="TTS speed"
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="h-8 rounded-md border border-[#E6DDD0] bg-[#FAF6F0] px-1.5 font-mono text-xs text-[#3D281A]"
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                </select>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[#6B5344]">
                <VolumeX className="h-3.5 w-3.5" />
                TTS unavailable
              </span>
            )}
          </div>
        </div>

        {/* Question (Front) */}
        <div className="px-6 py-7 sm:px-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#B56532]">
            Active Recall Prompt
          </p>
          <div className="mt-3 font-serif text-xl font-medium leading-8 text-[#2A1C13] sm:text-2xl sm:leading-9">
            <MathText text={currentCard.front} />
          </div>

          {currentCard.hint && (
            <div className="mt-5">
              {showHint ? (
                <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/95 px-4 py-2.5 text-sm text-[#6B5344]">
                  <span className="font-semibold text-[#3D281A]">Hint: </span>
                  <MathText text={currentCard.hint} />
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowHint(true)}
                  className="text-[#6B5344]"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Show Hint</span>
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Answer Input or Revealed Answer */}
        <div className="border-t border-[#E6DDD0] bg-[#FFFDF9]/95 px-6 py-6 sm:px-8">
          {!isRevealed ? (
            <form onSubmit={handleEvaluateAnswer} className="space-y-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="drill-answer"
                  className="text-xs font-medium text-[#6B5344]"
                >
                  Speak or type your recall before revealing
                </label>
                {speechRecSupported && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isListening ? 'destructive' : 'outline'}
                    onClick={toggleVoiceRecording}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Stop Mic</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5 text-[#B56532]" />
                        <span>Speak Answer</span>
                      </>
                    )}
                  </Button>
                )}
              </div>

              <Textarea
                id="drill-answer"
                rows={3}
                value={studentAnswer}
                onChange={(e) => {
                  setStudentAnswer(e.target.value)
                  if (responseMode === 'self_rated') setResponseMode('text')
                }}
                placeholder="Explain the concept or formula in your own words..."
                className="bg-[#FAF6F0]/60 font-serif text-base"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRevealSelfRate}
                  disabled={isEvaluating}
                >
                  <Eye className="h-4 w-4" />
                  <span>Reveal & Self-Rate</span>
                </Button>

                <Button
                  type="submit"
                  disabled={isEvaluating || !studentAnswer.trim()}
                >
                  {isEvaluating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>Check with AI</span>
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {evalNotice && (
                <div className="rounded-lg border border-[#E6DDD0] bg-[#F3ECE1]/80 px-4 py-2.5 text-xs text-[#6B5344]">
                  {evalNotice}
                </div>
              )}

              {/* AI Evaluation Feedback */}
              {evaluation && (
                <div
                  className={cn(
                    'rounded-xl border p-4',
                    evaluation.isCorrect
                      ? 'border-[#4A6B50]/30 bg-[#F1F5F0]'
                      : 'border-[#B56532]/30 bg-[#FAF6F0]'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#B56532]" />
                      <span className="text-sm font-semibold text-[#2A1C13]">
                        AI Evaluation
                      </span>
                    </div>
                    <Badge
                      variant={evaluation.isCorrect ? 'success' : 'secondary'}
                      className="font-mono"
                    >
                      {evaluation.scorePercent}% Recall
                    </Badge>
                  </div>

                  <p className="mt-2 text-sm leading-relaxed text-[#2A1C13]">
                    {evaluation.feedback}
                  </p>

                  {evaluation.missingConcepts.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-semibold text-[#6B5344]">
                        Points to reinforce:
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#3D281A]">
                        {evaluation.missingConcepts.map((item, idx) => (
                          <li key={idx}>
                            <MathText text={item} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {evaluation.detailedExplanation && (
                    <div className="mt-3 border-t border-[#E6DDD0] pt-2.5 text-xs leading-relaxed text-[#3D281A]">
                      <MathText text={evaluation.detailedExplanation} />
                    </div>
                  )}
                </div>
              )}

              {/* Expected Answer (Back) */}
              <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#6B5344]">
                  Expected Answer
                </p>
                <div className="mt-2 font-serif text-lg leading-relaxed text-[#2A1C13]">
                  <MathText text={currentCard.back} />
                </div>
                {currentCard.explanation && (
                  <div className="mt-3 border-t border-[#E6DDD0] pt-2.5 text-sm leading-relaxed text-[#6B5344]">
                    <MathText text={currentCard.explanation} />
                  </div>
                )}
              </div>

              {errorMessage && (
                <p className="text-xs text-destructive">{errorMessage}</p>
              )}

              {/* SM-2 Rating Buttons */}
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#6B5344]">
                  Rate your recall to schedule the next SM-2 review:
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {RATING_OPTIONS.map((opt) => {
                    const isSuggested =
                      evaluation?.suggestedRating === opt.rating
                    return (
                      <button
                        key={opt.rating}
                        type="button"
                        disabled={isSavingRating}
                        onClick={() => handleRateCard(opt.rating)}
                        className={cn(
                          'flex flex-col items-center justify-center rounded-xl border px-3 py-3 text-center transition-all disabled:opacity-50',
                          opt.buttonClass,
                          isSuggested && 'ring-2 ring-[#2A1C13] ring-offset-2'
                        )}
                      >
                        <span className="text-sm font-semibold">
                          {opt.label}
                        </span>
                        <span className="mt-0.5 font-mono text-[11px] opacity-90">
                          {previewIntervals[opt.rating]}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
