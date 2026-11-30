import { NextResponse } from 'next/server'
import type { LiveProviderStatusResponse } from '@/lib/voice/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_LIVE_MODEL =
  'gemini-2.5-flash-native-audio-preview-12-2025'

function isValidHttpUrl(raw: string | undefined): boolean {
  if (!raw?.trim()) return false
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export async function GET(): Promise<NextResponse<LiveProviderStatusResponse>> {
  const geminiLiveAvailable = Boolean(process.env.GEMINI_API_KEY?.trim())
  const geminiLiveModel =
    process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_GEMINI_LIVE_MODEL

  const wisprFlowAvailable = Boolean(
    process.env.WISPR_FLOW_API_KEY?.trim() &&
      isValidHttpUrl(process.env.WISPR_FLOW_API_URL)
  )

  return NextResponse.json<LiveProviderStatusResponse>(
    {
      ok: true,
      geminiLiveAvailable,
      geminiLiveModel,
      wisprFlowAvailable,
      serverTimestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  )
}
