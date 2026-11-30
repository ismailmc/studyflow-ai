import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Database,
  EducationLevel,
  ExplanationStyle,
  Profile,
  QuestionType,
  StudyDocument,
  StudyQuestion,
  StudySession,
  StudySessionMessage,
  Subject,
  TablesUpdate,
  ThinkingMode,
  Topic,
  UserPreferences,
  VoiceTranscript,
} from '@/types/database'
import {
  type McqOptionItem,
  type QuestionAttachmentPreview,
  serializeMcqOptions,
} from './types'

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const STUDY_DOCUMENTS_BUCKET = 'study-documents'
export const MAX_QUESTION_ATTACHMENT_BYTES = 25 * 1024 * 1024 // 25 MB

export const ALLOWED_QUESTION_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const

export function isValidUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value.trim()))
}

export function sanitizeStorageFileName(fileName: string): string {
  const trimmed = fileName.trim() || 'attachment'
  const normalized = trimmed
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return normalized.slice(0, 100) || 'attachment'
}

export function validateQuestionAttachment(
  file: File
):
  | { valid: true; fileType: 'image' | 'pdf'; isPdf: boolean }
  | { valid: false; error: string } {
  if (!file) {
    return { valid: false, error: 'No file selected.' }
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' }
  }

  if (file.size > MAX_QUESTION_ATTACHMENT_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 25 MB maximum upload size.',
    }
  }

  const mime = file.type.toLowerCase()
  const isAllowed = (ALLOWED_QUESTION_MIME_TYPES as readonly string[]).includes(
    mime
  )
  if (!isAllowed) {
    return {
      valid: false,
      error: 'Unsupported file format. Upload PNG, JPEG, WEBP, or PDF.',
    }
  }

  const isPdf = mime === 'application/pdf'
  return {
    valid: true,
    fileType: isPdf ? 'pdf' : 'image',
    isPdf,
  }
}

export interface UploadedQuestionAttachment {
  storagePath: string
  signedUrl: string | null
  document: StudyDocument | null
  isPdf: boolean
}

export async function uploadQuestionAttachment(
  supabase: SupabaseClient<Database>,
  params: {
    userId: string
    file: File
    subjectId?: string | null
    topicId?: string | null
    titleHint?: string
  }
): Promise<UploadedQuestionAttachment> {
  const validation = validateQuestionAttachment(params.file)
  if (!validation.valid) {
    throw new Error(validation.error)
  }

  const sanitizedFileName = sanitizeStorageFileName(params.file.name)
  const storagePath = `${params.userId}/questions/${crypto.randomUUID()}-${sanitizedFileName}`

  const { error: uploadError } = await supabase.storage
    .from(STUDY_DOCUMENTS_BUCKET)
    .upload(storagePath, params.file, {
      contentType: params.file.type,
      upsert: false,
    })

  if (uploadError) {
    throw new Error(
      uploadError.message || 'Failed to upload attachment to storage.'
    )
  }

  const cleanTitle =
    params.titleHint?.trim() ||
    params.file.name.replace(/\.[^.]+$/, '').trim() ||
    'Question Attachment'

  const { data: docRow, error: docError } = await supabase
    .from('study_documents')
    .insert({
      user_id: params.userId,
      subject_id: isValidUuid(params.subjectId) ? params.subjectId : null,
      topic_id: isValidUuid(params.topicId) ? params.topicId : null,
      title: cleanTitle,
      file_name: params.file.name,
      file_type: validation.fileType,
      mime_type: params.file.type,
      file_size_bytes: params.file.size,
      storage_path: storagePath,
      processing_status: 'ready',
    })
    .select('*')
    .single()

  if (docError) {
    // Clean up orphaned object if metadata insert fails
    await supabase.storage.from(STUDY_DOCUMENTS_BUCKET).remove([storagePath])
    throw new Error(
      docError.message || 'Failed to save attachment document record.'
    )
  }

  const signedUrl = await getSignedAttachmentUrl(supabase, storagePath)

  return {
    storagePath,
    signedUrl,
    document: docRow,
    isPdf: validation.isPdf,
  }
}

export async function getSignedAttachmentUrl(
  supabase: SupabaseClient<Database>,
  storagePath: string | null | undefined,
  expiresInSeconds = 7200
): Promise<string | null> {
  if (!storagePath || !storagePath.trim()) {
    return null
  }

  const { data, error } = await supabase.storage
    .from(STUDY_DOCUMENTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds)

  if (error || !data?.signedUrl) {
    return null
  }

  return data.signedUrl
}

