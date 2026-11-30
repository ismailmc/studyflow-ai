import { BrowserSpeechProvider } from './providers/BrowserSpeechProvider'
import { GeminiLiveProvider } from './providers/GeminiLiveProvider'
import { ManualTextProvider } from './providers/ManualTextProvider'
import type {
  IVoiceProvider,
  LiveProviderStatusResponse,
  VoiceProviderKind,
} from './types'

export * from './types'
export { GeminiLiveProvider, BrowserSpeechProvider, ManualTextProvider }

const FALLBACK_STATUS: LiveProviderStatusResponse = {
  ok: false,
  geminiLiveAvailable: false,
  geminiLiveModel: 'gemini-2.5-flash-native-audio-preview-12-2025',
  wisprFlowAvailable: false,
  serverTimestamp: new Date(0).toISOString(),
}

export function createVoiceProvider(kind: VoiceProviderKind): IVoiceProvider {
  switch (kind) {
    case 'gemini_live':
      return new GeminiLiveProvider()
    case 'browser_speech':
      return new BrowserSpeechProvider()
    case 'manual_text':
      return new ManualTextProvider()
  }
}

export async function fetchLiveProviderStatus(): Promise<LiveProviderStatusResponse> {
  if (typeof window === 'undefined') {
    return {
      ...FALLBACK_STATUS,
      serverTimestamp: new Date().toISOString(),
    }
  }

  try {
    const response = await fetch('/api/live/status', {
      method: 'GET',
      cache: 'no-store',
    })
    if (!response.ok) {
      return {
        ...FALLBACK_STATUS,
        serverTimestamp: new Date().toISOString(),
      }
    }
    return (await response.json()) as LiveProviderStatusResponse
  } catch {
    return {
      ...FALLBACK_STATUS,
      serverTimestamp: new Date().toISOString(),
    }
  }
}

export interface ResolvedVoiceProviderResult {
  provider: IVoiceProvider
  status: LiveProviderStatusResponse
  fallbackReason?: string
}

export async function resolveAvailableVoiceProvider(
  preferred?: VoiceProviderKind
): Promise<ResolvedVoiceProviderResult> {
  const status = await fetchLiveProviderStatus()
  const order: VoiceProviderKind[] = ['gemini_live', 'browser_speech', 'manual_text']

  if (preferred) {
    const preferredProvider = createVoiceProvider(preferred)
    const supported =
      preferred === 'gemini_live'
        ? status.geminiLiveAvailable && (await preferredProvider.isSupported())
        : await preferredProvider.isSupported()

    if (supported) {
      return { provider: preferredProvider, status }
    }
  }

  for (const kind of order) {
    if (kind === preferred) continue
    const candidate = createVoiceProvider(kind)
    const supported =
      kind === 'gemini_live'
        ? status.geminiLiveAvailable && (await candidate.isSupported())
        : await candidate.isSupported()

    if (supported) {
      return {
        provider: candidate,
        status,
        fallbackReason: preferred
          ? `${preferred} is unavailable; using ${kind}.`
          : undefined,
      }
    }
  }

  return {
    provider: new ManualTextProvider(),
    status,
    fallbackReason: 'No voice provider available; using manual_text.',
  }
}
