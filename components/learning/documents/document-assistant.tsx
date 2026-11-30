'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  FunctionSquare,
  HelpCircle,
  Layers,
  Loader2,
  NotebookPen,
  Quote,
  Send,
  Sparkles,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type {
  DocumentCitation,
  DocumentSubjectOption,
  StudyDocumentListItem,
} from '@/lib/documents/types'
import type { Subject } from '@/types/database'

export type StudyDocumentWithCount = StudyDocumentListItem

export type DocumentChatAction =
  | 'summarize'
  | 'explain_topic'
  | 'extract_formulas'
  | 'practice_questions'
  | 'generate_flashcards'
  | 'revision_notes'
  | 'qa'

export interface DocumentAssistantProps {
  documents: StudyDocumentWithCount[]
  selectedDocumentId: string | null
  subjects?: Array<Subject | DocumentSubjectOption>
  onSelectDocument?: (documentId: string | null) => void
}

interface ActionChipConfig {
  id: DocumentChatAction
  label: string
  description: string
  needsInput: boolean
  placeholder: string
  icon: React.ComponentType<{ className?: string }>
}

const ACTION_CHIPS: ActionChipConfig[] = [
  {
    id: 'summarize',
    label: 'Summarize Chapter',
    description: 'Structured chapter overview with key takeaways',
    needsInput: false,
    placeholder: 'Optional focus (e.g. focus on Section 3)...',
    icon: BookOpen,
  },
  {
    id: 'explain_topic',
    label: 'Explain Topic',
    description: 'Step-by-step grounded explanation of a concept',
    needsInput: true,
    placeholder: 'Which topic or concept should I explain from this document?',
    icon: Sparkles,
  },
  {
    id: 'extract_formulas',
    label: 'Extract Formulas',
    description: 'List equations, laws, and symbol definitions',
    needsInput: false,
    placeholder: 'Optional filter (e.g. thermodynamics formulas)...',
    icon: FunctionSquare,
  },
  {
    id: 'practice_questions',
    label: 'Practice Questions',
    description: 'Exam-style problems grounded in your notes',
    needsInput: false,
    placeholder: 'Optional focus (e.g. numerical problems only)...',
    icon: HelpCircle,
  },
  {
    id: 'generate_flashcards',
    label: 'Generate Flashcards',
    description: 'Create & save SM-2 flashcards to your deck',
    needsInput: false,
    placeholder: 'Optional topic focus for flashcards...',
    icon: Layers,
  },
  {
    id: 'revision_notes',
    label: 'Revision Notes',
    description: 'Auto-draft & save structured study notes',
    needsInput: false,
    placeholder: 'Optional section or focus for revision notes...',
    icon: NotebookPen,
  },
  {
    id: 'qa',
    label: 'Grounded Q&A',
    description: 'Ask any question — strictly cited from your pages',
    needsInput: true,
    placeholder: 'Ask a question about this document...',
    icon: Quote,
  },
]

interface AssistantTurn {
  id: string
  action: DocumentChatAction
  query: string
  documentTitle: string
  supported: boolean
  warning: string | null
  answer: string
  citations: DocumentCitation[]
  generatedFlashcardsCount: number
  generatedNotesCount: number
  usedFallbackSearch: boolean
  createdAt: string
}

function CitationBadgeCard({ citation }: { citation: DocumentCitation }) {
  const [expanded, setExpanded] = useState(false)
  const pageText =
    citation.pageNumber !== null ? `Page ${citation.pageNumber}` : 'Page N/A'
  const similarityPct =
    typeof citation.similarity === 'number'
      ? `${Math.round(citation.similarity * 100)}% match`
      : null

  return (
    <div className="rounded-lg border border-sand bg-parchment/60 transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-roast hover:bg-parchment"
      >
        <span className="flex flex-wrap items-center gap-1.5 font-mono">
          <FileText className="h-3.5 w-3.5 shrink-0 text-caramel" />
          <span className="font-semibold">
            {pageText} · Chunk #{citation.chunkIndex}
          </span>
          {similarityPct && (
            <span className="rounded bg-ivory px-1.5 py-0.5 text-[11px] text-mocha border border-sand">
              {similarityPct}
            </span>
          )}
          <span className="text-mocha truncate max-w-[180px]">
            · {citation.documentTitle}
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-mocha" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-mocha" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-sand bg-ivory/80 px-3 py-2 text-xs leading-relaxed text-espresso">
          <p className="font-serif italic text-mocha">
            &ldquo;{citation.excerpt}&rdquo;
          </p>
        </div>
      )}
    </div>
  )
}

