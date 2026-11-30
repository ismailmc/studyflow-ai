import type { ThinkingMode } from '@/types/database'

export type StudyPacePhase =
  | 'active_speaking'
  | 'normal_calculation_pause'
  | 'tight_spot'
  | 'budget_expired'
  | 'solo_quiet'

export type TightSpotCategory =
  | 'explicit_help_request'
  | 'formula_uncertainty'
  | 'repeated_backtracking'
  | null

export interface TightSpotDetectionResult {
  isTightSpot: boolean
  isExplicitHelpRequest: boolean
  category: TightSpotCategory
  matchedSignal: string | null
  suggestedPrompt: string | null
}

export interface EvaluateStudyPaceParams {
  thinkingMode: ThinkingMode
  timeSpentSeconds: number
  timeBudgetSeconds: number
  lastSpeechTimestampMs: number | null
  nowMs?: number
  latestTranscript?: string
  recentTranscripts?: readonly string[]
  budgetPromptAlreadyFired?: boolean
}

export interface StudyPaceEvaluation {
  phase: StudyPacePhase
  shouldTriggerCheckIn: boolean
  shouldInterruptSilence: boolean
  silenceDurationMs: number
  reason: 'tight_spot' | 'budget_expired' | null
  checkInPrompt: string | null
  tightSpot: TightSpotDetectionResult | null
}

export const BUDGET_EXPIRED_CHECK_IN_PROMPT =
  'Your time budget for this question has wrapped up—would you like a directional hint, or more quiet time to finish?'

const ACTIVE_SPEECH_WINDOW_MS = 2_500
const RECENT_UTTERANCE_REEVAL_WINDOW_MS = 8_000

