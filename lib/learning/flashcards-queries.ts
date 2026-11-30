import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Database,
  Flashcard,
  FlashcardRating,
  FlashcardResponseMode,
  FlashcardStatus,
  Subject,
  Topic,
} from '@/types/database'
import { calculateSm2NextReview } from '@/lib/srs/sm2'

export interface FlashcardWithMeta extends Flashcard {
  subject_name: string | null
  topic_name: string | null
  is_due: boolean
}

export interface StudyNoteOption {
  id: string
  title: string
  subject_id: string | null
  topic_id: string | null
  subject_name: string | null
  topic_name: string | null
  correct_concept: string | null
  revision_question: string | null
  created_at: string
}

export interface FlashcardsManagerData {
  cards: FlashcardWithMeta[]
  subjects: Pick<Subject, 'id' | 'name' | 'board_or_exam' | 'education_level'>[]
  topics: Pick<Topic, 'id' | 'subject_id' | 'name' | 'chapter_number'>[]
  notes: StudyNoteOption[]
  stats: {
    totalCards: number
    dueCards: number
    masteredCards: number
  }
}

export interface DueFlashcardsData {
  cards: FlashcardWithMeta[]
  totalDeckCount: number
  dueCount: number
  voiceAutoPlay: boolean
  voiceSpeed: number
}

export async function getFlashcardsManagerData(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<FlashcardsManagerData> {
  const nowMs = Date.now()

  const [cardsRes, subjectsRes, topicsRes, notesRes] = await Promise.all([
    supabase
      .from('flashcards')
      .select('*')
      .eq('user_id', userId)
      .order('next_review_at', { ascending: true })
      .order('created_at', { ascending: false }),
    supabase
      .from('subjects')
      .select('id, name, board_or_exam, education_level')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('topics')
      .select('id, subject_id, name, chapter_number')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('study_notes')
      .select(
        'id, title, subject_id, topic_id, subject_name, topic_name, correct_concept, revision_question, created_at'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  const subjects = subjectsRes.data ?? []
  const topics = topicsRes.data ?? []
  const notes = notesRes.data ?? []

  const subjectMap = new Map(subjects.map((s) => [s.id, s.name]))
  const topicMap = new Map(topics.map((t) => [t.id, t.name]))

  const rawCards = cardsRes.data ?? []
  let dueCards = 0
  let masteredCards = 0

  const cards: FlashcardWithMeta[] = rawCards.map((card) => {
    const isDue = new Date(card.next_review_at).getTime() <= nowMs
    if (isDue) dueCards += 1
    if (card.status === 'mastered') masteredCards += 1

    return {
      ...card,
      subject_name: card.subject_id ? subjectMap.get(card.subject_id) ?? null : null,
      topic_name: card.topic_id ? topicMap.get(card.topic_id) ?? null : null,
      is_due: isDue,
    }
  })

  return {
    cards,
    subjects,
    topics,
    notes,
    stats: {
      totalCards: cards.length,
      dueCards,
      masteredCards,
    },
  }
}

export async function getDueFlashcardsData(
  supabase: SupabaseClient<Database>,
  userId: string,
  options?: {
    subjectId?: string | null
    mode?: string | null
  }
): Promise<DueFlashcardsData> {
  const nowIso = new Date().toISOString()
  const nowMs = Date.now()
  const includeAll = options?.mode === 'all'
  const subjectId = options?.subjectId?.trim() || null

  let queueQuery = supabase
    .from('flashcards')
    .select('*')
    .eq('user_id', userId)
    .order('next_review_at', { ascending: true })
    .order('created_at', { ascending: true })

  if (!includeAll) {
    queueQuery = queueQuery.lte('next_review_at', nowIso)
  }

  if (subjectId) {
    queueQuery = queueQuery.eq('subject_id', subjectId)
  }

  const [queueRes, totalRes, dueCountRes, subjectsRes, topicsRes, prefsRes] =
    await Promise.all([
      queueQuery,
      supabase
        .from('flashcards')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId),
      supabase
        .from('flashcards')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .lte('next_review_at', nowIso),
      supabase.from('subjects').select('id, name'),
      supabase.from('topics').select('id, name'),
      supabase
        .from('user_preferences')
        .select('voice_auto_play, voice_speed')
        .eq('user_id', userId)
        .maybeSingle(),
    ])

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]))
  const topicMap = new Map((topicsRes.data ?? []).map((t) => [t.id, t.name]))

  const cards: FlashcardWithMeta[] = (queueRes.data ?? []).map((card) => ({
    ...card,
    subject_name: card.subject_id ? subjectMap.get(card.subject_id) ?? null : null,
    topic_name: card.topic_id ? topicMap.get(card.topic_id) ?? null : null,
    is_due: new Date(card.next_review_at).getTime() <= nowMs,
  }))

  return {
    cards,
    totalDeckCount: totalRes.count ?? 0,
    dueCount: dueCountRes.count ?? 0,
    voiceAutoPlay: prefsRes.data?.voice_auto_play ?? false,
    voiceSpeed: prefsRes.data?.voice_speed ?? 1.0,
  }
}

