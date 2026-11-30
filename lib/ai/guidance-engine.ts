import { GoogleGenAI, Type, type Schema } from '@google/genai'
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Database,
  ExplanationStyle,
  InteractionSignal,
  Json,
  QuestionType,
  SessionMessageType,
  ThinkingMode,
} from '@/types/database'
import {
  buildDefaultTimeBudgetAdvisory,
  buildGuidanceSystemInstruction,
  buildGuidanceUserPrompt,
  detectSpokenFormulaFixes,
  isExplicitHelpRequestInSoloMode,
  mergeFormulaFixes,
  sanitizeBareLatex,
} from './prompts'
import type {
  FormulaFixSuggestion,
  GuidanceErrorPayload,
  GuidanceHistoryTurn,
  GuidanceRequestPayload,
  GuidanceResponsePayload,
} from './types'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const VALID_THINKING_MODES: ReadonlySet<ThinkingMode> = new Set([
  'cohesive',
  'deep_think_aloud',
  'creative_ideation',
  'solo_focus',
])

const VALID_EXPLANATION_STYLES: ReadonlySet<ExplanationStyle> = new Set([
  'simple',
  'step_by_step',
  'exam_shortcut',
  'first_principles',
  'option_elimination',
  'similar_question',
])

const VALID_QUESTION_TYPES: ReadonlySet<QuestionType> = new Set([
  'mcq',
  'numerical',
  'subjective',
  'derivation',
  'case_study',
])

const VALID_MESSAGE_TYPES: ReadonlySet<SessionMessageType> = new Set([
  'reasoning',
  'hint',
  'formula_correction',
  'question',
  'explanation',
  'bookmark',
  'summary',
])

const VALID_INTERACTION_SIGNALS: ReadonlySet<InteractionSignal> = new Set([
  'thinking',
  'pause',
  'uncertainty',
  'misconception',
  'repeated_confusion',
  'help_request',
  'bookmark',
])

export class GuidanceEngineError extends Error {
  public readonly code: GuidanceErrorPayload['error']['code']
  public readonly status: number
  public readonly retryAfterSeconds?: number

  constructor(
    code: GuidanceErrorPayload['error']['code'],
    status: number,
    safeMessage: string,
    retryAfterSeconds?: number
  ) {
    super(safeMessage)
    this.name = 'GuidanceEngineError'
    this.code = code
    this.status = status
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim())
}

function getGeminiModelName(): string {
  const configured = process.env.GEMINI_MODEL?.trim()
  return configured || DEFAULT_GEMINI_MODEL
}

