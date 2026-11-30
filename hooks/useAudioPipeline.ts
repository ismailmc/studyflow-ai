'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ThinkingMode } from '@/types/database'
import { evaluateStudyPaceState } from '@/lib/voice/time-budget-gate'

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported'

export interface UseAudioPipelineOptions {
  persistentMic?: boolean
  timeSpentSeconds?: number
  timeBudgetSeconds?: number
  thinkingMode?: ThinkingMode
  onPcm16kChunk?: (pcm16kBuffer: ArrayBuffer) => void
  onBargeIn?: () => void
  onTightSpotOrBudgetPrompt?: (event: {
    reason: 'tight_spot' | 'budget_expired'
    message: string
  }) => void
}

export interface UseAudioPipelineReturn {
  isMicActive: boolean
  isMuted: boolean
  isPersistentMic: boolean
  setPersistentMic: (enabled: boolean) => void
  permissionState: MicPermissionState
  micError: string | null
  isAiSpeaking: boolean
  isPlaybackPaused: boolean
  isOutputMuted: boolean
  hasReplayableAudio: boolean
  inputAnalyser: AnalyserNode | null
  outputAnalyser: AnalyserNode | null
  startMic: () => Promise<boolean>
  stopMic: () => void
  toggleMute: () => void
  setMuted: (muted: boolean) => void
  enqueuePcm24kChunk: (pcm24kBuffer: ArrayBuffer) => void
  pausePlayback: () => void
  resumePlayback: () => void
  repeatLastResponse: () => void
  stopAndFlushPlayback: () => void
  toggleOutputMute: () => void
  notifyTranscriptActivity: (text: string) => void
}

const CAPTURE_SAMPLE_RATE = 16_000
const PLAYBACK_SAMPLE_RATE = 24_000
const ANALYSER_FFT_SIZE = 256
const ANALYSER_SMOOTHING = 0.78
const BARGE_IN_RMS_THRESHOLD = 0.035
const SPEECH_RMS_ACTIVITY_FLOOR = 0.018
const TIGHT_SPOT_COOLDOWN_MS = 12_000
const TURN_SEAL_IDLE_MS = 350
// Cap ephemeral latest-response buffer to ~5 minutes of 24kHz 16-bit mono PCM (~14.4 MB)
const MAX_EPHEMERAL_REPLAY_BYTES = PLAYBACK_SAMPLE_RATE * 2 * 300

/**
 * Exact inline fallback source of `/worklets/pcm-capture-processor.js` so
 * `audioWorklet.addModule` succeeds even in environments where static asset
 * resolution is blocked or delayed.
 */