export async function removeQuestionAttachmentFromStorage(
  supabase: SupabaseClient<Database>,
  params: {
    userId: string
    storagePath?: string | null
    documentId?: string | null
  }
): Promise<void> {
  if (params.storagePath) {
    await supabase.storage
      .from(STUDY_DOCUMENTS_BUCKET)
      .remove([params.storagePath])
  }

  if (isValidUuid(params.documentId)) {
    await supabase
      .from('study_documents')
      .delete()
      .eq('id', params.documentId)
      .eq('user_id', params.userId)
  }
}

function getIsoDateOffset(daysOffset = 0): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + daysOffset)
  return date.toISOString().slice(0, 10)
}

export async function updateProfileStudyStreak(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<void> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('current_streak_days, longest_streak_days, last_study_date')
    .eq('id', userId)
    .maybeSingle()

  if (!profile) {
    return
  }

  const todayStr = getIsoDateOffset(0)
  const yesterdayStr = getIsoDateOffset(-1)
  const lastDate = profile.last_study_date?.slice(0, 10) ?? null

  let nextCurrent = profile.current_streak_days ?? 0
  if (lastDate === todayStr) {
    nextCurrent = Math.max(1, nextCurrent)
  } else if (lastDate === yesterdayStr) {
    nextCurrent = Math.max(1, nextCurrent + 1)
  } else {
    nextCurrent = 1
  }

  const nextLongest = Math.max(profile.longest_streak_days ?? 0, nextCurrent)

  if (
    lastDate !== todayStr ||
    nextCurrent !== profile.current_streak_days ||
    nextLongest !== profile.longest_streak_days
  ) {
    await supabase
      .from('profiles')
      .update({
        last_study_date: todayStr,
        current_streak_days: nextCurrent,
        longest_streak_days: nextLongest,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId)
  }
}

export interface NewSessionBootstrapData {
  isAuthenticated: boolean
  userId: string | null
  profile: Profile | null
  preferences: UserPreferences | null
  subjects: Subject[]
  topics: Topic[]
}

export async function loadNewSessionBootstrap(
  supabase: SupabaseClient<Database>
): Promise<NewSessionBootstrapData> {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    const [{ data: subjects }, { data: topics }] = await Promise.all([
      supabase
        .from('subjects')
        .select('*')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('topics')
        .select('*')
        .eq('is_official', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
    ])

    return {
      isAuthenticated: false,
      userId: null,
      profile: null,
      preferences: null,
      subjects: subjects ?? [],
      topics: topics ?? [],
    }
  }

  const [
    { data: profile },
    { data: preferences },
    { data: subjects },
    { data: topics },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('subjects')
      .select('*')
      .eq('is_official', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('topics')
      .select('*')
      .eq('is_official', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
  ])

  return {
    isAuthenticated: true,
    userId: user.id,
    profile: profile ?? null,
    preferences: preferences ?? null,
    subjects: subjects ?? [],
    topics: topics ?? [],
  }
}

export interface CreateStudySessionInput {
  userId: string
  title: string
  educationLevel: EducationLevel
  boardOrExam: string
  subjectId: string | null
  subjectName: string | null
  topicId: string | null
  topicName: string | null
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  thinkingLanguage: string
  timeBudgetMinutes: number
  questionText: string
  questionType: QuestionType
  mcqOptions: McqOptionItem[]
  sourceImagePath: string | null
  sourceDocumentId: string | null
}

export function buildAutoSessionTitle(params: {
  subjectName?: string | null
  topicName?: string | null
  boardOrExam?: string | null
}): string {
  const parts = [params.subjectName?.trim(), params.topicName?.trim()].filter(
    Boolean
  )
  if (parts.length > 0) {
    return parts.join(' — ')
  }
  if (params.boardOrExam?.trim()) {
    return `${params.boardOrExam.trim()} Study Session`
  }
  return 'Focused Study Session'
}

export async function createStudySessionWithInitialQuestion(
  supabase: SupabaseClient<Database>,
  input: CreateStudySessionInput
): Promise<{ session: StudySession; initialQuestion: StudyQuestion }> {
  const nowIso = new Date().toISOString()
  const validSubjectId = isValidUuid(input.subjectId) ? input.subjectId : null
  const validTopicId = isValidUuid(input.topicId) ? input.topicId : null
  const validDocId = isValidUuid(input.sourceDocumentId)
    ? input.sourceDocumentId
    : null

  const cleanQuestionText = input.questionText.trim()
  const hasFilledMcq =
    input.questionType === 'mcq' &&
    input.mcqOptions.some((opt) => opt.text.trim().length > 0)
  const hasQuestionContent =
    cleanQuestionText.length > 0 ||
    Boolean(input.sourceImagePath) ||
    Boolean(validDocId) ||
    hasFilledMcq

  const resolvedTitle =
    input.title.trim() ||
    buildAutoSessionTitle({
      subjectName: input.subjectName,
      topicName: input.topicName,
      boardOrExam: input.boardOrExam,
    })

  const safeBudgetMinutes = Math.max(
    1,
    Math.min(180, Math.round(input.timeBudgetMinutes || 10))
  )

  const { data: session, error: sessionError } = await supabase
    .from('study_sessions')
    .insert({
      user_id: input.userId,
      subject_id: validSubjectId,
      topic_id: validTopicId,
      title: resolvedTitle,
      education_level: input.educationLevel,
      board_or_exam: input.boardOrExam || null,
      thinking_mode: input.thinkingMode,
      explanation_style: input.explanationStyle,
      thinking_language: input.thinkingLanguage || 'English',
      time_budget_minutes: safeBudgetMinutes,
      status: 'active',
      is_assisted: input.thinkingMode !== 'solo_focus',
      duration_seconds: 0,
      questions_attempted: hasQuestionContent ? 1 : 0,
      questions_completed: 0,
      started_at: nowIso,
      last_active_at: nowIso,
    })
    .select('*')
    .single()

  if (sessionError || !session) {
    throw new Error(
      sessionError?.message || 'Unable to create study session in Supabase.'
    )
  }

  const { data: initialQuestion, error: questionError } = await supabase
    .from('study_questions')
    .insert({
      session_id: session.id,
      user_id: input.userId,
      subject_id: validSubjectId,
      topic_id: validTopicId,
      question_index: 0,
      question_text: cleanQuestionText,
      question_type: input.questionType,
      options:
        input.questionType === 'mcq'
          ? serializeMcqOptions(input.mcqOptions)
          : null,
      source_image_path: input.sourceImagePath,
      source_document_id: validDocId,
      status: 'in_progress',
      used_hints_count: 0,
      solved_independently: false,
      time_spent_seconds: 0,
      time_budget_seconds: safeBudgetMinutes * 60,
    })
    .select('*')
    .single()

  if (questionError || !initialQuestion) {
    throw new Error(
      questionError?.message || 'Unable to create initial question sheet.'
    )
  }

  // Update streak cleanly without blocking navigation if profile row hasn't synced
  try {
    await updateProfileStudyStreak(supabase, input.userId)
  } catch {
    // Non-fatal streak sync
  }

  return { session, initialQuestion }
}

export interface StudyWorkspaceLoadedData {
  isAuthenticated: boolean
  userId: string | null
  session: StudySession | null
  subject: Subject | null
  topic: Topic | null
  questions: StudyQuestion[]
  messages: StudySessionMessage[]
  transcripts: VoiceTranscript[]
  attachmentsByQuestionId: Record<string, QuestionAttachmentPreview>
}

export async function loadStudySessionWorkspace(
  supabase: SupabaseClient<Database>,
  sessionId: string
): Promise<StudyWorkspaceLoadedData> {
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      isAuthenticated: false,
      userId: null,
      session: null,
      subject: null,
      topic: null,
      questions: [],
      messages: [],
      transcripts: [],
      attachmentsByQuestionId: {},
    }
  }

  if (!isValidUuid(sessionId)) {
    return {
      isAuthenticated: true,
      userId: user.id,
      session: null,
      subject: null,
      topic: null,
      questions: [],
      messages: [],
      transcripts: [],
      attachmentsByQuestionId: {},
    }
  }

  const { data: session } = await supabase
    .from('study_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!session) {
    return {
      isAuthenticated: true,
      userId: user.id,
      session: null,
      subject: null,
      topic: null,
      questions: [],
      messages: [],
      transcripts: [],
      attachmentsByQuestionId: {},
    }
  }

  const [
    subjectResult,
    topicResult,
    questionsResult,
    messagesResult,
    transcriptsResult,
  ] = await Promise.all([
    session.subject_id
      ? supabase
          .from('subjects')
          .select('*')
          .eq('id', session.subject_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    session.topic_id
      ? supabase
          .from('topics')
          .select('*')
          .eq('id', session.topic_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from('study_questions')
      .select('*')
      .eq('session_id', session.id)
      .eq('user_id', user.id)
      .order('question_index', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('study_session_messages')
      .select('*')
      .eq('session_id', session.id)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('voice_transcripts')
      .select('*')
      .eq('session_id', session.id)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
  ])

  const questions = questionsResult.data ?? []
  const docIds = Array.from(
    new Set(
      questions
        .map((q) => q.source_document_id)
        .filter((id): id is string => isValidUuid(id))
    )
  )

  const documentsById = new Map<string, StudyDocument>()
  if (docIds.length > 0) {
    const { data: docs } = await supabase
      .from('study_documents')
      .select('*')
      .in('id', docIds)
      .eq('user_id', user.id)
    ;(docs ?? []).forEach((doc) => {
      documentsById.set(doc.id, doc)
    })
  }

  const attachmentsByQuestionId: Record<string, QuestionAttachmentPreview> = {}
  await Promise.all(
    questions.map(async (q) => {
      const doc = q.source_document_id
        ? (documentsById.get(q.source_document_id) ?? null)
        : null
      const resolvedPath = q.source_image_path ?? doc?.storage_path ?? null
      if (!resolvedPath && !doc) {
        return
      }
      const signedUrl = resolvedPath
        ? await getSignedAttachmentUrl(supabase, resolvedPath)
        : null
      attachmentsByQuestionId[q.id] = {
        storagePath: resolvedPath,
        signedUrl,
        document: doc,
      }
    })
  )

  return {
    isAuthenticated: true,
    userId: user.id,
    session,
    subject: subjectResult.data ?? null,
    topic: topicResult.data ?? null,
    questions,
    messages: messagesResult.data ?? [],
    transcripts: transcriptsResult.data ?? [],
    attachmentsByQuestionId,
  }
}

export function computeSessionQuestionCounts(questions: StudyQuestion[]): {
  questionsAttempted: number
  questionsCompleted: number
} {
  let questionsAttempted = 0
  let questionsCompleted = 0

  for (const q of questions) {
    const hasContent =
      q.question_text.trim().length > 0 ||
      Boolean(q.source_image_path) ||
      Boolean(q.source_document_id) ||
      Boolean(q.student_answer && q.student_answer.trim().length > 0) ||
      q.status !== 'in_progress'

    if (hasContent) {
      questionsAttempted += 1
    }
    if (q.status === 'completed') {
      questionsCompleted += 1
    }
  }

  return { questionsAttempted, questionsCompleted }
}

export async function createStudyQuestionRow(
  supabase: SupabaseClient<Database>,
  params: {
    sessionId: string
    userId: string
    subjectId: string | null
    topicId: string | null
    questionIndex: number
    timeBudgetSeconds: number
    questionType?: QuestionType
  }
): Promise<StudyQuestion> {
  const type = params.questionType ?? 'subjective'
  const { data, error } = await supabase
    .from('study_questions')
    .insert({
      session_id: params.sessionId,
      user_id: params.userId,
      subject_id: isValidUuid(params.subjectId) ? params.subjectId : null,
      topic_id: isValidUuid(params.topicId) ? params.topicId : null,
      question_index: params.questionIndex,
      question_text: '',
      question_type: type,
      options: null,
      status: 'in_progress',
      used_hints_count: 0,
      solved_independently: false,
      time_spent_seconds: 0,
      time_budget_seconds: Math.max(60, params.timeBudgetSeconds),
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Unable to add new question.')
  }

  return data
}

export async function updateStudyQuestionRow(
  supabase: SupabaseClient<Database>,
  questionId: string,
  userId: string,
  patch: TablesUpdate<'study_questions'>
): Promise<StudyQuestion | null> {
  const { data, error } = await supabase
    .from('study_questions')
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq('id', questionId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw new Error(error.message || 'Unable to save question changes.')
  }

  return data ?? null
}

export async function updateStudySessionRow(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  userId: string,
  patch: TablesUpdate<'study_sessions'>
): Promise<StudySession | null> {
  const nowIso = new Date().toISOString()
  const { data, error } = await supabase
    .from('study_sessions')
    .update({
      last_active_at: nowIso,
      ...patch,
      updated_at: nowIso,
    })
    .eq('id', sessionId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle()

  if (error) {
    throw new Error(error.message || 'Unable to update study session.')
  }

  return data ?? null
}
