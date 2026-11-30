'use client'

import * as React from 'react'
import {
  AlertTriangle,
  Keyboard,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { VoiceConnectionState, VoiceProviderKind } from '@/lib/voice/types'

export type VoiceProviderPreference = 'auto' | VoiceProviderKind

export interface VoiceProviderAvailability {
  gemini_live: boolean
  browser_speech: boolean
  manual_text: boolean
}

export interface ReconnectMeta {
  attempt?: number
  maxAttempts?: number
  reason?: string
}

/* -------------------------------------------------------------------------- */
/* Connection Status Pill                                                      */
/* -------------------------------------------------------------------------- */

export interface ConnectionStatusPillProps {
  availability: VoiceProviderAvailability | null
  activeKind: VoiceProviderKind
  connectionState: VoiceConnectionState
  reconnectMeta: ReconnectMeta | null
  geminiConfiguredOnServer: boolean | null
  onRetry: () => void
}

type PillTone = 'sage' | 'caramel' | 'neutral' | 'danger'

const PILL_TONE_CLASSES: Record<PillTone, string> = {
  sage: 'border-[#4A6B50]/35 bg-[#F1F5F0] text-[#4A6B50]',
  caramel: 'border-[#B56532]/40 bg-[#FFFDF9] text-[#B56532]',
  neutral: 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]',
  danger: 'border-destructive/35 bg-destructive/10 text-destructive',
}

