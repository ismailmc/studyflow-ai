'use client'

import * as React from 'react'
import {
  AlertTriangle,
  BookOpen,
  Clock,
  Compass,
  CornerDownRight,
  Lightbulb,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { MathBlock, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Json, StudySessionMessage } from '@/types/database'

export interface SocraticHintCardProps {
  message: StudySessionMessage
  isLoadingExplanation: boolean
  isSpeakingThisCard: boolean
  isSpeechSynthesisSupported: boolean
  onToggleSpeakCard: (messageId: string, plainText: string) => void
  onSelectFollowUpPrompt: (followUpText: string) => void
  onRequestFullExplanation: () => void
}

interface ParsedAssistantMetadata {
  detectedMisconception: string | null
  keyFormulaLatex: string | null
  followUpPrompt: string | null
  timeBudgetAdvisory: string | null
  interactionSignal: string | null
}

function parseAssistantMetadata(metadata: Json): ParsedAssistantMetadata {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {
      detectedMisconception: null,
      keyFormulaLatex: null,
      followUpPrompt: null,
      timeBudgetAdvisory: null,
      interactionSignal: null,
    }
  }

  const rec = metadata as Record<string, Json | undefined>
  const strOrNull = (val: Json | undefined): string | null =>
    typeof val === 'string' && val.trim().length > 0 ? val.trim() : null

  return {
    detectedMisconception: strOrNull(rec.detectedMisconception),
    keyFormulaLatex: strOrNull(rec.keyFormulaLatex),
    followUpPrompt: strOrNull(rec.followUpPrompt),
    timeBudgetAdvisory: strOrNull(rec.timeBudgetAdvisory),
    interactionSignal: strOrNull(rec.interactionSignal),
  }
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function getMessageTypeLabel(type: StudySessionMessage['message_type']): string {
  switch (type) {
    case 'hint':
      return 'Socratic Hint'
    case 'formula_correction':
      return 'Formula Check'
    case 'explanation':
      return 'Step-by-Step Breakdown'
    case 'summary':
      return 'Concept Summary'
    case 'question':
      return 'Concept Check'
    default:
      return 'Mentor Guidance'
  }
}

export function SocraticHintCard({
  message,
  isLoadingExplanation,
  isSpeakingThisCard,
  isSpeechSynthesisSupported,
  onToggleSpeakCard,
  onSelectFollowUpPrompt,
  onRequestFullExplanation,
}: SocraticHintCardProps) {
  const meta = React.useMemo(
    () => parseAssistantMetadata(message.metadata),
    [message.metadata]
  )

  const isFullExplanation = message.message_type === 'explanation'
  const isConceptCheck =
    message.message_type === 'question' || message.message_type === 'summary'

  return (
    <div
      className={cn(
        'rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] p-4 shadow-warm transition-shadow',
        isConceptCheck
          ? 'border-l-4 border-l-[#4A6B50]'
          : 'border-l-4 border-l-[#B56532]'
      )}
    >
      {/* Top Badge & Voice Playback Control */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded-lg border',
              isConceptCheck
                ? 'border-[#4A6B50]/25 bg-[#F1F5F0] text-[#4A6B50]'
                : 'border-[#E6DDD0] bg-[#F3ECE1] text-[#B56532]'
            )}
          >
            {isFullExplanation ? (
              <BookOpen className="h-3.5 w-3.5" />
            ) : isConceptCheck ? (
              <Compass className="h-3.5 w-3.5" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5" />
            )}
          </span>

          <Badge
            variant={isConceptCheck ? 'success' : 'secondary'}
            className="text-[11px]"
          >
            {getMessageTypeLabel(message.message_type)}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          {isSpeechSynthesisSupported && (
            <button
              type="button"
              onClick={() => onToggleSpeakCard(message.id, message.content)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                isSpeakingThisCard
                  ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                  : 'border-[#E6DDD0] bg-[#FAF6F0] text-[#6B5344] hover:border-[#B56532]/40 hover:text-[#2A1C13]'
              )}
              title={
                isSpeakingThisCard
                  ? 'Stop voice playback immediately'
                  : 'Read hint aloud'
              }
            >
              {isSpeakingThisCard ? (
                <>
                  <VolumeX className="h-3 w-3" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3 w-3 text-[#B56532]" />
                  <span>Listen</span>
                </>
              )}
            </button>
          )}
          <span className="font-mono text-[11px] text-[#6B5344]">
            {formatShortTime(message.created_at)}
          </span>
        </div>
      </div>

      {/* Time-Budget Advisory Banner (when returned by AI) */}
      {meta.timeBudgetAdvisory && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-[#B56532]/30 bg-[#F3ECE1]/80 px-3 py-2 text-xs text-[#3D281A]">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B56532]" />
          <span>{meta.timeBudgetAdvisory}</span>
        </div>
      )}

      {/* Detected Misconception Callout */}
      {meta.detectedMisconception && (
        <div className="mb-3 rounded-lg border border-[#B56532]/25 bg-[#FAF6F0] px-3 py-2 text-xs text-[#3D281A]">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-[#B56532]">
            <AlertTriangle className="h-3 w-3" />
            <span>Reasoning Check</span>
          </div>
          <p className="mt-1 leading-relaxed text-[#2A1C13]">
            <MathText text={meta.detectedMisconception} />
          </p>
        </div>
      )}

      {/* Main Guidance Body in Lora Serif + KaTeX */}
      <div className="font-serif text-[15px] leading-relaxed text-[#2A1C13]">
        <MathText text={message.content} />
      </div>

      {/* Key Formula LaTeX Highlight Box */}
      {meta.keyFormulaLatex && (
        <div className="mt-3 rounded-xl border border-[#E6DDD0] bg-[#F3ECE1]/65 px-3.5 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6B5344]">
            <Sparkles className="h-3 w-3 text-[#B56532]" />
            <span>Key Relation</span>
          </div>
          <MathBlock latex={meta.keyFormulaLatex} displayMode={false} />
        </div>
      )}

      {/* Sage Follow-Up Check-in Prompt Chip */}
      {meta.followUpPrompt && (
        <button
          type="button"
          onClick={() => onSelectFollowUpPrompt(meta.followUpPrompt!)}
          className="mt-3 flex w-full items-start gap-2 rounded-xl border border-[#4A6B50]/25 bg-[#F1F5F0] px-3 py-2.5 text-left text-xs text-[#2A1C13] transition-colors hover:border-[#4A6B50]/50 hover:bg-[#E7EFE6]"
          title="Click to reply to this concept check"
        >
          <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4A6B50]" />
          <div className="space-y-0.5">
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4A6B50]">
              Your Turn · Check Understanding
            </span>
            <span className="block font-serif text-[13px] leading-snug text-[#2A1C13]">
              <MathText text={meta.followUpPrompt} />
            </span>
          </div>
        </button>
      )}

      {/* Explicit Full Step-by-Step Breakdown Trigger */}
      {!isFullExplanation && (
        <div className="mt-3 flex items-center justify-end border-t border-[#E6DDD0]/75 pt-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRequestFullExplanation}
            disabled={isLoadingExplanation}
            className="h-7 gap-1.5 px-2.5 text-xs text-[#6B5344] hover:bg-[#F3ECE1] hover:text-[#2A1C13]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#B56532]" />
            <span>Request Full Step-by-Step Explanation</span>
          </Button>
        </div>
      )}
    </div>
  )
}
