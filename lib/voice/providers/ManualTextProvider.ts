import type {
  IVoiceProvider,
  VoiceConnectionState,
  VoiceProviderCallbacks,
  VoiceSessionContext,
} from '../types'

export class ManualTextProvider implements IVoiceProvider {
  readonly kind = 'manual_text' as const

  private state: VoiceConnectionState = 'idle'
  private context: VoiceSessionContext | null = null
  private callbacks: VoiceProviderCallbacks | null = null

  getConnectionState(): VoiceConnectionState {
    return this.state
  }

  async isSupported(): Promise<boolean> {
    return typeof window !== 'undefined'
  }

  async connect(
    context: VoiceSessionContext,
    callbacks: VoiceProviderCallbacks
  ): Promise<void> {
    this.context = { ...context }
    this.callbacks = callbacks
    this.state = 'connected'
    this.callbacks.onConnectionStateChange?.('connected', {
      reason: 'manual_text_ready',
    })
  }

  async disconnect(): Promise<void> {
    this.interrupt()
    this.state = 'disconnected'
    this.callbacks?.onConnectionStateChange?.('disconnected', {
      reason: 'manual_disconnect',
    })
  }

  updateContext(partial: Partial<VoiceSessionContext>): void {
    if (!this.context) return
    this.context = { ...this.context, ...partial }
  }

  sendPcm16kChunk(_pcm16kBuffer: ArrayBuffer): void {
    // Safe no-op: manual text mode never captures or streams audio.
  }

  async sendTextTurn(
    _text: string,
    _options?: { requestResponse?: boolean }
  ): Promise<void> {
    // Manual text turns are dispatched via the StudyFlow AI guidance endpoint.
  }

  interrupt(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }
}
