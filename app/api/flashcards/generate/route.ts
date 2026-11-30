import { NextResponse, type NextRequest } from 'next/server'
import { GoogleGenAI, Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import type { FlashcardStatus, StudyNote } from '@/types/database'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

interface GenerateFlashcardsBody {
  sourceType: 'note' | 'text'
  noteId?: string
  customText?: string
  subjectId?: string | null
  topicId?: string | null
  count?: number
}

interface GeneratedCardDraft {
  front: string
  back: string
  hint: string | null
  explanation: string | null
}

const GENERATED_CARDS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    cards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          front: {
            type: Type.STRING,
            description:
              'Concise active-recall question or prompt. Wrap LaTeX math in $...$.',
          },
          back: {
            type: Type.STRING,
            description:
              'Direct, accurate answer or formula. Wrap LaTeX math in $...$.',
          },
          hint: {
            type: Type.STRING,
            description: 'Optional short directional cue without giving away the answer.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Brief conceptual explanation or common pitfall to avoid.',
          },
        },
        required: ['front', 'back'],
      },
    },
  },
  required: ['cards'],
}

const generateFlashcardsBodySchema = z
  .object({
    sourceType: z.enum(['note', 'text'], {
      message: 'sourceType must be "note" or "text".',
    }),
    noteId: z.string().trim().uuid('noteId must be a valid UUID.').optional(),
    customText: z.string().max(16_000).optional(),
    subjectId: z.string().trim().uuid().nullable().optional(),
    topicId: z.string().trim().uuid().nullable().optional(),
    count: z.number().finite().min(1).max(5).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.sourceType === 'note' && !data.noteId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['noteId'],
        message: 'noteId is required when sourceType is "note".',
      })
    }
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

function buildDeterministicCardsFromNote(
  note: StudyNote,
  maxCount: number
): GeneratedCardDraft[] {
  const drafts: GeneratedCardDraft[] = []

  if (note.revision_question && (note.correct_concept || note.what_to_remember)) {
    drafts.push({
      front: note.revision_question.trim(),
      back: (note.correct_concept || note.what_to_remember || '').trim(),
      hint: note.subject_name
        ? `Think about ${note.topic_name || note.subject_name}.`
        : null,
      explanation: note.what_to_remember?.trim() || null,
    })
  }

  if (note.important_formula) {
    drafts.push({
      front: `State the key formula for: ${note.title}`,
      back: note.important_formula.trim(),
      hint: note.topic_name ? `Topic: ${note.topic_name}` : null,
      explanation: note.correct_concept?.trim() || null,
    })
  }

  if (note.original_question && note.correct_concept) {
    drafts.push({
      front: note.original_question.trim(),
      back: note.correct_concept.trim(),
      hint: note.my_mistake
        ? `Watch out for: ${note.my_mistake.slice(0, 120)}`
        : null,
      explanation: note.why_i_made_the_mistake?.trim() || note.what_to_remember?.trim() || null,
    })
  }

  if (drafts.length === 0 && (note.what_to_remember || note.correct_concept)) {
    drafts.push({
      front: `What is the core takeaway from "${note.title}"?`,
      back: (note.what_to_remember || note.correct_concept || '').trim(),
      hint: null,
      explanation: note.my_mistake
        ? `Common mistake to avoid: ${note.my_mistake}`
        : null,
    })
  }

  return drafts.slice(0, maxCount)
}

function buildDeterministicCardsFromText(
  text: string,
  maxCount: number
): GeneratedCardDraft[] {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 15)

  const drafts: GeneratedCardDraft[] = []
  for (let i = 0; i < Math.min(maxCount, sentences.length); i += 1) {
    const sentence = sentences[i]
    drafts.push({
      front: `Explain and recall the key idea behind:\n"${sentence.slice(0, 140)}${sentence.length > 140 ? '…' : ''}"`,
      back: sentence,
      hint: null,
      explanation: null,
    })
  }

  if (drafts.length === 0) {
    drafts.push({
      front: 'Recall the key concept from your study excerpt',
      back: text.trim().slice(0, 500),
      hint: null,
      explanation: null,
    })
  }

  return drafts
}

