import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  createEmptyCategoryCounts,
  OFFICIAL_MISTAKE_CATEGORIES,
  type EnrichedMistakeRecord,
  type EnrichedStudyNote,
  type MistakeRecordRow,
  type MistakeTrackerPageData,
  type StudyNoteRow,
  type StudyNotesPageData,
  type SubjectOption,
  type TopicOption,
} from '@/lib/learning/notes-types'

export {
  createEmptyCategoryCounts,
  OFFICIAL_MISTAKE_CATEGORIES,
  type EnrichedMistakeRecord,
  type EnrichedStudyNote,
  type MistakeRecordRow,
  type MistakeTrackerPageData,
  type StudyNoteRow,
  type StudyNotesPageData,
  type SubjectOption,
  type TopicOption,
}

export async function getStudyNotesPageData(): Promise<StudyNotesPageData> {
  if (!isSupabaseConfigured()) {
    return {
      isConfigured: false,
      isAuthenticated: false,
      userId: null,
      queryError: null,
      notes: [],
      subjects: [],
      topics: [],
    }
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return {
        isConfigured: true,
        isAuthenticated: false,
        userId: null,
        queryError: null,
        notes: [],
        subjects: [],
        topics: [],
      }
    }

    const [notesRes, subjectsRes, topicsRes, flashcardsRes] = await Promise.all([
      supabase
        .from('study_notes')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false }),
      supabase
        .from('subjects')
        .select('id, name, code, board_or_exam')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('topics')
        .select('id, subject_id, name, code')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('flashcards')
        .select('source_note_id')
        .eq('user_id', user.id)
        .not('source_note_id', 'is', null),
    ])

    if (notesRes.error) {
      return {
        isConfigured: true,
        isAuthenticated: true,
        userId: user.id,
        queryError: notesRes.error.message,
        notes: [],
        subjects: subjectsRes.data ?? [],
        topics: topicsRes.data ?? [],
      }
    }

    const subjects = subjectsRes.data ?? []
    const topics = topicsRes.data ?? []

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]))
    const topicMap = new Map(topics.map((t) => [t.id, t.name]))

    const flashcardCountByNote = new Map<string, number>()
    for (const fc of flashcardsRes.data ?? []) {
      if (fc.source_note_id) {
        flashcardCountByNote.set(
          fc.source_note_id,
          (flashcardCountByNote.get(fc.source_note_id) ?? 0) + 1
        )
      }
    }

    const notes: EnrichedStudyNote[] = (notesRes.data ?? []).map((note) => ({
      ...note,
      resolved_subject_name:
        note.subject_name ||
        (note.subject_id ? subjectMap.get(note.subject_id) ?? null : null),
      resolved_topic_name:
        note.topic_name ||
        (note.topic_id ? topicMap.get(note.topic_id) ?? null : null),
      flashcard_count: flashcardCountByNote.get(note.id) ?? 0,
    }))

    return {
      isConfigured: true,
      isAuthenticated: true,
      userId: user.id,
      queryError: null,
      notes,
      subjects,
      topics,
    }
  } catch (err) {
    return {
      isConfigured: true,
      isAuthenticated: false,
      userId: null,
      queryError: err instanceof Error ? err.message : 'Failed to load study notes.',
      notes: [],
      subjects: [],
      topics: [],
    }
  }
}

export async function getMistakeTrackerPageData(): Promise<MistakeTrackerPageData> {
  const emptyCounts = createEmptyCategoryCounts()

  if (!isSupabaseConfigured()) {
    return {
      isConfigured: false,
      isAuthenticated: false,
      userId: null,
      queryError: null,
      records: [],
      subjects: [],
      topics: [],
      categoryCounts: emptyCounts,
      unresolvedCount: 0,
      resolvedCount: 0,
    }
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return {
        isConfigured: true,
        isAuthenticated: false,
        userId: null,
        queryError: null,
        records: [],
        subjects: [],
        topics: [],
        categoryCounts: emptyCounts,
        unresolvedCount: 0,
        resolvedCount: 0,
      }
    }

    const [mistakesRes, subjectsRes, topicsRes] = await Promise.all([
      supabase
        .from('mistake_records')
        .select('*')
        .eq('user_id', user.id)
        .order('is_resolved', { ascending: true })
        .order('last_occurred_at', { ascending: false }),
      supabase
        .from('subjects')
        .select('id, name, code, board_or_exam')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('topics')
        .select('id, subject_id, name, code')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
    ])

    if (mistakesRes.error) {
      return {
        isConfigured: true,
        isAuthenticated: true,
        userId: user.id,
        queryError: mistakesRes.error.message,
        records: [],
        subjects: subjectsRes.data ?? [],
        topics: topicsRes.data ?? [],
        categoryCounts: emptyCounts,
        unresolvedCount: 0,
        resolvedCount: 0,
      }
    }

    const subjects = subjectsRes.data ?? []
    const topics = topicsRes.data ?? []
    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]))
    const topicMap = new Map(topics.map((t) => [t.id, t.name]))

    const records: EnrichedMistakeRecord[] = (mistakesRes.data ?? []).map((rec) => ({
      ...rec,
      resolved_subject_name: rec.subject_id
        ? subjectMap.get(rec.subject_id) ?? null
        : null,
      resolved_topic_name: rec.topic_id
        ? topicMap.get(rec.topic_id) ?? null
        : null,
    }))

    const categoryCounts = createEmptyCategoryCounts()
    let unresolvedCount = 0
    let resolvedCount = 0

    for (const rec of records) {
      if (rec.mistake_category in categoryCounts) {
        categoryCounts[rec.mistake_category] += 1
      }
      if (rec.is_resolved) {
        resolvedCount += 1
      } else {
        unresolvedCount += 1
      }
    }

    return {
      isConfigured: true,
      isAuthenticated: true,
      userId: user.id,
      queryError: null,
      records,
      subjects,
      topics,
      categoryCounts,
      unresolvedCount,
      resolvedCount,
    }
  } catch (err) {
    return {
      isConfigured: true,
      isAuthenticated: false,
      userId: null,
      queryError:
        err instanceof Error ? err.message : 'Failed to load mistake records.',
      records: [],
      subjects: [],
      topics: [],
      categoryCounts: emptyCounts,
      unresolvedCount: 0,
      resolvedCount: 0,
    }
  }
}
