import { NextResponse, type NextRequest } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import {
  generateSocraticGuidance,
  isGeminiConfigured,
  isValidUuid,
  persistGuidanceMessage,
  sanitizeUpstreamError,
  validateGuidanceRequestPayload,
} from '@/lib/ai/guidance-engine'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import type {
  GuidanceErrorPayload,
  GuidanceResponsePayload,
} from '@/lib/ai/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const guidanceBodySchema = z
  .object({
    sessionId: z.string().trim().min(1, 'sessionId is required'),
    questionId: z.string().uuid().nullable().optional(),
    questionText: z.string().max(12_000).nullable().optional(),
    questionType: z
      .enum(['text', 'image', 'mcq', 'document_excerpt', 'voice'])
      .optional(),
    mcqOptions: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string().min(1),
          text: z.string(),
        })
      )
      .nullable()
      .optional(),
    studentAnswer: z.string().max(4000).nullable().optional(),
    subjectName: z.string().max(160).nullable().optional(),
    topicName: z.string().max(160).nullable().optional(),
    educationLevel: z.string().max(64).nullable().optional(),
    boardOrExam: z.string().max(120).nullable().optional(),
    thinkingLanguage: z.string().max(64).optional(),
    thinkingMode: z.enum([
      'cohesive',
      'deep_think_aloud',
      'creative_ideation',
      'solo_focus',
    ]),
    explanationStyle: z.enum([
      'simple',
      'step_by_step',
      'exam_shortcut',
      'first_principles',
      'option_elimination',
      'similar_question',
    ]),
    timeSpentSeconds: z.number().finite().min(0).optional(),
    timeBudgetSeconds: z.number().finite().min(0).optional(),
    previousAttempts: z.array(z.string().max(4000)).max(20).optional(),
    spokenOrTypedReasoning: z.string().max(16_000).nullable().optional(),
    priorHints: z.array(z.string().max(4000)).max(20).optional(),
    conversationHistory: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(8000),
          messageType: z
            .enum([
              'student_reasoning',
              'student_attempt',
              'ai_hint',
              'ai_nudge',
              'ai_explanation',
              'formula_fix',
              'system_event',
            ])
            .optional(),
        })
      )
      .max(40)
      .optional(),
    explicitFullExplanationRequested: z.boolean().optional(),
    persistMessages: z.boolean().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.questionText?.trim()) ||
      Boolean(data.spokenOrTypedReasoning?.trim()),
    {
      message:
        'Provide either questionText or spokenOrTypedReasoning to generate guidance.',
    }
  )

function jsonError(
  status: number,
  code: GuidanceErrorPayload['error']['code'],
  message: string,
  headers?: Record<string, string>,
  retryAfterSeconds?: number,
  issues?: Array<{ path: string; message: string }>
): NextResponse<GuidanceErrorPayload> {
  return NextResponse.json<GuidanceErrorPayload>(
    {
      ok: false,
      error: {
        code,
        message,
        ...(issues && issues.length > 0 ? { issues } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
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

export async function POST(
  request: NextRequest
): Promise<NextResponse<GuidanceResponsePayload | GuidanceErrorPayload>> {
  let rateHeaders: Record<string, string> = {}

  try {
    let supabase: SupabaseClient<Database> | null = null
    let authenticatedUserId: string | null = null

    // 1. Authenticate user when Supabase is configured
    if (isSupabaseConfigured()) {
      supabase = await createClient()
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser()

      if (authError || !user) {
        return jsonError(
          401,
          'UNAUTHORIZED',
          'You must be signed in to request StudyFlow AI guidance.'
        )
      }

      authenticatedUserId = user.id
    }

    // 2. Enforce per-user (or IP-fallback) sliding-window rate limit
    const rateKey = resolveRateLimitKey(request, authenticatedUserId)
    const rateResult = checkGuidanceRateLimit(rateKey)
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many guidance requests. Please pause and reflect for ${rateResult.retryAfterSeconds}s before requesting another hint.`,
        rateHeaders,
        rateResult.retryAfterSeconds
      )
    }

    // 3. Parse & validate request body thoroughly
    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return jsonError(
        400,
        'BAD_REQUEST',
        'Malformed JSON request body.',
        rateHeaders
      )
    }

    const zodResult = guidanceBodySchema.safeParse(rawBody)
    if (!zodResult.success) {
      return jsonError(
        400,
        'BAD_REQUEST',
        zodResult.error.issues[0]?.message || 'Invalid guidance request payload.',
        rateHeaders,
        undefined,
        zodResult.error.issues.map((issue) => ({
          path: issue.path.join('.') || 'body',
          message: issue.message,
        }))
      )
    }

    const validation = validateGuidanceRequestPayload(rawBody)
    if (!validation.ok) {
      return jsonError(400, 'BAD_REQUEST', validation.message, rateHeaders)
    }

    const { payload } = validation

    // 4. Verify study session ownership when Supabase is configured
    let isOwnedUuidSession = false
    if (supabase && authenticatedUserId) {
      if (isValidUuid(payload.sessionId)) {
        const { data: sessionRow, error: sessionError } = await supabase
          .from('study_sessions')
          .select('id, user_id')
          .eq('id', payload.sessionId)
          .maybeSingle()

        if (
          sessionError ||
          !sessionRow ||
          sessionRow.user_id !== authenticatedUserId
        ) {
          return jsonError(
            401,
            'UNAUTHORIZED',
            'Study session not found or you do not have permission to access it.',
            rateHeaders
          )
        }

        isOwnedUuidSession = true
      } else if (payload.persistMessages !== false) {
        return jsonError(
          400,
          'BAD_REQUEST',
          'Invalid sessionId: expected a valid study session UUID.',
          rateHeaders
        )
      }
    }

    // 5. Verify server-side Gemini API key before invoking SDK
    if (!isGeminiConfigured()) {
      return jsonError(
        503,
        'AI_UNCONFIGURED',
        'Server-side Gemini AI is not configured yet. Add GEMINI_API_KEY to .env.local to enable Socratic study guidance.',
        rateHeaders
      )
    }

    // 6. Generate Socratic guidance via @google/genai
    const guidance = await generateSocraticGuidance(payload)

    // 7. Persist assistant guidance message & hint counter when applicable
    if (
      supabase &&
      authenticatedUserId &&
      isOwnedUuidSession &&
      payload.persistMessages !== false
    ) {
      const savedMessageId = await persistGuidanceMessage({
        supabase,
        userId: authenticatedUserId,
        payload,
        guidance,
      })
      guidance.savedMessageId = savedMessageId
    }

    return NextResponse.json<GuidanceResponsePayload>(
      {
        ok: true,
        guidance,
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
    const safeError = sanitizeUpstreamError(err)
    return jsonError(
      safeError.status,
      safeError.code,
      safeError.message,
      rateHeaders,
      safeError.retryAfterSeconds
    )
  }
}