export function ConnectionStatusPill({
  availability,
  activeKind,
  connectionState,
  reconnectMeta,
  geminiConfiguredOnServer,
  onRetry,
}: ConnectionStatusPillProps) {
  let tone: PillTone = 'neutral'
  let label = ''
  let title = ''
  let icon: React.ReactNode = <Radio className="h-3 w-3" />
  let showRetry = false

  const failed = connectionState === 'disconnected' || connectionState === 'error'

  if (availability === null || connectionState === 'checking') {
    label = 'Checking voice providers...'
    title = 'Probing /api/live/status and browser capabilities'
    icon = <Loader2 className="h-3 w-3 animate-spin" />
  } else if (activeKind === 'gemini_live') {
    switch (connectionState) {
      case 'connected':
        tone = 'sage'
        label = 'Gemini Live · Connected'
        title = 'Secure ephemeral-token WebSocket session to Gemini Live is open'
        icon = <Wifi className="h-3 w-3" />
        break
      case 'connecting':
        tone = 'caramel'
        label = 'Connecting...'
        title = 'Minting an ephemeral token and opening the Gemini Live session'
        icon = <Loader2 className="h-3 w-3 animate-spin" />
        break
      case 'reconnecting':
        tone = 'caramel'
        label = `Reconnecting (attempt ${reconnectMeta?.attempt ?? 1}/${reconnectMeta?.maxAttempts ?? 3})...`
        title = reconnectMeta?.reason ?? 'Connection dropped — retrying with a fresh token'
        icon = <RefreshCw className="h-3 w-3 animate-spin" />
        break
      case 'disconnected':
      case 'error':
        tone = 'caramel'
        label = connectionState === 'error' ? 'Gemini Live · Error' : 'Gemini Live · Disconnected'
        title = reconnectMeta?.reason ?? 'The live session is not connected'
        icon = <WifiOff className="h-3 w-3" />
        showRetry = true
        break
      case 'unavailable':
        tone = 'danger'
        label = 'Gemini Live · Unavailable'
        title = 'Gemini Live is not available in this environment'
        icon = <WifiOff className="h-3 w-3" />
        break
      case 'idle':
      default:
        tone = 'neutral'
        label = 'Gemini Live · Ready'
        title = 'Gemini Live is configured. Start the mic to open a live session.'
        icon = <Radio className="h-3 w-3 text-[#4A6B50]" />
        break
    }
  } else if (activeKind === 'browser_speech') {
    tone = connectionState === 'connected' ? 'sage' : failed ? 'caramel' : 'neutral'
    label =
      connectionState === 'connected'
        ? 'Browser Speech Fallback · Listening'
        : connectionState === 'connecting'
          ? 'Browser Speech · Starting...'
          : 'Browser Speech Fallback'
    title =
      geminiConfiguredOnServer === false
        ? 'Gemini Live is not configured on the server, so StudyFlow is using your browser SpeechRecognition engine.'
        : 'Using your browser SpeechRecognition engine for dictation.'
    icon =
      connectionState === 'connecting' ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <Mic className="h-3 w-3" />
      )
    showRetry = failed
  } else {
    tone = 'neutral'
    label = 'Manual Text Mode'
    title =
      availability.gemini_live || availability.browser_speech
        ? 'Manual text input selected. Voice providers remain available in the selector.'
        : 'Neither Gemini Live nor browser speech recognition is available here. Type your reasoning below.'
    icon = <Keyboard className="h-3 w-3" />
  }

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
        PILL_TONE_CLASSES[tone]
      )}
      title={title}
      role="status"
      aria-live="polite"
    >
      {icon}
      <span>{label}</span>
      {showRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-[#B56532] px-2 py-0.5 text-[10px] font-semibold text-[#FFFDF9] hover:bg-[#9C5428]"
        >
          <RefreshCw className="h-2.5 w-2.5" />
          Retry Now
        </button>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Provider Selector                                                           */
/* -------------------------------------------------------------------------- */

export interface ProviderSelectorProps {
  preference: VoiceProviderPreference
  availability: VoiceProviderAvailability | null
  disabled?: boolean
  onChange: (next: VoiceProviderPreference) => void
}

export function ProviderSelector({
  preference,
  availability,
  disabled,
  onChange,
}: ProviderSelectorProps) {
  const geminiOk = availability?.gemini_live ?? false
  const browserOk = availability?.browser_speech ?? false

  return (
    <Select
      value={preference}
      onValueChange={(val) => onChange(val as VoiceProviderPreference)}
      disabled={disabled || availability === null}
    >
      <SelectTrigger
        className="h-7 w-auto min-w-[150px] gap-1.5 rounded-full bg-[#FFFDF9] px-2.5 text-[11px] font-medium"
        aria-label="Select voice provider"
      >
        <SelectValue placeholder="Voice provider" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="auto">
          Auto / Gemini Live{geminiOk ? '' : ' (falls back)'}
        </SelectItem>
        <SelectItem value="gemini_live" disabled={!geminiOk}>
          Gemini Live{geminiOk ? '' : ' · not configured'}
        </SelectItem>
        <SelectItem value="browser_speech" disabled={!browserOk}>
          Browser Speech{browserOk ? '' : ' · unsupported'}
        </SelectItem>
        <SelectItem value="manual_text">Manual Text</SelectItem>
      </SelectContent>
    </Select>
  )
}

/* -------------------------------------------------------------------------- */
/* Persistent Mic & Privacy Controls                                           */
/* -------------------------------------------------------------------------- */

export interface MicPrivacyControlsProps {
  activeKind: VoiceProviderKind
  isMicActive: boolean
  isMuted: boolean
  isPersistentMic: boolean
  isStarting: boolean
  onStartMic: () => void
  onToggleMute: () => void
  onStopMic: () => void
  onTogglePersistentMic: (enabled: boolean) => void
}

export function MicPrivacyControls({
  activeKind,
  isMicActive,
  isMuted,
  isPersistentMic,
  isStarting,
  onStartMic,
  onToggleMute,
  onStopMic,
  onTogglePersistentMic,
}: MicPrivacyControlsProps) {
  const isRecording = isMicActive && !isMuted
  const voiceCapable = activeKind !== 'manual_text'

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2',
        isRecording
          ? 'border-[#B56532]/45 bg-[#FFFDF9] shadow-warm'
          : 'border-[#E6DDD0] bg-[#FFFDF9]/80'
      )}
    >
      <div className="flex items-center gap-2 text-xs">
        {isRecording ? (
          <>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#B56532] opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#B56532]" />
            </span>
            <span className="font-semibold text-[#B56532]">Mic Live · Recording</span>
            <span className="hidden text-[11px] text-[#6B5344] sm:inline">
              Streams only while visible · never stored as audio
            </span>
          </>
        ) : isMicActive && isMuted ? (
          <>
            <MicOff className="h-3.5 w-3.5 text-[#6B5344]" />
            <span className="font-semibold text-[#3D281A]">Muted</span>
            <span className="text-[11px] text-[#6B5344]">No audio is leaving your device</span>
          </>
        ) : (
          <>
            <MicOff className="h-3.5 w-3.5 text-[#6B5344]" />
            <span className="font-medium text-[#3D281A]">Mic Off</span>
            <ShieldCheck className="h-3 w-3 text-[#4A6B50]" />
            <span className="text-[11px] text-[#4A6B50]">Private · Zero recording</span>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!isMicActive ? (
          <button
            type="button"
            onClick={onStartMic}
            disabled={!voiceCapable || isStarting}
            className="inline-flex items-center gap-1 rounded-full bg-[#B56532] px-2.5 py-1 text-[11px] font-semibold text-[#FFFDF9] hover:bg-[#9C5428] disabled:cursor-not-allowed disabled:opacity-50"
            title={
              voiceCapable
                ? 'Start the microphone (you can stop or mute instantly)'
                : 'No voice provider available — use Manual Text below'
            }
          >
            {isStarting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Mic className="h-3 w-3" />
            )}
            {isStarting ? 'Starting...' : 'Start Mic'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleMute}
              className="inline-flex items-center gap-1 rounded-full border border-[#E6DDD0] bg-[#FAF6F0] px-2.5 py-1 text-[11px] font-semibold text-[#3D281A] hover:border-[#B56532]/45"
              title={isMuted ? 'Resume sending microphone audio' : 'Mute instantly — no frames are sent'}
            >
              {isMuted ? <Mic className="h-3 w-3 text-[#B56532]" /> : <MicOff className="h-3 w-3" />}
              {isMuted ? 'Resume' : 'Mute'}
            </button>
            <button
              type="button"
              onClick={onStopMic}
              className="inline-flex items-center gap-1 rounded-full bg-[#3D281A] px-2.5 py-1 text-[11px] font-semibold text-[#FFFDF9] hover:bg-[#2A1C13]"
              title="Stop the microphone and release the hardware stream immediately"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              Stop Mic
            </button>
          </>
        )}

        <label
          className={cn(
            'inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]',
            isPersistentMic
              ? 'border-[#4A6B50]/40 bg-[#F1F5F0] text-[#4A6B50]'
              : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]',
            !voiceCapable && 'cursor-not-allowed opacity-50'
          )}
          title="Keep the mic session active when you move between questions"
        >
          <input
            type="checkbox"
            className="h-3 w-3 accent-[#4A6B50]"
            checked={isPersistentMic}
            disabled={!voiceCapable}
            onChange={(e) => onTogglePersistentMic(e.target.checked)}
          />
          Keep Mic Active Across Questions
        </label>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Mic Permission Denied Guidance                                              */
