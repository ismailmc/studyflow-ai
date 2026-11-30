'use client'

import * as React from 'react'
import {
  BookmarkPlus,
  BookOpen,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Mic,
  Square,
} from 'lucide-react'
import { MathText } from '@/components/study/math-renderer'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { ThinkingMode } from '@/types/database'

export interface ReasoningComposerProps {
  thinkingMode: ThinkingMode
  hasActiveQuestion: boolean
  value: string
  interimSpeech: string
  isListening: boolean
  isSpeechSupported: boolean
  isSubmitting: boolean
  replyingToFollowUp: string | null
  onClearFollowUp: () => void
  onChange: (nextValue: string) => void
  onToggleListening: () => void
  onStopListening: () => void
  onSubmitBookmark: () => Promise<void>
  onLogReasoningOnly: () => Promise<void>
  onRequestSocraticHint: () => Promise<void>
  onRequestFullExplanation: () => Promise<void>
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>
}

const QUICK_MATH_SNIPPETS = [
  { label: 'MR²', token: '$MR^2$' },
  { label: '½mv²', token: '$\\frac{1}{2}mv^2$' },
  { label: '√x', token: '$\\sqrt{x}$' },
  { label: 'sin θ', token: '$\\sin\\theta$' },
  { label: 'Δ', token: '$\\Delta$' },
] as const

function getPlaceholderByMode(
  mode: ThinkingMode,
  hasActiveQuestion: boolean
): string {
  if (!hasActiveQuestion) {
    return 'Select or add a question on the left Problem Sheet to begin your think-aloud trace...'
  }

  switch (mode) {
    case 'deep_think_aloud':
      return 'Explain your reasoning step-by-step (e.g. "I think I should use MR squared here, then conserve energy..."). Dictate or type.'
    case 'solo_focus':
      return 'Solo Focus: jot a quiet study bookmark to revisit later, or explicitly ask for a hint if stuck...'
    case 'creative_ideation':
      return 'Share how you picture this concept, ask for an analogy, or test a first-principles idea...'
    case 'cohesive':
    default:
      return 'Share your current step or ask a focused question (e.g. "Why does normal reaction change here?")...'
  }
}

