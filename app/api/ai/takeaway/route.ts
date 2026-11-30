import { NextResponse, type NextRequest } from 'next/server'
import { GoogleGenAI, Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import type { MistakeCategory } from '@/types/database'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const OFFICIAL_MISTAKE_CATEGORIES: readonly MistakeCategory[] = [
  'Conceptual mistake',
  'Formula mistake',
  'Calculation mistake',
  'Misreading the question',
  'Incorrect assumption',
  'Logical reasoning error',
  'Careless mistake',
] as const

const VALID_MISTAKE_CATEGORY_SET = new Set<string>(OFFICIAL_MISTAKE_CATEGORIES)

interface TakeawayRequestBody {
  sessionId: string
  questionId?: string
  saveToDatabase?: boolean
  originalQuestion?: string
  studentAttempt?: string
  reasoningTranscript?: string
  aiHints?: string
  subjectId?: string
  topicId?: string
  subjectName?: string
  topicName?: string
}

interface DraftedTakeawayPayload {
  title: string
  subject: string
  topic: string
  original_question: string
  my_mistake: string
  why_i_made_the_mistake: string
  correct_concept: string
  important_formula: string
  what_to_remember: string
  revision_question: string
  tags: string[]
  has_mistake: boolean
  mistake_category: MistakeCategory
  what_went_wrong: string
  root_cause: string
  correct_approach: string
}

const TAKEAWAY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Concise, descriptive title for the study note (5-10 words).',
    },
    subject: {
      type: Type.STRING,
      description: 'Subject name (e.g., Physics, Calculus, Organic Chemistry).',
    },
    topic: {
      type: Type.STRING,
      description: 'Topic or chapter name.',
    },
    original_question: {
      type: Type.STRING,
      description: 'The original problem or question statement, preserving LaTeX math.',
    },
    my_mistake: {
      type: Type.STRING,
      description:
        'Specific mistake or stumbling point the student made (or "No major mistake — solved cleanly" if none).',
    },
    why_i_made_the_mistake: {
      type: Type.STRING,
      description:
        'Underlying reason or misconception behind the mistake (or key hesitation if solved cleanly).',
    },
    correct_concept: {
      type: Type.STRING,
      description:
        'Clear explanation of the accurate concept, principle, or theorem.',
    },
    important_formula: {
      type: Type.STRING,
      description:
        'Key formula(s) in valid KaTeX LaTeX wrapped in $...$ or $$...$$ (or empty string if non-mathematical).',
    },
    what_to_remember: {
      type: Type.STRING,
      description:
        'Actionable exam/revision takeaway rule the student should remember next time.',
    },
    revision_question: {
      type: Type.STRING,
      description:
        'A crisp self-test revision question (with LaTeX if needed) to verify recall later.',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2-5 short lowercase concept tags.',
    },
    has_mistake: {
      type: Type.BOOLEAN,
      description:
        'True if the student made an identifiable mistake, misconception, or error during the session.',
    },
    mistake_category: {
      type: Type.STRING,
      enum: [...OFFICIAL_MISTAKE_CATEGORIES],
      description: 'Strictly one of the 7 official StudyFlow mistake categories.',
    },
    what_went_wrong: {
      type: Type.STRING,
      description: 'Concise summary of what went wrong in the attempt.',
    },
    root_cause: {
      type: Type.STRING,
      description: 'Deep root cause of the error so it can be prevented next time.',
    },
    correct_approach: {
      type: Type.STRING,
      description: 'Step-by-step correct mental model or approach to use.',
    },
  },
  required: [
    'title',
    'subject',
    'topic',
    'original_question',
    'my_mistake',
    'why_i_made_the_mistake',
    'correct_concept',
    'important_formula',
    'what_to_remember',
    'revision_question',
    'tags',
    'has_mistake',
    'mistake_category',
    'what_went_wrong',
    'root_cause',
    'correct_approach',
  ],
}

const takeawayBodySchema = z.object({
  sessionId: z.string().trim().uuid('Valid sessionId (UUID) is required.'),
  questionId: z
    .string()
    .trim()
    .uuid('Invalid questionId: expected a UUID.')
    .nullable()
    .optional(),
  saveToDatabase: z.boolean().optional(),
  originalQuestion: z.string().max(12_000).optional(),
  studentAttempt: z.string().max(12_000).optional(),
  reasoningTranscript: z.string().max(24_000).optional(),
  aiHints: z.string().max(12_000).optional(),
  subjectId: z.string().trim().uuid().nullable().optional(),
  topicId: z.string().trim().uuid().nullable().optional(),
  subjectName: z.string().max(160).optional(),
  topicName: z.string().max(160).optional(),
})

