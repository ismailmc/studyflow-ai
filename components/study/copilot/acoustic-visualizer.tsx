'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * Real-time SVG Acoustic Core + Harmonic Equalizer.
 *
 * STRICT NO-MOCK POLICY: every pixel of motion here is derived from live Web Audio
 * `AnalyserNode` data (`getByteFrequencyData` / `getByteTimeDomainData`). There is no
 * sine-wave idle animation and no `Math.random()`. When the mic is off, muted, or the
 * room is silent, the halo rests at its baseline radius (scale(1)) and every bar sits
 * flat on a 2px baseline tick.
 */

export interface AcousticVisualizerProps {
  inputAnalyser: AnalyserNode | null
  outputAnalyser: AnalyserNode | null
  isMicActive: boolean
  isMuted: boolean
  isAiSpeaking: boolean
  isPlaybackPaused?: boolean
  isOutputMuted?: boolean
  barCount?: number
  className?: string
}

type VisualizerSource = 'input' | 'output' | 'rest'

const VIEW_W = 360
const VIEW_H = 120
const CENTER_X = 60
const CENTER_Y = 60
const CORE_RADIUS = 27
const HALO_BASE_RADIUS = 38
const HALO_MAX_EXTRA = 18
const BAR_AREA_X0 = 128
const BAR_AREA_X1 = 350
const BAR_MIN_HEIGHT = 2
const BAR_MAX_HEIGHT = 96

// Noise floor applied to genuine analyser data so a silent (noise-suppressed) room
// renders perfectly flat rather than flickering with sub-audible hiss.
const FFT_NOISE_FLOOR = 0.07
const RMS_NOISE_FLOOR = 0.006

const COLORS = {
  espresso: '#3D281A',
  caramel: '#B56532',
  sage: '#4A6B50',
  border: '#E6DDD0',
  rest: '#CDBFAE',
} as const

interface BinRange {
  start: number
  end: number
}

/** Logarithmically spaced FFT bin ranges (≈ mel-like spacing) for the given analyser. */
function computeLogBinRanges(analyser: AnalyserNode, bands: number): BinRange[] {
  const binCount = analyser.frequencyBinCount
  const nyquist = analyser.context.sampleRate / 2
  const hzPerBin = nyquist / binCount
  const fMin = 90
  const fMax = Math.min(nyquist * 0.95, 7800)
  const ratio = fMax / fMin
  const ranges: BinRange[] = []

  for (let i = 0; i < bands; i += 1) {
    const f0 = fMin * Math.pow(ratio, i / bands)
    const f1 = fMin * Math.pow(ratio, (i + 1) / bands)
    const start = Math.min(binCount - 1, Math.max(0, Math.floor(f0 / hzPerBin)))
    const end = Math.min(binCount, Math.max(start + 1, Math.ceil(f1 / hzPerBin)))
    ranges.push({ start, end })
  }
  return ranges
}

/** Bin range covering low-mid speech energy (~150 Hz – 1.5 kHz) for the halo. */
function computeLowMidRange(analyser: AnalyserNode): BinRange {
  const binCount = analyser.frequencyBinCount
  const hzPerBin = analyser.context.sampleRate / 2 / binCount
  const start = Math.max(0, Math.floor(150 / hzPerBin))
  const end = Math.min(binCount, Math.max(start + 1, Math.ceil(1500 / hzPerBin)))
  return { start, end }
}

function computeRms(timeData: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < timeData.length; i += 1) {
    const v = ((timeData[i] ?? 128) - 128) / 128
    sum += v * v
  }
  const rms = Math.sqrt(sum / Math.max(1, timeData.length))
  return rms < RMS_NOISE_FLOOR ? 0 : rms
}

function gateFft(raw: number): number {
  const norm = raw / 255
  if (norm <= FFT_NOISE_FLOOR) return 0
  return Math.min(1, (norm - FFT_NOISE_FLOOR) / (1 - FFT_NOISE_FLOOR))
}

export function getAcousticCaption({
  isMicActive,
  isMuted,
  isAiSpeaking,
  isPlaybackPaused,
  isOutputMuted,
}: Pick<
  AcousticVisualizerProps,
  'isMicActive' | 'isMuted' | 'isAiSpeaking' | 'isPlaybackPaused' | 'isOutputMuted'
>): string {
  if (isAiSpeaking && isPlaybackPaused) return 'Mentor Paused · Playback Held'
  if (isAiSpeaking && isMicActive && !isMuted) {
    return 'Echo Gate Active · Speak to Interrupt'
  }
  if (isAiSpeaking) {
    return isOutputMuted ? 'Mentor Speaking · Audio Muted' : 'Mentor Speaking · 24 kHz'
  }
  if (isMicActive && isMuted) return 'Muted · Mic Paused'
  if (isMicActive) return 'Listening · 16 kHz PCM'
  return 'Mic Off · Zero Recording'
}