const INLINE_PCM_WORKLET_FALLBACK_SOURCE = `
const TARGET_SAMPLE_RATE = 16000;
const PCM_FRAME_SAMPLES = 1600;
const GATE_SUBFRAME_SAMPLES = 640;
const BARGE_IN_CONSECUTIVE_WINDOWS = 3;
const DEFAULT_BARGE_IN_RMS_THRESHOLD = 0.035;

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const hostRate = typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.inputSampleRate = hostRate;
    this.resampleRatio = this.inputSampleRate / TARGET_SAMPLE_RATE;
    this.srcCursor = 0;
    this.weightedSum = 0;
    this.weightTotal = 0;
    this.prevInputSample = 0;
    this.hasPrevSample = false;
    this.pcmAccumulator = new Float32Array(PCM_FRAME_SAMPLES);
    this.pcmWriteIndex = 0;
    this.gateWindowBuffer = new Float32Array(GATE_SUBFRAME_SAMPLES);
    this.gateWindowIndex = 0;
    this.bargeInStreak = 0;
    this.preRollWindows = [];
    this.muted = false;
    this.gated = false;
    this.bargeInRmsThreshold = DEFAULT_BARGE_IN_RMS_THRESHOLD;
    this.stopped = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'set-muted') {
        this.muted = Boolean(msg.muted);
        if (this.muted) this.clearBuffers();
      } else if (msg.type === 'set-gated') {
        const nextGated = Boolean(msg.gated);
        if (typeof msg.bargeInRmsThreshold === 'number' && Number.isFinite(msg.bargeInRmsThreshold) && msg.bargeInRmsThreshold > 0) {
          this.bargeInRmsThreshold = msg.bargeInRmsThreshold;
        }
        if (nextGated !== this.gated) {
          this.gated = nextGated;
          this.gateWindowIndex = 0;
          this.gateWindowBuffer.fill(0);
          this.bargeInStreak = 0;
          this.clearPreRoll();
        }
      } else if (msg.type === 'stop') {
        this.stopped = true;
        this.muted = true;
        this.clearBuffers();
      }
    };
  }

  clearPreRoll() {
    for (let i = 0; i < this.preRollWindows.length; i++) this.preRollWindows[i].fill(0);
    this.preRollWindows = [];
  }

  clearBuffers() {
    this.pcmAccumulator.fill(0);
    this.pcmWriteIndex = 0;
    this.gateWindowBuffer.fill(0);
    this.gateWindowIndex = 0;
    this.bargeInStreak = 0;
    this.weightedSum = 0;
    this.weightTotal = 0;
    this.srcCursor = 0;
    this.prevInputSample = 0;
    this.hasPrevSample = false;
    this.clearPreRoll();
  }

  clampSample(v) {
    if (v > 1) return 1;
    if (v < -1) return -1;
    return Number.isFinite(v) ? v : 0;
  }

  computeRms(arr, len) {
    if (len <= 0) return 0;
    let sum = 0;
    for (let i = 0; i < len; i++) sum += arr[i] * arr[i];
    return Math.sqrt(sum / len);
  }

  emitPcmFrame(floatFrame) {
    if (this.muted || this.stopped) return;
    const byteBuffer = new ArrayBuffer(PCM_FRAME_SAMPLES * 2);
    const view = new DataView(byteBuffer);
    let sum = 0;
    for (let i = 0; i < PCM_FRAME_SAMPLES; i++) {
      const c = this.clampSample(floatFrame[i]);
      sum += c * c;
      const s16 = c < 0 ? Math.max(-32768, Math.round(c * 32768)) : Math.min(32767, Math.round(c * 32767));
      view.setInt16(i * 2, s16, true);
    }
    const rms = Math.sqrt(sum / PCM_FRAME_SAMPLES);
    this.port.postMessage({ type: 'pcm16k', buffer: byteBuffer, rms }, [byteBuffer]);
  }

  pushUngatedSample(s) {
    this.pcmAccumulator[this.pcmWriteIndex++] = s;
    if (this.pcmWriteIndex >= PCM_FRAME_SAMPLES) {
      this.emitPcmFrame(this.pcmAccumulator);
      this.pcmAccumulator.fill(0);
      this.pcmWriteIndex = 0;
    }
  }

  pushSample16k(raw) {
    if (this.muted || this.stopped) return;
    const sample = this.clampSample(raw);
    if (!this.gated) {
      this.pushUngatedSample(sample);
      return;
    }
    this.gateWindowBuffer[this.gateWindowIndex++] = sample;
    if (this.gateWindowIndex < GATE_SUBFRAME_SAMPLES) return;
    const windowRms = this.computeRms(this.gateWindowBuffer, GATE_SUBFRAME_SAMPLES);
    const copy = new Float32Array(this.gateWindowBuffer);
    this.gateWindowBuffer.fill(0);
    this.gateWindowIndex = 0;
    if (windowRms >= this.bargeInRmsThreshold) {
      this.bargeInStreak += 1;
      this.preRollWindows.push(copy);
      if (this.bargeInStreak >= BARGE_IN_CONSECUTIVE_WINDOWS) {
        this.gated = false;
        this.bargeInStreak = 0;
        this.port.postMessage({ type: 'barge-in', rms: windowRms });
        for (let w = 0; w < this.preRollWindows.length; w++) {
          const win = this.preRollWindows[w];
          for (let j = 0; j < win.length; j++) this.pushUngatedSample(win[j]);
          win.fill(0);
        }
        this.preRollWindows = [];
      }
    } else {
      copy.fill(0);
      this.bargeInStreak = 0;
      this.clearPreRoll();
    }
  }

  process(inputs) {
    if (this.stopped) return false;
    if (this.muted) return true;
    const ch = inputs[0];
    if (!ch || ch.length === 0 || !ch[0] || ch[0].length === 0) return true;
    const mono = ch[0];
    const ratio = this.resampleRatio;
    if (Math.abs(ratio - 1) < 1e-6) {
      for (let i = 0; i < mono.length; i++) this.pushSample16k(mono[i]);
      return true;
    }
    if (ratio > 1) {
      for (let i = 0; i < mono.length; i++) {
        const s = mono[i];
        const need = ratio - this.weightTotal;
        if (need <= 1) {
          this.weightedSum += s * need;
          this.pushSample16k(this.weightedSum / ratio);
          let rem = 1 - need;
          while (rem >= ratio) {
            this.pushSample16k(s);
            rem -= ratio;
          }
          this.weightedSum = s * rem;
          this.weightTotal = rem;
        } else {
          this.weightedSum += s;
          this.weightTotal += 1;
        }
      }
      return true;
    }
    let prev = this.hasPrevSample ? this.prevInputSample : mono[0];
    for (let i = 0; i < mono.length; i++) {
      const curr = mono[i];
      while (this.srcCursor <= 1) {
        this.pushSample16k(prev + (curr - prev) * this.srcCursor);
        this.srcCursor += ratio;
      }
      this.srcCursor -= 1;
      prev = curr;
    }
    this.prevInputSample = prev;
    this.hasPrevSample = true;
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`

type BrowserWindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const win = window as BrowserWindowWithWebkitAudio
  return window.AudioContext ?? win.webkitAudioContext ?? null
}

function createAudioContextWithPreferredRate(preferredSampleRate: number): AudioContext {
  const Ctor = getAudioContextConstructor()
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this browser.')
  }
  try {
    return new Ctor({ sampleRate: preferredSampleRate })
  } catch {
    return new Ctor()
  }
}

async function loadPcmWorkletModule(ctx: AudioContext): Promise<void> {
  try {
    await ctx.audioWorklet.addModule('/worklets/pcm-capture-processor.js')
    return
  } catch {
    const blob = new Blob([INLINE_PCM_WORKLET_FALLBACK_SOURCE], {
      type: 'application/javascript',
    })
    const blobUrl = URL.createObjectURL(blob)
    try {
      await ctx.audioWorklet.addModule(blobUrl)
    } finally {
      URL.revokeObjectURL(blobUrl)
    }
  }
}

function decodePcm24kInt16ToAudioBuffer(
  ctx: AudioContext,
  pcm24kBuffer: ArrayBuffer
): AudioBuffer | null {
  const sampleCount = Math.floor(pcm24kBuffer.byteLength / 2)
  if (sampleCount <= 0) return null

  const view = new DataView(pcm24kBuffer)
  const audioBuffer = ctx.createBuffer(1, sampleCount, PLAYBACK_SAMPLE_RATE)
  const channelData = audioBuffer.getChannelData(0)

  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true)
    const floatSample = int16 / 32768
    channelData[i] = floatSample > 1 ? 1 : floatSample < -1 ? -1 : floatSample
  }

  return audioBuffer
}

function mapGetUserMediaError(err: unknown): {
  permission: MicPermissionState | null
  message: string
} {
  const domName = err instanceof DOMException ? err.name : (err as { name?: string })?.name
  switch (domName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return {
        permission: 'denied',
        message:
          'Microphone permission was denied. Click the lock/tune icon in your browser address bar, set Microphone to Allow, and try again—or continue via Manual Text.',
      }
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        permission: null,
        message:
          'No microphone was detected on this device. Connect a microphone and try again, or continue studying with Manual Text.',
      }
    case 'NotReadableError':
    case 'TrackStartError':
      return {
        permission: null,
        message:
          'Your microphone is currently busy in another application. Close other audio apps and click Try Mic Again.',
      }
    case 'OverconstrainedError':
      return {
        permission: null,
        message:
          'Your microphone did not accept the requested audio configuration. Check your audio input device settings and try again.',
      }
    default:
      return {
        permission: null,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Unable to access microphone. You can retry or continue with Manual Text.',
      }
  }
}

