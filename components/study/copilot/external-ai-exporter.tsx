'use client'

import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Layers,
  MoreHorizontal,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EXPLANATION_STYLE_OPTIONS, THINKING_MODE_OPTIONS } from '@/lib/study/types'
import type { McqOptionItem } from '@/lib/study/types'
import type { ExplanationStyle, ThinkingMode } from '@/types/database'

export type StreamScopeMode = 'question' | 'session'

export const URL_PROMPT_CHAR_LIMIT = 1800

export interface ExternalAiExporterProps {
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
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  streamScope: StreamScopeMode
  onStreamScopeChange: (scope: StreamScopeMode) => void
}

interface ExternalAiTarget {
  id: 'chatgpt' | 'claude' | 'perplexity' | 'gemini'
  name: string
  supportsPrefill: boolean
  baseUrl: string
  buildUrl: (prompt: string) => string
  defaultSubtitle: string
}

const EXTERNAL_AI_TARGETS: ExternalAiTarget[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    supportsPrefill: true,
    baseUrl: 'https://chatgpt.com/',
    buildUrl: (prompt) =>
      `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
    defaultSubtitle: 'Opens chatgpt.com with ?q= prefilled prompt',
  },
  {
    id: 'claude',
    name: 'Claude',
    supportsPrefill: true,
    baseUrl: 'https://claude.ai/new',
    buildUrl: (prompt) =>
      `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
    defaultSubtitle: 'Opens claude.ai/new with ?q= prefilled prompt',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    supportsPrefill: true,
    baseUrl: 'https://www.perplexity.ai/',
    buildUrl: (prompt) =>
      `https://www.perplexity.ai/search?q=${encodeURIComponent(prompt)}`,
    defaultSubtitle: 'Opens perplexity.ai/search with ?q= prefilled query',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    supportsPrefill: false,
    baseUrl: 'https://gemini.google.com/app',
    buildUrl: () => 'https://gemini.google.com/app',
    defaultSubtitle:
      'Gemini web has no ?q= prefill — copies prompt to clipboard & opens app',
  },
]

interface ExportStatus {
  tone: 'success' | 'warning' | 'error'
  message: string
}

export function buildExternalStudyPrompt(params: {
  questionText: string | null
  mcqOptions: McqOptionItem[]
  studentAnswer: string | null
  previousAttempts: string[]
  studentReasoning: string | null
  specificDoubt?: string | null
  latestHint: string | null
  subjectName: string | null
  topicName: string | null
  boardOrExam: string | null
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
}): string {
  const modeMeta = THINKING_MODE_OPTIONS.find(
    (item) => item.value === params.thinkingMode
  )
  const styleMeta = EXPLANATION_STYLE_OPTIONS.find(
    (item) => item.value === params.explanationStyle
  )

  const lines: string[] = [
    'I am working through a study problem in StudyFlow and want Socratic, concept-building guidance.',
  ]

  const contextParts = [
    params.boardOrExam,
    params.subjectName,
    params.topicName,
  ].filter((part): part is string => Boolean(part && part.trim()))

  if (contextParts.length > 0) {
    lines.push(`\nContext: ${contextParts.join(' • ')}`)
  }

  lines.push('\n--- QUESTION ---')
  lines.push(
    params.questionText?.trim() ||
      '(No question text entered yet — please ask me to share the problem statement.)'
  )

  const validOptions = params.mcqOptions.filter(
    (opt) => opt.text.trim().length > 0
  )
  if (validOptions.length > 0) {
    lines.push('\n--- ANSWER CHOICES ---')
    for (const opt of validOptions) {
      lines.push(`${opt.label}. ${opt.text.trim()}`)
    }
  }

  const currentAttempt = params.studentAnswer?.trim()
  const priorAttempts = params.previousAttempts
    .map((item) => item.trim())
    .filter(Boolean)

  if (currentAttempt) {
    lines.push(`\n--- MY CURRENT ATTEMPT ---\n${currentAttempt}`)
  }

  if (priorAttempts.length > 0) {
    lines.push(`\n--- MY PREVIOUS ATTEMPTS ---\n${priorAttempts.join(' | ')}`)
  }

  if (params.studentReasoning?.trim()) {
    lines.push(
      `\n--- MY SPOKEN / TYPED REASONING ---\n${params.studentReasoning.trim()}`
    )
  }

  if (params.specificDoubt?.trim()) {
    lines.push(`\n--- MY SPECIFIC DOUBT ---\n${params.specificDoubt.trim()}`)
  }

  if (params.latestHint?.trim()) {
    lines.push(`\n--- PRIOR SOCRATIC HINT ---\n${params.latestHint.trim()}`)
  }

  lines.push('\n--- HOW TO HELP ME ---')
  lines.push(
    `Preferred explanation style: ${styleMeta?.label ?? 'Step-by-step explanation'} (${modeMeta?.label ?? 'Cohesive Mode'}).`
  )
  lines.push(
    'Please check my reasoning and specific doubt first, point out any misconception or formula slip, and guide me step-by-step so I truly understand why the concept works.'
  )

  return lines.join('\n')
}

