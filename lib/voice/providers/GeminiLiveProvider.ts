import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai'
import type {
  EphemeralTokenResponse,
  IVoiceProvider,
  LiveProviderStatusResponse,
  VoiceConnectionState,
  VoiceProviderCallbacks,
  VoiceSessionContext,
} from '../types'

const MAX_RECONNECT_ATTEMPTS = 3
const BASE_RECONNECT_DELAY_MS = 1_000

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

function buildSocraticSystemInstruction(context: VoiceSessionContext): string {
  const language = context.thinkingLanguage?.trim() || 'English'
  const subject = context.subjectName?.trim() || 'General Studies'
  const topic = context.topicName?.trim() || 'Problem Solving'
  const question = context.questionText?.trim()
  const budgetMins = Math.max(1, Math.round(context.timeBudgetSeconds / 60))

  const modeDirective: Record<VoiceSessionContext['thinkingMode'], string> = {
    solo_focus:
      'MODE: Solo Focus. Remain completely silent during independent work and pauses. Only speak when the student explicitly asks a question or requests help.',
    deep_think_aloud:
      'MODE: Deep Think-Aloud. Listen carefully to the student reasoning aloud. Do NOT interrupt normal thinking or calculation pauses. Only interject briefly if you spot an incorrect assumption, formula slip, or logical inconsistency—give a small directional Socratic hint, never the final answer.',
    cohesive:
      'MODE: Cohesive. Keep guidance concise, focused, and conversational. Address short doubts with directional nudges rather than full solutions.',
    creative_ideation:
      'MODE: Creative Ideation. Help the student explore concepts using intuitive analogies, alternative perspectives, concept connections, and memory techniques without spoiling the answer.',
  }

  const styleDirective: Record<
    VoiceSessionContext['explanationStyle'],
    string
  > = {
    simple: 'Use plain, accessible language.',
    step_by_step: 'Break guidance into one small step at a time.',
    exam_shortcut: 'Highlight exam-oriented patterns and time-saving checks.',
    first_principles: 'Anchor hints in fundamental definitions and first principles.',
    option_elimination: 'Guide the student to test and eliminate implausible options.',
    similar_question: 'Offer an analogous simpler example to illuminate the method.',
  }

  return [
    'You are StudyFlow Voice Co-Pilot, a calm, Socratic academic mentor.',
    `Subject: ${subject} | Topic: ${topic} | Preferred Thinking Language: ${language}.`,
    `Speak naturally in ${language} while keeping mathematical symbols and technical terms accurate.`,
    modeDirective[context.thinkingMode],
    `Explanation Style: ${styleDirective[context.explanationStyle]}`,
    `Per-question time budget: ~${budgetMins} minute(s). Silence alone is normal thinking—never treat silence as confusion.`,
    'Anti-spoiler rule: Never reveal the final answer prematurely. Prioritize understanding the student reasoning -> spotting misconceptions -> giving a small directional hint -> checking understanding.',
    question ? `Active Question:\n${question}` : 'No question text provided yet.',
  ].join('\n\n')
}

function appendTranscriptDelta(current: string, incoming: string): string {
  if (!incoming) return current
  if (!current) return incoming
  if (incoming.startsWith(current)) return incoming
  return `${current}${incoming}`
}

export class GeminiLiveProvider implements IVoiceProvider {
  readonly kind = 'gemini_live' as const

  private state: VoiceConnectionState = 'idle'
  private context: VoiceSessionContext | null = null
  private callbacks: VoiceProviderCallbacks | null = null
  private session: Session | null = null
  private manualDisconnect = false
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private hasOutputTranscriptionInTurn = false
  private inputTranscriptBuffer = ''
  private outputTranscriptBuffer = ''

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
    if (typeof window === 'undefined') return false
    if (typeof WebSocket === 'undefined') return false

    const hasAudioContext =
      typeof AudioContext !== 'undefined' ||
      typeof (window as unknown as { webkitAudioContext?: unknown })
        .webkitAudioContext !== 'undefined'
    if (!hasAudioContext) return false