export function AcousticVisualizer({
  inputAnalyser,
  outputAnalyser,
  isMicActive,
  isMuted,
  isAiSpeaking,
  isPlaybackPaused = false,
  isOutputMuted = false,
  barCount = 20,
  className,
}: AcousticVisualizerProps) {
  const bands = Math.min(24, Math.max(16, Math.round(barCount)))

  const haloRef = React.useRef<SVGCircleElement | null>(null)
  const coreGroupRef = React.useRef<SVGGElement | null>(null)
  const coreRingRef = React.useRef<SVGCircleElement | null>(null)
  const barRefs = React.useRef<Array<SVGRectElement | null>>([])

  const inputLive = Boolean(inputAnalyser) && isMicActive && !isMuted
  const outputLive =
    Boolean(outputAnalyser) && isAiSpeaking && !isPlaybackPaused && !isOutputMuted

  // Primary source drives the equalizer + halo. AI playback takes precedence; while the
  // echo gate is active the student's live mic energy still drives the inner core ring.
  const primarySource: VisualizerSource = outputLive
    ? 'output'
    : inputLive
      ? 'input'
      : 'rest'

  const accent =
    primarySource === 'output'
      ? COLORS.sage
      : primarySource === 'input'
        ? COLORS.caramel
        : COLORS.rest

  const barLayout = React.useMemo(() => {
    const slot = (BAR_AREA_X1 - BAR_AREA_X0) / bands
    const width = Math.max(3, slot * 0.58)
    return Array.from({ length: bands }, (_, i) => ({
      x: BAR_AREA_X0 + i * slot + (slot - width) / 2,
      width,
    }))
  }, [bands])

  const applyRestState = React.useCallback(() => {
    if (haloRef.current) {
      haloRef.current.setAttribute('r', String(HALO_BASE_RADIUS))
      haloRef.current.setAttribute('stroke-opacity', '0.18')
    }
    if (coreGroupRef.current) {
      coreGroupRef.current.setAttribute(
        'transform',
        `translate(${CENTER_X} ${CENTER_Y}) scale(1) translate(${-CENTER_X} ${-CENTER_Y})`
      )
    }
    if (coreRingRef.current) {
      coreRingRef.current.setAttribute('stroke-width', '3')
    }
    for (const bar of barRefs.current) {
      if (!bar) continue
      bar.setAttribute('height', String(BAR_MIN_HEIGHT))
      bar.setAttribute('y', String(CENTER_Y - BAR_MIN_HEIGHT / 2))
    }
  }, [])

  React.useEffect(() => {
    const primary =
      primarySource === 'output'
        ? outputAnalyser
        : primarySource === 'input'
          ? inputAnalyser
          : null
    const secondary =
      primarySource === 'output' && inputLive ? inputAnalyser : null

    if (!primary) {
      applyRestState()
      return
    }

    const freqData = new Uint8Array(primary.frequencyBinCount)
    const timeData = new Uint8Array(primary.fftSize)
    const secondaryTime = secondary ? new Uint8Array(secondary.fftSize) : null
    const ranges = computeLogBinRanges(primary, bands)
    const lowMid = computeLowMidRange(primary)
    const displayed = new Float32Array(bands)
    let displayedEnergy = 0
    let rafId = 0

    const tick = () => {
      primary.getByteFrequencyData(freqData)
      primary.getByteTimeDomainData(timeData)

      // Harmonic equalizer bars (log-spaced bins, real energy only)
      for (let i = 0; i < bands; i += 1) {
        const range = ranges[i]
        if (!range) continue
        let sum = 0
        for (let b = range.start; b < range.end; b += 1) {
          sum += freqData[b] ?? 0
        }
        const target = gateFft(sum / Math.max(1, range.end - range.start))
        // Fast attack, gentle release — applied to real data, decays to exactly 0.
        const prev = displayed[i] ?? 0
        const next = target >= prev ? target : prev * 0.82
        displayed[i] = next < 0.01 ? 0 : next

        const bar = barRefs.current[i]
        if (bar) {
          const h = BAR_MIN_HEIGHT + (displayed[i] ?? 0) * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT)
          bar.setAttribute('height', h.toFixed(2))
          bar.setAttribute('y', (CENTER_Y - h / 2).toFixed(2))
        }
      }

      // Acoustic core halo: RMS + low-mid FFT energy
      const rms = computeRms(timeData)
      let lowMidSum = 0
      for (let b = lowMid.start; b < lowMid.end; b += 1) {
        lowMidSum += freqData[b] ?? 0
      }
      const lowMidEnergy = gateFft(lowMidSum / Math.max(1, lowMid.end - lowMid.start))
      const energyTarget = Math.min(1, rms * 3.4 * 0.55 + lowMidEnergy * 0.45)
      displayedEnergy =
        energyTarget >= displayedEnergy ? energyTarget : displayedEnergy * 0.86
      if (displayedEnergy < 0.005) displayedEnergy = 0

      if (haloRef.current) {
        haloRef.current.setAttribute(
          'r',
          (HALO_BASE_RADIUS + displayedEnergy * HALO_MAX_EXTRA).toFixed(2)
        )
        haloRef.current.setAttribute(
          'stroke-opacity',
          (0.18 + displayedEnergy * 0.72).toFixed(3)
        )
      }
      if (coreGroupRef.current) {
        const scale = 1 + displayedEnergy * 0.09
        coreGroupRef.current.setAttribute(
          'transform',
          `translate(${CENTER_X} ${CENTER_Y}) scale(${scale.toFixed(4)}) translate(${-CENTER_X} ${-CENTER_Y})`
        )
      }

      // Inner ring: student's live mic energy while the echo gate is active
      if (coreRingRef.current) {
        let ringWidth = 3
        if (secondary && secondaryTime) {
          secondary.getByteTimeDomainData(secondaryTime)
          ringWidth = 3 + Math.min(1, computeRms(secondaryTime) * 4) * 5
        }
        coreRingRef.current.setAttribute('stroke-width', ringWidth.toFixed(2))
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
      applyRestState()
    }
  }, [
    applyRestState,
    bands,
    inputAnalyser,
    inputLive,
    outputAnalyser,
    primarySource,
  ])

  const caption = getAcousticCaption({
    isMicActive,
    isMuted,
    isAiSpeaking,
    isPlaybackPaused,
    isOutputMuted,
  })

  const captionTone =
    primarySource === 'output'
      ? 'text-[#4A6B50]'
      : primarySource === 'input'
        ? 'text-[#B56532]'
        : 'text-[#6B5344]'

  return (
    <div
      className={cn(
        'rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] px-3 pb-2 pt-2.5',
        className
      )}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="h-[92px] w-full"
        role="img"
        aria-label={`Live acoustic visualizer: ${caption}`}
      >
        {/* Baseline guide for the equalizer */}
        <line
          x1={BAR_AREA_X0}
          x2={BAR_AREA_X1}
          y1={CENTER_Y}
          y2={CENTER_Y}
          stroke={COLORS.border}
          strokeWidth={1}
          strokeDasharray="2 4"
        />

        {/* Outer harmonic halo */}
        <circle
          ref={haloRef}
          cx={CENTER_X}
          cy={CENTER_Y}
          r={HALO_BASE_RADIUS}
          fill="none"
          stroke={accent}
          strokeWidth={2}
          strokeOpacity={0.18}
        />

        {/* Central acoustic core */}
        <g ref={coreGroupRef}>
          <circle
            cx={CENTER_X}
            cy={CENTER_Y}
            r={CORE_RADIUS + 5}
            fill="#F3ECE1"
            stroke={COLORS.border}
            strokeWidth={1}
          />
          <circle
            ref={coreRingRef}
            cx={CENTER_X}
            cy={CENTER_Y}
            r={CORE_RADIUS}
            fill={COLORS.espresso}
            stroke={primarySource === 'output' && inputLive ? COLORS.caramel : accent}
            strokeWidth={3}
          />
          <circle
            cx={CENTER_X}
            cy={CENTER_Y}
            r={CORE_RADIUS * 0.42}
            fill={primarySource === 'rest' ? '#6B5344' : accent}
            fillOpacity={primarySource === 'rest' ? 0.55 : 0.95}
          />
        </g>

        {/* Harmonic equalizer bars */}
        {barLayout.map((bar, i) => (
          <rect
            key={i}
            ref={(el) => {
              barRefs.current[i] = el
            }}
            x={bar.x}
            y={CENTER_Y - BAR_MIN_HEIGHT / 2}
            width={bar.width}
            height={BAR_MIN_HEIGHT}
            rx={Math.min(2, bar.width / 2)}
            fill={accent}
          />
        ))}
      </svg>

      <div className="mt-1 flex items-center justify-between gap-2">
        <span
          className={cn('font-mono text-[11px] font-medium', captionTone)}
          aria-live="polite"
        >
          {caption}
        </span>
        <span className="font-mono text-[10px] text-[#6B5344]/75">
          {primarySource === 'rest'
            ? 'At rest'
            : primarySource === 'output'
              ? 'AnalyserNode · output'
              : 'AnalyserNode · input'}
        </span>
      </div>
    </div>
  )
}
