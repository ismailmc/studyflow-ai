import {
  classifyTimelineBucket,
  createEmptyBucketCounts,
  formatMonospaceDuration,
  formatTotalArchiveDuration,
  HISTORY_TIMELINE_BUCKETS,
  type HistoryTimelineBucket,
  type StudyHistoryData,
  type StudyHistorySessionItem,
  type StudyHistorySubjectOption,
} from '@/components/study/history/history-utils'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import type { QuestionStatus, Subject, Topic } from '@/types/database'

export {
  classifyTimelineBucket,
  createEmptyBucketCounts,
  formatMonospaceDuration,
  formatTotalArchiveDuration,
  HISTORY_TIMELINE_BUCKETS,
  type HistoryTimelineBucket,
  type StudyHistoryData,
  type StudyHistorySessionItem,
  type StudyHistorySubjectOption,
}

export function createEmptyStudyHistoryData(options?: {
  isConfigured?: boolean
  isAuthenticated?: boolean
  queryError?: string | null
}): StudyHistoryData {
  return {
    isConfigured: options?.isConfigured ?? false,
    isAuthenticated: options?.isAuthenticated ?? false,
    queryError: options?.queryError ?? null,
    totalSessions: 0,
    totalStudySeconds: 0,
    bucketCounts: createEmptyBucketCounts(),
    subjectOptions: [],
    sessions: [],
  }
}

/**
 * Loads all real `study_sessions` for the authenticated student ordered by
 * `last_active_at DESC` / `started_at DESC`, enriched with subject/topic metadata,
 * first question preview, transcript count, AI hint/response count, saved notes count,
 * and linked flashcards count. Zero mock data.
 */