const GUIDANCE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description:
    'Structured Socratic study guidance produced by the StudyFlow AI Learning Engine.',
  properties: {
    content: {
      type: Type.STRING,
      description:
        'Mentor guidance written in the student thinking language with all mathematical formulas formatted in valid KaTeX LaTeX ($...$ or $$...$$).',
    },
    messageType: {
      type: Type.STRING,
      enum: [
        'reasoning',
        'hint',
        'formula_correction',
        'question',
        'explanation',
        'bookmark',
        'summary',
      ],
      description: 'Pedagogical role of this AI mentor turn.',
    },
    interactionSignal: {
      type: Type.STRING,
      enum: [
        'thinking',
        'pause',
        'uncertainty',
        'misconception',
        'repeated_confusion',
        'help_request',
        'bookmark',
      ],
      description:
        'Classified cognitive state of the student from their reasoning trace.',
    },
    detectedMisconception: {
      type: Type.STRING,
      nullable: true,
      description:
        'Concise description of the specific conceptual, assumption, or formula error detected in the student reasoning, or null if none.',
    },
    keyFormulaLatex: {
      type: Type.STRING,
      nullable: true,
      description:
        'Core governing formula in clean raw LaTeX without outer $ delimiters, or null if not needed.',
    },
    followUpPrompt: {
      type: Type.STRING,
      nullable: true,
      description:
        'Brief Socratic check-in question prompting the student to take the next reasoning step, or null when not intervening.',
    },
    formulaFixes: {
      type: Type.ARRAY,
      description:
        'Spoken/ASR phonetic mathematical or scientific phrases detected in student reasoning with normalized symbolic and LaTeX forms.',
      items: {
        type: Type.OBJECT,
        properties: {
          original: {
            type: Type.STRING,
            description:
              'Exact spoken or phonetic phrase from student reasoning (e.g., "m r squared").',
          },
          corrected: {
            type: Type.STRING,
            description:
              'Readable symbolic notation (e.g., "MR²").',
          },
          latex: {
            type: Type.STRING,
            nullable: true,
            description:
              'Clean raw LaTeX string without outer $ delimiters (e.g., "MR^2").',
          },
          reason: {
            type: Type.STRING,
            nullable: true,
            description: 'Short note explaining the spoken-term normalization.',
          },
        },
        required: ['original', 'corrected'],
      },
    },
    shouldIntervene: {
      type: Type.BOOLEAN,
      description:
        'True when the mentor should surface guidance now; false during quiet solo_focus self-talk or normal mid-budget thinking pauses.',
    },
    timeBudgetAdvisory: {
      type: Type.STRING,
      nullable: true,
      description:
        'Gentle time-budget check-in message ONLY when timeSpentSeconds >= timeBudgetSeconds; otherwise null.',
    },
  },
  required: [
    'content',
    'messageType',
    'interactionSignal',
    'formulaFixes',
    'shouldIntervene',
  ],
}

/**
 * Validates and normalizes an incoming JSON body into a strict `GuidanceRequestPayload`.
 */
