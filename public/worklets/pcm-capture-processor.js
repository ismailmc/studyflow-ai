/**
 * StudyFlow — 16 kHz Mono 16-bit PCM Capture & Echo-Gate AudioWorkletProcessor
 *
 * Runs on the dedicated Web Audio rendering thread (`AudioWorkletGlobalScope`):
 * 1. Downsamples mono mic input from hardware `sampleRate` (e.g. 48 kHz / 44.1 kHz)
 *    to 16,000 Hz using fractional anti-aliased boxcar averaging across render quanta.
 * 2. Emits 100 ms frames (1,600 samples = 3,200 bytes) of little-endian 16-bit PCM
 *    (`{ type: 'pcm16k', buffer, rms }`) via zero-copy `ArrayBuffer` transfer.
 * 3. Enforces instant mute (`{ type: 'set-muted', muted }`) — emits zero audio frames
 *    and zeros internal buffers immediately when muted.
 * 4. Enforces AI echo-prevention gate (`{ type: 'set-gated', gated, bargeInRmsThreshold }`)
 *    while 24 kHz mentor speech is playing, suppressing mic frames until sustained
 *    student speech exceeds `bargeInRmsThreshold` for 3 consecutive ~40 ms windows
 *    (~120 ms), then immediately firing `{ type: 'barge-in', rms }`, un-gating, and
 *    flushing the buffered speech onset so the student's interruption is never clipped.
 */

