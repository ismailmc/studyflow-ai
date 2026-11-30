'use client'

import * as React from 'react'
import {
  AlertCircle,
  Bookmark,
  Compass,
  Layers,
  Lightbulb,
  MessageSquare,
  Mic,
  Sparkles,
  User,
} from 'lucide-react'
import { MathText } from '@/components/study/math-renderer'
import { Badge } from '@/components/ui/badge'
import { useAudioPipeline } from '@/hooks/useAudioPipeline'
import type {
  GuidanceApiResponse,
  GuidanceHistoryTurn,
  GuidanceRequestPayload,
} from '@/lib/ai/types'
import { THINKING_MODE_OPTIONS, type VoiceCopilotPanelProps } from '@/lib/study/types'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client'
import {
  createVoiceProvider,
  fetchLiveProviderStatus,
  resolveAvailableVoiceProvider,
} from '@/lib/voice/VoiceProvider'
import type {
  IVoiceProvider,
  VoiceConnectionState,
  VoiceProviderKind,
  VoiceSessionContext,
  VoiceTranscriptEvent,
} from '@/lib/voice/types'
import type {
  ExplanationStyle,
  InteractionSignal,
  Json,
  SessionMessageType,
  StudySessionMessage,
  ThinkingMode,
  VoiceTranscript,
  VoiceTranscriptProvider,
} from '@/types/database'
import { cn } from '@/lib/utils'
import { AcousticVisualizer } from './acoustic-visualizer'
import { CopilotTopBar } from './copilot-top-bar'
import type { StreamScopeMode } from './external-ai-exporter'
import {
  detectLocalFormulaFixes,
  mergeFormulaFixes,
  parseStoredFormulaFixes,
  serializeFormulaFixes,
  type CopilotFormulaFix,
} from './formula-normalizer'
import { ReasoningComposer } from './reasoning-composer'
import { SocraticHintCard } from './socratic-hint-card'
import { TranscriptBubble } from './transcript-bubble'
import {
  ConnectionStatusPill,
  MicPermissionDeniedBanner,
  MicPrivacyControls,
  PaceCheckInBanner,
  PlaybackControlBar,
  ProviderSelector,
  type ReconnectMeta,
  type VoiceProviderAvailability,
  type VoiceProviderPreference,
} from './voice-status-banners'

function resolveSpeechLocale(thinkingLanguage: string | null | undefined): string {
  const normalized = (thinkingLanguage ?? 'English').trim().toLowerCase()
  switch (normalized) {
    case 'hindi':
      return 'hi-IN'
    case 'bengali':
      return 'bn-IN'
    case 'marathi':
      return 'mr-IN'
    case 'telugu':
      return 'te-IN'
    case 'kannada':
      return 'kn-IN'
    case 'gujarati':
      return 'gu-IN'
    case 'hinglish':
    case 'manglish':
    case 'tanglish':
    case 'english':
    default:
      return 'en-IN'
  }
}

function getLinkedTranscriptId(metadata: Json): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null
  }
  const rec = metadata as Record<string, Json | undefined>
  return typeof rec.voiceTranscriptId === 'string' ? rec.voiceTranscriptId : null
}

function mergeRowsById<T extends { id: string; created_at: string }>(
  current: T[],
  incoming: T[]
): T[] {
  const byId = new Map<string, T>()
  for (const row of current) {
    byId.set(row.id, row)
  }
  for (const row of incoming) {
    if (!byId.has(row.id)) {
      byId.set(row.id, row)
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    a.created_at.localeCompare(b.created_at)
  )
}

function stripLatexForSpeech(rawContent: string): string {
  return rawContent
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
    .replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, '')
}

function formatProviderBadgeLabel(kind: VoiceProviderKind): string {
  switch (kind) {
    case 'gemini_live':
      return 'Gemini Live · Audio'
    case 'browser_speech':
      return 'Browser Speech + Text'
    case 'manual_text':
    default:
      return 'Manual Text Mode'
  }
}

type TimelineEntry =
  | { kind: 'transcript'; id: string; createdAt: string; transcript: VoiceTranscript }
  | { kind: 'assistant'; id: string; createdAt: string; message: StudySessionMessage }
  | { kind: 'legacy_user'; id: string; createdAt: string; message: StudySessionMessage }

