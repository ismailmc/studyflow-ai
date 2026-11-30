'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Headphones,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  createManualFlashcard,
  deleteFlashcardById,
  updateManualFlashcard,
  type FlashcardWithMeta,
  type StudyNoteOption,
} from '@/lib/learning/flashcards-queries'
import type { Flashcard, FlashcardStatus, Subject, Topic } from '@/types/database'
import { MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

interface FlashcardsManagerProps {
  userId: string | null
  initialCards: FlashcardWithMeta[]
  subjects: Pick<Subject, 'id' | 'name' | 'board_or_exam' | 'education_level'>[]
  topics: Pick<Topic, 'id' | 'subject_id' | 'name' | 'chapter_number'>[]
  notes: StudyNoteOption[]
}

const STATUS_LABEL: Record<FlashcardStatus, string> = {
  new: 'New',
  learning: 'Learning',
  review: 'Review',
  mastered: 'Mastered',
}

function getStatusBadgeVariant(status: FlashcardStatus) {
  switch (status) {
    case 'mastered':
      return 'success'
    case 'review':
      return 'secondary'
    case 'learning':
      return 'default'
    case 'new':
    default:
      return 'outline'
  }
}

export function FlashcardsManager({
  userId,
  initialCards,
  subjects,
  topics,
  notes,
}: FlashcardsManagerProps) {
  const [cards, setCards] = React.useState<FlashcardWithMeta[]>(initialCards)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [subjectFilter, setSubjectFilter] = React.useState<string>('all')
  const [topicFilter, setTopicFilter] = React.useState<string>('all')
  const [statusFilter, setStatusFilter] = React.useState<string>('all')

  // Manual Create / Edit state
  const [showEditor, setShowEditor] = React.useState(false)
  const [editingCardId, setEditingCardId] = React.useState<string | null>(null)
  const [frontInput, setFrontInput] = React.useState('')
  const [backInput, setBackInput] = React.useState('')
  const [hintInput, setHintInput] = React.useState('')
  const [explanationInput, setExplanationInput] = React.useState('')
  const [formSubjectId, setFormSubjectId] = React.useState<string>('')
  const [formTopicId, setFormTopicId] = React.useState<string>('')
  const [isSavingCard, setIsSavingCard] = React.useState(false)

  // Generate from Study Note / Text drawer state
  const [showGenerator, setShowGenerator] = React.useState(false)
  const [genSourceType, setGenSourceType] = React.useState<'note' | 'text'>(
    notes.length > 0 ? 'note' : 'text'
  )
  const [selectedNoteId, setSelectedNoteId] = React.useState<string>(
    notes[0]?.id ?? ''
  )
  const [customText, setCustomText] = React.useState('')
  const [genSubjectId, setGenSubjectId] = React.useState<string>('')
  const [genTopicId, setGenTopicId] = React.useState<string>('')
  const [genCount, setGenCount] = React.useState<number>(3)
  const [isGenerating, setIsGenerating] = React.useState(false)

  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [feedbackBanner, setFeedbackBanner] = React.useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const subjectMap = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )
  const topicMap = React.useMemo(
    () => new Map(topics.map((t) => [t.id, t.name])),
    [topics]
  )

  const availableTopicsForFilter = React.useMemo(() => {
    if (subjectFilter === 'all') return topics
    return topics.filter((t) => t.subject_id === subjectFilter)
  }, [topics, subjectFilter])

  const availableTopicsForForm = React.useMemo(() => {
    if (!formSubjectId) return topics
    return topics.filter((t) => t.subject_id === formSubjectId)
  }, [topics, formSubjectId])

  const availableTopicsForGen = React.useMemo(() => {
    if (!genSubjectId) return topics
    return topics.filter((t) => t.subject_id === genSubjectId)
  }, [topics, genSubjectId])

  // Real database-backed counts
  const stats = React.useMemo(() => {
    const nowMs = Date.now()
    let dueCount = 0
    let masteredCount = 0
    for (const c of cards) {
      if (new Date(c.next_review_at).getTime() <= nowMs) dueCount += 1
      if (c.status === 'mastered') masteredCount += 1
    }
    return {
      totalCards: cards.length,
      dueCards: dueCount,
      masteredCards: masteredCount,
    }
  }, [cards])

  const filteredCards = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return cards.filter((card) => {
      if (subjectFilter !== 'all' && card.subject_id !== subjectFilter) {
        return false
      }
      if (topicFilter !== 'all' && card.topic_id !== topicFilter) {
        return false
      }
      if (statusFilter === 'due') {
        if (!card.is_due) return false
      } else if (statusFilter !== 'all' && card.status !== statusFilter) {
        return false
      }

      if (!q) return true
      const haystack = [
        card.front,
        card.back,
        card.hint ?? '',
        card.explanation ?? '',
        card.subject_name ?? '',
        card.topic_name ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [cards, subjectFilter, topicFilter, statusFilter, searchQuery])

  function decorateCard(raw: Flashcard): FlashcardWithMeta {
    return {
      ...raw,
      subject_name: raw.subject_id ? subjectMap.get(raw.subject_id) ?? null : null,
      topic_name: raw.topic_id ? topicMap.get(raw.topic_id) ?? null : null,
      is_due: new Date(raw.next_review_at).getTime() <= Date.now(),
    }
  }

  function openCreateEditor() {
    setEditingCardId(null)
    setFrontInput('')
    setBackInput('')
    setHintInput('')
    setExplanationInput('')
    setFormSubjectId(subjectFilter !== 'all' ? subjectFilter : '')
    setFormTopicId(topicFilter !== 'all' ? topicFilter : '')
    setShowGenerator(false)
    setShowEditor(true)
    setFeedbackBanner(null)
  }

  function openEditEditor(card: FlashcardWithMeta) {
    setEditingCardId(card.id)
    setFrontInput(card.front)
    setBackInput(card.back)
    setHintInput(card.hint ?? '')
    setExplanationInput(card.explanation ?? '')
    setFormSubjectId(card.subject_id ?? '')
    setFormTopicId(card.topic_id ?? '')
    setShowGenerator(false)
    setShowEditor(true)
    setFeedbackBanner(null)
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) {
      setFeedbackBanner({
        type: 'error',
        text: 'Please sign in to create or edit flashcards.',
      })
      return
    }
    if (!frontInput.trim() || !backInput.trim()) {
      setFeedbackBanner({
        type: 'error',
        text: 'Both Question (Front) and Answer (Back) are required.',
      })
      return
    }

    setIsSavingCard(true)
    setFeedbackBanner(null)

    try {
      const supabase = createClient()
      if (editingCardId) {
        const updated = await updateManualFlashcard(
          supabase,
          userId,
          editingCardId,
          {
            front: frontInput,
            back: backInput,
            hint: hintInput,
            explanation: explanationInput,
            subjectId: formSubjectId || null,
            topicId: formTopicId || null,
          }
        )
        const decorated = decorateCard(updated)
        setCards((prev) => prev.map((c) => (c.id === updated.id ? decorated : c)))
        setFeedbackBanner({ type: 'success', text: 'Flashcard updated.' })
      } else {
        const created = await createManualFlashcard(supabase, userId, {
          front: frontInput,
          back: backInput,
          hint: hintInput,
          explanation: explanationInput,
          subjectId: formSubjectId || null,
          topicId: formTopicId || null,
        })
        const decorated = decorateCard(created)
        setCards((prev) => [decorated, ...prev])
        setFeedbackBanner({
          type: 'success',
          text: 'Flashcard added to your revision deck.',
        })
      }

      setShowEditor(false)
      setEditingCardId(null)
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save flashcard.',
      })
    } finally {
      setIsSavingCard(false)
    }
  }

  async function handleDeleteCard(cardId: string) {
    if (!userId) return
    setDeletingId(cardId)
    setFeedbackBanner(null)
    try {
      const supabase = createClient()
      await deleteFlashcardById(supabase, userId, cardId)
      setCards((prev) => prev.filter((c) => c.id !== cardId))
      setFeedbackBanner({ type: 'success', text: 'Flashcard deleted.' })
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete flashcard.',
      })
    } finally {
      setDeletingId(null)
    }
  }

  async function handleGenerateCards(e: React.FormEvent) {
    e.preventDefault()
    if (!userId) {
      setFeedbackBanner({
        type: 'error',
        text: 'Please sign in to generate flashcards.',
      })
      return
    }

    if (genSourceType === 'note' && !selectedNoteId) {
      setFeedbackBanner({
        type: 'error',
        text: 'Please select a study note first.',
      })
      return
    }

    if (genSourceType === 'text' && customText.trim().length < 15) {
      setFeedbackBanner({
        type: 'error',
        text: 'Please enter at least 15 characters of study material.',
      })
      return
    }

    setIsGenerating(true)
    setFeedbackBanner(null)

    try {
      const res = await fetch('/api/flashcards/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: genSourceType,
          noteId: genSourceType === 'note' ? selectedNoteId : undefined,
          customText: genSourceType === 'text' ? customText : undefined,
          subjectId: genSubjectId || undefined,
          topicId: genTopicId || undefined,
          count: genCount,
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data?.error?.message || 'Failed to generate flashcards.')
      }

      const generated = (data.cards as Flashcard[]).map(decorateCard)
      setCards((prev) => [...generated, ...prev])
      setShowGenerator(false)
      setCustomText('')
      setFeedbackBanner({
        type: 'success',
        text: `Generated ${generated.length} active-recall flashcard${generated.length === 1 ? '' : 's'}${data.usedFallback ? ' from note fields' : ' with Gemini AI'}.`,
      })
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to generate flashcards.',
      })
    } finally {
      setIsGenerating(false)
    }
  }

  const drillHref = React.useMemo(() => {
    const params = new URLSearchParams()
    if (subjectFilter !== 'all') params.set('subjectId', subjectFilter)
    if (stats.dueCards === 0 && stats.totalCards > 0) params.set('mode', 'all')
    const qs = params.toString()
    return qs ? `/learning/flashcards/review?${qs}` : '/learning/flashcards/review'
  }, [subjectFilter, stats.dueCards, stats.totalCards])

  return (
    <div className="space-y-6">
      {/* Real Database Counts (0 for new accounts) */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-[#FFFDF9]">
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[#6B5344]">Total Cards</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#2A1C13]">
              {stats.totalCards}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-[#FFFDF9]">
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[#6B5344]">
              Awaiting Revision
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#B56532]">
              {stats.dueCards}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-[#FFFDF9]">
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[#6B5344]">Mastered</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#4A6B50]">
              {stats.masteredCards}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] p-4 shadow-warm">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button onClick={openCreateEditor}>
            <Plus className="h-4 w-4" />
            <span>New Flashcard</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setShowEditor(false)
              setShowGenerator((v) => !v)
              setFeedbackBanner(null)
            }}
          >
            <Sparkles className="h-4 w-4 text-[#B56532]" />
            <span>Generate from Study Note</span>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            asChild
            variant={stats.dueCards > 0 ? 'roast' : 'outline'}
            disabled={stats.totalCards === 0}
          >
            <Link href={drillHref}>
              <Headphones className="h-4 w-4" />
              <span>
                {stats.dueCards > 0
                  ? `Start Audio Drill (${stats.dueCards} due)`
                  : stats.totalCards > 0
                    ? 'Practice All Cards'
                    : 'Audio Drill'}
              </span>
            </Link>
          </Button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={cn(
            'flex items-center justify-between rounded-xl border px-4 py-3 text-sm',
            feedbackBanner.type === 'success'
              ? 'border-[#4A6B50]/30 bg-[#F1F5F0] text-[#4A6B50]'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          )}
        >
          <span>{feedbackBanner.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="ml-3 opacity-70 hover:opacity-100"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Manual Create / Edit Panel */}
      {showEditor && (
        <Card className="border-[#B56532]/40 bg-[#FFFDF9]">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="font-serif text-lg text-[#2A1C13]">
              {editingCardId ? 'Edit Flashcard' : 'Create Manual Flashcard'}
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowEditor(false)}
              aria-label="Close editor"
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveCard} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fc-subject">Subject (Optional)</Label>
                  <select
                    id="fc-subject"
                    value={formSubjectId}
                    onChange={(e) => {
                      setFormSubjectId(e.target.value)
                      setFormTopicId('')
                    }}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                  >
                    <option value="">General / Unassigned</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.board_or_exam})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fc-topic">Topic (Optional)</Label>
                  <select
                    id="fc-topic"
                    value={formTopicId}
                    onChange={(e) => setFormTopicId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                  >
                    <option value="">Any Topic</option>
                    {availableTopicsForForm.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fc-front">
                  Question / Prompt (Front) — supports $LaTeX$
                </Label>
                <Textarea
                  id="fc-front"
                  rows={3}
                  value={frontInput}
                  onChange={(e) => setFrontInput(e.target.value)}
                  placeholder="e.g., What is the moment of inertia of a solid sphere about its diameter?"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fc-back">
                  Answer (Back) — supports $LaTeX$
                </Label>
                <Textarea
                  id="fc-back"
                  rows={3}
                  value={backInput}
                  onChange={(e) => setBackInput(e.target.value)}
                  placeholder="e.g., $I = \frac{2}{5}MR^2$"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fc-hint">Hint (Optional)</Label>
                  <Input
                    id="fc-hint"
                    value={hintInput}
                    onChange={(e) => setHintInput(e.target.value)}
                    placeholder="Short directional cue..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="fc-explanation">Explanation (Optional)</Label>
                  <Input
                    id="fc-explanation"
                    value={explanationInput}
                    onChange={(e) => setExplanationInput(e.target.value)}
                    placeholder="Why this works or common pitfall..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowEditor(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingCard}>
                  {isSavingCard && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{editingCardId ? 'Save Changes' : 'Create Card'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Generate from Study Note / Text Panel */}
      {showGenerator && (
        <Card className="border-[#B56532]/40 bg-[#FFFDF9]">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-[#2A1C13]">
              <Sparkles className="h-4 w-4 text-[#B56532]" />
              <span>Generate Active-Recall Flashcards</span>
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowGenerator(false)}
              aria-label="Close generator"
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGenerateCards} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={genSourceType === 'note' ? 'default' : 'outline'}
                  onClick={() => setGenSourceType('note')}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>From Study Note ({notes.length})</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={genSourceType === 'text' ? 'default' : 'outline'}
                  onClick={() => setGenSourceType('text')}
                >
                  <span>From Custom Text</span>
                </Button>
              </div>

              {genSourceType === 'note' ? (
                notes.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#E6DDD0] bg-[#FAF6F0] p-4 text-sm text-[#6B5344]">
                    You don’t have any saved Study Notes yet.{' '}
                    <Link
                      href="/learning/notes"
                      className="font-medium text-[#B56532] underline"
                    >
                      Create a Study Note
                    </Link>{' '}
                    or switch to “From Custom Text”.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="gen-note">Select Study Note</Label>
                    <select
                      id="gen-note"
                      value={selectedNoteId}
                      onChange={(e) => setSelectedNoteId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                    >
                      {notes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title}
                          {n.subject_name ? ` — ${n.subject_name}` : ''}
                          {n.topic_name ? ` (${n.topic_name})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="gen-text">Study Material / Concept Notes</Label>
                  <Textarea
                    id="gen-text"
                    rows={4}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="Paste definitions, derivations, formulas, or key points you want turned into active-recall flashcards..."
                  />
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="gen-subject">Subject Override</Label>
                  <select
                    id="gen-subject"
                    value={genSubjectId}
                    onChange={(e) => {
                      setGenSubjectId(e.target.value)
                      setGenTopicId('')
                    }}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                  >
                    <option value="">Auto / From Note</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="gen-topic">Topic Override</Label>
                  <select
                    id="gen-topic"
                    value={genTopicId}
                    onChange={(e) => setGenTopicId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                  >
                    <option value="">Auto / From Note</option>
                    {availableTopicsForGen.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="gen-count">Number of Cards</Label>
                  <select
                    id="gen-count"
                    value={genCount}
                    onChange={(e) => setGenCount(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} card{n === 1 ? '' : 's'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowGenerator(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={
                    isGenerating || (genSourceType === 'note' && notes.length === 0)
                  }
                >
                  {isGenerating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Generate & Save Cards</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Filters & Search */}
      {cards.length > 0 && (
        <div className="grid gap-3 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] p-4 sm:grid-cols-4">
          <div className="relative sm:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cards..."
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value)
              setTopicFilter('all')
            }}
            className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
          >
            <option value="all">All Topics</option>
            {availableTopicsForFilter.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3 text-sm text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]"
          >
            <option value="all">All Statuses</option>
            <option value="due">Due Now</option>
            <option value="new">New</option>
            <option value="learning">Learning</option>
            <option value="review">Review</option>
            <option value="mastered">Mastered</option>
          </select>
        </div>
      )}

      {/* Cards List or Clean Empty State */}
      {cards.length === 0 ? (
        <Card className="border-dashed border-[#E6DDD0] bg-[#FFFDF9]/95">
          <CardContent className="flex flex-col items-center justify-center px-6 py-12 text-center sm:py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F3ECE1] text-[#B56532] shadow-warm">
              <Layers className="h-6 w-6" />
            </div>
            <h3 className="font-serif text-xl font-semibold text-[#2A1C13]">
              No flashcards created yet
            </h3>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#6B5344]">
              Create your first active-recall card manually or generate a deck
              directly from your saved Study Notes.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button onClick={openCreateEditor}>
                <Plus className="h-4 w-4" />
                <span>Create Flashcard</span>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setShowEditor(false)
                  setShowGenerator(true)
                }}
              >
                <Sparkles className="h-4 w-4" />
                <span>Generate from Study Note</span>
              </Button>
            </div>
            <p className="mt-5 font-mono text-xs text-[#6B5344]">
              SM-2 scheduler active · Default ease factor 2.50
            </p>
          </CardContent>
        </Card>
      ) : filteredCards.length === 0 ? (
        <Card className="bg-[#FFFDF9]">
          <CardContent className="py-10 text-center text-sm text-[#6B5344]">
            No flashcards match your current search or filters.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredCards.map((card) => (
            <Card
              key={card.id}
              className="flex flex-col justify-between bg-[#FFFDF9] transition-shadow hover:shadow-md"
            >
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={getStatusBadgeVariant(card.status)}>
                      {card.status === 'mastered' && (
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                      )}
                      {STATUS_LABEL[card.status]}
                    </Badge>
                    {card.is_due && (
                      <Badge variant="default" className="bg-[#B56532]/90">
                        <Clock className="mr-1 h-3 w-3" />
                        Due
                      </Badge>
                    )}
                    {card.subject_name && (
                      <Badge variant="outline">{card.subject_name}</Badge>
                    )}
                    {card.topic_name && (
                      <Badge variant="outline">{card.topic_name}</Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditEditor(card)}
                      aria-label="Edit flashcard"
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={deletingId === card.id}
                      onClick={() => handleDeleteCard(card.id)}
                      aria-label="Delete flashcard"
                      className="text-[#6B5344] hover:text-destructive"
                    >
                      {deletingId === card.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#E6DDD0]/70 pt-3">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#6B5344]">
                      Front
                    </p>
                    <div className="mt-1 font-serif text-base font-medium leading-relaxed text-[#2A1C13]">
                      <MathText text={card.front} />
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/70 p-3">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#6B5344]">
                      Back
                    </p>
                    <div className="mt-1 font-serif text-sm leading-relaxed text-[#3D281A]">
                      <MathText text={card.back} />
                    </div>
                  </div>

                  {card.hint && (
                    <p className="text-xs text-[#6B5344]">
                      <span className="font-semibold">Hint:</span>{' '}
                      <MathText text={card.hint} />
                    </p>
                  )}
                </div>
              </CardContent>

              <div className="flex items-center justify-between border-t border-[#E6DDD0]/70 bg-[#F3ECE1]/40 px-5 py-2.5 font-mono text-[11px] text-[#6B5344]">
                <span>
                  EF {card.ease_factor.toFixed(2)} · Rep {card.repetitions} ·
                  Int {card.interval_days}d
                </span>
                <span>
                  Next:{' '}
                  {card.is_due
                    ? 'Now'
                    : new Date(card.next_review_at).toLocaleDateString()}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