export function DocumentAssistant({
  documents,
  selectedDocumentId,
  subjects = [],
  onSelectDocument,
}: DocumentAssistantProps) {
  const [activeAction, setActiveAction] = useState<DocumentChatAction>('qa')
  const [queryInput, setQueryInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [turns, setTurns] = useState<AssistantTurn[]>([])

  const readyDocuments = useMemo(
    () => documents.filter((doc) => doc.processing_status === 'ready'),
    [documents]
  )

  const selectedDoc = useMemo(
    () => documents.find((doc) => doc.id === selectedDocumentId) ?? null,
    [documents, selectedDocumentId]
  )

  const activeChip = useMemo(
    () => ACTION_CHIPS.find((c) => c.id === activeAction) ?? ACTION_CHIPS[6],
    [activeAction]
  )

  const subjectName = useMemo(() => {
    if (!selectedDoc?.subject_id) return selectedDoc?.subject_name ?? null
    const found = subjects.find((s) => s.id === selectedDoc.subject_id)
    return found?.name ?? selectedDoc.subject_name ?? null
  }, [selectedDoc, subjects])

  async function runDocumentAction(
    actionToRun: DocumentChatAction,
    customQuery?: string
  ) {
    if (isLoading) return

    const chip = ACTION_CHIPS.find((c) => c.id === actionToRun) ?? ACTION_CHIPS[6]
    const trimmed = (customQuery ?? queryInput).trim()

    if (chip.needsInput && !trimmed) {
      setErrorMessage(
        actionToRun === 'explain_topic'
          ? 'Please enter the topic you want explained from the document.'
          : 'Please enter a question to ask your document.'
      )
      return
    }

    if (readyDocuments.length === 0) {
      setErrorMessage(
        'Upload and index at least one document before asking the Document AI Assistant.'
      )
      return
    }

    setErrorMessage(null)
    setIsLoading(true)

    try {
      const response = await fetch('/api/documents/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: selectedDoc?.id ?? null,
          action: actionToRun,
          query: trimmed,
          saveGeneratedItems: true,
          subjectId: selectedDoc?.subject_id ?? null,
          topicId: selectedDoc?.topic_id ?? null,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.ok) {
        setErrorMessage(
          data?.error?.message ||
            'Could not complete the document query. Please try again.'
        )
        return
      }

      const newTurn: AssistantTurn = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        action: actionToRun,
        query: trimmed || chip.label,
        documentTitle: selectedDoc?.title ?? 'All Indexed Documents',
        supported: Boolean(data.supported),
        warning: data.warning ?? null,
        answer: data.answer ?? '',
        citations: Array.isArray(data.citations) ? data.citations : [],
        generatedFlashcardsCount: Number(data.generatedFlashcardsCount ?? 0),
        generatedNotesCount: Number(data.generatedNotesCount ?? 0),
        usedFallbackSearch: Boolean(data.usedFallbackSearch),
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }

      setTurns((prev) => [newTurn, ...prev])
      if (chip.needsInput) {
        setQueryInput('')
      }
    } catch {
      setErrorMessage('Network error while contacting StudyFlow Document AI.')
    } finally {
      setIsLoading(false)
    }
  }

  function handleChipClick(chip: ActionChipConfig) {
    setActiveAction(chip.id)
    setErrorMessage(null)
    if (!chip.needsInput && readyDocuments.length > 0) {
      void runDocumentAction(chip.id, '')
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    void runDocumentAction(activeAction)
  }

  return (
    <div className="flex flex-col rounded-xl border border-sand bg-ivory shadow-warm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand bg-parchment/50 px-5 py-4 rounded-t-xl">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-caramel" />
            <h2 className="text-base font-semibold text-espresso">
              Citation-Backed Document AI Assistant
            </h2>
          </div>
          <p className="text-xs text-mocha">
            Strictly grounded in your indexed passages — never fabricates citations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedDoc ? (
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="border-sand bg-ivory text-roast font-medium max-w-[240px] truncate"
              >
                <FileText className="mr-1.5 h-3 w-3 text-caramel shrink-0" />
                {selectedDoc.title}
              </Badge>
              {subjectName && (
                <Badge className="bg-parchment text-mocha border border-sand hover:bg-parchment">
                  {subjectName}
                </Badge>
              )}
              {onSelectDocument && (
                <button
                  type="button"
                  onClick={() => onSelectDocument(null)}
                  className="text-xs text-mocha underline hover:text-espresso"
                >
                  Search all
                </button>
              )}
            </div>
          ) : (
            <Badge
              variant="outline"
              className="border-sand bg-ivory text-mocha"
            >
              Searching all {readyDocuments.length} ready document
              {readyDocuments.length === 1 ? '' : 's'}
            </Badge>
          )}
        </div>
      </div>

      {/* Action Chips */}
      <div className="border-b border-sand bg-cream/60 px-5 py-3.5">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-mocha">
          Study Actions
        </div>
        <div className="flex flex-wrap gap-2">
          {ACTION_CHIPS.map((chip) => {
            const Icon = chip.icon
            const isSelected = activeAction === chip.id
            return (
              <button
                key={chip.id}
                type="button"
                disabled={isLoading}
                onClick={() => handleChipClick(chip)}
                title={chip.description}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                  isSelected
                    ? 'border-caramel bg-caramel text-ivory shadow-warm'
                    : 'border-sand bg-ivory text-roast hover:border-caramel/50 hover:bg-parchment/70',
                  isLoading && 'opacity-60 cursor-not-allowed'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{chip.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Query Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="border-b border-sand bg-ivory px-5 py-3.5"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={activeChip.placeholder}
              disabled={isLoading}
              className="w-full rounded-lg border border-sand bg-cream px-3.5 py-2.5 text-sm text-espresso placeholder:text-mocha/60 focus:border-caramel focus:outline-none focus:ring-1 focus:ring-caramel"
            />
          </div>
          <Button
            type="submit"
            disabled={isLoading || readyDocuments.length === 0}
            className="bg-caramel text-ivory hover:bg-roast shrink-0"
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />
                {activeChip.needsInput ? 'Ask Document' : `Run ${activeChip.label}`}
              </>
            )}
          </Button>
        </div>

        {errorMessage && (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-caramel/40 bg-caramel/10 px-3 py-2 text-xs text-roast">
            <AlertTriangle className="h-4 w-4 shrink-0 text-caramel" />
            <span>{errorMessage}</span>
          </div>
        )}
      </form>

      {/* Response Feed */}
      <div className="p-5 space-y-5 max-h-[680px] overflow-y-auto">
        {turns.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-sand bg-cream/60 px-6 py-10 text-center">
            <BookOpen className="mb-3 h-8 w-8 text-caramel/70" />
            <p className="font-serif text-base font-medium text-espresso">
              {readyDocuments.length === 0
                ? 'Upload a PDF, DOCX, PPTX, image, or TXT note to begin'
                : 'Select an action chip or ask a grounded question'}
            </p>
            <p className="mt-1 max-w-md text-xs text-mocha">
              Every answer is retrieved from your indexed chunks via pgvector similarity
              search and tagged with exact page &amp; chunk citations.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <article
              key={turn.id}
              className="rounded-xl border border-sand bg-cream/50 p-4 shadow-warm space-y-3.5"
            >
              {/* Turn Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand/80 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-parchment text-roast border border-sand hover:bg-parchment">
                    {ACTION_CHIPS.find((c) => c.id === turn.action)?.label ??
                      turn.action}
                  </Badge>
                  <span className="text-xs font-medium text-espresso">
                    {turn.query}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-mocha">
                  {turn.documentTitle} · {turn.createdAt}
                </span>
              </div>

              {/* Unsupported Warning Banner */}
              {(!turn.supported || turn.warning) && (
                <div className="flex items-start gap-2.5 rounded-lg border border-caramel/50 bg-caramel/10 px-3.5 py-2.5 text-xs text-roast">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-caramel" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-espresso">
                      Not Supported by Document
                    </p>
                    <p className="text-mocha leading-relaxed">
                      {turn.warning ||
                        'The uploaded document does not contain enough information to answer this question.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Generated Items Persistence Banners */}
              {turn.generatedFlashcardsCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage/30 bg-sage-surface px-3.5 py-2 text-xs text-sage">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Saved {turn.generatedFlashcardsCount} new flashcard
                    {turn.generatedFlashcardsCount === 1 ? '' : 's'} to your deck.
                  </span>
                  <Link
                    href="/learning/flashcards"
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-espresso"
                  >
                    Open Flashcards
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              {turn.generatedNotesCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sage/30 bg-sage-surface px-3.5 py-2 text-xs text-sage">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Auto-drafted &amp; saved revision note to My Learning.
                  </span>
                  <Link
                    href="/learning/notes"
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-espresso"
                  >
                    View Study Notes
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}

              {/* Answer Body (Lora + MathText) */}
              <div className="font-serif text-[15px] leading-relaxed text-espresso">
                <MathErrorBoundary fallbackText={turn.answer}>
                  <MathText text={turn.answer} />
                </MathErrorBoundary>
              </div>

              {/* Source Citation Badges */}
              {turn.citations.length > 0 && (
                <div className="space-y-2 border-t border-sand/80 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-mocha">
                      Source Citations ({turn.citations.length})
                    </span>
                    {turn.usedFallbackSearch && (
                      <span className="font-mono text-[10px] text-mocha">
                        Chapter chunk order fallback
                      </span>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {turn.citations.map((citation) => (
                      <CitationBadgeCard
                        key={citation.chunkId}
                        citation={citation}
                      />
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  )
}