export interface UpsertFlashcardInput {
  front: string
  back: string
  hint?: string | null
  explanation?: string | null
  subjectId?: string | null
  topicId?: string | null
}

export async function createManualFlashcard(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: UpsertFlashcardInput
): Promise<Flashcard> {
  const { data, error } = await supabase
    .from('flashcards')
    .insert({
      user_id: userId,
      front: input.front.trim(),
      back: input.back.trim(),
      hint: input.hint?.trim() || null,
      explanation: input.explanation?.trim() || null,
      subject_id: input.subjectId || null,
      topic_id: input.topicId || null,
      status: 'new' satisfies FlashcardStatus,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      lapses: 0,
      next_review_at: new Date().toISOString(),
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create flashcard')
  }

  return data
}

export async function updateManualFlashcard(
  supabase: SupabaseClient<Database>,
  userId: string,
  flashcardId: string,
  input: UpsertFlashcardInput
): Promise<Flashcard> {
  const { data, error } = await supabase
    .from('flashcards')
    .update({
      front: input.front.trim(),
      back: input.back.trim(),
      hint: input.hint?.trim() || null,
      explanation: input.explanation?.trim() || null,
      subject_id: input.subjectId || null,
      topic_id: input.topicId || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', flashcardId)
    .eq('user_id', userId)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Failed to update flashcard')
  }

  return data
}

export async function deleteFlashcardById(
  supabase: SupabaseClient<Database>,
  userId: string,
  flashcardId: string
): Promise<void> {
  const { error } = await supabase
    .from('flashcards')
    .delete()
    .eq('id', flashcardId)
    .eq('user_id', userId)

  if (error) {
    throw new Error(error.message || 'Failed to delete flashcard')
  }
}

export interface SubmitFlashcardReviewInput {
  card: Flashcard
  userId: string
  rating: FlashcardRating
  responseMode: FlashcardResponseMode
  studentAnswer?: string | null
  aiEvaluation?: string | null
  timeTakenSeconds?: number | null
}

export async function submitFlashcardReview(
  supabase: SupabaseClient<Database>,
  input: SubmitFlashcardReviewInput
) {
  const sm2 = calculateSm2NextReview({
    card: {
      easeFactor: input.card.ease_factor,
      intervalDays: input.card.interval_days,
      repetitions: input.card.repetitions,
      lapses: input.card.lapses,
      status: input.card.status,
    },
    rating: input.rating,
  })

  const [updateRes, insertRes] = await Promise.all([
    supabase
      .from('flashcards')
      .update({
        ease_factor: sm2.easeFactor,
        interval_days: sm2.intervalDays,
        repetitions: sm2.repetitions,
        lapses: sm2.lapses,
        status: sm2.status,
        next_review_at: sm2.nextReviewAt,
        last_reviewed_at: sm2.lastReviewedAt,
        updated_at: sm2.lastReviewedAt,
      })
      .eq('id', input.card.id)
      .eq('user_id', input.userId)
      .select('*')
      .single(),
    supabase
      .from('flashcard_reviews')
      .insert({
        flashcard_id: input.card.id,
        user_id: input.userId,
        response_mode: input.responseMode,
        student_answer: input.studentAnswer?.trim() || null,
        ai_evaluation: input.aiEvaluation?.trim() || null,
        rating: sm2.rating,
        quality_score: sm2.qualityScore,
        previous_interval_days: sm2.previousIntervalDays,
        new_interval_days: sm2.intervalDays,
        previous_ease_factor: sm2.previousEaseFactor,
        new_ease_factor: sm2.easeFactor,
        time_taken_seconds:
          typeof input.timeTakenSeconds === 'number' &&
          Number.isFinite(input.timeTakenSeconds)
            ? Math.max(0, Math.round(input.timeTakenSeconds))
            : null,
        reviewed_at: sm2.lastReviewedAt,
      })
      .select('*')
      .single(),
  ])

  if (updateRes.error) {
    throw new Error(updateRes.error.message || 'Failed to update flashcard SM-2 state')
  }
  if (insertRes.error) {
    throw new Error(insertRes.error.message || 'Failed to log flashcard review')
  }

  return {
    updatedCard: updateRes.data,
    reviewRecord: insertRes.data,
    sm2,
  }
}