export function validateGuidanceRequestPayload(
  raw: unknown
):
  | { ok: true; payload: GuidanceRequestPayload }
  | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      message: 'Request body must be a valid JSON object.',
    }
  }

  const record = raw as Record<string, unknown>

  if (typeof record.sessionId !== 'string' || !record.sessionId.trim()) {
    return {
      ok: false,
      message: 'Missing or empty required field: sessionId.',
    }
  }

  if (
    record.questionText !== undefined &&
    record.questionText !== null &&
    typeof record.questionText !== 'string'
  ) {
    return {
      ok: false,
      message: 'Invalid field type: questionText must be a string.',
    }
  }

  if (
    record.spokenOrTypedReasoning !== undefined &&
    record.spokenOrTypedReasoning !== null &&
    typeof record.spokenOrTypedReasoning !== 'string'
  ) {
    return {
      ok: false,
      message: 'Invalid field type: spokenOrTypedReasoning must be a string.',
    }
  }

  const questionText =
    typeof record.questionText === 'string'
      ? record.questionText.slice(0, 12_000)
      : ''
  const spokenOrTypedReasoning =
    typeof record.spokenOrTypedReasoning === 'string'
      ? record.spokenOrTypedReasoning.slice(0, 8_000)
      : ''

  if (!questionText.trim() && !spokenOrTypedReasoning.trim()) {
    return {
      ok: false,
      message:
        'Both questionText and spokenOrTypedReasoning are empty. Provide a question or student reasoning to generate guidance.',
    }
  }

  if (
    typeof record.thinkingMode !== 'string' ||
    !VALID_THINKING_MODES.has(record.thinkingMode as ThinkingMode)
  ) {
    return {
      ok: false,
      message:
        'Invalid or missing thinkingMode. Expected one of: cohesive, deep_think_aloud, creative_ideation, solo_focus.',
    }
  }

  if (
    typeof record.explanationStyle !== 'string' ||
    !VALID_EXPLANATION_STYLES.has(record.explanationStyle as ExplanationStyle)
  ) {
    return {
      ok: false,
      message:
        'Invalid or missing explanationStyle. Expected one of: simple, step_by_step, exam_shortcut, first_principles, option_elimination, similar_question.',
    }
  }

  const timeSpentSeconds = Number(record.timeSpentSeconds ?? 0)
  const timeBudgetSeconds = Number(record.timeBudgetSeconds ?? 600)

  if (!Number.isFinite(timeSpentSeconds) || timeSpentSeconds < 0) {
    return {
      ok: false,
      message: 'Invalid timeSpentSeconds: must be a non-negative number.',
    }
  }

  if (!Number.isFinite(timeBudgetSeconds) || timeBudgetSeconds < 0) {
    return {
      ok: false,
      message: 'Invalid timeBudgetSeconds: must be a non-negative number.',
    }
  }

  let questionType: QuestionType | undefined
  if (
    typeof record.questionType === 'string' &&
    VALID_QUESTION_TYPES.has(record.questionType as QuestionType)
  ) {
    questionType = record.questionType as QuestionType
  }

  let mcqOptions: Array<{ id: string; label: string; text: string }> | null =
    null
  if (Array.isArray(record.mcqOptions)) {
    mcqOptions = record.mcqOptions
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object'
      )
      .slice(0, 10)
      .map((item, idx) => ({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `opt-${idx + 1}`,
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 12)
            : String.fromCharCode(65 + idx),
        text:
          typeof item.text === 'string' ? item.text.trim().slice(0, 2_000) : '',
      }))
      .filter((opt) => opt.text.length > 0)
  }

  const previousAttempts = Array.isArray(record.previousAttempts)
    ? record.previousAttempts
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim().slice(0, 1_500))
        .filter(Boolean)
        .slice(-10)
    : undefined

  const priorHints = Array.isArray(record.priorHints)
    ? record.priorHints
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim().slice(0, 2_000))
        .filter(Boolean)
        .slice(-10)
    : undefined

  const conversationHistory: GuidanceHistoryTurn[] | undefined = Array.isArray(
    record.conversationHistory
  )
    ? record.conversationHistory
        .filter(
          (turn): turn is Record<string, unknown> =>
            Boolean(turn) &&
            typeof turn === 'object' &&
            (turn.role === 'user' || turn.role === 'assistant') &&
            typeof turn.content === 'string'
        )
        .slice(-12)
        .map((turn) => {
          const messageType =
            typeof turn.messageType === 'string' &&
            VALID_MESSAGE_TYPES.has(turn.messageType as SessionMessageType)
              ? (turn.messageType as SessionMessageType)
              : undefined
          return {
            role: turn.role as 'user' | 'assistant',
            content: (turn.content as string).trim().slice(0, 2_500),
            ...(messageType ? { messageType } : {}),
          }
        })
        .filter((turn) => turn.content.length > 0)
    : undefined

  const payload: GuidanceRequestPayload = {
    sessionId: record.sessionId.trim(),
    questionId:
      typeof record.questionId === 'string' && record.questionId.trim()
        ? record.questionId.trim()
        : null,
    questionText,
    ...(questionType ? { questionType } : {}),
    mcqOptions,
    studentAnswer:
      typeof record.studentAnswer === 'string'
        ? record.studentAnswer.trim().slice(0, 2_000)
        : null,
    subjectName:
      typeof record.subjectName === 'string'
        ? record.subjectName.trim().slice(0, 120)
        : null,
    topicName:
      typeof record.topicName === 'string'
        ? record.topicName.trim().slice(0, 160)
        : null,
    educationLevel:
      typeof record.educationLevel === 'string'
        ? record.educationLevel.trim().slice(0, 60)
        : null,
    boardOrExam:
      typeof record.boardOrExam === 'string'
        ? record.boardOrExam.trim().slice(0, 80)
        : null,
    thinkingLanguage:
      typeof record.thinkingLanguage === 'string' &&
      record.thinkingLanguage.trim()
        ? record.thinkingLanguage.trim().slice(0, 60)
        : 'English',
    thinkingMode: record.thinkingMode as ThinkingMode,
    explanationStyle: record.explanationStyle as ExplanationStyle,
    timeSpentSeconds: Math.floor(timeSpentSeconds),
    timeBudgetSeconds: Math.floor(timeBudgetSeconds),
    ...(previousAttempts ? { previousAttempts } : {}),
    spokenOrTypedReasoning,
    ...(priorHints ? { priorHints } : {}),
    ...(conversationHistory ? { conversationHistory } : {}),
    explicitFullExplanationRequested: Boolean(
      record.explicitFullExplanationRequested
    ),
    persistMessages:
      record.persistMessages === undefined
        ? true
        : Boolean(record.persistMessages),
  }

  return { ok: true, payload }
}