export async function getStudyHistoryData(): Promise<StudyHistoryData> {
  if (!isSupabaseConfigured()) {
    return createEmptyStudyHistoryData({
      isConfigured: false,
      isAuthenticated: false,
    })
  }

  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return createEmptyStudyHistoryData({
        isConfigured: true,
        isAuthenticated: false,
      })
    }

    const { data: sessionRows, error: sessionsError } = await supabase
      .from('study_sessions')
      .select('*')
      .eq('user_id', user.id)
      .order('last_active_at', { ascending: false })
      .order('started_at', { ascending: false })

    if (sessionsError) {
      return createEmptyStudyHistoryData({
        isConfigured: true,
        isAuthenticated: true,
        queryError: sessionsError.message,
      })
    }

    if (!sessionRows || sessionRows.length === 0) {
      return createEmptyStudyHistoryData({
        isConfigured: true,
        isAuthenticated: true,
      })
    }

    const sessionIds = sessionRows.map((s) => s.id)
    const subjectIds = Array.from(
      new Set(
        sessionRows
          .map((s) => s.subject_id)
          .filter((id): id is string => Boolean(id))
      )
    )
    const topicIds = Array.from(
      new Set(
        sessionRows
          .map((s) => s.topic_id)
          .filter((id): id is string => Boolean(id))
      )
    )

    const [
      subjectsRes,
      topicsRes,
      questionsRes,
      transcriptsRes,
      assistantMessagesRes,
      notesRes,
    ] = await Promise.all([
      subjectIds.length > 0
        ? supabase
            .from('subjects')
            .select('id, name, board_or_exam')
            .in('id', subjectIds)
        : Promise.resolve({
            data: [] as Pick<Subject, 'id' | 'name' | 'board_or_exam'>[],
          }),
      topicIds.length > 0
        ? supabase
            .from('topics')
            .select('id, name, chapter_number')
            .in('id', topicIds)
        : Promise.resolve({
            data: [] as Pick<Topic, 'id' | 'name' | 'chapter_number'>[],
          }),
      supabase
        .from('study_questions')
        .select(
          'id, session_id, question_index, question_text, status, source_document_id'
        )
        .eq('user_id', user.id)
        .in('session_id', sessionIds)
        .order('question_index', { ascending: true }),
      supabase
        .from('voice_transcripts')
        .select('id, session_id, speaker')
        .eq('user_id', user.id)
        .in('session_id', sessionIds),
      supabase
        .from('study_session_messages')
        .select('id, session_id, role')
        .eq('user_id', user.id)
        .eq('role', 'assistant')
        .in('session_id', sessionIds),
      supabase
        .from('study_notes')
        .select('id, session_id')
        .eq('user_id', user.id)
        .in('session_id', sessionIds),
    ])

    const subjectMap = new Map<
      string,
      Pick<Subject, 'id' | 'name' | 'board_or_exam'>
    >()
    for (const subj of subjectsRes.data ?? []) {
      subjectMap.set(subj.id, subj)
    }

    const topicMap = new Map<
      string,
      Pick<Topic, 'id' | 'name' | 'chapter_number'>
    >()
    for (const top of topicsRes.data ?? []) {
      topicMap.set(top.id, top)
    }

    interface SessionQuestionAgg {
      firstPreview: string | null
      allTexts: string[]
      totalRows: number
      completedRows: number
      documentIds: Set<string>
    }
    const questionsBySession = new Map<string, SessionQuestionAgg>()
    const allSessionDocIds = new Set<string>()

    for (const q of questionsRes.data ?? []) {
      const existing = questionsBySession.get(q.session_id)
      const cleanText = q.question_text?.trim() || ''
      const isCompleted = (q.status as QuestionStatus) === 'completed'

      if (q.source_document_id) {
        allSessionDocIds.add(q.source_document_id)
      }

      if (!existing) {
        const docSet = new Set<string>()
        if (q.source_document_id) docSet.add(q.source_document_id)
        questionsBySession.set(q.session_id, {
          firstPreview: cleanText || null,
          allTexts: cleanText ? [cleanText] : [],
          totalRows: 1,
          completedRows: isCompleted ? 1 : 0,
          documentIds: docSet,
        })
      } else {
        if (!existing.firstPreview && cleanText) {
          existing.firstPreview = cleanText
        }
        if (cleanText) {
          existing.allTexts.push(cleanText)
        }
        existing.totalRows += 1
        if (isCompleted) {
          existing.completedRows += 1
        }
        if (q.source_document_id) {
          existing.documentIds.add(q.source_document_id)
        }
      }
    }

    const transcriptCountBySession = new Map<string, number>()
    for (const tr of transcriptsRes.data ?? []) {
      transcriptCountBySession.set(
        tr.session_id,
        (transcriptCountBySession.get(tr.session_id) ?? 0) + 1
      )
    }

    const aiCountBySession = new Map<string, number>()
    for (const msg of assistantMessagesRes.data ?? []) {
      aiCountBySession.set(
        msg.session_id,
        (aiCountBySession.get(msg.session_id) ?? 0) + 1
      )
    }

    const notesCountBySession = new Map<string, number>()
    const noteIdToSessionId = new Map<string, string>()
    for (const note of notesRes.data ?? []) {
      if (!note.session_id) continue
      notesCountBySession.set(
        note.session_id,
        (notesCountBySession.get(note.session_id) ?? 0) + 1
      )
      noteIdToSessionId.set(note.id, note.session_id)
    }

    const flashcardsCountBySession = new Map<string, number>()
    const noteIds = Array.from(noteIdToSessionId.keys())
    const docIds = Array.from(allSessionDocIds)

    if (noteIds.length > 0 || docIds.length > 0) {
      const [cardsByNoteRes, cardsByDocRes] = await Promise.all([
        noteIds.length > 0
          ? supabase
              .from('flashcards')
              .select('id, source_note_id')
              .eq('user_id', user.id)
              .in('source_note_id', noteIds)
          : Promise.resolve({
              data: [] as Array<{ id: string; source_note_id: string | null }>,
            }),
        docIds.length > 0
          ? supabase
              .from('flashcards')
              .select('id, source_document_id')
              .eq('user_id', user.id)
              .in('source_document_id', docIds)
          : Promise.resolve({
              data: [] as Array<{
                id: string
                source_document_id: string | null
              }>,
            }),
      ])

      const countedCardPerSession = new Map<string, Set<string>>()
      const recordCard = (sessId: string, cardId: string) => {
        let set = countedCardPerSession.get(sessId)
        if (!set) {
          set = new Set<string>()
          countedCardPerSession.set(sessId, set)
        }
        set.add(cardId)
      }

      for (const card of cardsByNoteRes.data ?? []) {
        if (!card.source_note_id) continue
        const sessId = noteIdToSessionId.get(card.source_note_id)
        if (sessId) {
          recordCard(sessId, card.id)
        }
      }

      for (const card of cardsByDocRes.data ?? []) {
        if (!card.source_document_id) continue
        for (const [sessId, qAgg] of questionsBySession.entries()) {
          if (qAgg.documentIds.has(card.source_document_id)) {
            recordCard(sessId, card.id)
          }
        }
      }

      for (const [sessId, set] of countedCardPerSession.entries()) {
        flashcardsCountBySession.set(sessId, set.size)
      }
    }

    const now = new Date()
    const bucketCounts = createEmptyBucketCounts()
    const distinctSubjects = new Map<string, string>()
    let totalStudySeconds = 0

    const sessions: StudyHistorySessionItem[] = sessionRows.map((row) => {
      const subjectInfo = row.subject_id
        ? subjectMap.get(row.subject_id)
        : undefined
      const topicInfo = row.topic_id ? topicMap.get(row.topic_id) : undefined
      const qAgg = questionsBySession.get(row.id)

      const subjectName = subjectInfo?.name ?? null
      const topicName = topicInfo?.name ?? null
      if (row.subject_id && subjectName) {
        distinctSubjects.set(row.subject_id, subjectName)
      }

      const referenceTimestamp = row.last_active_at || row.started_at
      const bucket = classifyTimelineBucket(referenceTimestamp, now)
      bucketCounts[bucket] += 1

      const durationSeconds = Math.max(0, row.duration_seconds ?? 0)
      totalStudySeconds += durationSeconds

      const questionsAttempted = Math.max(
        row.questions_attempted ?? 0,
        qAgg?.totalRows ?? 0
      )
      const questionsCompleted = Math.max(
        row.questions_completed ?? 0,
        qAgg?.completedRows ?? 0
      )

      return {
        id: row.id,
        title: row.title,
        status: row.status,
        thinkingMode: row.thinking_mode,
        explanationStyle: row.explanation_style,
        thinkingLanguage: row.thinking_language,
        isAssisted: row.is_assisted,
        educationLevel: row.education_level,
        boardOrExam: row.board_or_exam ?? subjectInfo?.board_or_exam ?? null,
        subjectId: row.subject_id,
        subjectName,
        topicId: row.topic_id,
        topicName,
        chapterNumber: topicInfo?.chapter_number ?? null,
        durationSeconds,
        timeBudgetMinutes: row.time_budget_minutes,
        questionsAttempted,
        questionsCompleted,
        firstQuestionPreview: qAgg?.firstPreview ?? null,
        searchableQuestionsText: qAgg ? qAgg.allTexts.join(' ') : '',
        transcriptTurnsCount: transcriptCountBySession.get(row.id) ?? 0,
        aiResponsesCount: aiCountBySession.get(row.id) ?? 0,
        savedNotesCount: notesCountBySession.get(row.id) ?? 0,
        flashcardsCount: flashcardsCountBySession.get(row.id) ?? 0,
        learningTakeaway: row.learning_takeaway,
        startedAt: row.started_at,
        endedAt: row.ended_at,
        lastActiveAt: row.last_active_at,
        initialBucket: bucket,
      }
    })

    const subjectOptions: StudyHistorySubjectOption[] = Array.from(
      distinctSubjects.entries()
    )
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label))

    return {
      isConfigured: true,
      isAuthenticated: true,
      queryError: null,
      totalSessions: sessions.length,
      totalStudySeconds,
      bucketCounts,
      subjectOptions,
      sessions,
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unable to query study session history.'
    return createEmptyStudyHistoryData({
      isConfigured: true,
      isAuthenticated: true,
      queryError: message,
    })
  }
}