const EXPLICIT_HELP_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'help', regex: /\bhelp(\s+me|\s+please|\s+out)?\b/i },
  { label: "I'm stuck", regex: /\b(i'?m|i\s+am|we'?re)\s+(really\s+|completely\s+|totally\s+)?stuck\b/i },
  { label: 'stuck here', regex: /\bstuck\s+(here|on\s+this|at\s+this\s+step)\b/i },
  {
    label: 'what next',
    regex: /\bwhat('?s|\s+is|\s+should\s+be)?\s+(the\s+)?next(\s+step)?\b/i,
  },
  {
    label: "doesn't make sense",
    regex: /\b(this\s+|that\s+|it\s+)?(doesn'?t|does\s+not)\s+make(\s+any)?\s+sense\b/i,
  },
  {
    label: "don't understand",
    regex: /\b(i\s+)?(don'?t|do\s+not)\s+(understand|get\s+how|know\s+how\s+to\s+start|know\s+what\s+to\s+do)\b/i,
  },
  {
    label: 'give me a hint',
    regex: /\b(give\s+me\s+a\s+hint|need\s+a\s+hint|can\s+i\s+get\s+a\s+hint|can\s+you\s+hint|nudge\s+me)\b/i,
  },
  {
    label: 'how do I approach this',
    regex: /\b(no\s+idea\s+(how|where|what)|how\s+do\s+i\s+(start|begin|approach\s+this))\b/i,
  },
  {
    label: 'samajh nahi aa raha',
    regex: /\bsamajh\s+nahi\s+aa\s+raha\b/i,
  },
]

const FORMULA_UNCERTAINTY_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  {
    label: "something doesn't seem right",
    regex: /\bsomething\s+(doesn'?t|does\s+not|isn'?t)\s+(seem|feel|look)s?\s+right\b/i,
  },
  {
    label: 'not sure if I should use',
    regex: /\bnot\s+sure\s+(if|whether)\s+(i\s+should\s+use|to\s+use|this\s+formula|that\s+formula)\b/i,
  },
  {
    label: 'which formula',
    regex: /\b(confused\s+between|which\s+(formula|equation|theorem|law)\s+(should\s+i|to\s+use|applies))\b/i,
  },
  {
    label: 'wrong formula or units',
    regex: /\b(is\s+this\s+the\s+(right|correct)\s+formula|using\s+the\s+wrong\s+formula|units\s+don'?t\s+match|dimensions\s+don'?t\s+match)\b/i,
  },
  {
    label: "that can't be right",
    regex: /\b(wait[, ]+that\s+can'?t\s+be\s+right|getting\s+a\s+negative\s+(mass|time|probability|kinetic\s+energy)|this\s+contradicts)\b/i,
  },
]

const BACKTRACKING_MARKER_REGEX =
  /\b(wait\s+no|no\s+wait|scratch\s+that|actually\s+no|let\s+me\s+start\s+over|start\s+from\s+scratch|going\s+in\s+circles|back\s+to\s+square\s+one|that\s+also\s+fails|tried\s+that\s+already|still\s+wrong)\b/i

const STRONG_LOOPING_REGEX =
  /\b(going\s+in\s+circles|back\s+to\s+square\s+one|keep\s+getting\s+the\s+wrong|starting\s+over\s+again)\b/i

function normalizeText(raw: string | undefined | null): string {
  if (!raw) return ''
  return raw.replace(/\s+/g, ' ').trim()
}

function countBacktrackingSignals(text: string): number {
  if (!text) return 0
  const globalRegex = new RegExp(BACKTRACKING_MARKER_REGEX.source, 'gi')
  const matches = text.match(globalRegex)
  return matches ? matches.length : 0
}

/**
 * Deterministic tight-spot detector over spoken student reasoning.
 *
 * Distinguishes normal think-aloud reasoning from:
 * 1. Explicit help requests ("help", "I'm stuck", "what next", "doesn't make sense")
 * 2. Explicit formula/conceptual uncertainty ("something doesn't seem right", "not sure if I should use")
 * 3. Repeated backtracking across recent turns (multiple self-reversals across turns)
 */
export function detectTightSpot(
  transcriptText: string,
  recentTranscripts: readonly string[] = []
): TightSpotDetectionResult {
  const normalized = normalizeText(transcriptText)
  if (!normalized) {
    return {
      isTightSpot: false,
      isExplicitHelpRequest: false,
      category: null,
      matchedSignal: null,
      suggestedPrompt: null,
    }
  }

  for (const pattern of EXPLICIT_HELP_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return {
        isTightSpot: true,
        isExplicitHelpRequest: true,
        category: 'explicit_help_request',
        matchedSignal: pattern.label,
        suggestedPrompt:
          'Student explicitly asked for guidance—offer one concise Socratic question or directional nudge without giving away the final answer.',
      }
    }
  }

  for (const pattern of FORMULA_UNCERTAINTY_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return {
        isTightSpot: true,
        isExplicitHelpRequest: false,
        category: 'formula_uncertainty',
        matchedSignal: pattern.label,
        suggestedPrompt:
          'Student voiced uncertainty about a formula or setup—gently check the underlying physical/mathematical condition so they can verify the formula themselves.',
      }
    }
  }

  const currentBacktrackCount = countBacktrackingSignals(normalized)
  if (STRONG_LOOPING_REGEX.test(normalized)) {
    return {
      isTightSpot: true,
      isExplicitHelpRequest: false,
      category: 'repeated_backtracking',
      matchedSignal: 'going in circles',
      suggestedPrompt:
        'Student is looping across attempts—help them anchor on what is known vs. unknown before choosing the next step.',
    }
  }

  if (currentBacktrackCount > 0) {
    const recentWindow = recentTranscripts
      .slice(-4)
      .map((item) => normalizeText(item))
      .filter((item) => item.length > 0 && item !== normalized)

    let priorTurnsWithBacktrack = 0
    for (const turn of recentWindow) {
      if (countBacktrackingSignals(turn) > 0) {
        priorTurnsWithBacktrack += 1
      }
    }

    if (currentBacktrackCount >= 2 || priorTurnsWithBacktrack >= 1) {
      return {
        isTightSpot: true,
        isExplicitHelpRequest: false,
        category: 'repeated_backtracking',
        matchedSignal: 'repeated backtracking across turns',
        suggestedPrompt:
          'Student has backtracked repeatedly—offer a calm checkpoint question to validate their first assumption before they restart.',
      }
    }
  }

  return {
    isTightSpot: false,
    isExplicitHelpRequest: false,
    category: null,
    matchedSignal: null,
    suggestedPrompt: null,
  }
}

/**
 * Evaluates StudyFlow's per-question time-budget and silence rules (SPEC Section 3):
 * - Silence alone BEFORE `timeBudgetSeconds` NEVER triggers AI interruptions
 *   (`phase: 'normal_calculation_pause'`, `shouldTriggerCheckIn: false`, `shouldInterruptSilence: false`),
 *   whether the student pauses for 5s, 30s, or 3+ minutes to calculate.
 * - In `solo_focus`, auto check-ins are completely suppressed (`phase: 'solo_quiet'`)
 *   unless the student explicitly requests help.
 * - Early Socratic guidance triggers ONLY on genuine spoken tight spots.
 * - Once `timeSpentSeconds >= timeBudgetSeconds` and `!budgetPromptAlreadyFired`,
 *   triggers `'budget_expired'` once with a gentle permission-asking prompt.
 */
