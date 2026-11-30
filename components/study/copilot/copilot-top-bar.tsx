'use client'

import * as React from 'react'
import { Radio, SlidersHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EXPLANATION_STYLE_OPTIONS, THINKING_MODE_OPTIONS } from '@/lib/study/types'
import type { McqOptionItem } from '@/lib/study/types'
import type { ExplanationStyle, ThinkingMode } from '@/types/database'
import {
  ExternalAiExporter,
  type StreamScopeMode,
} from './external-ai-exporter'

export interface CopilotTopBarProps {
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  isUpdatingMode: boolean
  /** Connection status pill + provider selector (rendered next to the title). */
  statusSlot?: React.ReactNode
  /** Mic privacy controls, permission guidance, acoustic visualizer & playback bar. */
  voiceSlot?: React.ReactNode
  /** Short honest provider label, e.g. "Gemini Live" / "Browser Speech" / "Manual Text". */
  providerBadgeLabel: string
  onThinkingModeSelect: (mode: ThinkingMode) => void
  onExplanationStyleSelect: (style: ExplanationStyle) => void
  streamScope: StreamScopeMode
  onStreamScopeChange: (scope: StreamScopeMode) => void
  questionText: string | null
  mcqOptions: McqOptionItem[]
  studentAnswer: string | null
  previousAttempts: string[]
  studentReasoning: string | null
  latestDoubt?: string | null
  latestHint: string | null
  subjectName: string | null
  topicName: string | null
  boardOrExam: string | null
}

const COMPACT_STYLE_LABELS: Record<ExplanationStyle, string> = {
  simple: 'Simple',
  step_by_step: 'Step-by-step',
  exam_shortcut: 'Exam shortcut',
  first_principles: 'First-principles',
  option_elimination: 'Why other options are incorrect',
  similar_question: 'Similar practice question',
}

export function CopilotTopBar({
  thinkingMode,
  explanationStyle,
  isUpdatingMode,
  statusSlot,
  voiceSlot,
  providerBadgeLabel,
  onThinkingModeSelect,
  onExplanationStyleSelect,
  streamScope,
  onStreamScopeChange,
  questionText,
  mcqOptions,
  studentAnswer,
  previousAttempts,
  studentReasoning,
  latestDoubt,
  latestHint,
  subjectName,
  topicName,
  boardOrExam,
}: CopilotTopBarProps) {
  const activeModeMeta = THINKING_MODE_OPTIONS.find(
    (m) => m.value === thinkingMode
  )

  return (
    <div className="border-b border-[#E6DDD0] bg-[#F3ECE1]/65 px-4 py-3.5">
      {/* Row 1: Co-Pilot Title, Privacy/Mic Status Badge & More Options */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-serif text-base font-semibold text-[#2A1C13]">
            Voice Co-Pilot
          </span>

          {statusSlot}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExternalAiExporter
            questionText={questionText}
            mcqOptions={mcqOptions}
            studentAnswer={studentAnswer}
            previousAttempts={previousAttempts}
            studentReasoning={studentReasoning}
            latestDoubt={latestDoubt}
            latestHint={latestHint}
            subjectName={subjectName}
            topicName={topicName}
            boardOrExam={boardOrExam}
            thinkingMode={thinkingMode}
            explanationStyle={explanationStyle}
            streamScope={streamScope}
            onStreamScopeChange={onStreamScopeChange}
          />
        </div>
      </div>

      {voiceSlot && <div className="mt-3 space-y-2">{voiceSlot}</div>}

      {/* Row 2: Thinking Mode & Explanation Style Selectors */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-[#6B5344]">
            <span>Thinking Mode</span>
            {thinkingMode === 'solo_focus' ? (
              <span className="font-mono text-[10px] text-[#4A6B50]">
                Quiet / Solo
              </span>
            ) : (
              <span className="font-mono text-[10px] text-[#B56532]">
                Socratic
              </span>
            )}
          </label>
          <Select
            value={thinkingMode}
            onValueChange={(val) => onThinkingModeSelect(val as ThinkingMode)}
            disabled={isUpdatingMode}
          >
            <SelectTrigger
              className="h-9 bg-[#FFFDF9] text-xs font-medium"
              aria-label="Select Thinking Mode"
            >
              <SelectValue placeholder="Thinking mode" />
            </SelectTrigger>
            <SelectContent>
              {THINKING_MODE_OPTIONS.map((mode) => (
                <SelectItem key={mode.value} value={mode.value}>
                  {mode.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#6B5344]">
            <SlidersHorizontal className="h-3 w-3 text-[#B56532]" />
            <span>Explanation Style</span>
          </label>
          <Select
            value={explanationStyle}
            onValueChange={(val) =>
              onExplanationStyleSelect(val as ExplanationStyle)
            }
            disabled={isUpdatingMode}
          >
            <SelectTrigger
              className="h-9 bg-[#FFFDF9] text-xs font-medium"
              aria-label="Select Explanation Style"
            >
              <SelectValue>
                {COMPACT_STYLE_LABELS[explanationStyle] ?? 'Step-by-step'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EXPLANATION_STYLE_OPTIONS.map((style) => (
                <SelectItem key={style.value} value={style.value}>
                  {COMPACT_STYLE_LABELS[style.value] ?? style.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Mode subtitle & Phase 3 Gemini Live readiness indicator */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B5344]">
        <span className="truncate">
          {activeModeMeta?.tagline ?? 'Context-aware Socratic study guidance'}
        </span>
        <Badge
          variant="outline"
          className="border-[#E6DDD0] bg-[#FFFDF9]/80 px-2 py-0 font-mono text-[10px] text-[#6B5344]"
          title="Active voice provider (Gemini Live → Browser Speech → Manual Text fallback chain)"
        >
          <Radio className="mr-1 h-2.5 w-2.5 text-[#B56532]" />
          {providerBadgeLabel}
        </Badge>
      </div>
    </div>
  )
}