export function ReasoningComposer({
  thinkingMode,
  hasActiveQuestion,
  value,
  interimSpeech,
  isListening,
  isSpeechSupported,
  isSubmitting,
  replyingToFollowUp,
  onClearFollowUp,
  onChange,
  onToggleListening,
  onStopListening,
  onSubmitBookmark,
  onLogReasoningOnly,
  onRequestSocraticHint,
  onRequestFullExplanation,
  textareaRef,
}: ReasoningComposerProps) {
  const combinedDisplay = interimSpeech
    ? `${value}${value && !value.endsWith(' ') ? ' ' : ''}${interimSpeech}`
    : value

  const hasText = combinedDisplay.trim().length > 0
  const hasMathDelimiters = /\$|\\\[|\\\(/.test(combinedDisplay)

  const insertSnippet = (token: string) => {
    const next = value
      ? `${value}${value.endsWith(' ') ? '' : ' '}${token} `
      : `${token} `
    onChange(next)
    textareaRef?.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!hasActiveQuestion || isSubmitting) return
      if (thinkingMode === 'solo_focus' && hasText) {
        void onSubmitBookmark()
      } else {
        void onRequestSocraticHint()
      }
    }
  }

  return (
    <div className="border-t border-[#E6DDD0] bg-[#FAF6F0]/90 p-3.5">
      {/* Replying to Socratic Check-In Indicator */}
      {replyingToFollowUp && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#4A6B50]/25 bg-[#F1F5F0] px-2.5 py-1.5 text-xs text-[#2A1C13]">
          <span className="truncate">
            <span className="font-mono text-[10px] font-semibold uppercase text-[#4A6B50]">
              Replying to check-in:{' '}
            </span>
            {replyingToFollowUp}
          </span>
          <button
            type="button"
            onClick={onClearFollowUp}
            className="shrink-0 font-mono text-[10px] text-[#6B5344] hover:text-[#2A1C13]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Interim Dictation Banner */}
      {isListening && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[#B56532]/35 bg-[#FFFDF9] px-3 py-1.5 text-xs text-[#3D281A]">
          <div className="flex items-center gap-2 truncate">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#B56532]" />
            <span className="truncate font-medium">
              {interimSpeech
                ? `Hearing: "${interimSpeech}"`
                : 'Listening... speak your reasoning naturally'}
            </span>
          </div>
          <button
            type="button"
            onClick={onStopListening}
            className="shrink-0 font-mono text-[11px] font-semibold text-[#B56532] hover:underline"
          >
            Done speaking
          </button>
        </div>
      )}

      {/* Textarea */}
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={!hasActiveQuestion || isSubmitting}
        rows={3}
        placeholder={getPlaceholderByMode(thinkingMode, hasActiveQuestion)}
        className="min-h-[78px] resize-none border-[#E6DDD0] bg-[#FFFDF9] text-sm leading-relaxed text-[#2A1C13]"
      />

      {/* Live KaTeX Preview when LaTeX delimiters are typed */}
      {hasMathDelimiters && combinedDisplay.trim().length > 0 && (
        <div className="mt-2 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 py-1.5 text-xs text-[#2A1C13]">
          <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wider text-[#6B5344]">
            Math preview:
          </span>
          <MathText text={combinedDisplay} />
        </div>
      )}

      {/* Quick Formula Insert Chips */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 font-mono text-[10px] text-[#6B5344]">
            Insert:
          </span>
          {QUICK_MATH_SNIPPETS.map((snippet) => (
            <button
              key={snippet.label}
              type="button"
              disabled={!hasActiveQuestion || isSubmitting}
              onClick={() => insertSnippet(snippet.token)}
              className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-1.5 py-0.5 font-mono text-[11px] text-[#3D281A] transition-colors hover:border-[#B56532]/50 hover:bg-[#F3ECE1] disabled:opacity-45"
            >
              {snippet.label}
            </button>
          ))}
        </div>

        <span className="hidden font-mono text-[10px] text-[#6B5344]/80 sm:inline">
          Ctrl+Enter to submit
        </span>
      </div>

      {/* Primary Action Bar */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isSpeechSupported && (
            <Button
              type="button"
              variant={isListening ? 'roast' : 'outline'}
              size="sm"
              disabled={!hasActiveQuestion || isSubmitting}
              onClick={isListening ? onStopListening : onToggleListening}
              className="h-8 gap-1.5 px-2.5 text-xs"
              title={
                isListening
                  ? 'Stop microphone immediately'
                  : 'Push-to-talk speech dictation'
              }
            >
              {isListening ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop Mic</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5 text-[#B56532]" />
                  <span>Speak</span>
                </>
              )}
            </Button>
          )}

          {/* Bookmark / Quiet Log Button */}
          {thinkingMode === 'solo_focus' ? (
            <Button
              type="button"
              variant="success"
              size="sm"
              disabled={!hasActiveQuestion || !hasText || isSubmitting}
              onClick={() => {
                void onSubmitBookmark()
              }}
              className="h-8 gap-1.5 px-3 text-xs"
              title="Save a quiet study bookmark without triggering AI hints"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>Save Bookmark</span>
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasActiveQuestion || !hasText || isSubmitting}
                onClick={() => {
                  void onLogReasoningOnly()
                }}
                className="h-8 gap-1.5 px-2.5 text-xs"
                title="Record your think-aloud step without requesting a hint yet"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#6B5344]" />
                <span>Log Step</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!hasActiveQuestion || !hasText || isSubmitting}
                onClick={() => {
                  void onSubmitBookmark()
                }}
                className="h-8 gap-1 px-2 text-xs text-[#6B5344]"
                title="Save as a study bookmark"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#4A6B50]" />
                <span className="hidden sm:inline">Bookmark</span>
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasActiveQuestion || isSubmitting}
            onClick={() => {
              void onRequestFullExplanation()
            }}
            className="h-8 gap-1.5 px-2.5 text-xs text-[#3D281A]"
            title="Explicitly request the complete step-by-step breakdown"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#B56532]" />
            <span>Full Breakdown</span>
          </Button>

          <Button
            type="button"
            variant={thinkingMode === 'solo_focus' ? 'outline' : 'default'}
            size="sm"
            disabled={!hasActiveQuestion || isSubmitting}
            onClick={() => {
              void onRequestSocraticHint()
            }}
            className={cn(
              'h-8 gap-1.5 px-3 text-xs',
              thinkingMode === 'solo_focus' &&
                'border-[#B56532]/40 text-[#B56532] hover:bg-[#F3ECE1]'
            )}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Thinking...</span>
              </>
            ) : (
              <>
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Get Socratic Hint</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