interface RawGeminiGuidanceJson {
  content?: unknown
  messageType?: unknown
  interactionSignal?: unknown
  detectedMisconception?: unknown
  keyFormulaLatex?: unknown
  followUpPrompt?: unknown
  formulaFixes?: unknown
  shouldIntervene?: unknown
  timeBudgetAdvisory?: unknown
}

function parseGeminiGuidanceJson(rawText: string): RawGeminiGuidanceJson {
  const trimmed = rawText.trim()
  const unwrapped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  return JSON.parse(unwrapped) as RawGeminiGuidanceJson
}

function normalizeAiFormulaFixes(raw: unknown): FormulaFixSuggestion[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const fixes: FormulaFixSuggestion[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const item = entry as Record<string, unknown>
    if (
      typeof item.original !== 'string' ||
      typeof item.corrected !== 'string'
    ) {
      continue
    }
    const original = item.original.trim()
    const corrected = item.corrected.trim()
    if (!original || !corrected) {
      continue
    }
    fixes.push({
      original,
      corrected,
      ...(typeof item.latex === 'string' && item.latex.trim()
        ? { latex: sanitizeBareLatex(item.latex) }
        : {}),
      ...(typeof item.reason === 'string' && item.reason.trim()
        ? { reason: item.reason.trim() }
        : {}),
    })
  }
  return fixes
}

/**
 * Generates pedagogically structured Socratic guidance via `@google/genai`.
 */