/* -------------------------------------------------------------------------- */

export interface MicPermissionDeniedBannerProps {
  micError: string | null
  onTryAgain: () => void
  onUseManualText: () => void
}

export function MicPermissionDeniedBanner({
  micError,
  onTryAgain,
  onUseManualText,
}: MicPermissionDeniedBannerProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-[#B56532]/35 bg-[#F3ECE1]/85 px-3.5 py-3 text-xs text-[#3D281A]"
    >
      <div className="flex items-center gap-2 font-semibold text-[#2A1C13]">
        <AlertTriangle className="h-4 w-4 text-[#B56532]" />
        Microphone access is blocked
      </div>
      {micError && <p className="mt-1 text-[11px] text-[#6B5344]">{micError}</p>}
      <ol className="mt-2 list-decimal space-y-1 pl-5 leading-relaxed">
        <li>
          Click the <Lock className="inline h-3 w-3 align-[-2px] text-[#B56532]" /> lock / tune
          icon at the left of your browser&apos;s address bar.
        </li>
        <li>
          Set <strong>Microphone</strong> to <strong>Allow</strong> for this site.
        </li>
        <li>
          Click <strong>Try Mic Again</strong> below.
        </li>
      </ol>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onTryAgain}
          className="inline-flex items-center gap-1 rounded-full bg-[#B56532] px-2.5 py-1 text-[11px] font-semibold text-[#FFFDF9] hover:bg-[#9C5428]"
        >
          <Mic className="h-3 w-3" />
          Try Mic Again
        </button>
        <button
          type="button"
          onClick={onUseManualText}
          className="inline-flex items-center gap-1 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-medium text-[#3D281A] hover:border-[#B56532]/45"
        >
          <Keyboard className="h-3 w-3 text-[#B56532]" />
          Continue with Manual Text
        </button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* AI Voice Playback Control Bar                                               */
/* -------------------------------------------------------------------------- */

export interface PlaybackControlBarProps {
  isAiSpeaking: boolean
  isPlaybackPaused: boolean
  isOutputMuted: boolean
  hasReplayableAudio: boolean
  canRepeatWithTts: boolean
  isTtsSpeaking: boolean
  isTtsPaused: boolean
  onPause: () => void
  onResume: () => void
  onRepeat: () => void
  onToggleOutputMute: () => void
  onInterrupt: () => void
}

export function PlaybackControlBar({
  isAiSpeaking,
  isPlaybackPaused,
  isOutputMuted,
  hasReplayableAudio,
  canRepeatWithTts,
  isTtsSpeaking,
  isTtsPaused,
  onPause,
  onResume,
  onRepeat,
  onToggleOutputMute,
  onInterrupt,
}: PlaybackControlBarProps) {
  const anythingPlaying = isAiSpeaking || isTtsSpeaking
  const isPaused = isAiSpeaking ? isPlaybackPaused : isTtsPaused
  const canRepeat = hasReplayableAudio || canRepeatWithTts

  const btn =
    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45'
  const neutral =
    'border-[#E6DDD0] bg-[#FFFDF9] text-[#3D281A] hover:border-[#B56532]/45'

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/80 px-3 py-1.5"
      aria-label="AI voice playback controls"
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6B5344]">
        {anythingPlaying ? (isPaused ? 'Mentor Voice · Paused' : 'Mentor Voice · Playing') : 'Mentor Voice'}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={cn(btn, neutral)}
          disabled={!anythingPlaying}
          onClick={isPaused ? onResume : onPause}
          title={isPaused ? 'Resume AI voice' : 'Pause AI voice'}
        >
          {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          {isPaused ? 'Play' : 'Pause'}
        </button>
        <button
          type="button"
          className={cn(btn, neutral)}
          disabled={!canRepeat || anythingPlaying}
          onClick={onRepeat}
          title={
            hasReplayableAudio
              ? 'Replay the last mentor voice response'
              : 'Read the last mentor response aloud'
          }
        >
          <Repeat className="h-3 w-3" />
          Repeat
        </button>
        <button
          type="button"
          className={cn(btn, neutral)}
          onClick={onToggleOutputMute}
          title={isOutputMuted ? 'Unmute AI voice' : 'Mute AI voice'}
        >
          {isOutputMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          {isOutputMuted ? 'Unmute Audio' : 'Mute Audio'}
        </button>
        <button
          type="button"
          className={cn(
            btn,
            'border-[#3D281A] bg-[#3D281A] text-[#FFFDF9] hover:bg-[#2A1C13]'
          )}
          disabled={!anythingPlaying}
          onClick={onInterrupt}
          title="Stop the AI immediately and flush queued audio"
        >
          <Square className="h-2.5 w-2.5 fill-current" />
          Interrupt
        </button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Time-Budget / Tight-Spot Check-in Banner                                    */
/* -------------------------------------------------------------------------- */

export interface PaceCheckInBannerProps {
  reason: 'tight_spot' | 'budget_expired'
  message: string
  isBusy: boolean
  onAcceptHint: () => void
  onDismiss: () => void
}

export function PaceCheckInBanner({
  reason,
  message,
  isBusy,
  onAcceptHint,
  onDismiss,
}: PaceCheckInBannerProps) {
  return (
    <div
      className={cn(
        'border-b px-4 py-2.5 text-xs text-[#3D281A]',
        reason === 'tight_spot'
          ? 'border-[#4A6B50]/25 bg-[#F1F5F0]'
          : 'border-[#B56532]/25 bg-[#F3ECE1]/85'
      )}
      role="status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex-1">
          <span
            className={cn(
              'mr-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider',
              reason === 'tight_spot' ? 'text-[#4A6B50]' : 'text-[#B56532]'
            )}
          >
            {reason === 'tight_spot' ? 'Tight spot' : 'Time budget'}
          </span>
          {message}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onAcceptHint}
            className="inline-flex h-7 items-center rounded-md bg-[#B56532] px-2.5 text-[11px] font-semibold text-[#FFFDF9] hover:bg-[#9C5428] disabled:opacity-50"
          >
            Get Directional Hint
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="font-mono text-[11px] text-[#6B5344] hover:text-[#2A1C13]"
          >
            {reason === 'tight_spot' ? 'Keep Thinking' : 'Keep Working'}
          </button>
        </div>
      </div>
    </div>
  )
}