export function VoiceCopilotPanel({
  session,
  subjectName,
  topicName,
  activeQuestionContext,
  initialMessages,
  initialTranscripts,
  onSessionModeChange,
  onHintReceived,
}: VoiceCopilotPanelProps) {
  const [thinkingMode, setThinkingMode] = React.useState<ThinkingMode>(
    session.thinking_mode
  )
  const [explanationStyle, setExplanationStyle] =
    React.useState<ExplanationStyle>(session.explanation_style)
  const [isUpdatingMode, setIsUpdatingMode] = React.useState(false)

  const [messages, setMessages] = React.useState<StudySessionMessage[]>(() =>
    [...initialMessages].sort((a, b) => a.created_at.localeCompare(b.created_at))
  )
  const [transcripts, setTranscripts] = React.useState<VoiceTranscript[]>(() =>
    [...initialTranscripts].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    )
  )

  const [streamScope, setStreamScope] =
    React.useState<StreamScopeMode>('question')
  const [composerText, setComposerText] = React.useState('')
  const [interimSpeech, setInterimSpeech] = React.useState('')
  const [interimAssistantSpeech, setInterimAssistantSpeech] = React.useState('')
  const [replyingToFollowUp, setReplyingToFollowUp] = React.useState<
    string | null
  >(null)

  // Provider readiness & live connection state
  const [providerPreference, setProviderPreference] =
    React.useState<VoiceProviderPreference>('auto')
  const [availability, setAvailability] =
    React.useState<VoiceProviderAvailability | null>(null)
  const [geminiConfiguredOnServer, setGeminiConfiguredOnServer] =
    React.useState<boolean | null>(null)
  const [activeProviderKind, setActiveProviderKind] =
    React.useState<VoiceProviderKind>('manual_text')
  const [connectionState, setConnectionState] =
    React.useState<VoiceConnectionState>('checking')
  const [reconnectMeta, setReconnectMeta] = React.useState<ReconnectMeta | null>(
    null
  )
  const [isStartingMic, setIsStartingMic] = React.useState(false)

  // Browser TTS fallback state (for SocraticHintCard Listen button & Repeat fallback)
  const [isSpeechSynthesisSupported, setIsSpeechSynthesisSupported] =
    React.useState(false)
  const [speakingMessageId, setSpeakingMessageId] = React.useState<
    string | null
  >(null)
  const [isTtsPaused, setIsTtsPaused] = React.useState(false)

  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [savingFixTranscriptId, setSavingFixTranscriptId] = React.useState<
    string | null
  >(null)
  const [panelError, setPanelError] = React.useState<string | null>(null)
  const [pacePrompt, setPacePrompt] = React.useState<{
    reason: 'tight_spot' | 'budget_expired'
    message: string
  } | null>(null)
  const [dismissedBudgetQuestionId, setDismissedBudgetQuestionId] =
    React.useState<string | null>(null)

  const providerRef = React.useRef<IVoiceProvider | null>(null)
  const streamEndRef = React.useRef<HTMLDivElement | null>(null)
  const composerTextareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const activeQuestionIdRef = React.useRef<string | null>(
    activeQuestionContext.question?.id ?? null
  )
  const thinkingLanguageRef = React.useRef<string>(session.thinking_language)

  const activeQuestion = activeQuestionContext.question
  const activeQuestionId = activeQuestion?.id ?? null
  activeQuestionIdRef.current = activeQuestionId
  thinkingLanguageRef.current = session.thinking_language

  // Sync mode/style if parent updates session prop
  React.useEffect(() => {
    setThinkingMode(session.thinking_mode)
    setExplanationStyle(session.explanation_style)
  }, [session.thinking_mode, session.explanation_style])

  // Merge any server-refreshed messages/transcripts without losing local turns
  React.useEffect(() => {
    setMessages((prev) => mergeRowsById(prev, initialMessages))
  }, [initialMessages])

  React.useEffect(() => {
    setTranscripts((prev) => mergeRowsById(prev, initialTranscripts))
  }, [initialTranscripts])

  // Reset pace prompt when switching questions
  React.useEffect(() => {
    setPacePrompt(null)
  }, [activeQuestionId])

  const stopTtsPlayback = React.useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeakingMessageId(null)
    setIsTtsPaused(false)
  }, [])

  // Refs to audio pipeline actions so callbacks inside provider/barge-in never go stale
  const stopAndFlushPlaybackRef = React.useRef<() => void>(() => undefined)
  const enqueuePcm24kChunkRef = React.useRef<(buf: ArrayBuffer) => void>(
    () => undefined
  )
  const notifyTranscriptActivityRef = React.useRef<(text: string) => void>(
    () => undefined
  )

  const audioPipeline = useAudioPipeline({
    persistentMic: false,
    timeSpentSeconds: activeQuestionContext.timeSpentSeconds,
    timeBudgetSeconds: activeQuestionContext.timeBudgetSeconds,
    thinkingMode,
    onPcm16kChunk: (pcm16kBuffer) => {
      const provider = providerRef.current
      if (
        provider &&
        provider.kind === 'gemini_live' &&
        provider.getConnectionState() === 'connected'
      ) {
        provider.sendPcm16kChunk(pcm16kBuffer)
      }
    },
    onBargeIn: () => {
      providerRef.current?.interrupt()
      stopAndFlushPlaybackRef.current()
      stopTtsPlayback()
    },
    onTightSpotOrBudgetPrompt: (event) => {
      if (
        event.reason === 'budget_expired' &&
        activeQuestionIdRef.current &&
        dismissedBudgetQuestionId === activeQuestionIdRef.current
      ) {
        return
      }
      setPacePrompt(event)
    },
  })

  stopAndFlushPlaybackRef.current = audioPipeline.stopAndFlushPlayback
  enqueuePcm24kChunkRef.current = audioPipeline.enqueuePcm24kChunk
  notifyTranscriptActivityRef.current = audioPipeline.notifyTranscriptActivity

  // Probe real voice provider readiness on mount
  React.useEffect(() => {
    let cancelled = false
    setIsSpeechSynthesisSupported(
      typeof window !== 'undefined' && 'speechSynthesis' in window
    )

    async function probeProviders() {
      setConnectionState('checking')
      try {
        const [status, browserSupported, resolved] = await Promise.all([
          fetchLiveProviderStatus().catch(() => null),
          createVoiceProvider('browser_speech')
            .isSupported()
            .catch(() => false),
          resolveAvailableVoiceProvider().catch(() => null),
        ])

        if (cancelled) return

        const geminiAvailable = Boolean(status?.geminiLiveAvailable)
        setGeminiConfiguredOnServer(geminiAvailable)
        setAvailability({
          gemini_live: geminiAvailable,
          browser_speech: browserSupported,
          manual_text: true,
        })

        const initialKind: VoiceProviderKind =
          resolved?.provider.kind ??
          (geminiAvailable
            ? 'gemini_live'
            : browserSupported
              ? 'browser_speech'
              : 'manual_text')

        setActiveProviderKind(initialKind)
        setConnectionState('idle')
      } catch {
        if (cancelled) return
        setGeminiConfiguredOnServer(false)
        setAvailability({
          gemini_live: false,
          browser_speech: false,
          manual_text: true,
        })
        setActiveProviderKind('manual_text')
        setConnectionState('idle')
      }
    }

    void probeProviders()

    return () => {
      cancelled = true
    }
  }, [])

  // Cleanup provider & TTS on unmount
  React.useEffect(() => {
    return () => {
      void providerRef.current?.disconnect()
      providerRef.current = null
      stopTtsPlayback()
    }
  }, [stopTtsPlayback])

  // Build current VoiceSessionContext
  const buildVoiceContext = React.useCallback(
    (): VoiceSessionContext => ({
      sessionId: session.id,
      questionId: activeQuestion?.id ?? null,
      questionText: activeQuestion?.question_text ?? null,
      subjectName,
      topicName,
      thinkingLanguage: session.thinking_language,
      thinkingMode,
      explanationStyle,
      timeSpentSeconds: activeQuestionContext.timeSpentSeconds,
      timeBudgetSeconds: activeQuestionContext.timeBudgetSeconds,
    }),
    [
      activeQuestion?.id,
      activeQuestion?.question_text,
      activeQuestionContext.timeBudgetSeconds,
      activeQuestionContext.timeSpentSeconds,
      explanationStyle,
      session.id,
      session.thinking_language,
      subjectName,
      thinkingMode,
      topicName,
    ]
  )

  // Seamless context updates when switching questions while Persistent Mic is active
  React.useEffect(() => {
    const provider = providerRef.current
    if (!provider || !audioPipeline.isMicActive) return
    if (
      provider.getConnectionState() === 'connected' ||
      audioPipeline.isPersistentMic
    ) {
      provider.updateContext({
        questionId: activeQuestion?.id ?? null,
        questionText: activeQuestion?.question_text ?? null,
        subjectName,
        topicName,
        thinkingLanguage: session.thinking_language,
        thinkingMode,
        explanationStyle,
        timeSpentSeconds: activeQuestionContext.timeSpentSeconds,
        timeBudgetSeconds: activeQuestionContext.timeBudgetSeconds,
      })
    }
  }, [
    activeQuestion?.id,
    activeQuestion?.question_text,
    activeQuestionContext.timeBudgetSeconds,
    activeQuestionContext.timeSpentSeconds,
    audioPipeline.isMicActive,
    audioPipeline.isPersistentMic,
    explanationStyle,
    session.thinking_language,
    subjectName,
    thinkingMode,
    topicName,
  ])

  // Persist a finalized voice/text turn to Supabase
  const persistStudentTurn = React.useCallback(
    async (params: {
      rawText: string
      signal: InteractionSignal
      messageType: SessionMessageType
      provider: VoiceTranscriptProvider
      durationMs: number | null
      questionIdOverride?: string | null
    }): Promise<{
      transcriptRow: VoiceTranscript
      messageRow: StudySessionMessage
    }> => {
      const nowIso = new Date().toISOString()
      const qId =
        params.questionIdOverride !== undefined
          ? params.questionIdOverride
          : activeQuestionIdRef.current
      const localFixes = detectLocalFormulaFixes(params.rawText)
      const serializedFixes = serializeFormulaFixes(localFixes)

      const fallbackTranscriptId = crypto.randomUUID()
      const fallbackMessageId = crypto.randomUUID()

      let transcriptRow: VoiceTranscript = {
        id: fallbackTranscriptId,
        session_id: session.id,
        question_id: qId,
        user_id: session.user_id,
        speaker: 'student',
        raw_transcript: params.rawText,
        normalized_transcript: null,
        detected_language: thinkingLanguageRef.current,
        formula_fixes: serializedFixes,
        interaction_signal: params.signal,
        duration_ms: params.durationMs,
        provider: params.provider,
        created_at: nowIso,
        updated_at: nowIso,
      }

      let messageRow: StudySessionMessage = {
        id: fallbackMessageId,
        session_id: session.id,
        question_id: qId,
        user_id: session.user_id,
        role: 'user',
        message_type: params.messageType,
        content: params.rawText,
        metadata: {
          voiceTranscriptId: transcriptRow.id,
          provider: params.provider,
          interactionSignal: params.signal,
        },
        created_at: nowIso,
        updated_at: nowIso,
      }

      if (isSupabaseConfigured()) {
        const supabase = createClient()

        const { data: insertedTranscript, error: transcriptErr } = await supabase
          .from('voice_transcripts')
          .insert({
            session_id: session.id,
            question_id: qId,
            user_id: session.user_id,
            speaker: 'student',
            raw_transcript: params.rawText,
            normalized_transcript: null,
            detected_language: thinkingLanguageRef.current,
            formula_fixes: serializedFixes,
            interaction_signal: params.signal,
            duration_ms: params.durationMs,
            provider: params.provider,
          })
          .select('*')
          .single()

        if (!transcriptErr && insertedTranscript) {
          transcriptRow = insertedTranscript
        }

        const { data: insertedMessage, error: messageErr } = await supabase
          .from('study_session_messages')
          .insert({
            session_id: session.id,
            question_id: qId,
            user_id: session.user_id,
            role: 'user',
            message_type: params.messageType,
            content: params.rawText,
            metadata: {
              voiceTranscriptId: transcriptRow.id,
              provider: params.provider,
              interactionSignal: params.signal,
            },
          })
          .select('*')
          .single()

        if (!messageErr && insertedMessage) {
          messageRow = insertedMessage
        }

        await supabase
          .from('study_sessions')
          .update({
            last_active_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', session.id)
      }

      setTranscripts((prev) => mergeRowsById(prev, [transcriptRow]))
      setMessages((prev) => mergeRowsById(prev, [messageRow]))

      return { transcriptRow, messageRow }
    },
    [session.id, session.user_id]
  )

  // Persist finalized assistant live-voice turn to Supabase
  const persistLiveAssistantTurn = React.useCallback(
    async (params: {
      text: string
      provider: VoiceTranscriptProvider
      detectedLanguage?: string | null
    }) => {
      const clean = params.text.trim()
      if (!clean) return
      const nowIso = new Date().toISOString()
      const qId = activeQuestionIdRef.current

      const fallbackTranscriptId = crypto.randomUUID()
      const fallbackMessageId = crypto.randomUUID()

      let transcriptRow: VoiceTranscript = {
        id: fallbackTranscriptId,
        session_id: session.id,
        question_id: qId,
        user_id: session.user_id,
        speaker: 'assistant',
        raw_transcript: clean,
        normalized_transcript: null,
        detected_language: params.detectedLanguage ?? thinkingLanguageRef.current,
        formula_fixes: [],
        interaction_signal: 'thinking',
        duration_ms: null,
        provider: params.provider,
        created_at: nowIso,
        updated_at: nowIso,
      }

      let messageRow: StudySessionMessage = {
        id: fallbackMessageId,
        session_id: session.id,
        question_id: qId,
        user_id: session.user_id,
        role: 'assistant',
        message_type: 'hint',
        content: clean,
        metadata: {
          voiceTranscriptId: transcriptRow.id,
          provider: params.provider,
          source: 'live_voice',
        },
        created_at: nowIso,
        updated_at: nowIso,
      }

      if (isSupabaseConfigured()) {
        const supabase = createClient()
        const { data: insertedTranscript } = await supabase
          .from('voice_transcripts')
          .insert({
            session_id: session.id,
            question_id: qId,
            user_id: session.user_id,
            speaker: 'assistant',
            raw_transcript: clean,
            normalized_transcript: null,
            detected_language:
              params.detectedLanguage ?? thinkingLanguageRef.current,
            formula_fixes: [],
            interaction_signal: 'thinking',
            duration_ms: null,
            provider: params.provider,
          })
          .select('*')
          .single()

        if (insertedTranscript) {
          transcriptRow = insertedTranscript
        }

        const { data: insertedMessage } = await supabase
          .from('study_session_messages')
          .insert({
            session_id: session.id,
            question_id: qId,
            user_id: session.user_id,
            role: 'assistant',
            message_type: 'hint',
            content: clean,
            metadata: {
              voiceTranscriptId: transcriptRow.id,
              provider: params.provider,
              source: 'live_voice',
            },
          })
          .select('*')
          .single()

        if (insertedMessage) {
          messageRow = insertedMessage
        }
      }

      setTranscripts((prev) => mergeRowsById(prev, [transcriptRow]))
      setMessages((prev) => mergeRowsById(prev, [messageRow]))
      if (qId) {
        onHintReceived?.(qId)
      }
    },
    [onHintReceived, session.id, session.user_id]
  )

  const handleProviderTranscript = React.useCallback(
    (event: VoiceTranscriptEvent) => {
      const clean = event.text.trim()
      if (!clean) return

      if (event.speaker === 'student') {
        notifyTranscriptActivityRef.current(clean)
        if (!event.isFinal) {
          setInterimSpeech(clean)
          return
        }
        setInterimSpeech('')
        void persistStudentTurn({
          rawText: clean,
          signal: 'thinking',
          messageType: 'reasoning',
          provider: event.provider,
          durationMs: null,
        })
      } else {
        if (!event.isFinal) {
          setInterimAssistantSpeech(clean)
          return
        }
        setInterimAssistantSpeech('')
        void persistLiveAssistantTurn({
          text: clean,
          provider: event.provider,
          detectedLanguage: event.detectedLanguage,
        })
      }
    },
    [persistLiveAssistantTurn, persistStudentTurn]
  )

  // Connect a specific voice provider
  const connectVoiceProvider = React.useCallback(
    async (kind: VoiceProviderKind) => {
      if (providerRef.current) {
        await providerRef.current.disconnect().catch(() => undefined)
        providerRef.current = null
      }

      const provider = createVoiceProvider(kind)
      providerRef.current = provider
      setActiveProviderKind(kind)
      setReconnectMeta(null)

      if (kind === 'manual_text') {
        setConnectionState('idle')
        return
      }

      await provider.connect(buildVoiceContext(), {
        onConnectionStateChange: (state, meta) => {
          setConnectionState(state)
          setReconnectMeta(meta ?? null)
        },
        onTranscript: handleProviderTranscript,
        onAudioChunk24k: (chunk) => {
          enqueuePcm24kChunkRef.current(chunk)
        },
        onInterrupted: () => {
          stopAndFlushPlaybackRef.current()
          stopTtsPlayback()
        },
        onError: (err) => {
          setPanelError(err.message)
        },
      })
    },
    [buildVoiceContext, handleProviderTranscript, stopTtsPlayback]
  )

  // Start Mic + Connect Active Voice Provider
  const handleStartMic = React.useCallback(async () => {
    if (isStartingMic) return
    setPanelError(null)
    stopTtsPlayback()

    // Determine target provider based on preference & real availability
    let targetKind: VoiceProviderKind = activeProviderKind
    if (providerPreference === 'auto') {
      const resolved = await resolveAvailableVoiceProvider().catch(() => null)
      if (resolved) {
        targetKind = resolved.provider.kind
      }
    } else {
      targetKind = providerPreference
    }

    if (targetKind === 'manual_text') {
      setActiveProviderKind('manual_text')
      setConnectionState('idle')
      return
    }

    setIsStartingMic(true)
    try {
      const micGranted = await audioPipeline.startMic()
      if (!micGranted) {
        // Permission denied or hardware unavailable — banner will guide the user
        return
      }
      await connectVoiceProvider(targetKind)
    } catch (err) {
      setPanelError(
        err instanceof Error
          ? err.message
          : 'Could not start voice session. You can continue typing below.'
      )
    } finally {
      setIsStartingMic(false)
    }
  }, [
    activeProviderKind,
    audioPipeline,
    connectVoiceProvider,
    isStartingMic,
    providerPreference,
    stopTtsPlayback,
  ])

  const handleStopMic = React.useCallback(() => {
    audioPipeline.stopMic()
    setInterimSpeech('')
    setInterimAssistantSpeech('')
    if (providerRef.current) {
      void providerRef.current.disconnect().catch(() => undefined)
      providerRef.current = null
    }
    setConnectionState('idle')
    setReconnectMeta(null)
  }, [audioPipeline])

  const handleProviderPreferenceChange = React.useCallback(
    async (nextPref: VoiceProviderPreference) => {
      setProviderPreference(nextPref)
      setPanelError(null)

      const nextKind: VoiceProviderKind =
        nextPref === 'auto'
          ? availability?.gemini_live
            ? 'gemini_live'
            : availability?.browser_speech
              ? 'browser_speech'
              : 'manual_text'
          : nextPref

      setActiveProviderKind(nextKind)

      if (nextKind === 'manual_text') {
        handleStopMic()
        return
      }

      if (audioPipeline.isMicActive) {
        await connectVoiceProvider(nextKind)
      } else {
        setConnectionState('idle')
        setReconnectMeta(null)
      }
    },
    [
      audioPipeline.isMicActive,
      availability?.browser_speech,
      availability?.gemini_live,
      connectVoiceProvider,
      handleStopMic,
    ]
  )

  const handleRetryConnection = React.useCallback(() => {
    setPanelError(null)
    if (audioPipeline.isMicActive) {
      void connectVoiceProvider(activeProviderKind)
    } else {
      void handleStartMic()
    }
  }, [
    activeProviderKind,
    audioPipeline.isMicActive,
    connectVoiceProvider,
    handleStartMic,
  ])

  // Browser TTS controls (for SocraticHintCard Listen button & Repeat fallback)
  const speakTextWithTts = React.useCallback(
    (messageId: string, rawContent: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return
      }
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(
        stripLatexForSpeech(rawContent)
      )
      utterance.lang = resolveSpeechLocale(session.thinking_language)
      utterance.onend = () => {
        setSpeakingMessageId(null)
        setIsTtsPaused(false)
      }
      utterance.onerror = () => {
        setSpeakingMessageId(null)
        setIsTtsPaused(false)
      }
      setSpeakingMessageId(messageId)
      setIsTtsPaused(false)
      window.speechSynthesis.speak(utterance)
    },
    [session.thinking_language]
  )

  const handleToggleSpeakCard = React.useCallback(
    (messageId: string, rawContent: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return
      }
      if (speakingMessageId === messageId) {
        stopTtsPlayback()
        return
      }
      speakTextWithTts(messageId, rawContent)
    },
    [speakTextWithTts, speakingMessageId, stopTtsPlayback]
  )

  // Persist Thinking Mode / Explanation Style updates to study_sessions
  const persistSessionPreferences = React.useCallback(
    async (nextMode: ThinkingMode, nextStyle: ExplanationStyle) => {
      setThinkingMode(nextMode)
      setExplanationStyle(nextStyle)
      onSessionModeChange?.(nextMode, nextStyle)

      if (!isSupabaseConfigured()) return

      setIsUpdatingMode(true)
      try {
        const supabase = createClient()
        const modeMeta = THINKING_MODE_OPTIONS.find((m) => m.value === nextMode)
        const nowIso = new Date().toISOString()

        const { error } = await supabase
          .from('study_sessions')
          .update({
            thinking_mode: nextMode,
            explanation_style: nextStyle,
            is_assisted: Boolean(session.is_assisted || modeMeta?.isAssisted),
            last_active_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', session.id)

        if (error) {
          setPanelError(`Could not save mode preference: ${error.message}`)
        }
      } catch {
        setPanelError('Network issue while saving mode preference.')
      } finally {
        setIsUpdatingMode(false)
      }
    },
    [onSessionModeChange, session.id, session.is_assisted]
  )

  // Map transcript ID -> VoiceTranscript for AI context normalization lookup
  const transcriptMap = React.useMemo(() => {
    const map = new Map<string, VoiceTranscript>()
    for (const t of transcripts) {
      map.set(t.id, t)
    }
    return map
  }, [transcripts])

  // Inline Formula / Term Correction Chip Persistence
  const handleSaveTranscriptFix = React.useCallback(
    async (
      transcriptId: string,
      nextNormalizedTranscript: string,
      updatedFixes: CopilotFormulaFix[]
    ) => {
      setPanelError(null)
      setSavingFixTranscriptId(transcriptId)
      const nowIso = new Date().toISOString()
      const serializedFixes = serializeFormulaFixes(updatedFixes)

      setTranscripts((prev) =>
        prev.map((item) =>
          item.id === transcriptId
            ? {
                ...item,
                normalized_transcript: nextNormalizedTranscript,
                formula_fixes: serializedFixes,
                updated_at: nowIso,
              }
            : item
        )
      )

      setMessages((prev) =>
        prev.map((msg) =>
          msg.role === 'user' &&
          getLinkedTranscriptId(msg.metadata) === transcriptId
            ? { ...msg, content: nextNormalizedTranscript, updated_at: nowIso }
            : msg
        )
      )

      if (isSupabaseConfigured()) {
        try {
          const supabase = createClient()
          const { error } = await supabase
            .from('voice_transcripts')
            .update({
              normalized_transcript: nextNormalizedTranscript,
              formula_fixes: serializedFixes,
              updated_at: nowIso,
            })
            .eq('id', transcriptId)

          if (error) {
            setPanelError(
              `Saved locally, but could not persist formula fix: ${error.message}`
            )
          }

          const linkedUserMsg = messages.find(
            (m) =>
              m.role === 'user' &&
              getLinkedTranscriptId(m.metadata) === transcriptId
          )
          if (linkedUserMsg) {
            await supabase
              .from('study_session_messages')
              .update({
                content: nextNormalizedTranscript,
                updated_at: nowIso,
              })
              .eq('id', linkedUserMsg.id)
          }
        } catch {
          setPanelError('Network error while saving normalized transcript.')
        }
      }

      setSavingFixTranscriptId(null)
    },
    [messages]
  )

  const consumeDraftInput = React.useCallback((): {
    text: string
    provider: VoiceTranscriptProvider
    durationMs: number | null
  } => {
    const fullText = [composerText.trim(), interimSpeech.trim()]
      .filter(Boolean)
      .join(' ')
      .trim()

    const provider: VoiceTranscriptProvider = audioPipeline.isMicActive
      ? activeProviderKind
      : 'manual_text'

    setComposerText('')
    setInterimSpeech('')
    setReplyingToFollowUp(null)

    return { text: fullText, provider, durationMs: null }
  }, [
    activeProviderKind,
    audioPipeline.isMicActive,
    composerText,
    interimSpeech,
  ])

  // Quiet Study Bookmark (especially for solo_focus mode — never triggers unsolicited AI)
  const handleSubmitBookmark = React.useCallback(async () => {
    if (!activeQuestion) return
    setPanelError(null)
    const draft = consumeDraftInput()
    if (!draft.text) return

    setIsSubmitting(true)
    try {
      await persistStudentTurn({
        rawText: draft.text,
        signal: 'bookmark',
        messageType: 'bookmark',
        provider: draft.provider,
        durationMs: draft.durationMs,
      })
    } catch {
      setPanelError('Could not save bookmark. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }, [activeQuestion, consumeDraftInput, persistStudentTurn])

  // Log think-aloud step without requesting an AI hint yet
  const handleLogReasoningOnly = React.useCallback(async () => {
    if (!activeQuestion) return
    setPanelError(null)
    const draft = consumeDraftInput()
    if (!draft.text) return

    notifyTranscriptActivityRef.current(draft.text)
    setIsSubmitting(true)
    try {
      await persistStudentTurn({
        rawText: draft.text,
        signal: 'thinking',
        messageType: 'reasoning',
        provider: draft.provider,
        durationMs: draft.durationMs,
      })
    } catch {
      setPanelError('Could not save reasoning turn. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }, [activeQuestion, consumeDraftInput, persistStudentTurn])

  // Core AI Guidance Request (Socratic Hint or Explicit Full Step-by-Step Breakdown)
  const requestGuidanceFromEngine = React.useCallback(
    async (explicitFullExplanation: boolean) => {
      if (!activeQuestion || !activeQuestion.question_text.trim()) {
        setPanelError(
          'Please enter or save a question on the left Problem Sheet before requesting AI guidance.'
        )
        return
      }

      setPanelError(null)
      setPacePrompt(null)
      setIsSubmitting(true)

      try {
        const draft = consumeDraftInput()
        let latestStudentTranscript: VoiceTranscript | null = null

        const questionTranscripts = transcripts.filter(
          (t) => t.question_id === activeQuestion.id && t.speaker === 'student'
        )
        const questionMessages = messages.filter(
          (m) => m.question_id === activeQuestion.id
        )

        if (draft.text) {
          notifyTranscriptActivityRef.current(draft.text)
          const saved = await persistStudentTurn({
            rawText: draft.text,
            signal: 'help_request',
            messageType: 'reasoning',
            provider: draft.provider,
            durationMs: draft.durationMs,
          })
          latestStudentTranscript = saved.transcriptRow
          questionTranscripts.push(saved.transcriptRow)
          questionMessages.push(saved.messageRow)
        } else if (questionTranscripts.length > 0) {
          latestStudentTranscript =
            questionTranscripts[questionTranscripts.length - 1] ?? null
        }

        const normalizedReasoningTurns = questionTranscripts
          .filter((t) => t.interaction_signal !== 'bookmark')
          .map((t) => (t.normalized_transcript ?? t.raw_transcript).trim())
          .filter(Boolean)

        const spokenOrTypedReasoning =
          draft.text ||
          (normalizedReasoningTurns.length > 0
            ? normalizedReasoningTurns.join('\n')
            : explicitFullExplanation
              ? 'Please walk me through the complete step-by-step explanation for this problem.'
              : 'I am looking at this question and need a small directional Socratic hint on how to begin.')

        const priorHints = questionMessages
          .filter(
            (m) =>
              m.role === 'assistant' &&
              (m.message_type === 'hint' ||
                m.message_type === 'formula_correction')
          )
          .map((m) => m.content)

        const conversationHistory: GuidanceHistoryTurn[] = questionMessages
          .filter(
            (m): m is StudySessionMessage & { role: 'user' | 'assistant' } =>
              (m.role === 'user' || m.role === 'assistant') &&
              m.message_type !== 'bookmark'
          )
          .slice(-12)
          .map((m) => {
            if (m.role === 'user') {
              const linkedId = getLinkedTranscriptId(m.metadata)
              const linkedTranscript = linkedId
                ? transcriptMap.get(linkedId)
                : undefined
              const resolvedContent = linkedTranscript
                ? linkedTranscript.normalized_transcript ??
                  linkedTranscript.raw_transcript
                : m.content
              return {
                role: 'user',
                content: resolvedContent,
                messageType: m.message_type,
              }
            }
            return {
              role: 'assistant',
              content: m.content,
              messageType: m.message_type,
            }
          })

        const payload: GuidanceRequestPayload = {
          sessionId: session.id,
          questionId: activeQuestion.id,
          questionText: activeQuestion.question_text,
          questionType: activeQuestion.question_type,
          mcqOptions:
            activeQuestionContext.mcqOptions.filter(
              (o) => o.text.trim().length > 0
            ).length > 0
              ? activeQuestionContext.mcqOptions
              : null,
          studentAnswer: activeQuestion.student_answer,
          subjectName,
          topicName,
          educationLevel: session.education_level,
          boardOrExam: session.board_or_exam,
          thinkingLanguage: session.thinking_language,
          thinkingMode:
            thinkingMode === 'solo_focus' && !explicitFullExplanation
              ? 'cohesive'
              : thinkingMode,
          explanationStyle,
          timeSpentSeconds: activeQuestionContext.timeSpentSeconds,
          timeBudgetSeconds: activeQuestionContext.timeBudgetSeconds,
          previousAttempts: activeQuestionContext.previousAttempts,
          spokenOrTypedReasoning,
          priorHints,
          conversationHistory,
          explicitFullExplanationRequested: explicitFullExplanation,
          persistMessages: true,
        }

        const response = await fetch('/api/ai/guidance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })

        const data = (await response.json()) as GuidanceApiResponse

        if (!response.ok || !data.ok) {
          const errMessage = !data.ok
            ? data.error.message
            : 'Unable to generate guidance right now.'
          setPanelError(errMessage)
          return
        }

        const { guidance } = data
        const nowIso = new Date().toISOString()

        if (
          guidance.formulaFixes &&
          guidance.formulaFixes.length > 0 &&
          latestStudentTranscript
        ) {
          const targetId = latestStudentTranscript.id
          const currentEffective =
            latestStudentTranscript.normalized_transcript ??
            latestStudentTranscript.raw_transcript
          const existingFixes = parseStoredFormulaFixes(
            latestStudentTranscript.formula_fixes
          )
          const mergedFixes = mergeFormulaFixes(
            currentEffective,
            existingFixes,
            guidance.formulaFixes
          )
          const serializedMerged = serializeFormulaFixes(mergedFixes)

          setTranscripts((prev) =>
            prev.map((t) =>
              t.id === targetId
                ? { ...t, formula_fixes: serializedMerged, updated_at: nowIso }
                : t
            )
          )

          if (isSupabaseConfigured()) {
            const supabase = createClient()
            await supabase
              .from('voice_transcripts')
              .update({
                formula_fixes: serializedMerged,
                updated_at: nowIso,
              })
              .eq('id', targetId)
          }
        }

        if (guidance.content.trim()) {
          const assistantMetadata: Json = {
            interactionSignal: guidance.interactionSignal,
            detectedMisconception: guidance.detectedMisconception ?? null,
            keyFormulaLatex: guidance.keyFormulaLatex ?? null,
            followUpPrompt: guidance.followUpPrompt ?? null,
            formulaFixes: serializeFormulaFixes(
              guidance.formulaFixes.map((f) => ({ ...f, source: 'ai' }))
            ),
            timeBudgetAdvisory: guidance.timeBudgetAdvisory ?? null,
            thinkingMode,
            explanationStyle,
          }

          let assistantRow: StudySessionMessage = {
            id: guidance.savedMessageId || crypto.randomUUID(),
            session_id: session.id,
            question_id: activeQuestion.id,
            user_id: session.user_id,
            role: 'assistant',
            message_type: guidance.messageType,
            content: guidance.content,
            metadata: assistantMetadata,
            created_at: nowIso,
            updated_at: nowIso,
          }

          if (!guidance.savedMessageId && isSupabaseConfigured()) {
            const supabase = createClient()
            const { data: savedAssistant } = await supabase
              .from('study_session_messages')
              .insert({
                session_id: session.id,
                question_id: activeQuestion.id,
                user_id: session.user_id,
                role: 'assistant',
                message_type: guidance.messageType,
                content: guidance.content,
                metadata: assistantMetadata,
              })
              .select('*')
              .single()

            if (savedAssistant) {
              assistantRow = savedAssistant
            }
          }

          setMessages((prev) => mergeRowsById(prev, [assistantRow]))
          onHintReceived?.(activeQuestion.id)
        }
      } catch {
        setPanelError(
          'Network error while contacting StudyFlow AI Guidance Engine. Please try again.'
        )
      } finally {
        setIsSubmitting(false)
      }
    },
    [
      activeQuestion,
      activeQuestionContext.mcqOptions,
      activeQuestionContext.previousAttempts,
      activeQuestionContext.timeBudgetSeconds,
      activeQuestionContext.timeSpentSeconds,
      consumeDraftInput,
      explanationStyle,
      messages,
      onHintReceived,
      persistStudentTurn,
      session.board_or_exam,
      session.education_level,
      session.id,
      session.thinking_language,
      session.user_id,
      subjectName,
      thinkingMode,
      topicName,
      transcriptMap,
      transcripts,
    ]
  )

  // Build interleaved chronological stream
  const timelineEntries = React.useMemo<TimelineEntry[]>(() => {
    const scopedTranscripts = transcripts.filter((t) => {
      if (t.speaker !== 'student') return false
      if (streamScope === 'session' || !activeQuestionId) return true
      return t.question_id === activeQuestionId
    })

    const scopedMessages = messages.filter((m) => {
      if (streamScope === 'session' || !activeQuestionId) return true
      return m.question_id === activeQuestionId
    })

    const renderedTranscriptIds = new Set(scopedTranscripts.map((t) => t.id))
    const entries: TimelineEntry[] = []

    for (const t of scopedTranscripts) {
      entries.push({
        kind: 'transcript',
        id: `tr-${t.id}`,
        createdAt: t.created_at,
        transcript: t,
      })
    }

    for (const m of scopedMessages) {
      if (m.role === 'assistant') {
        entries.push({
          kind: 'assistant',
          id: `msg-${m.id}`,
          createdAt: m.created_at,
          message: m,
        })
      } else if (m.role === 'user') {
        const linkedId = getLinkedTranscriptId(m.metadata)
        if (linkedId && renderedTranscriptIds.has(linkedId)) {
          continue
        }
        const hasNearIdenticalTranscript = scopedTranscripts.some(
          (t) =>
            (t.raw_transcript === m.content ||
              t.normalized_transcript === m.content) &&
            Math.abs(
              new Date(t.created_at).getTime() - new Date(m.created_at).getTime()
            ) < 3000
        )
        if (!hasNearIdenticalTranscript) {
          entries.push({
            kind: 'legacy_user',
            id: `usr-${m.id}`,
            createdAt: m.created_at,
            message: m,
          })
        }
      }
    }

    return entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [activeQuestionId, messages, streamScope, transcripts])

  // Auto-scroll to newest stream entry
  React.useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [timelineEntries.length, interimSpeech, interimAssistantSpeech])

  // Values packaged for External AI Exporter
  const latestStudentReasoningForExport = React.useMemo(() => {
    const relevant = transcripts.filter(
      (t) =>
        t.speaker === 'student' &&
        (!activeQuestionId || t.question_id === activeQuestionId)
    )
    const parts = relevant.map(
      (t) => (t.normalized_transcript ?? t.raw_transcript).trim()
    )
    if (composerText.trim()) {
      parts.push(composerText.trim())
    }
    return parts.filter(Boolean).join('\n') || null
  }, [activeQuestionId, composerText, transcripts])

  const latestAssistantMessage = React.useMemo(() => {
    const relevant = messages.filter(
      (m) =>
        m.role === 'assistant' &&
        (!activeQuestionId || m.question_id === activeQuestionId)
    )
    return relevant[relevant.length - 1] ?? null
  }, [activeQuestionId, messages])

  const latestDoubtForExport = React.useMemo(() => {
    const relevantQuestions = messages.filter(
      (m) =>
        m.role === 'user' &&
        m.message_type === 'question' &&
        (!activeQuestionId || m.question_id === activeQuestionId)
    )
    const lastQuestionMsg = relevantQuestions[relevantQuestions.length - 1]
    if (lastQuestionMsg?.content.trim()) {
      return lastQuestionMsg.content.trim()
    }
    if (composerText.trim()) {
      return composerText.trim()
    }
    if (replyingToFollowUp?.trim()) {
      return replyingToFollowUp.trim()
    }
    return null
  }, [activeQuestionId, composerText, messages, replyingToFollowUp])

  const handleSelectFollowUp = React.useCallback((followUpText: string) => {
    setReplyingToFollowUp(followUpText)
    composerTextareaRef.current?.focus()
  }, [])

  // Playback Bar Handlers (24 kHz Web Audio queue + TTS fallback)
  const handlePlaybackPause = React.useCallback(() => {
    if (audioPipeline.isAiSpeaking) {
      audioPipeline.pausePlayback()
    } else if (
      speakingMessageId &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      window.speechSynthesis.pause()
      setIsTtsPaused(true)
    }
  }, [audioPipeline, speakingMessageId])

  const handlePlaybackResume = React.useCallback(() => {
    if (audioPipeline.isAiSpeaking) {
      audioPipeline.resumePlayback()
    } else if (
      speakingMessageId &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      window.speechSynthesis.resume()
      setIsTtsPaused(false)
    }
  }, [audioPipeline, speakingMessageId])

  const handlePlaybackRepeat = React.useCallback(() => {
    if (audioPipeline.hasReplayableAudio) {
      audioPipeline.repeatLastResponse()
    } else if (latestAssistantMessage && isSpeechSynthesisSupported) {
      speakTextWithTts(latestAssistantMessage.id, latestAssistantMessage.content)
    }
  }, [
    audioPipeline,
    isSpeechSynthesisSupported,
    latestAssistantMessage,
    speakTextWithTts,
  ])

  const handlePlaybackInterrupt = React.useCallback(() => {
    providerRef.current?.interrupt()
    audioPipeline.stopAndFlushPlayback()
    stopTtsPlayback()
  }, [audioPipeline, stopTtsPlayback])

  const voiceCapable =
    activeProviderKind !== 'manual_text' &&
    Boolean(availability?.gemini_live || availability?.browser_speech)

  return (
    <section
      aria-label="Voice Co-Pilot and Socratic Reasoning Stream"
      className="flex h-full min-h-[600px] flex-col overflow-hidden rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] shadow-warm"
    >
      {/* 1. Top Co-Pilot Controls, Connection Status, Acoustic Visualizer & Playback Bar */}
      <CopilotTopBar
        thinkingMode={thinkingMode}
        explanationStyle={explanationStyle}
        isUpdatingMode={isUpdatingMode}
        providerBadgeLabel={formatProviderBadgeLabel(activeProviderKind)}
        statusSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            <ConnectionStatusPill
              availability={availability}
              activeKind={activeProviderKind}
              connectionState={connectionState}
              reconnectMeta={reconnectMeta}
              geminiConfiguredOnServer={geminiConfiguredOnServer}
              onRetry={handleRetryConnection}
            />
            <ProviderSelector
              preference={providerPreference}
              availability={availability}
              disabled={isStartingMic}
              onChange={(next) => {
                void handleProviderPreferenceChange(next)
              }}
            />
          </div>
        }
        voiceSlot={
          <>
            <MicPrivacyControls
              activeKind={activeProviderKind}
              isMicActive={audioPipeline.isMicActive}
              isMuted={audioPipeline.isMuted}
              isPersistentMic={audioPipeline.isPersistentMic}
              isStarting={isStartingMic}
              onStartMic={() => {
                void handleStartMic()
              }}
              onToggleMute={audioPipeline.toggleMute}
              onStopMic={handleStopMic}
              onTogglePersistentMic={audioPipeline.setPersistentMic}
            />

            {audioPipeline.permissionState === 'denied' && (
              <MicPermissionDeniedBanner
                micError={audioPipeline.micError}
                onTryAgain={() => {
                  void handleStartMic()
                }}
                onUseManualText={() => {
                  void handleProviderPreferenceChange('manual_text')
                }}
              />
            )}

            {audioPipeline.permissionState !== 'denied' &&
              audioPipeline.micError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/25 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
                >
                  {audioPipeline.micError}
                </p>
              )}

            <AcousticVisualizer
              inputAnalyser={audioPipeline.inputAnalyser}
              outputAnalyser={audioPipeline.outputAnalyser}
              isMicActive={audioPipeline.isMicActive}
              isMuted={audioPipeline.isMuted}
              isAiSpeaking={audioPipeline.isAiSpeaking}
              isPlaybackPaused={audioPipeline.isPlaybackPaused}
              isOutputMuted={audioPipeline.isOutputMuted}
            />

            <PlaybackControlBar
              isAiSpeaking={audioPipeline.isAiSpeaking}
              isPlaybackPaused={audioPipeline.isPlaybackPaused}
              isOutputMuted={audioPipeline.isOutputMuted}
              hasReplayableAudio={audioPipeline.hasReplayableAudio}
              canRepeatWithTts={
                isSpeechSynthesisSupported && Boolean(latestAssistantMessage)
              }
              isTtsSpeaking={Boolean(speakingMessageId)}
              isTtsPaused={isTtsPaused}
              onPause={handlePlaybackPause}
              onResume={handlePlaybackResume}
              onRepeat={handlePlaybackRepeat}
              onToggleOutputMute={audioPipeline.toggleOutputMute}
              onInterrupt={handlePlaybackInterrupt}
            />
          </>
        }
        onThinkingModeSelect={(mode) => {
          void persistSessionPreferences(mode, explanationStyle)
        }}
        onExplanationStyleSelect={(style) => {
          void persistSessionPreferences(thinkingMode, style)
        }}
        streamScope={streamScope}
        onStreamScopeChange={setStreamScope}
        questionText={activeQuestion?.question_text ?? null}
        mcqOptions={activeQuestionContext.mcqOptions}
        studentAnswer={activeQuestion?.student_answer ?? null}
        previousAttempts={activeQuestionContext.previousAttempts}
        studentReasoning={latestStudentReasoningForExport}
        latestDoubt={latestDoubtForExport}
        latestHint={latestAssistantMessage?.content ?? null}
        subjectName={subjectName}
        topicName={topicName}
        boardOrExam={session.board_or_exam}
      />

      {/* Stream Scope Sub-bar */}
      <div className="flex items-center justify-between border-b border-[#E6DDD0]/75 bg-[#FAF6F0]/60 px-4 py-2 text-xs text-[#6B5344]">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-[#B56532]" />
          <span>
            {streamScope === 'session'
              ? 'Showing full session timeline'
              : activeQuestion
                ? `Question ${activeQuestion.question_index + 1} reasoning stream`
                : 'Reasoning stream'}
          </span>
          <Badge
            variant="outline"
            className="px-2 py-0 font-mono text-[10px] text-[#6B5344]"
          >
            {timelineEntries.length}{' '}
            {timelineEntries.length === 1 ? 'turn' : 'turns'}
          </Badge>
        </div>

        <button
          type="button"
          onClick={() =>
            setStreamScope((prev) =>
              prev === 'question' ? 'session' : 'question'
            )
          }
          className="font-mono text-[11px] font-medium text-[#B56532] hover:underline"
        >
          {streamScope === 'question'
            ? 'View Full Session'
            : 'Filter Active Question'}
        </button>
      </div>

      {/* Time-Budget / Tight-Spot Check-In Banner (never fires on silent calculation pauses) */}
      {pacePrompt && activeQuestion && (
        <PaceCheckInBanner
          reason={pacePrompt.reason}
          message={pacePrompt.message}
          isBusy={isSubmitting}
          onAcceptHint={() => {
            if (pacePrompt.reason === 'budget_expired') {
              setDismissedBudgetQuestionId(activeQuestion.id)
            }
            setPacePrompt(null)
            void requestGuidanceFromEngine(false)
          }}
          onDismiss={() => {
            if (pacePrompt.reason === 'budget_expired') {
              setDismissedBudgetQuestionId(activeQuestion.id)
            }
            setPacePrompt(null)
          }}
        />
      )}

      {/* Error Alert Banner */}
      {panelError && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{panelError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPanelError(null)}
            className="shrink-0 font-mono text-[11px] underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Chronological Reasoning & Socratic Stream */}
      <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
        {timelineEntries.length === 0 &&
        !interimSpeech &&
        !interimAssistantSpeech ? (
          <ZeroMockModeEmptyState
            thinkingMode={thinkingMode}
            hasActiveQuestion={Boolean(activeQuestion)}
          />
        ) : (
          timelineEntries.map((entry) => {
            if (entry.kind === 'transcript') {
              return (
                <TranscriptBubble
                  key={entry.id}
                  transcript={entry.transcript}
                  isSavingFix={savingFixTranscriptId === entry.transcript.id}
                  onSaveTranscriptFix={handleSaveTranscriptFix}
                />
              )
            }

            if (entry.kind === 'assistant') {
              return (
                <SocraticHintCard
                  key={entry.id}
                  message={entry.message}
                  isLoadingExplanation={isSubmitting}
                  isSpeakingThisCard={speakingMessageId === entry.message.id}
                  isSpeechSynthesisSupported={isSpeechSynthesisSupported}
                  onToggleSpeakCard={handleToggleSpeakCard}
                  onSelectFollowUpPrompt={handleSelectFollowUp}
                  onRequestFullExplanation={() => {
                    void requestGuidanceFromEngine(true)
                  }}
                />
              )
            }

            return (
              <div
                key={entry.id}
                className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/90 p-3.5 text-sm text-[#2A1C13]"
              >
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#3D281A]">
                  <User className="h-3.5 w-3.5 text-[#6B5344]" />
                  <span>
                    {entry.message.message_type === 'bookmark'
                      ? 'Study Bookmark'
                      : 'Your Note'}
                  </span>
                </div>
                <MathText text={entry.message.content} />
              </div>
            )
          })
        )}

        {/* Live Interim Student Transcript Bubble */}
        {interimSpeech && (
          <div className="rounded-xl border border-[#B56532]/35 bg-[#FFFDF9] p-3.5 text-sm text-[#2A1C13]">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#B56532]">
              <Mic className="h-3.5 w-3.5 animate-pulse" />
              <span>Speaking (live)...</span>
            </div>
            <p className="italic text-[#6B5344]">{interimSpeech}</p>
          </div>
        )}

        {/* Live Interim Assistant Transcript Bubble */}
        {interimAssistantSpeech && (
          <div className="rounded-xl border border-l-4 border-[#E6DDD0] border-l-[#4A6B50] bg-[#F1F5F0]/75 p-3.5 text-sm text-[#2A1C13]">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#4A6B50]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Mentor Speaking (live)...</span>
            </div>
            <p className="font-serif text-[14px] leading-relaxed text-[#2A1C13]">
              {interimAssistantSpeech}
            </p>
          </div>
        )}

        <div ref={streamEndRef} />
      </div>

      {/* 4. Reasoning / Dictation Composer */}
      <ReasoningComposer
        thinkingMode={thinkingMode}
        hasActiveQuestion={Boolean(activeQuestion)}
        value={composerText}
        interimSpeech={interimSpeech}
        isListening={audioPipeline.isMicActive && !audioPipeline.isMuted}
        isSpeechSupported={voiceCapable}
        isSubmitting={isSubmitting}
        replyingToFollowUp={replyingToFollowUp}
        onClearFollowUp={() => setReplyingToFollowUp(null)}
        onChange={setComposerText}
        onToggleListening={() => {
          if (audioPipeline.isMicActive) {
            handleStopMic()
          } else {
            void handleStartMic()
          }
        }}
        onStopListening={handleStopMic}
        onSubmitBookmark={handleSubmitBookmark}
        onLogReasoningOnly={handleLogReasoningOnly}
        onRequestSocraticHint={() => requestGuidanceFromEngine(false)}
        onRequestFullExplanation={() => requestGuidanceFromEngine(true)}
        textareaRef={composerTextareaRef}
      />
    </section>
  )
}

function ZeroMockModeEmptyState({
  thinkingMode,
  hasActiveQuestion,
}: {
  thinkingMode: ThinkingMode
  hasActiveQuestion: boolean
}) {
  if (!hasActiveQuestion) {
    return (
      <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/65 px-6 py-8 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F3ECE1] text-[#B56532]">
          <MessageSquare className="h-5 w-5" />
        </div>
        <h3 className="font-serif text-base font-semibold text-[#2A1C13]">
          Add or select a problem to begin
        </h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#6B5344]">
          Enter your question on the left Problem Sheet. Your spoken or typed
          reasoning, formula normalizations, and Socratic hints will appear here
          in chronological order.
        </p>
      </div>
    )
  }

  const config: Record<
    ThinkingMode,
    {
      icon: typeof Lightbulb
      badge: string
      title: string
      description: string
      tip: string
      accentClass: string
    }
  > = {
    deep_think_aloud: {
      icon: Compass,
      badge: 'Deep Think-Aloud',
      title: 'Think aloud as you work through the problem',
      description:
        'Speak or type your assumptions, equations, and intermediate steps. StudyFlow spots formula slips (like spoken "MR squared" → $MR^2$) and guides you Socratically without spoiling the final answer.',
      tip: 'Normal calculation pauses never trigger interruptions.',
      accentClass: 'text-[#B56532] bg-[#F3ECE1]',
    },
    cohesive: {
      icon: Lightbulb,
      badge: 'Cohesive Mode',
      title: 'Ready for crisp, focused check-ins',
      description:
        'Share what you have tried so far or ask a quick directional question ("What should I conserve first?", "Why does friction act upward here?").',
      tip: 'Click "Get Socratic Hint" anytime for a concise next-step nudge.',
      accentClass: 'text-[#B56532] bg-[#F3ECE1]',
    },
    creative_ideation: {
      icon: Sparkles,
      badge: 'Creative Ideation',
      title: 'Explore intuition, analogies & mental models',
      description:
        'Describe how you visualise this topic or ask for a real-world analogy, dimensional check, or memory hook to lock the concept in.',
      tip: 'Great for building deep conceptual intuition across chapters.',
      accentClass: 'text-[#B56532] bg-[#F3ECE1]',
    },
    solo_focus: {
      icon: Bookmark,
      badge: 'Solo Focus · Quiet Mode',
      title: 'Quiet independent solving active',
      description:
        'The AI mentor stays completely silent while you solve on your own for Tested Performance. Drop quiet Study Bookmarks below to mark doubts for post-question review.',
      tip: 'You can still request a hint explicitly if you get genuinely stuck.',
      accentClass: 'text-[#4A6B50] bg-[#F1F5F0]',
    },
  }

  const current = config[thinkingMode]
  const Icon = current.icon

  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/65 px-6 py-8 text-center">
      <div
        className={cn(
          'mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E6DDD0]',
          current.accentClass
        )}
      >
        <Icon className="h-5 w-5" />
      </div>
      <Badge variant="outline" className="mb-2 text-[11px]">
        {current.badge}
      </Badge>
      <h3 className="font-serif text-base font-semibold text-[#2A1C13]">
        {current.title}
      </h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#6B5344]">
        <MathText text={current.description} />
      </p>
      <p className="mt-3 font-mono text-[11px] text-[#6B5344]/85">
        {current.tip}
      </p>
    </div>
  )
}