export async function generateSocraticGuidance(
  payload: GuidanceRequestPayload
): Promise<GuidanceResponsePayload['guidance']> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new GuidanceEngineError(
      'AI_UNCONFIGURED',
      503,
      'StudyFlow AI Learning Engine is not configured on the server. Set GEMINI_API_KEY in .env.local to enable Socratic guidance.'
    )
  }

  const deterministicFixes = detectSpokenFormulaFixes(
    payload.spokenOrTypedReasoning
  )
  const isTimeBudgetExpired =
    payload.timeBudgetSeconds > 0 &&
    payload.timeSpentSeconds >= payload.timeBudgetSeconds

  // In Solo Focus mode, stay respectfully quiet unless the student explicitly
  // asked a question, pressed "Get Socratic Hint", or requested a full explanation.
  const soloExplicitHelp =
    payload.thinkingMode !== 'solo_focus' ||
    isExplicitHelpRequestInSoloMode(
      payload.spokenOrTypedReasoning,
      payload.explicitFullExplanationRequested
    )

  const ai = new GoogleGenAI({ apiKey })
  const model = getGeminiModelName()
  const systemInstruction = buildGuidanceSystemInstruction(payload)
  const userPrompt = buildGuidanceUserPrompt(payload)

  let rawResponseText: string | undefined
  try {
    const response = await ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction,
        temperature: payload.thinkingMode === 'creative_ideation' ? 0.55 : 0.35,
        responseMimeType: 'application/json',
        responseSchema: GUIDANCE_RESPONSE_SCHEMA,
      },
    })
    rawResponseText = response.text
  } catch (err) {
    throw sanitizeUpstreamError(err)
  }

  if (!rawResponseText || !rawResponseText.trim()) {
    throw new GuidanceEngineError(
      'UPSTREAM_ERROR',
      500,
      'The AI mentor returned an empty response. Please try requesting guidance again.'
    )
  }

  let parsed: RawGeminiGuidanceJson
  try {
    parsed = parseGeminiGuidanceJson(rawResponseText)
  } catch {
    throw new GuidanceEngineError(
      'UPSTREAM_ERROR',
      500,
      'The AI mentor returned an unreadable response format. Please try again.'
    )
  }

  const rawContent =
    typeof parsed.content === 'string' ? parsed.content.trim() : ''

  let messageType: SessionMessageType =
    typeof parsed.messageType === 'string' &&
    VALID_MESSAGE_TYPES.has(parsed.messageType as SessionMessageType)
      ? (parsed.messageType as SessionMessageType)
      : 'hint'

  const interactionSignal: InteractionSignal =
    typeof parsed.interactionSignal === 'string' &&
    VALID_INTERACTION_SIGNALS.has(parsed.interactionSignal as InteractionSignal)
      ? (parsed.interactionSignal as InteractionSignal)
      : payload.spokenOrTypedReasoning.trim()
        ? 'uncertainty'
        : 'help_request'

  let shouldIntervene =
    typeof parsed.shouldIntervene === 'boolean' ? parsed.shouldIntervene : true

  if (!soloExplicitHelp) {
    shouldIntervene = false
    messageType = 'reasoning'
  } else if (payload.explicitFullExplanationRequested) {
    shouldIntervene = true
    messageType = 'explanation'
  } else if (!payload.spokenOrTypedReasoning.trim()) {
    // Student explicitly clicked "Get Socratic Hint" button
    shouldIntervene = true
    if (messageType === 'explanation' || messageType === 'reasoning') {
      messageType = 'hint'
    }
  } else if (!payload.explicitFullExplanationRequested && messageType === 'explanation') {
    // Enforce anti-spoiler classification when full explanation was NOT requested
    messageType = 'hint'
  }

  const detectedMisconception =
    typeof parsed.detectedMisconception === 'string' &&
    parsed.detectedMisconception.trim()
      ? parsed.detectedMisconception.trim()
      : null

  const keyFormulaLatex =
    typeof parsed.keyFormulaLatex === 'string' && parsed.keyFormulaLatex.trim()
      ? sanitizeBareLatex(parsed.keyFormulaLatex)
      : null

  const followUpPrompt =
    shouldIntervene &&
    typeof parsed.followUpPrompt === 'string' &&
    parsed.followUpPrompt.trim()
      ? parsed.followUpPrompt.trim()
      : null

  const formulaFixes = mergeFormulaFixes(
    deterministicFixes,
    normalizeAiFormulaFixes(parsed.formulaFixes)
  )

  let timeBudgetAdvisory: string | null = null
  if (isTimeBudgetExpired) {
    timeBudgetAdvisory =
      typeof parsed.timeBudgetAdvisory === 'string' &&
      parsed.timeBudgetAdvisory.trim()
        ? parsed.timeBudgetAdvisory.trim()
        : buildDefaultTimeBudgetAdvisory(
            payload.thinkingLanguage,
            payload.timeSpentSeconds - payload.timeBudgetSeconds
          )
  }

  const fallbackContent = shouldIntervene
    ? 'Let us break this down one step at a time. Which core physical or mathematical principle connects the quantities given in the problem?'
    : 'Solo Focus active — continuing quietly while you work through your reasoning.'

  return {
    content: rawContent || fallbackContent,
    messageType,
    interactionSignal,
    detectedMisconception,
    keyFormulaLatex,
    followUpPrompt,
    formulaFixes,
    shouldIntervene,
    timeBudgetAdvisory,
    savedMessageId: null,
  }
}

/**
 * Persists the assistant's guidance into `study_session_messages` and, when
 * `guidance.messageType === 'hint'` with a valid `questionId`, increments
 * `used_hints_count` on `study_questions`.
 */