export async function POST(request: NextRequest) {
  let rateHeaders: Record<string, string> = {}

  try {
    if (!isSupabaseConfigured()) {
      return jsonError(
        503,
        'SUPABASE_UNCONFIGURED',
        'Supabase is not configured.'
      )
    }

    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return jsonError(
        401,
        'UNAUTHORIZED',
        'You must be signed in to generate flashcards.'
      )
    }

    const rateKey = resolveRateLimitKey(request, user.id)
    const rateResult = checkGuidanceRateLimit(rateKey, {
      maxRequests: 20,
      windowMs: 60_000,
    })
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many flashcard generation requests. Please wait ${rateResult.retryAfterSeconds}s.`,
        rateHeaders
      )
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return jsonError(400, 'BAD_REQUEST', 'Malformed JSON body.', rateHeaders)
    }

    const parsedBody = generateFlashcardsBodySchema.safeParse(rawBody)
    if (!parsedBody.success) {
      return jsonError(
        400,
        'BAD_REQUEST',
        parsedBody.error.issues[0]?.message || 'Invalid request payload.',
        rateHeaders,
        parsedBody.error.issues.map((issue) => ({
          path: issue.path.join('.') || 'body',
          message: issue.message,
        }))
      )
    }

    const body = parsedBody.data as GenerateFlashcardsBody
    const sourceType = body.sourceType
    const count =
      typeof body.count === 'number'
        ? Math.min(5, Math.max(1, Math.round(body.count)))
        : 3

    let noteRow: StudyNote | null = null
    let subjectId = body.subjectId || null
    let topicId = body.topicId || null
    let sourceContext = ''

    if (sourceType === 'note') {
      const noteId = typeof body.noteId === 'string' ? body.noteId.trim() : ''
      if (!noteId) {
        return jsonError(
          400,
          'BAD_REQUEST',
          'noteId is required when sourceType is "note".',
          rateHeaders
        )
      }

      const { data: fetchedNote, error: noteError } = await supabase
        .from('study_notes')
        .select('*')
        .eq('id', noteId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (noteError || !fetchedNote) {
        return jsonError(
          404,
          'NOT_FOUND',
          'Study note not found or you do not have access to it.',
          rateHeaders
        )
      }

      noteRow = fetchedNote
      subjectId = subjectId ?? fetchedNote.subject_id
      topicId = topicId ?? fetchedNote.topic_id

      sourceContext = [
        `Title: ${fetchedNote.title}`,
        fetchedNote.subject_name ? `Subject: ${fetchedNote.subject_name}` : null,
        fetchedNote.topic_name ? `Topic: ${fetchedNote.topic_name}` : null,
        fetchedNote.original_question
          ? `Original Question: ${fetchedNote.original_question}`
          : null,
        fetchedNote.my_mistake ? `My Mistake: ${fetchedNote.my_mistake}` : null,
        fetchedNote.why_i_made_the_mistake
          ? `Why Mistake Happened: ${fetchedNote.why_i_made_the_mistake}`
          : null,
        fetchedNote.correct_concept
          ? `Correct Concept: ${fetchedNote.correct_concept}`
          : null,
        fetchedNote.important_formula
          ? `Important Formula: ${fetchedNote.important_formula}`
          : null,
        fetchedNote.what_to_remember
          ? `What To Remember: ${fetchedNote.what_to_remember}`
          : null,
        fetchedNote.revision_question
          ? `Revision Question: ${fetchedNote.revision_question}`
          : null,
      ]
        .filter(Boolean)
        .join('\n')
    } else {
      const customText =
        typeof body.customText === 'string' ? body.customText.trim() : ''
      if (customText.length < 15) {
        return jsonError(
          400,
          'BAD_REQUEST',
          'Please provide at least 15 characters of study text to generate flashcards.',
          rateHeaders
        )
      }
      sourceContext = customText.slice(0, 6000)
    }

    let drafts: GeneratedCardDraft[] = []
    let usedFallback = false
    const apiKey = process.env.GEMINI_API_KEY?.trim()

    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey })
        const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL

        const prompt = [
          `Generate exactly ${count} high-yield active-recall flashcards from the following study material.`,
          'Requirements:',
          '- Each card must test one atomic concept, formula, or common misconception.',
          '- Front should be a clear question or recall prompt suitable for both reading and TTS audio drill.',
          '- Back should be a concise, direct, accurate answer.',
          '- Include a short hint and a helpful explanation where useful.',
          '- Wrap mathematical expressions in $...$ (inline) or $$...$$ (display).',
          '',
          sourceContext,
        ].join('\n')

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              'You are StudyFlow’s active-recall flashcard author. Output valid JSON matching the schema.',
            responseMimeType: 'application/json',
            responseSchema: GENERATED_CARDS_SCHEMA,
            temperature: 0.35,
          },
        })

        const rawText = response.text?.trim()
        if (rawText) {
          const parsed = JSON.parse(rawText) as {
            cards?: Array<Partial<GeneratedCardDraft>>
          }
          if (Array.isArray(parsed.cards)) {
            drafts = parsed.cards
              .filter(
                (c): c is { front: string; back: string; hint?: string; explanation?: string } =>
                  typeof c?.front === 'string' &&
                  c.front.trim().length > 0 &&
                  typeof c?.back === 'string' &&
                  c.back.trim().length > 0
              )
              .slice(0, count)
              .map((c) => ({
                front: c.front.trim(),
                back: c.back.trim(),
                hint: typeof c.hint === 'string' && c.hint.trim() ? c.hint.trim() : null,
                explanation:
                  typeof c.explanation === 'string' && c.explanation.trim()
                    ? c.explanation.trim()
                    : null,
              }))
          }
        }
      } catch {
        // Fall through to deterministic extraction below
      }
    }

    if (drafts.length === 0) {
      usedFallback = true
      drafts =
        sourceType === 'note' && noteRow
          ? buildDeterministicCardsFromNote(noteRow, count)
          : buildDeterministicCardsFromText(sourceContext, count)
    }

    const nowIso = new Date().toISOString()
    const rowsToInsert = drafts.map((draft) => ({
      user_id: user.id,
      subject_id: subjectId,
      topic_id: topicId,
      source_note_id: noteRow?.id ?? null,
      front: draft.front,
      back: draft.back,
      hint: draft.hint,
      explanation: draft.explanation,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      lapses: 0,
      status: 'new' as FlashcardStatus,
      next_review_at: nowIso,
    }))

    const { data: insertedCards, error: insertError } = await supabase
      .from('flashcards')
      .insert(rowsToInsert)
      .select('*')

    if (insertError || !insertedCards) {
      return jsonError(
        500,
        'DB_INSERT_FAILED',
        insertError?.message || 'Failed to save generated flashcards.',
        rateHeaders
      )
    }

    return NextResponse.json(
      {
        ok: true,
        cards: insertedCards,
        usedFallback,
      },
      {
        status: 201,
        headers: {
          'Cache-Control': 'no-store',
          ...rateHeaders,
        },
      }
    )
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected error generating flashcards.'
    return jsonError(500, 'INTERNAL_ERROR', message, rateHeaders)
  }
}