function jsonError(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
  issues?: Array<{ path: string; message: string }>
) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(issues && issues.length > 0 ? { issues } : {}),
      },
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ...(headers ?? {}),
      },
    }
  )
}

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

function normalizeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function normalizeMistakeCategory(value: unknown): MistakeCategory {
  if (typeof value === 'string' && VALID_MISTAKE_CATEGORY_SET.has(value)) {
    return value as MistakeCategory
  }
  return 'Conceptual mistake'
}

export async function POST(request: NextRequest) {
  let rateHeaders: Record<string, string> = {}

  try {
    if (!isSupabaseConfigured()) {
      return jsonError(
        503,
        'SUPABASE_UNCONFIGURED',
        'Supabase is not configured on the server.'
      )
    }

    // 1. Authenticate user
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return jsonError(
        401,
        'UNAUTHORIZED',
        'You must be signed in to draft structured study notes.'
      )
    }

    // 2. Enforce sliding-window rate limit
    const rateKey = resolveRateLimitKey(request, user.id)
    const rateResult = checkGuidanceRateLimit(rateKey, {
      maxRequests: 15,
      windowMs: 60_000,
    })
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many takeaway requests. Please wait ${rateResult.retryAfterSeconds}s before trying again.`,
        rateHeaders
      )
    }

    // 3. Parse & validate request body
    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return jsonError(400, 'BAD_REQUEST', 'Malformed JSON request body.', rateHeaders)
    }

    const parsedBody = takeawayBodySchema.safeParse(rawBody)
    if (!parsedBody.success) {
      return jsonError(
        400,
        'BAD_REQUEST',
        parsedBody.error.issues[0]?.message || 'Invalid takeaway request payload.',
        rateHeaders,
        parsedBody.error.issues.map((issue) => ({
          path: issue.path.join('.') || 'body',
          message: issue.message,
        }))
      )
    }

    const body = parsedBody.data as TakeawayRequestBody

    // 4. Verify GEMINI_API_KEY
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
      return jsonError(
        503,
        'AI_UNCONFIGURED',
        'Server-side Gemini AI is not configured yet. Add GEMINI_API_KEY to .env.local to draft structured notes.',
        rateHeaders
      )
    }

    // 5. Fetch real session, questions, transcripts, and messages for user.id
    const sessionId = body.sessionId.trim()
    const { data: sessionRow, error: sessionError } = await supabase
      .from('study_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (sessionError || !sessionRow) {
      return jsonError(
        404,
        'NOT_FOUND',
        'Study session not found or you do not have permission to access it.',
        rateHeaders
      )
    }

    const [questionsRes, transcriptsRes, messagesRes] = await Promise.all([
      supabase
        .from('study_questions')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', user.id)
        .order('question_index', { ascending: true }),
      supabase
        .from('voice_transcripts')
        .select('id, question_id, speaker, raw_transcript, normalized_transcript, interaction_signal, created_at')
        .eq('session_id', sessionId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('study_session_messages')
        .select('id, question_id, role, message_type, content, created_at')
        .eq('session_id', sessionId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true }),
    ])

    const questions = questionsRes.data ?? []
    const targetQuestion =
      (body.questionId
        ? questions.find((q) => q.id === body.questionId)
        : undefined) ?? questions[0]

    const resolvedQuestionId = body.questionId?.trim() || targetQuestion?.id || null
    const resolvedSubjectId =
      (isValidUuid(body.subjectId) ? body.subjectId.trim() : null) ??
      targetQuestion?.subject_id ??
      sessionRow.subject_id ??
      null
    const resolvedTopicId =
      (isValidUuid(body.topicId) ? body.topicId.trim() : null) ??
      targetQuestion?.topic_id ??
      sessionRow.topic_id ??
      null

    let resolvedSubjectName = normalizeString(body.subjectName)
    let resolvedTopicName = normalizeString(body.topicName)

    if (!resolvedSubjectName && resolvedSubjectId) {
      const { data: subjectRow } = await supabase
        .from('subjects')
        .select('name')
        .eq('id', resolvedSubjectId)
        .maybeSingle()
      if (subjectRow?.name) resolvedSubjectName = subjectRow.name
    }

    if (!resolvedTopicName && resolvedTopicId) {
      const { data: topicRow } = await supabase
        .from('topics')
        .select('name')
        .eq('id', resolvedTopicId)
        .maybeSingle()
      if (topicRow?.name) resolvedTopicName = topicRow.name
    }

    const relevantTranscripts = (transcriptsRes.data ?? []).filter((t) =>
      resolvedQuestionId ? !t.question_id || t.question_id === resolvedQuestionId : true
    )
    const relevantMessages = (messagesRes.data ?? []).filter((m) =>
      resolvedQuestionId ? !m.question_id || m.question_id === resolvedQuestionId : true
    )

    const transcriptText = relevantTranscripts
      .map((t) => `[${t.speaker}] ${t.normalized_transcript ?? t.raw_transcript}`)
      .join('\n')

    const messagesText = relevantMessages
      .map((m) => `[${m.role} / ${m.message_type}] ${m.content}`)
      .join('\n')

    const originalQuestionContext =
      normalizeString(body.originalQuestion) ||
      targetQuestion?.question_text ||
      sessionRow.title
    const studentAttemptContext =
      normalizeString(body.studentAttempt) || targetQuestion?.student_answer || ''
    const reasoningContext =
      normalizeString(body.reasoningTranscript) || transcriptText
    const aiHintsContext = normalizeString(body.aiHints) || messagesText

    const prompt = [
      `Draft a structured post-question study note and mistake analysis grounded strictly in this student's real study session.`,
      ``,
      `Session Title: ${sessionRow.title}`,
      `Subject: ${resolvedSubjectName || 'General'}`,
      `Topic: ${resolvedTopicName || 'General'}`,
      `Thinking Mode: ${sessionRow.thinking_mode}`,
      `Session Learning Takeaway Draft: ${sessionRow.learning_takeaway ?? 'None'}`,
      ``,
      `Original Question:`,
      originalQuestionContext || '(Not provided)',
      ``,
      `Student Answer / Attempt:`,
      studentAttemptContext || '(No final written answer recorded)',
      ``,
      `Correct Answer (if recorded):`,
      targetQuestion?.correct_answer || '(Not recorded)',
      ``,
      `Student Voice / Reasoning Transcripts:`,
      reasoningContext || '(No voice transcripts recorded)',
      ``,
      `Study Session Messages & AI Hints:`,
      aiHintsContext || '(No AI guidance messages recorded)',
      ``,
      `Requirements:`,
      `1. Ground every field in the actual question, student attempt, reasoning, and hints above. Do NOT invent fake numbers or unrelated problems.`,
      `2. Format mathematical expressions in valid KaTeX LaTeX using $...$ for inline math and $$...$$ for display math.`,
      `3. For mistake_category, choose strictly one of: ${OFFICIAL_MISTAKE_CATEGORIES.join(', ')}.`,
      `4. Set has_mistake to true if the student showed a misconception, calculation slip, formula error, misreading, or needed correction; set false only if they solved it cleanly with no notable error.`,
    ].join('\n')

    // 6. Call @google/genai
    const ai = new GoogleGenAI({ apiKey })
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction:
          'You are StudyFlow, an academic learning coach that synthesizes a student’s real study session into a crystal-clear, structured study note and root-cause mistake analysis. Return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: TAKEAWAY_RESPONSE_SCHEMA,
        temperature: 0.3,
      },
    })

    const rawText = response.text?.trim()
    if (!rawText) {
      return jsonError(
        502,
        'AI_EMPTY_RESPONSE',
        'Gemini returned an empty response while drafting the takeaway.',
        rateHeaders
      )
    }

    let parsed: Partial<DraftedTakeawayPayload>
    try {
      parsed = JSON.parse(rawText) as Partial<DraftedTakeawayPayload>
    } catch {
      return jsonError(
        502,
        'AI_INVALID_JSON',
        'Gemini returned malformed JSON while drafting the takeaway.',
        rateHeaders
      )
    }

    const drafted: DraftedTakeawayPayload = {
      title: normalizeString(parsed.title, sessionRow.title || 'Study Note'),
      subject: normalizeString(parsed.subject, resolvedSubjectName || 'General'),
      topic: normalizeString(parsed.topic, resolvedTopicName || 'General'),
      original_question: normalizeString(
        parsed.original_question,
        originalQuestionContext
      ),
      my_mistake: normalizeString(parsed.my_mistake),
      why_i_made_the_mistake: normalizeString(parsed.why_i_made_the_mistake),
      correct_concept: normalizeString(parsed.correct_concept),
      important_formula: normalizeString(parsed.important_formula),
      what_to_remember: normalizeString(parsed.what_to_remember),
      revision_question: normalizeString(parsed.revision_question),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().toLowerCase())
            .slice(0, 8)
        : [],
      has_mistake: Boolean(parsed.has_mistake),
      mistake_category: normalizeMistakeCategory(parsed.mistake_category),
      what_went_wrong: normalizeString(
        parsed.what_went_wrong,
        normalizeString(parsed.my_mistake, 'Error during problem attempt')
      ),
      root_cause: normalizeString(
        parsed.root_cause,
        normalizeString(parsed.why_i_made_the_mistake)
      ),
      correct_approach: normalizeString(
        parsed.correct_approach,
        normalizeString(parsed.correct_concept)
      ),
    }

    // 7. Save to database when saveToDatabase !== false
    let savedNoteId: string | null = null
    let savedMistakeId: string | null = null
    let mistakeIncremented = false

    if (body.saveToDatabase !== false) {
      const { data: insertedNote, error: noteInsertError } = await supabase
        .from('study_notes')
        .insert({
          user_id: user.id,
          session_id: sessionId,
          question_id: resolvedQuestionId,
          subject_id: resolvedSubjectId,
          topic_id: resolvedTopicId,
          title: drafted.title,
          subject_name: drafted.subject || null,
          topic_name: drafted.topic || null,
          original_question: drafted.original_question || null,
          my_mistake: drafted.my_mistake || null,
          why_i_made_the_mistake: drafted.why_i_made_the_mistake || null,
          correct_concept: drafted.correct_concept || null,
          important_formula: drafted.important_formula || null,
          what_to_remember: drafted.what_to_remember || null,
          revision_question: drafted.revision_question || null,
          tags: drafted.tags,
          is_auto_drafted: true,
        })
        .select('id')
        .single()

      if (noteInsertError) {
        return jsonError(
          500,
          'DB_INSERT_ERROR',
          `Failed to save study note: ${noteInsertError.message}`,
          rateHeaders
        )
      }

      savedNoteId = insertedNote.id

      if (drafted.has_mistake) {
        // Check for existing unresolved mistake record matching user_id, subject_id, topic_id, mistake_category
        let existingQuery = supabase
          .from('mistake_records')
          .select('id, occurrence_count, question_id, session_id')
          .eq('user_id', user.id)
          .eq('is_resolved', false)
          .eq('mistake_category', drafted.mistake_category)

        existingQuery = resolvedSubjectId
          ? existingQuery.eq('subject_id', resolvedSubjectId)
          : existingQuery.is('subject_id', null)

        existingQuery = resolvedTopicId
          ? existingQuery.eq('topic_id', resolvedTopicId)
          : existingQuery.is('topic_id', null)

        const { data: existingRecords } = await existingQuery.order(
          'last_occurred_at',
          { ascending: false }
        )

        const matchingRecord = existingRecords?.[0]
        const nowIso = new Date().toISOString()

        if (matchingRecord) {
          const { error: updateMistakeError } = await supabase
            .from('mistake_records')
            .update({
              occurrence_count: matchingRecord.occurrence_count + 1,
              last_occurred_at: nowIso,
              note_id: savedNoteId,
              what_went_wrong: drafted.what_went_wrong,
              root_cause: drafted.root_cause || null,
              correct_approach: drafted.correct_approach || null,
            })
            .eq('id', matchingRecord.id)
            .eq('user_id', user.id)

          if (!updateMistakeError) {
            savedMistakeId = matchingRecord.id
            mistakeIncremented = true
          }
        } else {
          const { data: insertedMistake, error: insertMistakeError } =
            await supabase
              .from('mistake_records')
              .insert({
                user_id: user.id,
                session_id: sessionId,
                question_id: resolvedQuestionId,
                note_id: savedNoteId,
                subject_id: resolvedSubjectId,
                topic_id: resolvedTopicId,
                mistake_category: drafted.mistake_category,
                question_excerpt: drafted.original_question
                  ? drafted.original_question.slice(0, 400)
                  : null,
                what_went_wrong:
                  drafted.what_went_wrong ||
                  drafted.my_mistake ||
                  'Mistake recorded from study session.',
                root_cause: drafted.root_cause || null,
                correct_approach: drafted.correct_approach || null,
                occurrence_count: 1,
                is_resolved: false,
                last_occurred_at: nowIso,
              })
              .select('id')
              .single()

          if (!insertMistakeError && insertedMistake) {
            savedMistakeId = insertedMistake.id
          }
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        drafted,
        saved: {
          noteId: savedNoteId,
          mistakeId: savedMistakeId,
          mistakeIncremented,
        },
        rateLimit: {
          remaining: rateResult.remaining,
          resetAt: rateResult.resetAt,
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          ...rateHeaders,
        },
      }
    )
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected server error.'
    return jsonError(500, 'INTERNAL_ERROR', message, rateHeaders)
  }
}
