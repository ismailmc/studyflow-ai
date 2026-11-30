import { NextResponse, type NextRequest } from 'next/server'
import { GoogleGenAI, Modality } from '@google/genai'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import type { EphemeralTokenResponse } from '@/lib/voice/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_LIVE_MODEL =
  'gemini-2.5-flash-native-audio-preview-12-2025'
const TOKEN_RATE_LIMIT_MAX = 12
const TOKEN_RATE_LIMIT_WINDOW_MS = 60_000
const SESSION_EXPIRE_MS = 30 * 60 * 1000
const NEW_SESSION_HANDSHAKE_EXPIRE_MS = 2 * 60 * 1000

const liveTokenBodySchema = z
  .object({
    sessionId: z.string().uuid('Invalid sessionId UUID').optional(),
    thinkingLanguage: z.string().trim().max(64).optional(),
  })
  .strict()

export interface LiveTokenErrorPayload {
  ok: false
  error: {
    code:
      | 'UNAUTHORIZED'
      | 'BAD_REQUEST'
      | 'RATE_LIMITED'
      | 'LIVE_UNCONFIGURED'
      | 'UPSTREAM_TOKEN_ERROR'
    message: string
    issues?: Array<{ path: string; message: string }>
    retryAfterSeconds?: number
  }
}

function jsonError(
  status: number,
  code: LiveTokenErrorPayload['error']['code'],
  message: string,
  headers?: Record<string, string>,
  retryAfterSeconds?: number,
  issues?: Array<{ path: string; message: string }>
): NextResponse<LiveTokenErrorPayload> {
  return NextResponse.json<LiveTokenErrorPayload>(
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

function sanitizeTokenError(err: unknown, secretKey?: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Failed to mint ephemeral Gemini Live token.'

  const redacted =
    secretKey && secretKey.length > 4
      ? raw.split(secretKey).join('[REDACTED]')
      : raw

  return redacted.slice(0, 280)
}

export async function POST(
  request: NextRequest
): Promise<NextResponse<EphemeralTokenResponse | LiveTokenErrorPayload>> {
  let rateHeaders: Record<string, string> = {}
  const apiKey = process.env.GEMINI_API_KEY?.trim()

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
          'You must be signed in to start a Gemini Live voice session.'
        )
      }

      authenticatedUserId = user.id
    }

    const rateKey = `live-token:${resolveRateLimitKey(request, authenticatedUserId)}`
    const rateResult = checkGuidanceRateLimit(rateKey, {
      maxRequests: TOKEN_RATE_LIMIT_MAX,
      windowMs: TOKEN_RATE_LIMIT_WINDOW_MS,
    })
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many live connection attempts. Please wait ${rateResult.retryAfterSeconds}s before reconnecting.`,
        rateHeaders,
        rateResult.retryAfterSeconds
      )
    }

    const rawText = (await request.text()).trim()
    if (rawText.length > 0) {
      let parsedJson: unknown
      try {
        parsedJson = JSON.parse(rawText)
      } catch {
        return jsonError(
          400,
          'BAD_REQUEST',
          'Malformed JSON request body.',
          rateHeaders
        )
      }

      const parsedBody = liveTokenBodySchema.safeParse(parsedJson)
      if (!parsedBody.success) {
        return jsonError(
          400,
          'BAD_REQUEST',
          'Invalid live token request payload.',
          rateHeaders,
          undefined,
          parsedBody.error.issues.map((issue) => ({
            path: issue.path.join('.') || 'body',
            message: issue.message,
          }))
        )
      }
    }

    if (!apiKey) {
      return jsonError(
        503,
        'LIVE_UNCONFIGURED',
        'Gemini Live API key is not configured on this server.',
        rateHeaders
      )
    }

    const model =
      process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_GEMINI_LIVE_MODEL
    const nowMs = Date.now()
    const expiresAt = new Date(nowMs + SESSION_EXPIRE_MS).toISOString()
    const newSessionExpireTime = new Date(
      nowMs + NEW_SESSION_HANDSHAKE_EXPIRE_MS
    ).toISOString()

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1alpha' },
    })

    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: expiresAt,
        newSessionExpireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
        lockAdditionalFields: [],
      },
    })

    const mintedToken = authToken.name?.trim()
    if (!mintedToken) {
      return jsonError(
        502,
        'UPSTREAM_TOKEN_ERROR',
        'Gemini Live token service returned an empty ephemeral token.',
        rateHeaders
      )
    }

    return NextResponse.json<EphemeralTokenResponse>(
      {
        ok: true,
        token: mintedToken,
        model,
        expiresAt,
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
    return jsonError(
      502,
      'UPSTREAM_TOKEN_ERROR',
      sanitizeTokenError(err, apiKey),
      rateHeaders
    )
  }
}
