'use client'

import * as React from 'react'
import {
  Bookmark,
  Check,
  Edit3,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  User,
  Wand2,
  X,
} from 'lucide-react'
import { MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { VoiceTranscript } from '@/types/database'
import {
  applyFormulaFixToText,
  containsUnappliedPhrase,
  formatFixLatexToken,
  mergeFormulaFixes,
  parseStoredFormulaFixes,
  type CopilotFormulaFix,
} from './formula-normalizer'

export interface TranscriptBubbleProps {
  transcript: VoiceTranscript
  isSavingFix: boolean
  onSaveTranscriptFix: (
    transcriptId: string,
    nextNormalizedTranscript: string,
    updatedFixes: CopilotFormulaFix[]
  ) => Promise<void>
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

export function TranscriptBubble({
  transcript,
  isSavingFix,
  onSaveTranscriptFix,
}: TranscriptBubbleProps) {
  const effectiveText =
    transcript.normalized_transcript ?? transcript.raw_transcript

  const [isEditingInline, setIsEditingInline] = React.useState(false)
  const [draftText, setDraftText] = React.useState(effectiveText)
  const [showRawOriginal, setShowRawOriginal] = React.useState(false)

  React.useEffect(() => {
    if (!isEditingInline) {
      setDraftText(effectiveText)
    }
  }, [effectiveText, isEditingInline])

  const storedFixes = React.useMemo(
    () => parseStoredFormulaFixes(transcript.formula_fixes),
    [transcript.formula_fixes]
  )

  const allMergedFixes = React.useMemo(
    () => mergeFormulaFixes(effectiveText, storedFixes),
    [effectiveText, storedFixes]
  )

  const actionableFixes = React.useMemo(
    () =>
      allMergedFixes.filter((fix) =>
        containsUnappliedPhrase(effectiveText, fix.original)
      ),
    [allMergedFixes, effectiveText]
  )

  const isBookmark = transcript.interaction_signal === 'bookmark'
  const isVoice =
    transcript.provider === 'browser_speech' ||
    transcript.provider === 'gemini_live'
  const hasNormalizedChange =
    Boolean(transcript.normalized_transcript) &&
    transcript.normalized_transcript !== transcript.raw_transcript

  const handleApplyChip = async (fix: CopilotFormulaFix) => {
    const updatedText = applyFormulaFixToText(effectiveText, fix)
    if (updatedText === effectiveText) return

    const nextFixes = allMergedFixes.map((item) =>
      item.original.trim().toLowerCase() === fix.original.trim().toLowerCase()
        ? { ...item, applied: true }
        : item
    )

    await onSaveTranscriptFix(transcript.id, updatedText, nextFixes)
  }

  const handleSaveManualEdit = async () => {
    const trimmed = draftText.trim()
    if (!trimmed) return

    if (trimmed === effectiveText) {
      setIsEditingInline(false)
      return
    }

    const manualFixEntry: CopilotFormulaFix = {
      original: effectiveText.slice(0, 80),
      corrected: trimmed.slice(0, 80),
      reason: 'Student inline formula/term edit',
      applied: true,
      source: 'manual',
    }

    const nextFixes = [...storedFixes, manualFixEntry]
    await onSaveTranscriptFix(transcript.id, trimmed, nextFixes)
    setIsEditingInline(false)
  }

  const handleRevertToRaw = async () => {
    const resetFixes = storedFixes.map((f) => ({ ...f, applied: false }))
    await onSaveTranscriptFix(
      transcript.id,
      transcript.raw_transcript,
      resetFixes
    )
    setShowRawOriginal(false)
  }

  return (
    <div
      className={cn(
        'rounded-xl border p-3.5 transition-colors',
        isBookmark
          ? 'border-[#4A6B50]/30 bg-[#F1F5F0]/75'
          : 'border-[#E6DDD0] bg-[#FAF6F0]/90'
      )}
    >
      {/* Header Row */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px]',
              isBookmark
                ? 'bg-[#4A6B50]/15 text-[#4A6B50]'
                : 'bg-[#3D281A]/10 text-[#3D281A]'
            )}
          >
            {isBookmark ? (
              <Bookmark className="h-3 w-3" />
            ) : isVoice ? (
              <Mic className="h-3 w-3 text-[#B56532]" />
            ) : (
              <User className="h-3 w-3" />
            )}
          </span>

          <span className="text-xs font-semibold text-[#2A1C13]">
            {isBookmark ? 'Study Bookmark' : 'Your Reasoning'}
          </span>

          <Badge
            variant="outline"
            className="border-[#E6DDD0] bg-[#FFFDF9] px-2 py-0 font-mono text-[10px] text-[#6B5344]"
          >
            {transcript.provider === 'gemini_live'
              ? 'Gemini Live'
              : transcript.provider === 'browser_speech'
                ? 'Voice Dictation'
                : 'Typed'}
          </Badge>

          {hasNormalizedChange && (
            <button
              type="button"
              onClick={() => setShowRawOriginal((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full border border-[#4A6B50]/25 bg-[#F1F5F0] px-2 py-0 font-mono text-[10px] text-[#4A6B50] hover:bg-[#E4EDE2]"
              title="Formula/term fix applied — click to inspect raw speech"
            >
              <Check className="h-2.5 w-2.5" />
              <span>Formula normalized</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isSavingFix && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B56532]" />
          )}
          <span className="font-mono text-[11px] text-[#6B5344]">
            {formatShortTime(transcript.created_at)}
          </span>
        </div>
      </div>

      {/* Body or Inline Formula Editor */}
      {isEditingInline ? (
        <div className="space-y-2.5">
          <Textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={3}
            className="min-h-[72px] bg-[#FFFDF9] font-sans text-sm text-[#2A1C13]"
            placeholder="Refine spoken reasoning or wrap math in $...$ (e.g. $\frac{1}{2}MR^2$)"
          />
          {draftText.trim() && (
            <div className="rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 py-2 text-xs text-[#2A1C13]">
              <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wider text-[#6B5344]">
                Preview:
              </span>
              <MathText text={draftText} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => {
                setDraftText(effectiveText)
                setIsEditingInline(false)
              }}
              disabled={isSavingFix}
            >
              <X className="h-3 w-3" />
              <span>Cancel</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => {
                void handleSaveManualEdit()
              }}
              disabled={isSavingFix || !draftText.trim()}
            >
              <Check className="h-3 w-3" />
              <span>Save &amp; Update AI Context</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="text-sm leading-relaxed text-[#2A1C13]">
          <MathText text={effectiveText} />
        </div>
      )}

      {/* Optional Raw Speech Peek */}
      {showRawOriginal && hasNormalizedChange && !isEditingInline && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1.5 text-xs text-[#6B5344]">
          <span>
            <span className="font-mono text-[10px] uppercase text-[#6B5344]/80">
              Raw transcript:{' '}
            </span>
            {transcript.raw_transcript}
          </span>
          <button
            type="button"
            onClick={() => {
              void handleRevertToRaw()
            }}
            disabled={isSavingFix}
            className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-[#B56532] hover:underline"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>Revert</span>
          </button>
        </div>
      )}

      {/* Interactive Inline Formula / Term Correction Chips */}
      {!isEditingInline && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {actionableFixes.map((fix) => {
            const latexPreview = formatFixLatexToken(fix)
            return (
              <button
                key={`${fix.original}-${fix.corrected}`}
                type="button"
                disabled={isSavingFix}
                onClick={() => {
                  void handleApplyChip(fix)
                }}
                title={
                  fix.reason
                    ? `${fix.reason} — updates voice_transcripts & AI context`
                    : 'Apply inline formula normalization'
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B56532]/35 bg-[#FFFDF9] px-2.5 py-1 text-xs text-[#3D281A] shadow-warm transition-colors hover:border-[#B56532] hover:bg-[#F3ECE1] disabled:opacity-50"
              >
                {fix.source === 'ai' ? (
                  <Sparkles className="h-3 w-3 text-[#B56532]" />
                ) : (
                  <Wand2 className="h-3 w-3 text-[#B56532]" />
                )}
                <span className="text-[11px] text-[#6B5344]">
                  Apply fix: &ldquo;{fix.original}&rdquo; →
                </span>
                <span className="font-mono text-xs font-medium text-[#2A1C13]">
                  <MathText text={latexPreview} />
                </span>
              </button>
            )
          })}

          <button
            type="button"
            disabled={isSavingFix}
            onClick={() => setIsEditingInline(true)}
            className="inline-flex items-center gap-1 rounded-full border border-[#E6DDD0] bg-[#FFFDF9]/85 px-2.5 py-0.5 text-[11px] text-[#6B5344] transition-colors hover:border-[#B56532]/40 hover:bg-[#FFFDF9] hover:text-[#2A1C13]"
          >
            <Edit3 className="h-2.5 w-2.5 text-[#B56532]" />
            <span>Edit term / formula</span>
          </button>
        </div>
      )}
    </div>
  )
}