export function evaluateStudyPaceState({
  thinkingMode,
  timeSpentSeconds,
  timeBudgetSeconds,
  lastSpeechTimestampMs,
  nowMs = Date.now(),
  latestTranscript,
  recentTranscripts = [],
  budgetPromptAlreadyFired = false,
}: EvaluateStudyPaceParams): StudyPaceEvaluation {
  const safeSpent = Math.max(0, Number.isFinite(timeSpentSeconds) ? timeSpentSeconds : 0)
  const safeBudget = Math.max(0, Number.isFinite(timeBudgetSeconds) ? timeBudgetSeconds : 0)

  const silenceDurationMs =
    lastSpeechTimestampMs !== null && Number.isFinite(lastSpeechTimestampMs)
      ? Math.max(0, nowMs - lastSpeechTimestampMs)
      : Number.POSITIVE_INFINITY

  const isRecentlySpeaking = silenceDurationMs <= ACTIVE_SPEECH_WINDOW_MS
  const canInspectRecentUtterance =
    latestTranscript !== undefined ||
    lastSpeechTimestampMs === null ||
    silenceDurationMs <= RECENT_UTTERANCE_REEVAL_WINDOW_MS

  let candidateUtterance = ''
  let historyForTightSpot: readonly string[] = recentTranscripts

  if (latestTranscript !== undefined) {
    candidateUtterance = latestTranscript
    historyForTightSpot = recentTranscripts
  } else if (canInspectRecentUtterance && recentTranscripts.length > 0) {
    candidateUtterance = recentTranscripts[recentTranscripts.length - 1] ?? ''
    historyForTightSpot = recentTranscripts.slice(0, -1)
  }

  const tightSpot = candidateUtterance
    ? detectTightSpot(candidateUtterance, historyForTightSpot)
    : null

  // 1. Solo Focus Mode: strictly quiet unless student explicitly requests help
  if (thinkingMode === 'solo_focus') {
    if (tightSpot?.isExplicitHelpRequest) {
      return {
        phase: 'tight_spot',
        shouldTriggerCheckIn: true,
        shouldInterruptSilence: false,
        silenceDurationMs,
        reason: 'tight_spot',
        checkInPrompt: tightSpot.suggestedPrompt,
        tightSpot,
      }
    }

    return {
      phase: 'solo_quiet',
      shouldTriggerCheckIn: false,
      shouldInterruptSilence: false,
      silenceDurationMs,
      reason: null,
      checkInPrompt: null,
      tightSpot,
    }
  }

  // 2. Spoken tight spot (explicit help request, formula uncertainty, or repeated backtracking)
  if (tightSpot?.isTightSpot) {
    return {
      phase: 'tight_spot',
      shouldTriggerCheckIn: true,
      shouldInterruptSilence: false,
      silenceDurationMs,
      reason: 'tight_spot',
      checkInPrompt: tightSpot.suggestedPrompt,
      tightSpot,
    }
  }

  // 3. Per-question time budget reached (fires once with gentle offer)
  if (safeBudget > 0 && safeSpent >= safeBudget && !budgetPromptAlreadyFired) {
    return {
      phase: 'budget_expired',
      shouldTriggerCheckIn: true,
      shouldInterruptSilence: false,
      silenceDurationMs,
      reason: 'budget_expired',
      checkInPrompt: BUDGET_EXPIRED_CHECK_IN_PROMPT,
      tightSpot: null,
    }
  }

  // 4. Student actively speaking normal reasoning
  if (isRecentlySpeaking) {
    return {
      phase: 'active_speaking',
      shouldTriggerCheckIn: false,
      shouldInterruptSilence: false,
      silenceDurationMs,
      reason: null,
      checkInPrompt: null,
      tightSpot,
    }
  }

  // 5. Normal silent calculation pause (5s, 30s, 3+ min before time budget expires):
  //    MUST NEVER trigger AI interruptions!
  return {
    phase: 'normal_calculation_pause',
    shouldTriggerCheckIn: false,
    shouldInterruptSilence: false,
    silenceDurationMs,
    reason: null,
    checkInPrompt: null,
    tightSpot: null,
  }
}
