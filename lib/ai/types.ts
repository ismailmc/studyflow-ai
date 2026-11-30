import type {
  ExplanationStyle,
  InteractionSignal,
  QuestionType,
  SessionMessageType,
  ThinkingMode,
} from '@/types/database'

export interface FormulaFixSuggestion {
  original: string
  corrected: string
  latex?: string
  reason?: string
}

export interface GuidanceHistoryTurn {
  role: 'user' | 'assistant'
  content: string
  messageType?: SessionMessageType
}

export interface GuidanceRequestPayload {
  sessionId: string
  questionId?: string | null
  questionText: string
  questionType?: QuestionType
  mcqOptions?: Array<{ id: string; label: string; text: string }> | null
  studentAnswer?: string | null
  subjectName?: string | null
  topicName?: string | null
  educationLevel?: string | null
  boardOrExam?: string | null
  thinkingLanguage?: string
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  timeSpentSeconds: number
  timeBudgetSeconds: number
  previousAttempts?: string[]
  spokenOrTypedReasoning: string
  priorHints?: string[]
  conversationHistory?: GuidanceHistoryTurn[]
  explicitFullExplanationRequested?: boolean
  persistMessages?: boolean
}

export interface GuidanceResponsePayload {
  ok: true
  guidance: {
    content: string
    messageType: SessionMessageType
    interactionSignal: InteractionSignal
    detectedMisconception?: string | null
    keyFormulaLatex?: string | null
    followUpPrompt?: string | null
    formulaFixes: FormulaFixSuggestion[]
    shouldIntervene: boolean
    timeBudgetAdvisory?: string | null
    savedMessageId?: string | null
  }
  rateLimit?: {
    remaining: number
    resetAt: string
  }
}

export interface GuidanceErrorPayload {
  ok: false
  error: {
    code:
      | 'UNAUTHORIZED'
      | 'BAD_REQUEST'
      | 'RATE_LIMITED'
      | 'AI_UNCONFIGURED'
      | 'UPSTREAM_ERROR'
    message: string
    retryAfterSeconds?: number
  }
}

export type GuidanceApiResponse = GuidanceResponsePayload | GuidanceErrorPayload