    try {
      const response = await fetch('/api/live/status', {
        method: 'GET',
        cache: 'no-store',
      })
      if (!response.ok) return false
      const data = (await response.json()) as LiveProviderStatusResponse
      return Boolean(data.ok && data.geminiLiveAvailable)
    } catch {
      return false
    }
  }

  async connect(
    context: VoiceSessionContext,
    callbacks: VoiceProviderCallbacks
  ): Promise<void> {
    this.clearReconnectTimer()
    this.manualDisconnect = false
    this.reconnectAttempts = 0
    this.context = { ...context }
    this.callbacks = callbacks

    await this.openLiveSession(false)
  }

  private async mintEphemeralToken(): Promise<EphemeralTokenResponse> {
    const response = await fetch('/api/live/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    })

    const payload = (await response.json().catch(() => null)) as
      | EphemeralTokenResponse
      | { ok: false; error?: { code?: string; message?: string } }
      | null

    if (!response.ok || !payload || !payload.ok) {
      const message =
        payload && !payload.ok && payload.error?.message
          ? payload.error.message
          : `Failed to obtain Gemini Live ephemeral token (HTTP ${response.status}).`
      throw new Error(message)
    }

    return payload
  }

  private async openLiveSession(isReconnect: boolean): Promise<void> {
    if (!this.context) return

    if (!isReconnect) {
      this.setState('connecting')
    }

    try {
      const { token, model } = await this.mintEphemeralToken()
      if (this.manualDisconnect) return

      const ai = new GoogleGenAI({
        apiKey: token,
        httpOptions: { apiVersion: 'v1alpha' },
      })

      this.hasOutputTranscriptionInTurn = false

      const session = await ai.live.connect({
        model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: buildSocraticSystemInstruction(this.context),
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            if (this.manualDisconnect) return
            this.reconnectAttempts = 0
            this.setState('connected')
          },
          onmessage: (message: LiveServerMessage) => {
            this.handleServerMessage(message)
          },
          onerror: (event: ErrorEvent) => {
            this.callbacks?.onError?.({
              code: 'LIVE_SOCKET_ERROR',
              message:
                event.message || 'Gemini Live WebSocket encountered an error.',
              recoverable: true,
            })
          },
          onclose: (event: CloseEvent) => {
            this.session = null
            if (this.manualDisconnect) {
              this.setState('disconnected', { reason: 'manual_disconnect' })
              return
            }
            this.scheduleReconnect(
              event.reason || `Connection closed (code ${event.code})`
            )
          },
        },
      })

      if (this.manualDisconnect) {
        session.close()
        return
      }

      this.session = session
      if (this.state !== 'connected') {
        this.reconnectAttempts = 0
        this.setState('connected')
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to connect to Gemini Live.'
      if (isReconnect) {
        this.scheduleReconnect(message)
        return
      }
      this.setState('error', { reason: message })
      this.callbacks?.onError?.({
        code: 'LIVE_CONNECT_FAILED',
        message,
        recoverable: true,
      })
      throw err
    }
  }

  private scheduleReconnect(reason: string): void {
    if (this.manualDisconnect || !this.context) return

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setState('error', { reason })
      this.callbacks?.onError?.({
        code: 'LIVE_RECONNECT_EXHAUSTED',
        message: `Unable to reconnect to Gemini Live after ${MAX_RECONNECT_ATTEMPTS} attempts.`,
        recoverable: true,
      })
      return
    }

    this.reconnectAttempts += 1
    const attempt = this.reconnectAttempts
    const delayMs = BASE_RECONNECT_DELAY_MS * Math.pow(2, attempt - 1)

    this.setState('reconnecting', {
      attempt,
      maxAttempts: MAX_RECONNECT_ATTEMPTS,
      reason,
    })

    this.clearReconnectTimer()
    this.reconnectTimer = setTimeout(() => {
      void this.openLiveSession(true)
    }, delayMs)
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private flushInputTranscriptBuffer(): void {
    const finalized = this.inputTranscriptBuffer.trim()
    this.inputTranscriptBuffer = ''
    if (!finalized) return
    this.callbacks?.onTranscript?.({
      speaker: 'student',
      text: finalized,
      isFinal: true,
      provider: 'gemini_live',
      detectedLanguage: this.context?.thinkingLanguage ?? null,
    })
  }

  private flushOutputTranscriptBuffer(): void {
    const finalized = this.outputTranscriptBuffer.trim()
    this.outputTranscriptBuffer = ''
    if (!finalized) return
    this.callbacks?.onTranscript?.({
      speaker: 'assistant',
      text: finalized,
      isFinal: true,
      provider: 'gemini_live',
      detectedLanguage: this.context?.thinkingLanguage ?? null,
    })
  }

  private handleServerMessage(message: LiveServerMessage): void {
    const content = message.serverContent
    if (!content) return

    if (content.interrupted) {
      this.flushOutputTranscriptBuffer()
      this.hasOutputTranscriptionInTurn = false
      this.callbacks?.onInterrupted?.()
    }

    if (content.inputTranscription) {
      if (content.inputTranscription.text) {
        this.inputTranscriptBuffer = appendTranscriptDelta(
          this.inputTranscriptBuffer,
          content.inputTranscription.text
        )
      }
      if (content.inputTranscription.finished) {
        this.flushInputTranscriptBuffer()
      } else {
        const interim = this.inputTranscriptBuffer.trim()
        if (interim) {
          this.callbacks?.onTranscript?.({
            speaker: 'student',
            text: interim,
            isFinal: false,
            provider: 'gemini_live',
            detectedLanguage: this.context?.thinkingLanguage ?? null,
          })
        }
      }
    }

    if (content.outputTranscription) {
      this.hasOutputTranscriptionInTurn = true
      if (content.outputTranscription.text) {
        this.outputTranscriptBuffer = appendTranscriptDelta(
          this.outputTranscriptBuffer,
          content.outputTranscription.text
        )
      }
      if (content.outputTranscription.finished) {
        this.flushOutputTranscriptBuffer()
      } else {
        const interim = this.outputTranscriptBuffer.trim()
        if (interim) {
          this.callbacks?.onTranscript?.({
            speaker: 'assistant',
            text: interim,
            isFinal: false,
            provider: 'gemini_live',
            detectedLanguage: this.context?.thinkingLanguage ?? null,
          })
        }
      }
    }

    const parts = content.modelTurn?.parts
    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (
          part.inlineData?.data &&
          part.inlineData.mimeType?.startsWith('audio/pcm')
        ) {
          const pcm24k = base64ToArrayBuffer(part.inlineData.data)
          this.callbacks?.onAudioChunk24k?.(pcm24k)
        } else if (part.text && !this.hasOutputTranscriptionInTurn) {
          this.outputTranscriptBuffer = appendTranscriptDelta(
            this.outputTranscriptBuffer,
            part.text
          )
          const interim = this.outputTranscriptBuffer.trim()
          if (interim) {
            this.callbacks?.onTranscript?.({
              speaker: 'assistant',
              text: interim,
              isFinal: false,
              provider: 'gemini_live',
              detectedLanguage: this.context?.thinkingLanguage ?? null,
            })
          }
        }
      }
    }

    if (content.turnComplete) {
      this.flushInputTranscriptBuffer()
      this.flushOutputTranscriptBuffer()
      this.hasOutputTranscriptionInTurn = false
      this.callbacks?.onAiTurnComplete?.()
    }
  }

  async disconnect(): Promise<void> {
    this.manualDisconnect = true
    this.clearReconnectTimer()
    this.flushInputTranscriptBuffer()
    this.flushOutputTranscriptBuffer()
    this.hasOutputTranscriptionInTurn = false

    if (this.session) {
      try {
        this.session.close()
      } catch {
        // Ignore close errors on teardown
      }
      this.session = null
    }

    this.setState('disconnected', { reason: 'manual_disconnect' })
  }

  updateContext(partial: Partial<VoiceSessionContext>): void {
    if (!this.context) return

    const prevQuestion = this.context.questionText
    const prevMode = this.context.thinkingMode
    const prevStyle = this.context.explanationStyle
    const prevLang = this.context.thinkingLanguage

    this.context = { ...this.context, ...partial }

    const changedSubstantively =
      this.context.questionText !== prevQuestion ||
      this.context.thinkingMode !== prevMode ||
      this.context.explanationStyle !== prevStyle ||
      this.context.thinkingLanguage !== prevLang

    if (
      changedSubstantively &&
      this.state === 'connected' &&
      this.session
    ) {
      try {
        this.session.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: `[System context update]\n${buildSocraticSystemInstruction(this.context)}`,
                },
              ],
            },
          ],
          turnComplete: false,
        })
      } catch {
        // Non-fatal if socket is transitioning
      }
    }
  }

  sendPcm16kChunk(pcm16kBuffer: ArrayBuffer): void {
    if (this.state !== 'connected' || !this.session) return
    if (pcm16kBuffer.byteLength === 0) return

    const base64 = arrayBufferToBase64(pcm16kBuffer)
    this.session.sendRealtimeInput({
      audio: {
        data: base64,
        mimeType: 'audio/pcm;rate=16000',
      },
    })
  }

  async sendTextTurn(
    text: string,
    options?: { requestResponse?: boolean }
  ): Promise<void> {
    const trimmed = text.trim()
    if (!trimmed) return
    if (this.state !== 'connected' || !this.session) {
      throw new Error('Gemini Live session is not connected.')
    }

    this.session.sendClientContent({
      turns: [{ role: 'user', parts: [{ text: trimmed }] }],
      turnComplete: options?.requestResponse ?? true,
    })
  }

  interrupt(): void {
    this.hasOutputTranscriptionInTurn = false
    if (this.state !== 'connected' || !this.session) return
    try {
      this.session.sendRealtimeInput({ activityStart: {} })
    } catch {
      // Ignore if socket is closing
    }
  }
}