export function useAudioPipeline(
  options: UseAudioPipelineOptions = {}
): UseAudioPipelineReturn {
  const {
    persistentMic = false,
    timeSpentSeconds = 0,
    timeBudgetSeconds = 600,
    thinkingMode = 'deep_think_aloud',
    onPcm16kChunk,
    onBargeIn,
    onTightSpotOrBudgetPrompt,
  } = options

  const [isMicActive, setIsMicActive] = useState(false)
  const [isMuted, setIsMutedState] = useState(false)
  const [isPersistentMic, setIsPersistentMicState] = useState<boolean>(persistentMic)
  const [permissionState, setPermissionState] = useState<MicPermissionState>('prompt')
  const [micError, setMicError] = useState<string | null>(null)

  const [isAiSpeaking, setIsAiSpeaking] = useState(false)
  const [isPlaybackPaused, setIsPlaybackPaused] = useState(false)
  const [isOutputMuted, setIsOutputMuted] = useState(false)
  const [hasReplayableAudio, setHasReplayableAudio] = useState(false)

  const [inputAnalyser, setInputAnalyser] = useState<AnalyserNode | null>(null)
  const [outputAnalyser, setOutputAnalyser] = useState<AnalyserNode | null>(null)

  // Latest callbacks & options refs
  const onPcm16kChunkRef = useRef(onPcm16kChunk)
  const onBargeInRef = useRef(onBargeIn)
  const onTightSpotOrBudgetPromptRef = useRef(onTightSpotOrBudgetPrompt)
  const thinkingModeRef = useRef<ThinkingMode>(thinkingMode)
  const timeSpentSecondsRef = useRef<number>(timeSpentSeconds)
  const timeBudgetSecondsRef = useRef<number>(timeBudgetSeconds)

  onPcm16kChunkRef.current = onPcm16kChunk
  onBargeInRef.current = onBargeIn
  onTightSpotOrBudgetPromptRef.current = onTightSpotOrBudgetPrompt
  thinkingModeRef.current = thinkingMode
  timeSpentSecondsRef.current = timeSpentSeconds
  timeBudgetSecondsRef.current = timeBudgetSeconds

  // Capture graph refs (16 kHz mono input — NEVER connected to destination)
  const captureContextRef = useRef<AudioContext | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const mediaSourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const inputAnalyserRef = useRef<AnalyserNode | null>(null)
  const workletNodeRef = useRef<AudioWorkletNode | null>(null)
  const startingMicRef = useRef(false)
  const isMutedRef = useRef(false)
  const isMicActiveRef = useRef(false)

  // Playback graph refs (dedicated 24 kHz mono output — independent of mic capture!)
  const playbackContextRef = useRef<AudioContext | null>(null)
  const outputAnalyserRef = useRef<AnalyserNode | null>(null)
  const outputGainRef = useRef<GainNode | null>(null)
  const scheduledSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set())
  const nextPlayTimeRef = useRef<number>(0)
  const isAiSpeakingRef = useRef(false)
  const isPlaybackPausedRef = useRef(false)
  const isOutputMutedRef = useRef(false)

  // Ephemeral RAM replay buffer for single latest AI turn ONLY (zeroed on new turn / stopMic / unmount)
  const latestTurnChunksRef = useRef<Uint8Array[]>([])
  const latestTurnBytesRef = useRef<number>(0)
  const activeTurnOpenRef = useRef<boolean>(false)
  const turnSealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Time-budget & tight-spot tracking refs
  const lastSpeechTimestampMsRef = useRef<number | null>(null)
  const recentTranscriptsRef = useRef<string[]>([])
  const budgetPromptFiredRef = useRef<boolean>(false)
  const lastTightSpotFiredAtRef = useRef<number>(0)
  const prevTimeSpentSecondsRef = useRef<number>(timeSpentSeconds)

  const mountedRef = useRef(true)

  // Sync controlled persistentMic prop updates
  useEffect(() => {
    setIsPersistentMicState(persistentMic)
  }, [persistentMic])

  // Passively inspect browser microphone permission state without touching hardware
  useEffect(() => {
    if (typeof window === 'undefined') return

    const Ctor = getAudioContextConstructor()
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported')
      return
    }

    if (!navigator.permissions?.query) return

    let active = true
    let permStatus: PermissionStatus | null = null

    const syncState = () => {
      if (!active || !permStatus) return
      if (permStatus.state === 'granted') setPermissionState('granted')
      else if (permStatus.state === 'denied') setPermissionState('denied')
      else setPermissionState('prompt')
    }

    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (!active) return
        permStatus = status
        syncState()
        status.onchange = syncState
      })
      .catch(() => {
        // Browsers like Firefox/Safari that don't expose 'microphone' in Permissions API stay 'prompt'
      })

    return () => {
      active = false
      if (permStatus) {
        permStatus.onchange = null
      }
    }
  }, [])

  const zeroEphemeralReplayBuffer = useCallback(() => {
    if (turnSealTimerRef.current !== null) {
      clearTimeout(turnSealTimerRef.current)
      turnSealTimerRef.current = null
    }
    for (const chunk of latestTurnChunksRef.current) {
      chunk.fill(0)
    }
    latestTurnChunksRef.current = []
    latestTurnBytesRef.current = 0
    activeTurnOpenRef.current = false
    if (mountedRef.current) {
      setHasReplayableAudio(false)
    }
  }, [])

  const syncWorkletEchoGate = useCallback(() => {
    const worklet = workletNodeRef.current
    if (!worklet) return
    const shouldGate =
      isAiSpeakingRef.current && !isPlaybackPausedRef.current && !isOutputMutedRef.current
    worklet.port.postMessage({
      type: 'set-gated',
      gated: shouldGate,
      bargeInRmsThreshold: BARGE_IN_RMS_THRESHOLD,
    })
  }, [])

  const ensurePlaybackGraph = useCallback((): {
    ctx: AudioContext
    analyser: AnalyserNode
    gain: GainNode
  } | null => {
    const Ctor = getAudioContextConstructor()
    if (!Ctor) return null

    if (
      playbackContextRef.current &&
      playbackContextRef.current.state !== 'closed' &&
      outputAnalyserRef.current &&
      outputGainRef.current
    ) {
      return {
        ctx: playbackContextRef.current,
        analyser: outputAnalyserRef.current,
        gain: outputGainRef.current,
      }
    }

    const ctx = createAudioContextWithPreferredRate(PLAYBACK_SAMPLE_RATE)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = ANALYSER_FFT_SIZE
    analyser.smoothingTimeConstant = ANALYSER_SMOOTHING

    const gain = ctx.createGain()
    gain.gain.value = isOutputMutedRef.current ? 0 : 1

    analyser.connect(gain)
    gain.connect(ctx.destination)

    playbackContextRef.current = ctx
    outputAnalyserRef.current = analyser
    outputGainRef.current = gain
    nextPlayTimeRef.current = 0

    if (mountedRef.current) {
      setOutputAnalyser(analyser)
    }

    return { ctx, analyser, gain }
  }, [])

  const stopAndFlushPlayback = useCallback(() => {
    if (turnSealTimerRef.current !== null) {
      clearTimeout(turnSealTimerRef.current)
      turnSealTimerRef.current = null
    }

    for (const source of scheduledSourcesRef.current) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // Already stopped
      }
      try {
        source.disconnect()
      } catch {
        // Ignore
      }
    }
    scheduledSourcesRef.current.clear()
    nextPlayTimeRef.current = 0
    activeTurnOpenRef.current = false

    if (playbackContextRef.current?.state === 'suspended') {
      void playbackContextRef.current.resume().catch(() => {})
    }

    isAiSpeakingRef.current = false
    isPlaybackPausedRef.current = false
    syncWorkletEchoGate()

    if (mountedRef.current) {
      setIsAiSpeaking(false)
      setIsPlaybackPaused(false)
    }
  }, [syncWorkletEchoGate])

  const schedulePcm24kBufferOnGraph = useCallback(
    (pcm24kBuffer: ArrayBuffer) => {
      const graph = ensurePlaybackGraph()
      if (!graph) return

      const { ctx, analyser } = graph
      const audioBuffer = decodePcm24kInt16ToAudioBuffer(ctx, pcm24kBuffer)
      if (!audioBuffer) return

      if (turnSealTimerRef.current !== null) {
        clearTimeout(turnSealTimerRef.current)
        turnSealTimerRef.current = null
      }

      if (ctx.state === 'suspended' && !isPlaybackPausedRef.current) {
        void ctx.resume().catch(() => {})
      }

      const source = ctx.createBufferSource()
      source.buffer = audioBuffer
      source.connect(analyser)

      const now = ctx.currentTime
      const startAt =
        nextPlayTimeRef.current > now ? nextPlayTimeRef.current : now + 0.008
      source.start(startAt)
      nextPlayTimeRef.current = startAt + audioBuffer.duration

      scheduledSourcesRef.current.add(source)

      if (!isPlaybackPausedRef.current) {
        isAiSpeakingRef.current = true
        syncWorkletEchoGate()
        if (mountedRef.current) {
          setIsAiSpeaking(true)
        }
      }

      source.onended = () => {
        scheduledSourcesRef.current.delete(source)
        try {
          source.disconnect()
        } catch {
          // Ignore
        }

        if (scheduledSourcesRef.current.size === 0) {
          nextPlayTimeRef.current = 0
          isAiSpeakingRef.current = false
          isPlaybackPausedRef.current = false
          syncWorkletEchoGate()

          if (mountedRef.current) {
            setIsAiSpeaking(false)
            setIsPlaybackPaused(false)
          }

          if (turnSealTimerRef.current !== null) {
            clearTimeout(turnSealTimerRef.current)
          }
          turnSealTimerRef.current = setTimeout(() => {
            activeTurnOpenRef.current = false
            turnSealTimerRef.current = null
          }, TURN_SEAL_IDLE_MS)
        }
      }
    },
    [ensurePlaybackGraph, syncWorkletEchoGate]
  )

  const enqueuePcm24kChunk = useCallback(
    (pcm24kBuffer: ArrayBuffer) => {
      if (!pcm24kBuffer || pcm24kBuffer.byteLength < 2) return

      // Start of a new assistant response: zero previous turn's ephemeral RAM buffer first
      if (!activeTurnOpenRef.current) {
        for (const oldChunk of latestTurnChunksRef.current) {
          oldChunk.fill(0)
        }
        latestTurnChunksRef.current = []
        latestTurnBytesRef.current = 0
        activeTurnOpenRef.current = true
      }

      if (
        latestTurnBytesRef.current + pcm24kBuffer.byteLength <=
        MAX_EPHEMERAL_REPLAY_BYTES
      ) {
        const copy = new Uint8Array(pcm24kBuffer.byteLength)
        copy.set(new Uint8Array(pcm24kBuffer))
        latestTurnChunksRef.current.push(copy)
        latestTurnBytesRef.current += copy.byteLength
        if (mountedRef.current) {
          setHasReplayableAudio(true)
        }
      }

      schedulePcm24kBufferOnGraph(pcm24kBuffer)
    },
    [schedulePcm24kBufferOnGraph]
  )

  const pausePlayback = useCallback(() => {
    const ctx = playbackContextRef.current
    if (!ctx || scheduledSourcesRef.current.size === 0) return
    if (ctx.state === 'running') {
      void ctx.suspend().catch(() => {})
    }
    isPlaybackPausedRef.current = true
    isAiSpeakingRef.current = false
    syncWorkletEchoGate()

    if (mountedRef.current) {
      setIsPlaybackPaused(true)
      setIsAiSpeaking(false)
    }
  }, [syncWorkletEchoGate])

  const resumePlayback = useCallback(() => {
    const ctx = playbackContextRef.current
    if (!ctx || scheduledSourcesRef.current.size === 0) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    isPlaybackPausedRef.current = false
    isAiSpeakingRef.current = true
    syncWorkletEchoGate()

    if (mountedRef.current) {
      setIsPlaybackPaused(false)
      setIsAiSpeaking(true)
    }
  }, [syncWorkletEchoGate])

  const repeatLastResponse = useCallback(() => {
    if (latestTurnChunksRef.current.length === 0) return
    const chunksSnapshot = latestTurnChunksRef.current.slice()
    stopAndFlushPlayback()
    activeTurnOpenRef.current = false

    for (const chunk of chunksSnapshot) {
      const replayCopy = new Uint8Array(chunk.byteLength)
      replayCopy.set(chunk)
      schedulePcm24kBufferOnGraph(replayCopy.buffer)
    }
  }, [schedulePcm24kBufferOnGraph, stopAndFlushPlayback])

  const toggleOutputMute = useCallback(() => {
    const nextMuted = !isOutputMutedRef.current
    isOutputMutedRef.current = nextMuted
    if (outputGainRef.current) {
      outputGainRef.current.gain.value = nextMuted ? 0 : 1
    }
    syncWorkletEchoGate()
    if (mountedRef.current) {
      setIsOutputMuted(nextMuted)
    }
  }, [syncWorkletEchoGate])

  const tearDownCaptureOnly = useCallback(() => {
    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.postMessage({ type: 'stop' })
      } catch {
        // Ignore
      }
      workletNodeRef.current.port.onmessage = null
      try {
        workletNodeRef.current.disconnect()
      } catch {
        // Ignore
      }
      workletNodeRef.current = null
    }

    if (mediaSourceRef.current) {
      try {
        mediaSourceRef.current.disconnect()
      } catch {
        // Ignore
      }
      mediaSourceRef.current = null
    }

    if (inputAnalyserRef.current) {
      try {
        inputAnalyserRef.current.disconnect()
      } catch {
        // Ignore
      }
      inputAnalyserRef.current = null
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.onended = null
        try {
          track.stop()
        } catch {
          // Ignore
        }
      }
      mediaStreamRef.current = null
    }

    if (captureContextRef.current) {
      const ctx = captureContextRef.current
      captureContextRef.current = null
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {})
      }
    }

    isMicActiveRef.current = false
    isMutedRef.current = false

    if (mountedRef.current) {
      setInputAnalyser(null)
      setIsMicActive(false)
      setIsMutedState(false)
    }
  }, [])

  const stopMic = useCallback(() => {
    tearDownCaptureOnly()
    zeroEphemeralReplayBuffer()
  }, [tearDownCaptureOnly, zeroEphemeralReplayBuffer])

  const setMuted = useCallback((muted: boolean) => {
    isMutedRef.current = muted
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getAudioTracks()) {
        track.enabled = !muted
      }
    }
    if (workletNodeRef.current) {
      workletNodeRef.current.port.postMessage({
        type: 'set-muted',
        muted,
      })
    }
    if (mountedRef.current) {
      setIsMutedState(muted)
    }
  }, [])

  const toggleMute = useCallback(() => {
    setMuted(!isMutedRef.current)
  }, [setMuted])

  const setPersistentMic = useCallback((enabled: boolean) => {
    setIsPersistentMicState(enabled)
  }, [])

  const startMic = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false

    const Ctor = getAudioContextConstructor()
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      if (mountedRef.current) {
        setPermissionState('unsupported')
        setMicError(
          'Your browser does not support real-time Web Audio / microphone capture. You can continue using Manual Text below.'
        )
      }
      return false
    }

    if (isMicActiveRef.current && captureContextRef.current && mediaStreamRef.current) {
      if (captureContextRef.current.state === 'suspended') {
        await captureContextRef.current.resume().catch(() => {})
      }
      if (isMutedRef.current) {
        setMuted(false)
      }
      if (mountedRef.current) {
        setMicError(null)
      }
      return true
    }

    if (startingMicRef.current) {
      return false
    }
    startingMicRef.current = true

    if (mountedRef.current) {
      setMicError(null)
    }

    let acquiredStream: MediaStream | null = null
    let createdContext: AudioContext | null = null

    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: CAPTURE_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      if (!mountedRef.current) {
        for (const track of acquiredStream.getTracks()) track.stop()
        return false
      }

      setPermissionState('granted')

      createdContext = createAudioContextWithPreferredRate(CAPTURE_SAMPLE_RATE)
      if (createdContext.state === 'suspended') {
        await createdContext.resume()
      }

      if (!createdContext.audioWorklet) {
        throw new Error(
          'AudioWorklet is unavailable in this context (HTTPS or localhost is required).'
        )
      }

      await loadPcmWorkletModule(createdContext)

      if (!mountedRef.current) {
        for (const track of acquiredStream.getTracks()) track.stop()
        await createdContext.close().catch(() => {})
        return false
      }

      const sourceNode = createdContext.createMediaStreamSource(acquiredStream)
      const analyser = createdContext.createAnalyser()
      analyser.fftSize = ANALYSER_FFT_SIZE
      analyser.smoothingTimeConstant = ANALYSER_SMOOTHING

      const workletNode = new AudioWorkletNode(
        createdContext,
        'pcm-capture-processor',
        {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        }
      )

      // Connect MediaStreamSource -> inputAnalyser -> AudioWorkletNode
      // Deliberately NOT connected to `createdContext.destination` so student NEVER hears mic loopback!
      sourceNode.connect(analyser)
      analyser.connect(workletNode)

      workletNode.port.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type: 'pcm16k'; buffer: ArrayBuffer; rms: number }
          | { type: 'barge-in'; rms: number }
          | undefined

        if (!data) return

        if (data.type === 'barge-in') {
          lastSpeechTimestampMsRef.current = Date.now()
          stopAndFlushPlayback()
          onBargeInRef.current?.()
          return
        }

        if (data.type === 'pcm16k') {
          if (isMutedRef.current || !isMicActiveRef.current) return
          if (data.rms >= SPEECH_RMS_ACTIVITY_FLOOR) {
            lastSpeechTimestampMsRef.current = Date.now()
          }
          onPcm16kChunkRef.current?.(data.buffer)
        }
      }

      // Handle unexpected hardware disconnect / OS revocation cleanly
      for (const track of acquiredStream.getAudioTracks()) {
        track.onended = () => {
          tearDownCaptureOnly()
        }
      }

      captureContextRef.current = createdContext
      mediaStreamRef.current = acquiredStream
      mediaSourceRef.current = sourceNode
      inputAnalyserRef.current = analyser
      workletNodeRef.current = workletNode
      isMicActiveRef.current = true
      isMutedRef.current = false

      workletNode.port.postMessage({ type: 'set-muted', muted: false })
      syncWorkletEchoGate()

      setInputAnalyser(analyser)
      setIsMicActive(true)
      setIsMutedState(false)
      setMicError(null)

      return true
    } catch (err) {
      if (acquiredStream) {
        for (const track of acquiredStream.getTracks()) {
          try {
            track.stop()
          } catch {
            // Ignore
          }
        }
      }
      if (createdContext && createdContext.state !== 'closed') {
        void createdContext.close().catch(() => {})
      }

      const mapped = mapGetUserMediaError(err)
      if (mountedRef.current) {
        if (mapped.permission) {
          setPermissionState(mapped.permission)
        }
        setMicError(mapped.message)
        setIsMicActive(false)
        setInputAnalyser(null)
      }
      return false
    } finally {
      startingMicRef.current = false
    }
  }, [setMuted, stopAndFlushPlayback, syncWorkletEchoGate, tearDownCaptureOnly])

  const notifyTranscriptActivity = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return

    const now = Date.now()
    lastSpeechTimestampMsRef.current = now

    const evaluation = evaluateStudyPaceState({
      thinkingMode: thinkingModeRef.current,
      timeSpentSeconds: timeSpentSecondsRef.current,
      timeBudgetSeconds: timeBudgetSecondsRef.current,
      lastSpeechTimestampMs: now,
      nowMs: now,
      latestTranscript: trimmed,
      recentTranscripts: recentTranscriptsRef.current,
      budgetPromptAlreadyFired: budgetPromptFiredRef.current,
    })

    recentTranscriptsRef.current = [
      ...recentTranscriptsRef.current.slice(-7),
      trimmed,
    ]

    if (
      evaluation.shouldTriggerCheckIn &&
      evaluation.reason &&
      evaluation.checkInPrompt
    ) {
      if (evaluation.reason === 'tight_spot') {
        if (now - lastTightSpotFiredAtRef.current >= TIGHT_SPOT_COOLDOWN_MS) {
          lastTightSpotFiredAtRef.current = now
          onTightSpotOrBudgetPromptRef.current?.({
            reason: 'tight_spot',
            message: evaluation.checkInPrompt,
          })
        }
      } else if (evaluation.reason === 'budget_expired') {
        budgetPromptFiredRef.current = true
        onTightSpotOrBudgetPromptRef.current?.({
          reason: 'budget_expired',
          message: evaluation.checkInPrompt,
        })
      }
    }
  }, [])

  // Evaluate time-budget transitions on timer ticks (NEVER interrupts normal silence before budget expires)
  useEffect(() => {
    // Detect question switch when timer resets back near 0
    if (prevTimeSpentSecondsRef.current > 5 && timeSpentSeconds <= 2) {
      budgetPromptFiredRef.current = false
      recentTranscriptsRef.current = []
      lastTightSpotFiredAtRef.current = 0
    }
    prevTimeSpentSecondsRef.current = timeSpentSeconds

    const evaluation = evaluateStudyPaceState({
      thinkingMode,
      timeSpentSeconds,
      timeBudgetSeconds,
      lastSpeechTimestampMs: lastSpeechTimestampMsRef.current,
      nowMs: Date.now(),
      recentTranscripts: recentTranscriptsRef.current,
      budgetPromptAlreadyFired: budgetPromptFiredRef.current,
    })

    if (
      evaluation.shouldTriggerCheckIn &&
      evaluation.reason === 'budget_expired' &&
      evaluation.checkInPrompt
    ) {
      budgetPromptFiredRef.current = true
      onTightSpotOrBudgetPromptRef.current?.({
        reason: 'budget_expired',
        message: evaluation.checkInPrompt,
      })
    }
  }, [thinkingMode, timeBudgetSeconds, timeSpentSeconds])

  // Strict privacy unmount cleanup: stop all hardware tracks, close contexts, zero ephemeral RAM
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopAndFlushPlayback()
      tearDownCaptureOnly()
      zeroEphemeralReplayBuffer()

      if (outputGainRef.current) {
        try {
          outputGainRef.current.disconnect()
        } catch {
          // Ignore
        }
        outputGainRef.current = null
      }
      if (outputAnalyserRef.current) {
        try {
          outputAnalyserRef.current.disconnect()
        } catch {
          // Ignore
        }
        outputAnalyserRef.current = null
      }
      if (playbackContextRef.current) {
        const ctx = playbackContextRef.current
        playbackContextRef.current = null
        if (ctx.state !== 'closed') {
          void ctx.close().catch(() => {})
        }
      }
    }
  }, [stopAndFlushPlayback, tearDownCaptureOnly, zeroEphemeralReplayBuffer])

  return {
    isMicActive,
    isMuted,
    isPersistentMic,
    setPersistentMic,
    permissionState,
    micError,
    isAiSpeaking,
    isPlaybackPaused,
    isOutputMuted,
    hasReplayableAudio,
    inputAnalyser,
    outputAnalyser,
    startMic,
    stopMic,
    toggleMute,
    setMuted,
    enqueuePcm24kChunk,
    pausePlayback,
    resumePlayback,
    repeatLastResponse,
    stopAndFlushPlayback,
    toggleOutputMute,
    notifyTranscriptActivity,
  }
}
