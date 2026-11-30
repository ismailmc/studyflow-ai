import type {
  IVoiceProvider,
  VoiceConnectionState,
  VoiceProviderCallbacks,
  VoiceSessionContext,
} from '../types'

interface SpeechRecognitionAlternativeLike {
  transcript: string
  confidence: number
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionResultListLike {
  readonly length: number
  [index: number]: SpeechRecognitionResultLike
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number
  readonly results: SpeechRecognitionResultListLike
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string
  readonly message?: string
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

function mapLanguageToBcp47(language?: string): string {
  const normalized = (language ?? 'English').trim().toLowerCase()
  if (
    normalized === 'hinglish' ||
    normalized === 'hindi' ||
    normalized === 'manglish' ||
    normalized === 'tanglish'
  ) {
    return 'en-IN'
  }
  return 'en-US'
}

export class BrowserSpeechProvider implements IVoiceProvider {
  readonly kind = 'browser_speech' as const

  private state: VoiceConnectionState = 'idle'
  private context: VoiceSessionContext | null = null
  private callbacks: VoiceProviderCallbacks | null = null
  private recognition: SpeechRecognitionInstanceLike | null = null
  private manualStop = false

  getConnectionState(): VoiceConnectionState {
    return this.state
  }

  private setState(
    nextState: VoiceConnectionState,
    meta?: { attempt?: number; maxAttempts?: number; reason?: string }
  ): void {
    this.state = nextState
    this.callbacks?.onConnectionStateChange?.(nextState, meta)
  }

  async isSupported(): Promise<boolean> {
    return getSpeechRecognitionCtor() !== null
  }

  async connect(
    context: VoiceSessionContext,
    callbacks: VoiceProviderCallbacks
  ): Promise<void> {
    this.context = { ...context }
    this.callbacks = callbacks
    this.manualStop = false

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      this.setState('unavailable', {
        reason: 'Browser SpeechRecognition is not supported in this browser.',
      })
      this.callbacks?.onError?.({
        code: 'BROWSER_SPEECH_UNSUPPORTED',
        message: 'SpeechRecognition API is not available in this browser.',
        recoverable: false,
      })
      return
    }

    this.setState('connecting')

    const recognition = new Ctor()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = mapLanguageToBcp47(context.thinkingLanguage)

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interimText = ''
      let finalText = ''

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const transcript = result[0]?.transcript ?? ''
        if (!transcript) continue
        if (result.isFinal) {
          finalText += transcript
        } else {
          interimText += transcript
        }
      }

      if (interimText.trim()) {
        this.callbacks?.onTranscript?.({
          speaker: 'student',
          text: interimText.trim(),
          isFinal: false,
          provider: 'browser_speech',
          detectedLanguage: recognition.lang,
        })
      }

      if (finalText.trim()) {
        this.callbacks?.onTranscript?.({
          speaker: 'student',
          text: finalText.trim(),
          isFinal: true,
          provider: 'browser_speech',
          detectedLanguage: recognition.lang,
        })
      }
    }

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return
      }
      const isPermissionDenied =
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
      if (isPermissionDenied) {
        this.manualStop = true
        this.setState('error', { reason: 'microphone_permission_denied' })
      }
      this.callbacks?.onError?.({
        code: `SPEECH_RECOGNITION_${event.error.toUpperCase()}`,
        message:
          event.message ||
          `Browser speech recognition error: ${event.error}`,
        recoverable: !isPermissionDenied,
      })
    }

    recognition.onend = () => {
      if (this.manualStop) {
        this.setState('disconnected', { reason: 'manual_disconnect' })
        return
      }
      // Browser SpeechRecognition ends periodically on silence; restart cleanly
      try {
        recognition.start()
      } catch {
        this.setState('disconnected', { reason: 'recognition_ended' })
      }
    }

    this.recognition = recognition
    try {
      recognition.start()
      this.setState('connected')
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to start browser speech recognition.'
      this.setState('error', { reason: message })
      this.callbacks?.onError?.({
        code: 'BROWSER_SPEECH_START_FAILED',
        message,
        recoverable: true,
      })
    }
  }

  async disconnect(): Promise<void> {
    this.manualStop = true
    if (this.recognition) {
      try {
        this.recognition.abort()
      } catch {
        // Ignore teardown errors
      }
      this.recognition = null
    }
    this.interrupt()
    this.setState('disconnected', { reason: 'manual_disconnect' })
  }

  updateContext(partial: Partial<VoiceSessionContext>): void {
    if (!this.context) return
    this.context = { ...this.context, ...partial }
    if (this.recognition && partial.thinkingLanguage) {
      this.recognition.lang = mapLanguageToBcp47(partial.thinkingLanguage)
    }
  }

  sendPcm16kChunk(_pcm16kBuffer: ArrayBuffer): void {
    // Browser SpeechRecognition uses its own internal audio capture stream.
  }

  async sendTextTurn(
    _text: string,
    _options?: { requestResponse?: boolean }
  ): Promise<void> {
    // Text turns in browser fallback mode are handled via the REST guidance route.
  }

  interrupt(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }
}
