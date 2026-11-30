import { NextResponse, type NextRequest } from 'next/server'
import { GoogleGenAI, Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import type { FlashcardRating, FlashcardResponseMode } from '@/types/database'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

export interface EvaluateFlashcardRequestBody {
  flashcardId?: string
  front: string
  back: string
  studentAnswer: string
  responseMode?: FlashcardResponseMode
  timeTakenSeconds?: number
}

export interface FlashcardEvaluationResult {
  isCorrect: boolean
  scorePercent: number
  suggestedRating: FlashcardRating
  feedback: string
  missingConcepts: string[]
  detailedExplanation: string
}

const EVALUATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    isCorrect: {
      type: Type.BOOLEAN,
      description:
        'True if the student recalled the core concept accurately (scorePercent >= 70).',
    },
    scorePercent: {
      type: Type.INTEGER,
      description: 'Recall accuracy score from 0 to 100.',
    },
    suggestedRating: {
      type: Type.STRING,
      enum: ['review_again', 'hard', 'good', 'mastered'],
      description:
        'Recommended SM-2 rating: review_again (<50%), hard (50-69%), good (70-89%), mastered (90-100%).',
    },
    feedback: {
      type: Type.STRING,
      description:
        'Concise, encouraging 1-3 sentence evaluation of what the student got right or missed.',
    },
    missingConcepts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Key points, formulas, or conditions from the expected answer that the student omitted or stated inaccurately.',
    },
    detailedExplanation: {
      type: Type.STRING,
      description:
        'Clear, structured explanation reinforcing the concept and any nuances. Use $...$ for inline LaTeX math.',
    },
  },
  required: [
    'isCorrect',
    'scorePercent',
    'suggestedRating',
    'feedback',
    'missingConcepts',
    'detailedExplanation',
  ],
}

const VALID_RATINGS = new Set<FlashcardRating>([
  'review_again',
  'hard',
  'good',
  'mastered',
])

const evaluateFlashcardBodySchema = z.object({
  flashcardId: z.string().uuid('Invalid flashcardId UUID').optional(),
  front: z.string().trim().min(1, 'Flashcard front is required.').max(4000),
  back: z.string().trim().min(1, 'Flashcard back is required.').max(4000),
  studentAnswer: z
    .string()
    .trim()
    .min(1, 'Please provide a spoken or typed answer to evaluate.')
    .max(4000),
  responseMode: z.enum(['voice', 'text', 'self_rated']).optional().default('text'),
  timeTakenSeconds: z.number().finite().min(0).max(3600).nullable().optional(),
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

export async function POST(request: NextRequest) {
  let rateHeaders: Record<string, string> = {}

  try {
    let authenticatedUserId: string | null = null

    if (isSupabaseConfigured()) {
      const supabase = await createClient()
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser()

      if (authError || !user) {
        return jsonError(
          401,
          'UNAUTHORIZED',
          'You must be signed in to evaluate flashcard answers.'
        )
      }
      authenticatedUserId = user.id
    }

    const rateKey = resolveRateLimitKey(request, authenticatedUserId)
    const rateResult = checkGuidanceRateLimit(rateKey, {
      maxRequests: 30,
      windowMs: 60_000,
    })
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many evaluation requests. Please wait ${rateResult.retryAfterSeconds}s.`,
        rateHeaders
      )
    }

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return jsonError(400, 'BAD_REQUEST', 'Malformed JSON body.', rateHeaders)
    }

    const parsedBody = evaluateFlashcardBodySchema.safeParse(rawBody)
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

    const { front, back, studentAnswer, responseMode } = parsedBody.data
    const timeTakenSeconds =
      typeof parsedBody.data.timeTakenSeconds === 'number'
        ? Math.max(0, Math.round(parsedBody.data.timeTakenSeconds))
        : null

    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
      return jsonError(
        503,
        'AI_UNCONFIGURED',
        'Server-side Gemini AI is not configured. You can still reveal the card and self-rate your recall.',
        rateHeaders
      )
    }

    const ai = new GoogleGenAI({ apiKey })
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL

    const prompt = [
      'Evaluate the student’s active-recall answer for this flashcard.',
      `Response mode: ${responseMode}${timeTakenSeconds !== null ? ` (answered in ${timeTakenSeconds}s)` : ''}.`,
      '',
      `Flashcard Question (Front):\n${front}`,
      '',
      `Expected Answer (Back):\n${back}`,
      '',
      `Student Answer:\n${studentAnswer}`,
      '',
      'Guidelines:',
      '- Be fair to spoken/voice transcriptions (minor spelling/transcription quirks should not be penalized if the concept is right).',
      '- Check key formulas, conditions, units, and conceptual accuracy.',
      '- Wrap any mathematical expressions in $...$ (inline) or $$...$$ (display).',
    ].join('\n')

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction:
          'You are StudyFlow’s supportive active-recall tutor. Evaluate student flashcard recall accurately and concisely in JSON.',
        responseMimeType: 'application/json',
        responseSchema: EVALUATION_SCHEMA,
        temperature: 0.2,
      },
    })

    const rawText = response.text?.trim()
    if (!rawText) {
      return jsonError(
        502,
        'AI_UPSTREAM_ERROR',
        'Empty evaluation response from Gemini.',
        rateHeaders
      )
    }

    const parsed = JSON.parse(rawText) as Partial<FlashcardEvaluationResult>
    const scorePercent =
      typeof parsed.scorePercent === 'number' && Number.isFinite(parsed.scorePercent)
        ? Math.min(100, Math.max(0, Math.round(parsed.scorePercent)))
        : parsed.isCorrect
          ? 85
          : 40

    const suggestedRating: FlashcardRating =
      parsed.suggestedRating && VALID_RATINGS.has(parsed.suggestedRating)
        ? parsed.suggestedRating
        : scorePercent >= 90
          ? 'mastered'
          : scorePercent >= 70
            ? 'good'
            : scorePercent >= 50
              ? 'hard'
              : 'review_again'

    const evaluation: FlashcardEvaluationResult = {
      isCorrect:
        typeof parsed.isCorrect === 'boolean'
          ? parsed.isCorrect
          : scorePercent >= 70,
      scorePercent,
      suggestedRating,
      feedback:
        typeof parsed.feedback === 'string' && parsed.feedback.trim()
          ? parsed.feedback.trim()
          : 'Answer evaluated.',
      missingConcepts: Array.isArray(parsed.missingConcepts)
        ? parsed.missingConcepts
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 6)
        : [],
      detailedExplanation:
        typeof parsed.detailedExplanation === 'string' &&
        parsed.detailedExplanation.trim()
          ? parsed.detailedExplanation.trim()
          : back,
    }

    return NextResponse.json(
      {
        ok: true,
        evaluation,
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
      err instanceof Error ? err.message : 'Unexpected error evaluating flashcard.'
    return jsonError(500, 'INTERNAL_ERROR', message, rateHeaders)
  }
}