export async function persistGuidanceMessage(params: {
  supabase: SupabaseClient<Database>
  userId: string
  payload: GuidanceRequestPayload
  guidance: GuidanceResponsePayload['guidance']
}): Promise<string | null> {
  const { supabase, userId, payload, guidance } = params

  if (payload.persistMessages === false || !isValidUuid(payload.sessionId)) {
    return null
  }

  if (!guidance.shouldIntervene) {
    return null
  }

  const validQuestionId = isValidUuid(payload.questionId)
    ? payload.questionId
    : null

  const metadata: Json = {
    interactionSignal: guidance.interactionSignal,
    detectedMisconception: guidance.detectedMisconception ?? null,
    keyFormulaLatex: guidance.keyFormulaLatex ?? null,
    followUpPrompt: guidance.followUpPrompt ?? null,
    formulaFixes: guidance.formulaFixes.map((fix) => ({
      original: fix.original,
      corrected: fix.corrected,
      ...(fix.latex ? { latex: fix.latex } : {}),
      ...(fix.reason ? { reason: fix.reason } : {}),
    })),
    timeBudgetAdvisory: guidance.timeBudgetAdvisory ?? null,
    thinkingMode: payload.thinkingMode,
    explanationStyle: payload.explanationStyle,
  }

  const { data: insertedMessage, error: insertError } = await supabase
    .from('study_session_messages')
    .insert({
      session_id: payload.sessionId,
      question_id: validQuestionId,
      user_id: userId,
      role: 'assistant',
      message_type: guidance.messageType,
      content: guidance.content,
      metadata,
    })
    .select('id')
    .single()

  if (insertError) {
    console.error(
      '[StudyFlow AI Guidance] Failed to persist study_session_messages row:',
      insertError.code ?? 'DB_ERROR'
    )
    return null
  }

  const nowIso = new Date().toISOString()

  if (guidance.messageType === 'hint' && validQuestionId) {
    const { data: questionRow } = await supabase
      .from('study_questions')
      .select('id, used_hints_count')
      .eq('id', validQuestionId)
      .eq('session_id', payload.sessionId)
      .eq('user_id', userId)
      .maybeSingle()

    if (questionRow) {
      await supabase
        .from('study_questions')
        .update({
          used_hints_count: (questionRow.used_hints_count ?? 0) + 1,
          solved_independently: false,
          updated_at: nowIso,
        })
        .eq('id', validQuestionId)
        .eq('session_id', payload.sessionId)
        .eq('user_id', userId)
    }
  }

  if (
    guidance.messageType === 'hint' ||
    guidance.messageType === 'explanation' ||
    guidance.messageType === 'formula_correction'
  ) {
    await supabase
      .from('study_sessions')
      .update({
        is_assisted: true,
        last_active_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', payload.sessionId)
      .eq('user_id', userId)
  }

  return insertedMessage?.id ?? null
}

/**
 * Converts any upstream SDK / network exception into a safe `GuidanceEngineError`
 * that never leaks stack traces, headers, or API credentials.
 */
export function sanitizeUpstreamError(err: unknown): GuidanceEngineError {
  if (err instanceof GuidanceEngineError) {
    return err
  }

  const statusCandidate =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN

  if (statusCandidate === 429) {
    return new GuidanceEngineError(
      'UPSTREAM_ERROR',
      500,
      'The Gemini AI service is temporarily rate-limited or out of quota. Please wait a moment and try again.'
    )
  }

  if (statusCandidate === 401 || statusCandidate === 403) {
    return new GuidanceEngineError(
      'UPSTREAM_ERROR',
      500,
      'Server Gemini API credentials were rejected by the upstream service. Please verify GEMINI_API_KEY in server configuration.'
    )
  }

  if (statusCandidate === 503 || statusCandidate === 504) {
    return new GuidanceEngineError(
      'UPSTREAM_ERROR',
      500,
      'The Gemini AI model is momentarily overloaded. Please retry in a few seconds.'
    )
  }

  return new GuidanceEngineError(
    'UPSTREAM_ERROR',
    500,
    'Unable to generate AI study guidance right now due to an upstream service error. Please try again shortly.'
  )
}
