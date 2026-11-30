'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  Check,
  Edit3,
  Layers,
  Loader2,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type {
  EnrichedStudyNote,
  SubjectOption,
  TopicOption,
} from '@/lib/learning/notes-types'
import { EmptyWorkspaceState } from '@/components/shell'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface StudyNotesViewProps {
  initialNotes: EnrichedStudyNote[]
  subjects: SubjectOption[]
  topics: TopicOption[]
  userId: string | null
  isAuthenticated: boolean
}

interface NoteFormState {
  title: string
  subjectId: string
  topicId: string
  subjectName: string
  topicName: string
  original_question: string
  my_mistake: string
  why_i_made_the_mistake: string
  correct_concept: string
  important_formula: string
  what_to_remember: string
  revision_question: string
  tagsText: string
}

function emptyNoteForm(): NoteFormState {
  return {
    title: '',
    subjectId: '',
    topicId: '',
    subjectName: '',
    topicName: '',
    original_question: '',
    my_mistake: '',
    why_i_made_the_mistake: '',
    correct_concept: '',
    important_formula: '',
    what_to_remember: '',
    revision_question: '',
    tagsText: '',
  }
}

function noteToFormState(note: EnrichedStudyNote): NoteFormState {
  return {
    title: note.title ?? '',
    subjectId: note.subject_id ?? '',
    topicId: note.topic_id ?? '',
    subjectName: note.resolved_subject_name ?? note.subject_name ?? '',
    topicName: note.resolved_topic_name ?? note.topic_name ?? '',
    original_question: note.original_question ?? '',
    my_mistake: note.my_mistake ?? '',
    why_i_made_the_mistake: note.why_i_made_the_mistake ?? '',
    correct_concept: note.correct_concept ?? '',
    important_formula: note.important_formula ?? '',
    what_to_remember: note.what_to_remember ?? '',
    revision_question: note.revision_question ?? '',
    tagsText: (note.tags ?? []).join(', '),
  }
}

function parseTags(tagsText: string): string[] {
  return tagsText
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 10)
}

