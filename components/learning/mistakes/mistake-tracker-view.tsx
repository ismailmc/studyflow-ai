'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  OFFICIAL_MISTAKE_CATEGORIES,
  createEmptyCategoryCounts,
  type EnrichedMistakeRecord,
  type SubjectOption,
  type TopicOption,
} from '@/lib/learning/notes-types'
import { EmptyWorkspaceState } from '@/components/shell'
import { MathErrorBoundary, MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { MistakeCategory } from '@/types/database'

interface MistakeTrackerViewProps {
  initialRecords: EnrichedMistakeRecord[]
  subjects: SubjectOption[]
  topics: TopicOption[]
  userId: string | null
  isAuthenticated: boolean
}

type StatusFilter = 'all' | 'unresolved' | 'resolved'

interface MistakeFormState {
  mistake_category: MistakeCategory
  subjectId: string
  topicId: string
  question_excerpt: string
  what_went_wrong: string
  root_cause: string
  correct_approach: string
}

function emptyMistakeForm(): MistakeFormState {
  return {
    mistake_category: 'Conceptual mistake',
    subjectId: '',
    topicId: '',
    question_excerpt: '',
    what_went_wrong: '',
    root_cause: '',
    correct_approach: '',
  }
}

function recordToFormState(rec: EnrichedMistakeRecord): MistakeFormState {
  return {
    mistake_category: rec.mistake_category,
    subjectId: rec.subject_id ?? '',
    topicId: rec.topic_id ?? '',
    question_excerpt: rec.question_excerpt ?? '',
    what_went_wrong: rec.what_went_wrong ?? '',
    root_cause: rec.root_cause ?? '',
    correct_approach: rec.correct_approach ?? '',
  }
}

export function MistakeTrackerView({
  initialRecords,
  subjects,
  topics,
  userId,
  isAuthenticated,
}: MistakeTrackerViewProps) {
  const [records, setRecords] = useState<EnrichedMistakeRecord[]>(initialRecords)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<MistakeCategory | 'all'>('all')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [topicFilter, setTopicFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  // Manual log state
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<MistakeFormState>(emptyMistakeForm)
  const [isCreating, setIsCreating] = useState(false)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<MistakeFormState>(emptyMistakeForm)
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  // Toggle resolve & delete state
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const subjectNameById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )
  const topicNameById = useMemo(
    () => new Map(topics.map((t) => [t.id, t.name])),
    [topics]
  )

  const categoryCounts = useMemo(() => {
    const counts = createEmptyCategoryCounts()
    for (const rec of records) {
      if (rec.mistake_category in counts) {
        counts[rec.mistake_category] += 1
      }
    }
    return counts
  }, [records])

  const { unresolvedCount, resolvedCount } = useMemo(() => {
    let unresolved = 0
    let resolved = 0
    for (const rec of records) {
      if (rec.is_resolved) resolved += 1
      else unresolved += 1
    }
    return { unresolvedCount: unresolved, resolvedCount: resolved }
  }, [records])

  const availableTopicsForFilter = useMemo(() => {
    if (subjectFilter === 'all') return topics
    return topics.filter((t) => t.subject_id === subjectFilter)
  }, [topics, subjectFilter])

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return records.filter((rec) => {
      if (categoryFilter !== 'all' && rec.mistake_category !== categoryFilter) {
        return false
      }
      if (statusFilter === 'unresolved' && rec.is_resolved) return false
      if (statusFilter === 'resolved' && !rec.is_resolved) return false
      if (subjectFilter !== 'all' && rec.subject_id !== subjectFilter) return false
      if (topicFilter !== 'all' && rec.topic_id !== topicFilter) return false

      if (!q) return true

      const searchable = [
        rec.mistake_category,
        rec.resolved_subject_name,
        rec.resolved_topic_name,
        rec.question_excerpt,
        rec.what_went_wrong,
        rec.root_cause,
        rec.correct_approach,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      return searchable.includes(q)
    })
  }, [
    records,
    searchQuery,
    categoryFilter,
    statusFilter,
    subjectFilter,
    topicFilter,
  ])

  const handleCreateMistake = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || !createForm.what_went_wrong.trim()) return
    setErrorBanner(null)
    setIsCreating(true)

    try {
      const supabase = createClient()
      const nowIso = new Date().toISOString()

      const { data: inserted, error } = await supabase
        .from('mistake_records')
        .insert({
          user_id: userId,
          subject_id: createForm.subjectId || null,
          topic_id: createForm.topicId || null,
          mistake_category: createForm.mistake_category,
          question_excerpt: createForm.question_excerpt.trim() || null,
          what_went_wrong: createForm.what_went_wrong.trim(),
          root_cause: createForm.root_cause.trim() || null,
          correct_approach: createForm.correct_approach.trim() || null,
          occurrence_count: 1,
          is_resolved: false,
          last_occurred_at: nowIso,
        })
        .select('*')
        .single()

      if (error || !inserted) {
        setErrorBanner(error?.message ?? 'Failed to log mistake pattern.')
        return
      }

      const enriched: EnrichedMistakeRecord = {
        ...inserted,
        resolved_subject_name: inserted.subject_id
          ? subjectNameById.get(inserted.subject_id) ?? null
          : null,
        resolved_topic_name: inserted.topic_id
          ? topicNameById.get(inserted.topic_id) ?? null
          : null,
      }

      setRecords((prev) => [enriched, ...prev])
      setCreateForm(emptyMistakeForm())
      setIsCreateOpen(false)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error logging mistake.'
      )
    } finally {
      setIsCreating(false)
    }
  }

  const startEditing = (rec: EnrichedMistakeRecord) => {
    setErrorBanner(null)
    setEditingId(rec.id)
    setEditForm(recordToFormState(rec))
  }

  const handleSaveEdit = async (recordId: string) => {
    if (!userId || !editForm.what_went_wrong.trim()) return
    setErrorBanner(null)
    setIsSavingEdit(true)

    try {
      const supabase = createClient()
      const { data: updated, error } = await supabase
        .from('mistake_records')
        .update({
          mistake_category: editForm.mistake_category,
          subject_id: editForm.subjectId || null,
          topic_id: editForm.topicId || null,
          question_excerpt: editForm.question_excerpt.trim() || null,
          what_went_wrong: editForm.what_went_wrong.trim(),
          root_cause: editForm.root_cause.trim() || null,
          correct_approach: editForm.correct_approach.trim() || null,
        })
        .eq('id', recordId)
        .eq('user_id', userId)
        .select('*')
        .single()

      if (error || !updated) {
        setErrorBanner(error?.message ?? 'Failed to update mistake record.')
        return
      }

      setRecords((prev) =>
        prev.map((r) =>
          r.id === recordId
            ? {
                ...updated,
                resolved_subject_name: updated.subject_id
                  ? subjectNameById.get(updated.subject_id) ?? null
                  : null,
                resolved_topic_name: updated.topic_id
                  ? topicNameById.get(updated.topic_id) ?? null
                  : null,
              }
            : r
        )
      )
      setEditingId(null)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error updating mistake.'
      )
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleToggleResolved = async (rec: EnrichedMistakeRecord) => {
    if (!userId) return
    setErrorBanner(null)
    setTogglingId(rec.id)

    try {
      const supabase = createClient()
      const nextResolved = !rec.is_resolved
      const { data: updated, error } = await supabase
        .from('mistake_records')
        .update({ is_resolved: nextResolved })
        .eq('id', rec.id)
        .eq('user_id', userId)
        .select('*')
        .single()

      if (error || !updated) {
        setErrorBanner(error?.message ?? 'Failed to update status.')
        return
      }

      setRecords((prev) =>
        prev.map((r) =>
          r.id === rec.id
            ? {
                ...updated,
                resolved_subject_name: r.resolved_subject_name,
                resolved_topic_name: r.resolved_topic_name,
              }
            : r
        )
      )
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error toggling status.'
      )
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async (recordId: string) => {
    if (!userId) return
    setErrorBanner(null)
    setDeletingId(recordId)

    try {
      const supabase = createClient()
      const { error } = await supabase
        .from('mistake_records')
        .delete()
        .eq('id', recordId)
        .eq('user_id', userId)

      if (error) {
        setErrorBanner(error.message)
        return
      }

      setRecords((prev) => prev.filter((r) => r.id !== recordId))
      setConfirmDeleteId(null)
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unexpected error deleting mistake.'
      )
    } finally {
      setDeletingId(null)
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

      {/* Interactive 7 Official Mistake Category Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            categoryFilter === 'all'
              ? 'border-[#3D281A] bg-[#3D281A] text-[#FFFDF9]'
              : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344] hover:bg-[#F3ECE1]'
          }`}
        >
          <span>All Categories</span>
          <span className="font-mono">{records.length}</span>
        </button>

        {OFFICIAL_MISTAKE_CATEGORIES.map((category) => {
          const isActive = categoryFilter === category
          const count = categoryCounts[category]
          return (
            <button
              key={category}
              type="button"
              onClick={() =>
                setCategoryFilter((prev) => (prev === category ? 'all' : category))
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                  : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344] hover:bg-[#F3ECE1]'
              }`}
            >
              <span>{category}</span>
              <span className="font-mono opacity-85">· {count}</span>
            </button>
          )
        })}
      </div>

      {/* Search, Filters & Log Mistake Controls */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mistakes by excerpt, root cause, or correct approach..."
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
                className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-xs font-medium text-[#2A1C13]"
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
                className="h-10 rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-xs font-medium text-[#2A1C13]"
              >
                <option value="all">All Topics</option>
                {availableTopicsForFilter.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] p-0.5">
                {(['all', 'unresolved', 'resolved'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                      statusFilter === status
                        ? 'bg-[#3D281A] text-[#FFFDF9]'
                        : 'text-[#6B5344] hover:text-[#2A1C13]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              {isAuthenticated && (
                <Button
                  type="button"
                  onClick={() => setIsCreateOpen((prev) => !prev)}
                  className="h-10"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isCreateOpen ? 'Close Form' : 'Log Mistake'}</span>
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B5344]">
            <span className="font-mono">
              {unresolvedCount} active mistake{' '}
              {unresolvedCount === 1 ? 'pattern' : 'patterns'} · {resolvedCount}{' '}
              resolved
            </span>
            {(searchQuery ||
              categoryFilter !== 'all' ||
              subjectFilter !== 'all' ||
              topicFilter !== 'all' ||
              statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setCategoryFilter('all')
                  setSubjectFilter('all')
                  setTopicFilter('all')
                  setStatusFilter('all')
                }}
                className="font-medium text-[#B56532] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Manual Log Mistake Pattern Form */}
      {isCreateOpen && isAuthenticated && (
        <Card className="border-[#B56532]/40 bg-[#FFFDF9] shadow-warm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-[#2A1C13]">
              <AlertTriangle className="h-4 w-4 text-[#B56532]" />
              Log a Mistake Pattern
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateMistake} className="space-y-4">
              <MistakeFormFields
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
                  disabled={isCreating || !createForm.what_went_wrong.trim()}
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Logging...</span>
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Save Mistake Pattern</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Empty State vs Mistake Records */}
      {records.length === 0 ? (
        <EmptyWorkspaceState
          icon={AlertTriangle}
          title="Zero mistakes logged so far"
          description="Whenever StudyFlow detects a misconception, formula slip, or misread condition during a study session, it logs the pattern here so you can track and resolve recurring errors."
          primaryLabel="Start Problem Practice"
          primaryHref="/study/new"
          secondaryLabel="View Progress Analytics"
          secondaryHref="/progress"
          footnote="0 active mistake patterns · 0 resolved"
        />
      ) : filteredRecords.length === 0 ? (
        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="py-12 text-center">
            <p className="font-serif text-base font-medium text-[#2A1C13]">
              No mistake records match your current filters.
            </p>
            <p className="mt-1 text-sm text-[#6B5344]">
              Try selecting another category, status, or clearing your search query.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredRecords.map((rec) => {
            const isEditing = editingId === rec.id
            const isToggling = togglingId === rec.id
            const isDeleting = deletingId === rec.id
            const isRepeated = rec.occurrence_count > 1

            return (
              <Card
                key={rec.id}
                className={`border-[#E6DDD0] bg-[#FFFDF9] transition-shadow hover:shadow-warm ${
                  rec.is_resolved ? 'opacity-85' : ''
                }`}
              >
                <CardHeader className="border-b border-[#E6DDD0]/70 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={rec.is_resolved ? 'success' : 'default'}
                        >
                          {rec.mistake_category}
                        </Badge>

                        <Badge
                          variant={isRepeated ? 'roast' : 'outline'}
                          className="gap-1 font-mono"
                        >
                          <Repeat className="h-3 w-3" />
                          {rec.occurrence_count}x{' '}
                          {isRepeated ? 'Repeated' : 'Occurrence'}
                        </Badge>

                        {rec.is_resolved ? (
                          <Badge variant="success" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Resolved
                          </Badge>
                        ) : (
                          <Badge variant="outline">Active</Badge>
                        )}

                        {rec.resolved_subject_name && (
                          <Badge variant="secondary">
                            {rec.resolved_subject_name}
                          </Badge>
                        )}
                        {rec.resolved_topic_name && (
                          <Badge variant="outline">
                            {rec.resolved_topic_name}
                          </Badge>
                        )}
                      </div>

                      <p className="font-mono text-[11px] text-[#6B5344]">
                        Last occurred{' '}
                        {new Date(rec.last_occurred_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {rec.session_id && (
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/study/${rec.session_id}`}>
                            <span>Reopen Session</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant={rec.is_resolved ? 'outline' : 'success'}
                        size="sm"
                        disabled={isToggling}
                        onClick={() => void handleToggleResolved(rec)}
                      >
                        {isToggling ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : rec.is_resolved ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reopen</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Mark Resolved</span>
                          </>
                        )}
                      </Button>

                      {!isEditing && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => startEditing(rec)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </Button>
                      )}

                      {confirmDeleteId === rec.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={isDeleting}
                            onClick={() => void handleDelete(rec.id)}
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
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="text-[#6B5344] hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="pt-4">
                  {isEditing ? (
                    <div className="space-y-4">
                      <MistakeFormFields
                        form={editForm}
                        setForm={setEditForm}
                        subjects={subjects}
                        topics={topics}
                      />
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          disabled={isSavingEdit || !editForm.what_went_wrong.trim()}
                          onClick={() => void handleSaveEdit(rec.id)}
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
                    <div className="space-y-3">
                      {rec.question_excerpt && (
                        <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/75 p-3.5">
                          <div className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B5344]">
                            Question Excerpt
                          </div>
                          <div className="font-serif text-sm text-[#2A1C13]">
                            <MathErrorBoundary fallbackText={rec.question_excerpt}>
                              <MathText text={rec.question_excerpt} />
                            </MathErrorBoundary>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/50 p-3.5">
                          <div className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#B56532]">
                            What Went Wrong
                          </div>
                          <div className="font-serif text-sm leading-relaxed text-[#2A1C13]">
                            <MathErrorBoundary fallbackText={rec.what_went_wrong}>
                              <MathText text={rec.what_went_wrong} />
                            </MathErrorBoundary>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/50 p-3.5">
                          <div className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B5344]">
                            Root Cause
                          </div>
                          <div className="font-serif text-sm leading-relaxed text-[#2A1C13]">
                            {rec.root_cause ? (
                              <MathErrorBoundary fallbackText={rec.root_cause}>
                                <MathText text={rec.root_cause} />
                              </MathErrorBoundary>
                            ) : (
                              <span className="text-[#6B5344]">Not specified</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#4A6B50]/25 bg-[#F1F5F0]/75 p-3.5">
                          <div className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4A6B50]">
                            Correct Approach
                          </div>
                          <div className="font-serif text-sm leading-relaxed text-[#2A1C13]">
                            {rec.correct_approach ? (
                              <MathErrorBoundary fallbackText={rec.correct_approach}>
                                <MathText text={rec.correct_approach} />
                              </MathErrorBoundary>
                            ) : (
                              <span className="text-[#6B5344]">Not specified</span>
                            )}
                          </div>
                        </div>
                      </div>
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

function MistakeFormFields({
  form,
  setForm,
  subjects,
  topics,
}: {
  form: MistakeFormState
  setForm: React.Dispatch<React.SetStateAction<MistakeFormState>>
  subjects: SubjectOption[]
  topics: TopicOption[]
}) {
  const filteredTopics = form.subjectId
    ? topics.filter((t) => t.subject_id === form.subjectId)
    : topics

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Mistake Category *
        </Label>
        <select
          value={form.mistake_category}
          onChange={(e) =>
            setForm((prev) => ({
              ...prev,
              mistake_category: e.target.value as MistakeCategory,
            }))
          }
          className="h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 text-sm text-[#2A1C13]"
        >
          {OFFICIAL_MISTAKE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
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

      <div className="space-y-1.5 md:col-span-3">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Question Excerpt
        </Label>
        <Textarea
          rows={2}
          value={form.question_excerpt}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, question_excerpt: e.target.value }))
          }
          placeholder="Optional excerpt of the problem..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          What Went Wrong *
        </Label>
        <Textarea
          required
          rows={3}
          value={form.what_went_wrong}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, what_went_wrong: e.target.value }))
          }
          placeholder="Describe the error or slip..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Root Cause
        </Label>
        <Textarea
          rows={3}
          value={form.root_cause}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, root_cause: e.target.value }))
          }
          placeholder="Why did this mistake happen?"
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-[#3D281A]">
          Correct Approach
        </Label>
        <Textarea
          rows={3}
          value={form.correct_approach}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, correct_approach: e.target.value }))
          }
          placeholder="What to check or apply next time..."
          className="border-[#E6DDD0] bg-[#FAF6F0] font-serif text-sm"
        />
      </div>
    </div>
  )
}