export function ExternalAiExporter({
  questionText,
  mcqOptions,
  studentAnswer,
  previousAttempts,
  studentReasoning,
  latestDoubt = null,
  latestHint,
  subjectName,
  topicName,
  boardOrExam,
  thinkingMode,
  explanationStyle,
  streamScope,
  onStreamScopeChange,
}: ExternalAiExporterProps) {
  const [modalOpen, setModalOpen] = React.useState(false)
  const [doubtDraft, setDoubtDraft] = React.useState('')
  const [promptDraft, setPromptDraft] = React.useState('')
  const [hasManualPromptEdit, setHasManualPromptEdit] = React.useState(false)
  const [status, setStatus] = React.useState<ExportStatus | null>(null)
  const [topBarCopied, setTopBarCopied] = React.useState(false)

  const initialDoubtValue = React.useMemo(() => {
    if (latestDoubt?.trim()) return latestDoubt.trim()
    if (studentReasoning?.trim()) return studentReasoning.trim()
    return ''
  }, [latestDoubt, studentReasoning])

  const compiledPrompt = React.useMemo(
    () =>
      buildExternalStudyPrompt({
        questionText,
        mcqOptions,
        studentAnswer,
        previousAttempts,
        studentReasoning,
        specificDoubt: modalOpen ? doubtDraft : initialDoubtValue,
        latestHint,
        subjectName,
        topicName,
        boardOrExam,
        thinkingMode,
        explanationStyle,
      }),
    [
      questionText,
      mcqOptions,
      studentAnswer,
      previousAttempts,
      studentReasoning,
      modalOpen,
      doubtDraft,
      initialDoubtValue,
      latestHint,
      subjectName,
      topicName,
      boardOrExam,
      thinkingMode,
      explanationStyle,
    ]
  )

  // Initialize modal drafts whenever the dialog opens
  React.useEffect(() => {
    if (!modalOpen) return
    setDoubtDraft(initialDoubtValue)
    setHasManualPromptEdit(false)
    setStatus(null)
  }, [modalOpen, initialDoubtValue])

  // Keep prompt preview synced with compiled prompt unless user manually edited it
  React.useEffect(() => {
    if (!hasManualPromptEdit) {
      setPromptDraft(compiledPrompt)
    }
  }, [compiledPrompt, hasManualPromptEdit])

  const activePrompt = modalOpen ? promptDraft : compiledPrompt
  const exceedsUrlLimit = activePrompt.length > URL_PROMPT_CHAR_LIMIT

  const writeToClipboard = React.useCallback(async (text: string) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== 'function'
    ) {
      return false
    }
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }, [])

  const handleCopyFullPrompt = React.useCallback(async () => {
    const copied = await writeToClipboard(activePrompt)
    if (copied) {
      setStatus({
        tone: 'success',
        message: 'Full prompt copied to clipboard.',
      })
      if (!modalOpen) {
        setTopBarCopied(true)
        window.setTimeout(() => setTopBarCopied(false), 2500)
      }
    } else {
      setModalOpen(true)
      setStatus({
        tone: 'error',
        message:
          'Clipboard permission unavailable — select and copy from the preview box above.',
      })
    }
    return copied
  }, [activePrompt, modalOpen, writeToClipboard])

  const handleResetPrompt = React.useCallback(() => {
    setHasManualPromptEdit(false)
    setPromptDraft(compiledPrompt)
    setStatus({
      tone: 'success',
      message: 'Prompt reset to the latest compiled study context.',
    })
  }, [compiledPrompt])

  const handleLaunchExternalAi = React.useCallback(
    async (target: ExternalAiTarget) => {
      const textToSend = activePrompt
      const isTooLongForUrl = textToSend.length > URL_PROMPT_CHAR_LIMIT
      const shouldUsePrefillUrl = target.supportsPrefill && !isTooLongForUrl

      const copied = await writeToClipboard(textToSend)
      const destinationUrl = shouldUsePrefillUrl
        ? target.buildUrl(textToSend)
        : target.baseUrl

      const openedWindow = window.open(
        destinationUrl,
        '_blank',
        'noopener,noreferrer'
      )

      if (!openedWindow) {
        if (copied) {
          setStatus({
            tone: 'warning',
            message: `Popup blocked by browser — prompt copied to clipboard; allow popups or open ${target.name} manually.`,
          })
        } else {
          setStatus({
            tone: 'error',
            message: `Popup and clipboard permissions unavailable — select and copy from the preview box above, then open ${target.name}.`,
          })
        }
        return
      }

      if (!copied) {
        if (shouldUsePrefillUrl) {
          setStatus({
            tone: 'warning',
            message: `Clipboard permission unavailable — opened ${target.name} with ?q= prefill; select and copy from the preview box above if needed.`,
          })
        } else {
          setStatus({
            tone: 'error',
            message: `Clipboard permission unavailable — select and copy from the preview box above, then paste into ${target.name}.`,
          })
        }
        return
      }

      if (!target.supportsPrefill) {
        setStatus({
          tone: 'success',
          message: `Gemini web does not support ?q= prefill — copied full prompt to clipboard & opened ${target.name}.`,
        })
        return
      }

      if (isTooLongForUrl) {
        setStatus({
          tone: 'warning',
          message: `Prompt exceeded URL length limit (${textToSend.length.toLocaleString()} chars) — copied full prompt to clipboard for pasting into ${target.name}.`,
        })
        return
      }

      setStatus({
        tone: 'success',
        message: `Prompt copied to clipboard & opened ${target.name}.`,
      })
    },
    [activePrompt, writeToClipboard]
  )

  const contextSummaryBadges = React.useMemo(() => {
    const items: string[] = []
    if (boardOrExam?.trim()) items.push(boardOrExam.trim())
    if (subjectName?.trim()) items.push(subjectName.trim())
    if (topicName?.trim()) items.push(topicName.trim())
    if (mcqOptions.some((o) => o.text.trim())) items.push('MCQ Choices')
    if (studentAnswer?.trim() || previousAttempts.length > 0) {
      items.push('Attempt History')
    }
    if (studentReasoning?.trim()) items.push('Reasoning')
    if (latestHint?.trim()) items.push('Prior Hint')
    return items
  }, [
    boardOrExam,
    latestHint,
    mcqOptions,
    previousAttempts.length,
    studentAnswer,
    studentReasoning,
    subjectName,
    topicName,
  ])

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 border-[#E6DDD0] bg-[#FFFDF9] px-2.5 text-xs text-[#3D281A]"
            aria-label="More co-pilot options"
          >
            <span>More Options</span>
            <MoreHorizontal className="h-3.5 w-3.5 text-[#6B5344]" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className="w-64 border-[#E6DDD0] bg-[#FFFDF9] text-[#2A1C13]"
        >
          <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-semibold text-[#2A1C13]">
            <Layers className="h-3.5 w-3.5 text-[#B56532]" />
            <span>Stream Scope</span>
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={streamScope}
            onValueChange={(val) =>
              onStreamScopeChange(val === 'session' ? 'session' : 'question')
            }
          >
            <DropdownMenuRadioItem value="question">
              This Question
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="session">
              Entire Session
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>

          <DropdownMenuSeparator className="bg-[#E6DDD0]" />

          <DropdownMenuItem
            onSelect={() => setModalOpen(true)}
            className="cursor-pointer py-2 font-medium text-[#2A1C13]"
          >
            <Share2 className="h-4 w-4 text-[#B56532]" />
            <span>Ask Another AI...</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            onSelect={() => {
              void handleCopyFullPrompt()
            }}
            className="cursor-pointer text-xs text-[#6B5344]"
          >
            <Copy className="h-3.5 w-3.5 text-[#B56532]" />
            <span>Copy Full Prompt</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {topBarCopied && (
        <span
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-1 rounded-full border border-[#4A6B50]/25 bg-[#F1F5F0] px-2.5 py-0.5 font-mono text-[11px] text-[#4A6B50]"
        >
          <Check className="h-3 w-3" />
          Prompt copied
        </span>
      )}

      <DialogPrimitive.Root open={modalOpen} onOpenChange={setModalOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#2A1C13]/45 backdrop-blur-[1.5px]" />
          <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[95vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-6 text-[#2A1C13] shadow-warm-lg focus:outline-none">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#E6DDD0] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] text-[#B56532]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <DialogPrimitive.Title className="font-serif text-lg font-semibold text-[#2A1C13]">
                    Ask Another AI
                  </DialogPrimitive.Title>
                </div>
                <DialogPrimitive.Description className="mt-1.5 text-xs leading-relaxed text-[#6B5344]">
                  Packages your active question, answer choices, attempt history,
                  reasoning, specific doubt, and prior Socratic hint into a
                  ready-to-use prompt.
                </DialogPrimitive.Description>

                {contextSummaryBadges.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {contextSummaryBadges.map((badge) => (
                      <span
                        key={badge}
                        className="rounded-full border border-[#E6DDD0] bg-[#FAF6F0] px-2 py-0.5 font-mono text-[10px] text-[#6B5344]"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <DialogPrimitive.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label="Close Ask Another AI dialog"
                >
                  <X className="h-4 w-4" />
                </Button>
              </DialogPrimitive.Close>
            </div>

            {/* Inline Editable Specific Doubt */}
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="external-ai-specific-doubt"
                  className="text-xs font-semibold uppercase tracking-[0.06em] text-[#6B5344]"
                >
                  Specific Doubt (Editable)
                </label>
                <span className="text-[11px] text-[#6B5344]">
                  Updates compiled prompt live
                </span>
              </div>
              <textarea
                id="external-ai-specific-doubt"
                rows={2}
                value={doubtDraft}
                onChange={(e) => setDoubtDraft(e.target.value)}
                placeholder="Describe where you are stuck or what you want the external AI to double-check..."
                className="w-full resize-y rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-3 py-2 text-xs leading-relaxed text-[#2A1C13] placeholder:text-[#6B5344]/60 focus:border-[#B56532] focus:outline-none focus:ring-2 focus:ring-[#B56532]/20"
              />
            </div>

            {/* Live Editable Formatted Prompt Preview */}
            <div className="mt-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="external-ai-prompt-preview"
                  className="text-xs font-semibold uppercase tracking-[0.06em] text-[#6B5344]"
                >
                  Formatted Prompt Preview
                </label>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span
                    className={
                      exceedsUrlLimit
                        ? 'rounded-full border border-[#B56532]/30 bg-[#FAF6F0] px-2 py-0.5 text-[#B56532]'
                        : 'rounded-full border border-[#4A6B50]/25 bg-[#F1F5F0] px-2 py-0.5 text-[#4A6B50]'
                    }
                  >
                    {promptDraft.length.toLocaleString()} chars ·{' '}
                    {exceedsUrlLimit
                      ? 'Exceeds ~1,800 URL limit (copies to clipboard)'
                      : '?q= deep-link ready'}
                  </span>
                </div>
              </div>

              <textarea
                id="external-ai-prompt-preview"
                rows={9}
                value={promptDraft}
                onChange={(e) => {
                  setPromptDraft(e.target.value)
                  setHasManualPromptEdit(true)
                }}
                className="w-full resize-y rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3.5 font-mono text-xs leading-relaxed text-[#2A1C13] focus:border-[#B56532] focus:outline-none focus:ring-2 focus:ring-[#B56532]/20"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void handleCopyFullPrompt()
                    }}
                  >
                    <Copy className="h-3.5 w-3.5 text-[#B56532]" />
                    <span>Copy Full Prompt</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResetPrompt}
                    disabled={!hasManualPromptEdit}
                    className="text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset to Compiled Prompt</span>
                  </Button>
                </div>

                {hasManualPromptEdit && (
                  <span className="font-mono text-[11px] text-[#B56532]">
                    Custom edits active
                  </span>
                )}
              </div>
            </div>

            {/* Honest Status Banner */}
            {status && (
              <div
                role="status"
                aria-live="polite"
                className={
                  status.tone === 'success'
                    ? 'mt-4 flex items-start gap-2 rounded-xl border border-[#4A6B50]/30 bg-[#F1F5F0] px-3.5 py-2.5 text-xs text-[#2A1C13]'
                    : status.tone === 'warning'
                      ? 'mt-4 flex items-start gap-2 rounded-xl border border-[#B56532]/35 bg-[#FAF6F0] px-3.5 py-2.5 text-xs text-[#2A1C13]'
                      : 'mt-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive'
                }
              >
                {status.tone === 'success' ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4A6B50]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B56532]" />
                )}
                <span>{status.message}</span>
              </div>
            )}

            {/* 4 External AI Launch Cards */}
            <div className="mt-5 border-t border-[#E6DDD0] pt-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-[#6B5344]">
                Open in External AI
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {EXTERNAL_AI_TARGETS.map((target) => {
                  const willCopyOnly =
                    !target.supportsPrefill || exceedsUrlLimit
                  const cardSubtitle = !target.supportsPrefill
                    ? target.defaultSubtitle
                    : exceedsUrlLimit
                      ? 'Prompt > 1,800 chars — copies full prompt to clipboard & opens site'
                      : target.defaultSubtitle

                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => {
                        void handleLaunchExternalAi(target)
                      }}
                      className="group flex flex-col items-start gap-1 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/70 p-3 text-left transition-all hover:border-[#B56532] hover:bg-[#FFFDF9] hover:shadow-warm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#2A1C13]">
                          {target.name}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] px-2 py-0.5 font-mono text-[10px] text-[#6B5344] group-hover:border-[#B56532]/40 group-hover:text-[#B56532]">
                          <span>
                            {willCopyOnly ? 'Copy + Open' : '?q= Prefill'}
                          </span>
                          <ExternalLink className="h-3 w-3 text-[#B56532]" />
                        </span>
                      </div>
                      <span className="text-[11px] leading-snug text-[#6B5344]">
                        {cardSubtitle}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}