export function StudyNotesView({
  initialNotes,
  subjects,
  topics,
  userId,
  isAuthenticated,
}: StudyNotesViewProps) {
  const [notes, setNotes] = useState<EnrichedStudyNote[]>(initialNotes)
  const [searchQuery, setSearchQuery] = useState('')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [topicFilter, setTopicFilter] = useState<string>('all')

  // Create manual note state
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<NoteFormState>(emptyNoteForm)
  const [isCreating, setIsCreating] = useState(false)

  // Inline edit state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<NoteFormState>(emptyNoteForm)
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  // Delete confirmation & flashcard generation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [generatingFlashcardId, setGeneratingFlashcardId] = useState<string | null>(null)
  const [flashcardFeedback, setFlashcardFeedback] = useState<Record<string, string>>({})
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const subjectNameById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )
  const topicNameById = useMemo(
    () => new Map(topics.map((t) => [t.id, t.name])),
    [topics]
  )

  const availableTopicsForFilter = useMemo(() => {
    if (subjectFilter === 'all') return topics
    return topics.filter((t) => t.subject_id === subjectFilter)
  }, [topics, subjectFilter])

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return notes.filter((note) => {
      if (subjectFilter !== 'all') {
        const matchesSubjectId = note.subject_id === subjectFilter
        const selectedName = subjectNameById.get(subjectFilter)?.toLowerCase()
        const matchesSubjectName =
          selectedName &&
          (note.resolved_subject_name ?? '').toLowerCase() === selectedName
        if (!matchesSubjectId && !matchesSubjectName) return false
      }

      if (topicFilter !== 'all') {
        const matchesTopicId = note.topic_id === topicFilter
        const selectedTopicName = topicNameById.get(topicFilter)?.toLowerCase()
        const matchesTopicName =
          selectedTopicName &&
          (note.resolved_topic_name ?? '').toLowerCase() === selectedTopicName
        if (!matchesTopicId && !matchesTopicName) return false
      }

      if (!q) return true

      const searchable = [
        note.title,
        note.resolved_subject_name,
        note.resolved_topic_name,
        note.original_question,
        note.my_mistake,
        note.why_i_made_the_mistake,
        note.correct_concept,
        note.important_formula,
        note.what_to_remember,
        note.revision_question,
        ...(note.tags ?? []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      return searchable.includes(q)
    })
  }, [notes, searchQuery, subjectFilter, topicFilter, subjectNameById, topicNameById])

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !createForm.title.trim()) return
    setErrorBanner(null)
    setIsCreating(true)

    try {
      const supabase = createClient()
      const resolvedSubjectName =
        (createForm.subjectId
          ? subjectNameById.get(createForm.subjectId)
          : createForm.subjectName.trim()) || null
      const resolvedTopicName =
        (createForm.topicId
          ? topicNameById.get(createForm.topicId)
          : createForm.topicName.trim()) || null

      const { data: inserted, error } = await supabase
        .from('study_notes')
        .insert({
          user_id: userId,
          subject_id: createForm.subjectId || null,
          topic_id: createForm.topicId || null,
          subject_name: resolvedSubjectName,
          topic_name: resolvedTopicName,
          title: createForm.title.trim(),
          original_question: createForm.original_question.trim() || null,
          my_mistake: createForm.my_mistake.trim() || null,
          why_i_made_the_mistake: createForm.why_i_made_the_mistake.trim() || null,
          correct_concept: createForm.correct_concept.trim() || null,
          important_formula: createForm.important_formula.trim() || null,
          what_to_remember: createForm.what_to_remember.trim() || null,
          revision_question: createForm.revision_question.trim() || null,
          tags: parseTags(createForm.tagsText),
          is_auto_drafted: false,
        })
        .select('*')
        .single()

      if (error || !inserted) {
        setErrorBanner(error?.message ?? 'Unable to save study note.')
        return
      }

      const enriched: EnrichedStudyNote = {
        ...inserted,
        resolved_subject_name: resolvedSubjectName,
        resolved_topic_name: resolvedTopicName,
        flashcard_count: 0,
      }

      setNotes((prev) => [enriched, ...prev])
      setCreateForm(emptyNoteForm())
      setIsCreateOpen(false)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error saving note.'
      )
    } finally {
      setIsCreating(false)
    }
  }

  const startEditing = (note: EnrichedStudyNote) => {
    setErrorBanner(null)
    setEditingNoteId(note.id)
    setEditForm(noteToFormState(note))
  }

  const handleSaveEdit = async (noteId: string) => {
    if (!userId || !editForm.title.trim()) return
    setErrorBanner(null)
    setIsSavingEdit(true)

    try {
      const supabase = createClient()
      const resolvedSubjectName =
        (editForm.subjectId
          ? subjectNameById.get(editForm.subjectId)
          : editForm.subjectName.trim()) || null
      const resolvedTopicName =
        (editForm.topicId
          ? topicNameById.get(editForm.topicId)
          : editForm.topicName.trim()) || null

      const { data: updated, error } = await supabase
        .from('study_notes')
        .update({
          subject_id: editForm.subjectId || null,
          topic_id: editForm.topicId || null,
          subject_name: resolvedSubjectName,
          topic_name: resolvedTopicName,
          title: editForm.title.trim(),
          original_question: editForm.original_question.trim() || null,
          my_mistake: editForm.my_mistake.trim() || null,
          why_i_made_the_mistake: editForm.why_i_made_the_mistake.trim() || null,
          correct_concept: editForm.correct_concept.trim() || null,
          important_formula: editForm.important_formula.trim() || null,
          what_to_remember: editForm.what_to_remember.trim() || null,
          revision_question: editForm.revision_question.trim() || null,
          tags: parseTags(editForm.tagsText),
        })
        .eq('id', noteId)
        .eq('user_id', userId)
        .select('*')
        .single()

      if (error || !updated) {
        setErrorBanner(error?.message ?? 'Failed to update note.')
        return
      }

      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...updated,
                resolved_subject_name: resolvedSubjectName,
                resolved_topic_name: resolvedTopicName,
                flashcard_count: n.flashcard_count,
              }
            : n
        )
      )
      setEditingNoteId(null)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error updating note.'
      )
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleDeleteNote = async (noteId: string) => {
    if (!userId) return
    setErrorBanner(null)
    setDeletingId(noteId)

    try {
      const supabase = createClient()
      const { error } = await supabase
        .from('study_notes')
        .delete()
        .eq('id', noteId)
        .eq('user_id', userId)

      if (error) {
        setErrorBanner(error.message)
        return
      }

      setNotes((prev) => prev.filter((n) => n.id !== noteId))
      setConfirmDeleteId(null)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error deleting note.'
      )
    } finally {
      setDeletingId(null)
    }
  }

  const handleGenerateFlashcard = async (note: EnrichedStudyNote) => {
    if (!userId) return
    setErrorBanner(null)
    setGeneratingFlashcardId(note.id)

    try {
      const supabase = createClient()
      const front =
        note.revision_question?.trim() ||
        note.original_question?.trim() ||
        note.title
      const backParts = [
        note.correct_concept?.trim(),
        note.important_formula?.trim()
          ? `Formula: ${note.important_formula.trim()}`
          : null,
        note.what_to_remember?.trim()
          ? `Remember: ${note.what_to_remember.trim()}`
          : null,
      ].filter(Boolean)

      const back =
        backParts.join('\n\n') ||
        note.what_to_remember?.trim() ||
        'Review this concept in your study notes.'

      const { error } = await supabase.from('flashcards').insert({
        user_id: userId,
        subject_id: note.subject_id,
        topic_id: note.topic_id,
        source_note_id: note.id,
        front,
        back,
        hint: note.what_to_remember?.trim() || null,
        explanation: note.correct_concept?.trim() || null,
        status: 'new',
      })

      if (error) {
        setErrorBanner(`Could not create flashcard: ${error.message}`)
        return
      }

      setNotes((prev) =>
        prev.map((n) =>
          n.id === note.id
            ? { ...n, flashcard_count: n.flashcard_count + 1 }
            : n
        )
      )
      setFlashcardFeedback((prev) => ({
        ...prev,
        [note.id]: 'Flashcard added to SRS deck',
      }))
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error creating flashcard.'
      )
    } finally {
      setGeneratingFlashcardId(null)
    }
  }

  return (
    <div className="space-y-6">
      {errorBanner && (
        <div className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="ml-3 text-xs underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Filter & Create Controls */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes by title, question, mistake, concept, formula, or tag..."
                className="border-[#E6DDD0] bg-[#FAF6F0] pl-9 text-sm text-[#2A1C13]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by subject"
                value={subjectFilter}
                onChange={(e) => {
                  setSubjectFilter(e.target.value)
                  setTopicFilter('all')
                }}
                className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-xs font-medium text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]/30"
              >
                <option value="all">All Subjects</option>
                {subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-xs font-medium text-[#2A1C13] focus:outline-none focus:ring-2 focus:ring-[#B56532]/30"
              >
                <option value="all">All Topics</option>
                {availableTopicsForFilter.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </select>

              {isAuthenticated && (
                <Button
                  type="button"
                  onClick={() => setIsCreateOpen((prev) => !prev)}
                  className="h-10"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isCreateOpen ? 'Close Form' : 'New Note'}</span>
                </Button>
              )}
            </div>
          </div>

          {notes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B5344]">
              <span className="font-mono">
                Showing {filteredNotes.length} of {notes.length}{' '}
                {notes.length === 1 ? 'note' : 'notes'}
              </span>
              {(searchQuery || subjectFilter !== 'all' || topicFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setSubjectFilter('all')
                    setTopicFilter('all')
                  }}
                  className="font-medium text-[#B56532] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Manual Create Note Form */}
      {isCreateOpen && isAuthenticated && (
        <Card className="border-[#B56532]/40 bg-[#FFFDF9] shadow-warm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-[#2A1C13]">
              <NotebookPen className="h-4 w-4 text-[#B56532]" />
              Create Structured Study Note
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateNote} className="space-y-4">
              <NoteFormFields
                form={createForm}
                setForm={setCreateForm}
                subjects={subjects}
                topics={topics}
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isCreating || !createForm.title.trim()}
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving Note...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Save Study Note</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Empty State vs Notes List */}
      {notes.length === 0 ? (
        <EmptyWorkspaceState
          icon={NotebookPen}
          title="Your study notebook is empty"
          description="After completing a question in a study session, StudyFlow drafts a structured takeaway note that you can refine, save, and turn into spaced-repetition flashcards."
          primaryLabel="Solve a Question"
          primaryHref="/study/new"
          secondaryLabel="Browse Flashcards"
          secondaryHref="/learning/flashcards"
          footnote="0 saved notes across all subjects"
        />
      ) : filteredNotes.length === 0 ? (
        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="py-12 text-center">
            <p className="font-serif text-base font-medium text-[#2A1C13]">
              No study notes match your current filters.
            </p>
            <p className="mt-1 text-sm text-[#6B5344]">
              Try clearing your search query or selecting another subject/topic.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {filteredNotes.map((note) => {
            const isEditing = editingNoteId === note.id
            const isDeleting = deletingId === note.id
            const isGenerating = generatingFlashcardId === note.id

            return (
              <Card
                key={note.id}
                className="border-[#E6DDD0] bg-[#FFFDF9] transition-shadow hover:shadow-warm"
              >
                <CardHeader className="border-b border-[#E6DDD0]/70 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {note.resolved_subject_name && (
                          <Badge variant="secondary">
                            {note.resolved_subject_name}
                          </Badge>
                        )}
                        {note.resolved_topic_name && (
                          <Badge variant="outline">
                            {note.resolved_topic_name}
                          </Badge>
                        )}
                        {note.is_auto_drafted && (
                          <Badge variant="outline" className="gap-1 text-[#B56532]">
                            <Sparkles className="h-3 w-3" />
                            AI Drafted
                          </Badge>
                        )}
                        {note.flashcard_count > 0 && (
                          <Badge variant="success" className="gap-1">
                            <Layers className="h-3 w-3" />
                            {note.flashcard_count}{' '}
                            {note.flashcard_count === 1 ? 'Flashcard' : 'Flashcards'}
                          </Badge>
                        )}
                      </div>

                      <CardTitle className="font-serif text-xl font-semibold text-[#2A1C13]">
                        {note.title}
                      </CardTitle>

                      <p className="font-mono text-[11px] text-[#6B5344]">
                        Updated{' '}
                        {new Date(note.updated_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {note.session_id && (
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/study/${note.session_id}`}>
                            <span>Reopen Session</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isGenerating}
                        onClick={() => void handleGenerateFlashcard(note)}
                      >
                        {isGenerating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Layers className="h-3.5 w-3.5 text-[#B56532]" />
                        )}
                        <span>Generate Flashcard</span>
                      </Button>

                      {!isEditing && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => startEditing(note)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </Button>
                      )}

                      {confirmDeleteId === note.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteNote(note.id)}
                          >
                            {isDeleting ? 'Deleting...' : 'Confirm'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(note.id)}
                          className="text-[#6B5344] hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {flashcardFeedback[note.id] && (
                    <div className="mt-2 flex items-center justify-between rounded-md border border-[#4A6B50]/25 bg-[#F1F5F0] px-3 py-1.5 text-xs text-[#4A6B50]">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Check className="h-3.5 w-3.5" />
                        {flashcardFeedback[note.id]}
                      </span>
                      <Link
                        href="/learning/flashcards"
                        className="font-semibold underline"
                      >
                        Open Flashcards →
                      </Link>
                    </div>
                  )}
                </CardHeader>

                <CardContent className="pt-4">
                  {isEditing ? (
                    <div className="space-y-4">
                      <NoteFormFields
                        form={editForm}
                        setForm={setEditForm}
                        subjects={subjects}
                        topics={topics}
                      />
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEditingNoteId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          disabled={isSavingEdit || !editForm.title.trim()}
                          onClick={() => void handleSaveEdit(note.id)}
                        >
                          {isSavingEdit ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Saving...</span>
                            </>
                          ) : (
                            <>
                              <Check className="h-4 w-4" />
                              <span>Save Changes</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {note.original_question && (
                        <NoteFieldBlock
                          label="01 · Original Question"
                          value={note.original_question}
                          fullWidth
                        />
                      )}
                      {note.my_mistake && (
                        <NoteFieldBlock
                          label="02 · My Mistake"
                          value={note.my_mistake}
                        />
                      )}
                      {note.why_i_made_the_mistake && (
                        <NoteFieldBlock
                          label="03 · Why I Made the Mistake"
                          value={note.why_i_made_the_mistake}
                        />
                      )}
                      {note.correct_concept && (
                        <NoteFieldBlock
                          label="04 · Correct Concept"
                          value={note.correct_concept}
                          highlight="success"
                        />
                      )}
                      {note.important_formula && (
                        <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] p-3.5">
                          <div className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#B56532]">
                            05 · Important Formula
                          </div>
                          <div className="font-mono text-sm text-[#2A1C13]">
                            <MathErrorBoundary fallbackText={note.important_formula}>
                              <MathText text={note.important_formula} />
                            </MathErrorBoundary>
                          </div>
                        </div>
                      )}
                      {note.what_to_remember && (
                        <NoteFieldBlock
                          label="06 · What to Remember"
                          value={note.what_to_remember}
                          highlight="accent"
                        />
                      )}
                      {note.revision_question && (
                        <NoteFieldBlock
                          label="07 · Revision Question"
                          value={note.revision_question}
                          fullWidth
                        />
                      )}

                      {note.tags && note.tags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 md:col-span-2">
                          <Tag className="h-3.5 w-3.5 text-[#6B5344]" />
                          {note.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md border border-[#E6DDD0] bg-[#FAF6F0] px-2 py-0.5 font-mono text-[11px] text-[#6B5344]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function NoteFieldBlock({
  label,
  value,
  fullWidth = false,
  highlight,
}: {
  label: string
  value: string
  fullWidth?: boolean
  highlight?: 'success' | 'accent'
}) {
  const containerClass =
    highlight === 'success'
      ? 'border-[#4A6B50]/25 bg-[#F1F5F0]/75'
      : highlight === 'accent'
        ? 'border-[#B56532]/25 bg-[#FAF6F0]'
        : 'border-[#E6DDD0] bg-[#FAF6F0]/60'

  return (
    <div
      className={`rounded-lg border p-3.5 ${containerClass} ${
        fullWidth ? 'md:col-span-2' : ''
      }`}
    >
      <div className="mb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B5344]">
        {label}
      </div>
      <div className="font-serif text-sm leading-relaxed text-[#2A1C13]">
        <MathErrorBoundary fallbackText={value}>
          <MathText text={value} />
        </MathErrorBoundary>
      </div>
    </div>
  )
}

function NoteFormFields({
  form,
  setForm,
  subjects,
  topics,
}: {
  form: NoteFormState
  setForm: React.Dispatch<React.SetStateAction<NoteFormState>>
  subjects: SubjectOption[]
  topics: TopicOption[]
}) {
  const filteredTopics = form.subjectId
    ? topics.filter((t) => t.subject_id === form.subjectId)
    : topics

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="space-y-1.5 md:col-span-2">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Note Title *
        </Label>
        <Input
          required
          value={form.title}
          onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          placeholder="e.g. Rolling Motion Without Slipping on an Incline"
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">Subject</Label>
        <select
          value={form.subjectId}
          onChange={(e) =>
            setForm((prev) => ({
              ...prev,
              subjectId: e.target.value,
              topicId: '',
            }))
          }
          className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-sm text-[#2A1C13]"
        >
          <option value="">Select subject (optional)</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">Topic</Label>
        <select
          value={form.topicId}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, topicId: e.target.value }))
          }
          className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-sm text-[#2A1C13]"
        >
          <option value="">Select topic (optional)</option>
          {filteredTopics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5 md:col-span-2">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Original Question
        </Label>
        <Textarea
          rows={2}
          value={form.original_question}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, original_question: e.target.value }))
          }
          placeholder="Paste or summarize the original question..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          My Mistake
        </Label>
        <Textarea
          rows={2}
          value={form.my_mistake}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, my_mistake: e.target.value }))
          }
          placeholder="What went wrong in your attempt?"
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Why I Made the Mistake
        </Label>
        <Textarea
          rows={2}
          value={form.why_i_made_the_mistake}
          onChange={(e) =>
            setForm((prev) => ({
              ...prev,
              why_i_made_the_mistake: e.target.value,
            }))
          }
          placeholder="Root cause or misconception..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Correct Concept
        </Label>
        <Textarea
          rows={2}
          value={form.correct_concept}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, correct_concept: e.target.value }))
          }
          placeholder="Accurate principle or reasoning..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Important Formula (KaTeX LaTeX)
        </Label>
        <Textarea
          rows={2}
          value={form.important_formula}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, important_formula: e.target.value }))
          }
          placeholder="e.g. $$a = \frac{g \sin\theta}{1 + I/(MR^2)}$$"
          className="border-[#E6DDD0] bg-[#FAF6F0] font-mono text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          What to Remember
        </Label>
        <Textarea
          rows={2}
          value={form.what_to_remember}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, what_to_remember: e.target.value }))
          }
          placeholder="Key exam-day rule or mental check..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Revision Question
        </Label>
        <Textarea
          rows={2}
          value={form.revision_question}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, revision_question: e.target.value }))
          }
          placeholder="Self-test prompt for spaced repetition..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5 md:col-span-2">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Tags (comma-separated)
        </Label>
        <Input
          value={form.tagsText}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, tagsText: e.target.value }))
          }
          placeholder="e.g. rotational-dynamics, friction, conservation-of-energy"
          className="border-[#E6DDD0] bg-[#FAF6F0] font-mono text-xs"
        />
      </div>
    </div>
  )
}