const TARGET_SAMPLE_RATE = 16000
const PCM_FRAME_SAMPLES = 1600 // 100 ms @ 16 kHz = 3,200 bytes
const GATE_SUBFRAME_SAMPLES = 640 // 40 ms @ 16 kHz -> 3 consecutive windows = 120 ms
const BARGE_IN_CONSECUTIVE_WINDOWS = 3
const DEFAULT_BARGE_IN_RMS_THRESHOLD = 0.035

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()

    const hostRate =
      typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate > 0
        ? sampleRate
        : 48000

    this.inputSampleRate = hostRate
    this.resampleRatio = this.inputSampleRate / TARGET_SAMPLE_RATE

    // Fractional downsampler accumulator state across 128-frame render blocks
    this.srcCursor = 0
    this.weightedSum = 0
    this.weightTotal = 0
    this.prevInputSample = 0
    this.hasPrevSample = false

    // Outgoing 100 ms (1,600-sample) PCM accumulator
    this.pcmAccumulator = new Float32Array(PCM_FRAME_SAMPLES)
    this.pcmWriteIndex = 0

    // 40 ms sub-window buffer for sustained 3-frame (~120 ms) barge-in detection
    this.gateWindowBuffer = new Float32Array(GATE_SUBFRAME_SAMPLES)
    this.gateWindowIndex = 0
    this.bargeInStreak = 0
    this.preRollWindows = []

    // Control flags
    this.muted = false
    this.gated = false
    this.bargeInRmsThreshold = DEFAULT_BARGE_IN_RMS_THRESHOLD
    this.stopped = false

    this.port.onmessage = (event) => {
      const msg = event.data
      if (!msg || typeof msg.type !== 'string') return

      if (msg.type === 'set-muted') {
        const nextMuted = Boolean(msg.muted)
        this.muted = nextMuted
        if (nextMuted) {
          this.clearBuffers()
        }
      } else if (msg.type === 'set-gated') {
        const nextGated = Boolean(msg.gated)
        if (
          typeof msg.bargeInRmsThreshold === 'number' &&
          Number.isFinite(msg.bargeInRmsThreshold) &&
          msg.bargeInRmsThreshold > 0
        ) {
          this.bargeInRmsThreshold = msg.bargeInRmsThreshold
        }
        if (nextGated !== this.gated) {
          this.gated = nextGated
          this.gateWindowIndex = 0
          this.gateWindowBuffer.fill(0)
          this.bargeInStreak = 0
          this.clearPreRoll()
        }
      } else if (msg.type === 'stop') {
        this.stopped = true
        this.muted = true
        this.clearBuffers()
      }
    }
  }

  clearPreRoll() {
    for (let i = 0; i < this.preRollWindows.length; i++) {
      this.preRollWindows[i].fill(0)
    }
    this.preRollWindows = []
  }

  clearBuffers() {
    this.pcmAccumulator.fill(0)
    this.pcmWriteIndex = 0
    this.gateWindowBuffer.fill(0)
    this.gateWindowIndex = 0
    this.bargeInStreak = 0
    this.weightedSum = 0
    this.weightTotal = 0
    this.srcCursor = 0
    this.prevInputSample = 0
    this.hasPrevSample = false
    this.clearPreRoll()
  }

  clampSample(value) {
    if (value > 1) return 1
    if (value < -1) return -1
    return Number.isFinite(value) ? value : 0
  }

  computeRms(floatSamples, length) {
    if (length <= 0) return 0
    let sumSquares = 0
    for (let i = 0; i < length; i++) {
      const s = floatSamples[i]
      sumSquares += s * s
    }
    return Math.sqrt(sumSquares / length)
  }

  emitPcmFrame(floatFrame) {
    if (this.muted || this.stopped) return

    const byteBuffer = new ArrayBuffer(PCM_FRAME_SAMPLES * 2)
    const view = new DataView(byteBuffer)
    let sumSquares = 0

    for (let i = 0; i < PCM_FRAME_SAMPLES; i++) {
      const clamped = this.clampSample(floatFrame[i])
      sumSquares += clamped * clamped
      const int16Sample =
        clamped < 0 ? Math.max(-32768, Math.round(clamped * 32768)) : Math.min(32767, Math.round(clamped * 32767))
      view.setInt16(i * 2, int16Sample, true)
    }

    const rms = Math.sqrt(sumSquares / PCM_FRAME_SAMPLES)
    this.port.postMessage(
      {
        type: 'pcm16k',
        buffer: byteBuffer,
        rms,
      },
      [byteBuffer]
    )
  }

  pushUngatedSample(sample16k) {
    this.pcmAccumulator[this.pcmWriteIndex++] = sample16k
    if (this.pcmWriteIndex >= PCM_FRAME_SAMPLES) {
      this.emitPcmFrame(this.pcmAccumulator)
      this.pcmAccumulator.fill(0)
      this.pcmWriteIndex = 0
    }
  }

  pushSample16k(rawSample) {
    if (this.muted || this.stopped) return

    const sample = this.clampSample(rawSample)

    if (!this.gated) {
      this.pushUngatedSample(sample)
      return
    }

    // Echo-prevention gate active while AI 24 kHz audio is playing:
    // Collect 40 ms windows and check for 3 consecutive windows (~120 ms) above threshold.
    this.gateWindowBuffer[this.gateWindowIndex++] = sample
    if (this.gateWindowIndex < GATE_SUBFRAME_SAMPLES) {
      return
    }

    const windowRms = this.computeRms(this.gateWindowBuffer, GATE_SUBFRAME_SAMPLES)
    const windowCopy = new Float32Array(this.gateWindowBuffer)
    this.gateWindowBuffer.fill(0)
    this.gateWindowIndex = 0

    if (windowRms >= this.bargeInRmsThreshold) {
      this.bargeInStreak += 1
      this.preRollWindows.push(windowCopy)

      if (this.bargeInStreak >= BARGE_IN_CONSECUTIVE_WINDOWS) {
        // Sustained human barge-in confirmed: un-gate immediately & preserve onset speech!
        this.gated = false
        this.bargeInStreak = 0

        this.port.postMessage({
          type: 'barge-in',
          rms: windowRms,
        })

        for (let w = 0; w < this.preRollWindows.length; w++) {
          const onsetWindow = this.preRollWindows[w]
          for (let j = 0; j < onsetWindow.length; j++) {
            this.pushUngatedSample(onsetWindow[j])
          }
          onsetWindow.fill(0)
        }
        this.preRollWindows = []
      }
    } else {
      // Transient speaker echo or brief noise: discard and keep suppressing
      windowCopy.fill(0)
      this.bargeInStreak = 0
      this.clearPreRoll()
    }
  }

  process(inputs) {
    if (this.stopped) {
      return false
    }

    if (this.muted) {
      return true
    }

    const inputChannels = inputs[0]
    if (!inputChannels || inputChannels.length === 0) {
      return true
    }

    const monoInput = inputChannels[0]
    if (!monoInput || monoInput.length === 0) {
      return true
    }

    const ratio = this.resampleRatio

    // Exact 16 kHz native capture fast path
    if (Math.abs(ratio - 1) < 1e-6) {
      for (let i = 0; i < monoInput.length; i++) {
        this.pushSample16k(monoInput[i])
      }
      return true
    }

    // Downsampling path (e.g. 48 kHz -> 16 kHz or 44.1 kHz -> 16 kHz)
    // Uses fractional boxcar anti-alias averaging across render block boundaries.
    if (ratio > 1) {
      for (let i = 0; i < monoInput.length; i++) {
        const s = monoInput[i]
        const remainingNeeded = ratio - this.weightTotal

        if (remainingNeeded <= 1) {
          this.weightedSum += s * remainingNeeded
          const averaged = this.weightedSum / ratio
          this.pushSample16k(averaged)

          const leftover = 1 - remainingNeeded
          // Handle large ratios cleanly if leftover spans another output sample
          let rem = leftover
          while (rem >= ratio) {
            this.pushSample16k(s)
            rem -= ratio
          }
          this.weightedSum = s * rem
          this.weightTotal = rem
        } else {
          this.weightedSum += s
          this.weightTotal += 1
        }
      }
      return true
    }

    // Upsampling fallback if hardware rate is ever < 16 kHz (e.g. 8 kHz Bluetooth HFP)
    let prev = this.hasPrevSample ? this.prevInputSample : monoInput[0]
    for (let i = 0; i < monoInput.length; i++) {
      const curr = monoInput[i]
      while (this.srcCursor <= 1) {
        const interpolated = prev + (curr - prev) * this.srcCursor
        this.pushSample16k(interpolated)
        this.srcCursor += ratio
      }
      this.srcCursor -= 1
      prev = curr
    }
    this.prevInputSample = prev
    this.hasPrevSample = true

    return true
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor)
