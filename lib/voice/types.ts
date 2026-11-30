import type {
  ExplanationStyle,
  ThinkingMode,
  VoiceTranscriptProvider,
} from '@/types/database'

export type VoiceProviderKind = 'gemini_live' | 'browser_speech' | 'manual_text'

export type VoiceConnectionState =
  | 'idle'
  | 'checking'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'unavailable'
  | 'error'

export interface LiveProviderStatusResponse {
  ok: boolean
  geminiLiveAvailable: boolean
  geminiLiveModel: string
  wisprFlowAvailable: boolean
  serverTimestamp: string
}

export interface EphemeralTokenResponse {
  ok: true
  token: string
  model: string
  expiresAt: string
}

export interface VoiceSessionContext {
  sessionId: string
  questionId?: string | null
  questionText?: string | null
  subjectName?: string | null
  topicName?: string | null
  thinkingLanguage?: string
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  timeSpentSeconds: number
  timeBudgetSeconds: number
}

export interface VoiceTranscriptEvent {
  speaker: 'student' | 'assistant'
  text: string
  isFinal: boolean
  provider: VoiceTranscriptProvider
  detectedLanguage?: string | null
}

export interface VoiceProviderCallbacks {
  onConnectionStateChange?: (
    state: VoiceConnectionState,
    meta?: { attempt?: number; maxAttempts?: number; reason?: string }
  ) => void
  onTranscript?: (event: VoiceTranscriptEvent) => void
  onAudioChunk24k?: (pcm24kBuffer: ArrayBuffer) => void
  onAiTurnComplete?: () => void
  onInterrupted?: () => void
  onError?: (error: { code: string; message: string; recoverable: boolean }) => void
}

export interface IVoiceProvider {
  readonly kind: VoiceProviderKind
  isSupported(): Promise<boolean>
  connect(
    context: VoiceSessionContext,
    callbacks: VoiceProviderCallbacks
  ): Promise<void>
  disconnect(): Promise<void>
  updateContext(context: Partial<VoiceSessionContext>): void
  sendPcm16kChunk(pcm16kBuffer: ArrayBuffer): void
  sendTextTurn(
    text: string,
    options?: { requestResponse?: boolean }
  ): Promise<void>
  interrupt(): void
  getConnectionState(): VoiceConnectionState
}
