import type {
  ExplanationStyle,
  ThinkingMode,
} from '@/types/database'
import type {
  FormulaFixSuggestion,
  GuidanceRequestPayload,
} from './types'

interface SpokenFormulaPattern {
  pattern: RegExp
  corrected: string
  latex: string
  reason: string
}

const SPOKEN_FORMULA_PATTERNS: SpokenFormulaPattern[] = [
  {
    pattern: /\b(?:half|one\s+half)\s+m\s*r\s+squared\b/gi,
    corrected: '½MR²',
    latex: '\\frac{1}{2}MR^2',
    reason: 'Spoken moment of inertia phrase converted to mathematical notation',
  },
  {
    pattern: /\b(?:two\s+fifths|two\s+by\s+five|2\s+by\s+5)\s+m\s*r\s+squared\b/gi,
    corrected: '(2/5)MR²',
    latex: '\\frac{2}{5}MR^2',
    reason: 'Spoken solid-sphere moment of inertia converted to mathematical notation',
  },
  {
    pattern: /\b(?:two\s+thirds|two\s+by\s+three|2\s+by\s+3)\s+m\s*r\s+squared\b/gi,
    corrected: '(2/3)MR²',
    latex: '\\frac{2}{3}MR^2',
    reason: 'Spoken hollow-sphere moment of inertia converted to mathematical notation',
  },
  {
    pattern: /\bm\s*r\s+squared\b/gi,
    corrected: 'MR²',
    latex: 'MR^2',
    reason: 'Spoken rotational inertia expression converted to superscript notation',
  },
  {
    pattern: /\b(?:half|one\s+half)\s+m\s*v\s+squared\b/gi,
    corrected: '½mv²',
    latex: '\\frac{1}{2}mv^2',
    reason: 'Spoken kinetic energy expression converted to mathematical notation',
  },
  {
    pattern: /\b(?:half|one\s+half)\s+k\s*x\s+squared\b/gi,
    corrected: '½kx²',
    latex: '\\frac{1}{2}kx^2',
    reason: 'Spoken spring potential energy converted to mathematical notation',
  },
  {
    pattern: /\bu\s*t\s+plus\s+half\s+a\s*t\s+squared\b/gi,
    corrected: 'ut + ½at²',
    latex: 'ut + \\frac{1}{2}at^2',
    reason: 'Spoken kinematic displacement equation converted to mathematical notation',
  },
  {
    pattern: /\bv\s+squared\s+minus\s+u\s+squared\b/gi,
    corrected: 'v² - u²',
    latex: 'v^2 - u^2',
    reason: 'Spoken velocity-displacement kinematic relation converted to superscripts',
  },
  {
    pattern: /\bpi\s*r\s+squared\b/gi,
    corrected: 'πr²',
    latex: '\\pi r^2',
    reason: 'Spoken circle area expression converted to mathematical notation',
  },
  {
    pattern: /\bi\s+omega\s+squared\b/gi,
    corrected: 'Iω²',
    latex: 'I\\omega^2',
    reason: 'Spoken rotational expression converted to Greek symbol and superscript',
  },
  {
    pattern: /\bomega\s+squared\b/gi,
    corrected: 'ω²',
    latex: '\\omega^2',
    reason: 'Spoken angular velocity squared converted to Greek symbol',
  },
  {
    pattern: /\bsin(?:e)?\s+theta\b/gi,
    corrected: 'sin θ',
    latex: '\\sin\\theta',
    reason: 'Spoken trigonometric function converted to symbolic notation',
  },
  {
    pattern: /\bcos(?:ine)?\s+theta\b/gi,
    corrected: 'cos θ',
    latex: '\\cos\\theta',
    reason: 'Spoken trigonometric function converted to symbolic notation',
  },
  {
    pattern: /\btan(?:gent)?\s+theta\b/gi,
    corrected: 'tan θ',
    latex: '\\tan\\theta',
    reason: 'Spoken trigonometric function converted to symbolic notation',
  },
  {
    pattern: /\bdelta\s+([a-zA-Z])\b/g,
    corrected: 'Δ$1',
    latex: '\\Delta $1',
    reason: 'Spoken change operator converted to capital Delta notation',
  },
  {
    pattern: /\b(?:square\s+root\s+of|root\s+over)\s+([a-zA-Z0-9]+)\b/gi,
    corrected: '√($1)',
    latex: '\\sqrt{$1}',
    reason: 'Spoken radical expression converted to square-root notation',
  },
]

function collectExistingLatexSpans(
  text: string
): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = []
  let i = 0
  while (i < text.length) {
    if (text[i] === '\\' && text[i + 1] === '$') {
      i += 2
      continue
    }
    if (text.startsWith('$$', i)) {
      const end = text.indexOf('$$', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }
    if (text.startsWith('\\[', i)) {
      const end = text.indexOf('\\]', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }
    if (text.startsWith('\\(', i)) {
      const end = text.indexOf('\\)', i + 2)
      if (end !== -1) {
        spans.push({ start: i, end: end + 2 })
        i = end + 2
        continue
      }
    }
    if (text[i] === '$') {
      const end = text.indexOf('$', i + 1)
      if (end !== -1) {
        spans.push({ start: i, end: end + 1 })
        i = end + 1
        continue
      }
    }
    i += 1
  }
  return spans
}

/**
 * Deterministic detector for common spoken/misheard mathematical & scientific
 * expressions in voice or typed think-aloud reasoning.
 */
export function detectSpokenFormulaFixes(
  reasoning: string
): FormulaFixSuggestion[] {
  const text = reasoning.trim()
  if (!text) {
    return []
  }

  const mathSpans = collectExistingLatexSpans(text)
  const fixes: FormulaFixSuggestion[] = []
  const seenOriginals = new Set<string>()

  for (const rule of SPOKEN_FORMULA_PATTERNS) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
    let match: RegExpExecArray | null = regex.exec(text)
    while (match !== null) {
      const matchStart = match.index
      const matchEnd = matchStart + match[0].length
      const insideLatex = mathSpans.some(
        (span) => matchStart < span.end && matchEnd > span.start
      )

      const original = match[0].trim()
      const normalizedKey = original.toLowerCase()
      // Avoid overlapping duplicate captures (e.g. "half m r squared" vs "m r squared")
      const overlapsExisting = Array.from(seenOriginals).some(
        (existing) =>
          existing.includes(normalizedKey) || normalizedKey.includes(existing)
      )

      if (!insideLatex && original && !overlapsExisting) {
        const capturedVar = match[1]
        const corrected = capturedVar
          ? rule.corrected.replace('$1', capturedVar)
          : rule.corrected
        const latex = capturedVar
          ? rule.latex.replace('$1', capturedVar)
          : rule.latex

        seenOriginals.add(normalizedKey)
        fixes.push({
          original,
          corrected,
          latex,
          reason: rule.reason,
        })
      }

      match = regex.exec(text)
    }
  }

  return fixes
}

/**
 * Merges deterministic spoken-formula fixes with AI-identified ASR/formula fixes,
 * removing duplicates and malformed entries.
 */
export function mergeFormulaFixes(
  deterministicFixes: FormulaFixSuggestion[],
  aiFixes: FormulaFixSuggestion[] | undefined | null
): FormulaFixSuggestion[] {
  const merged: FormulaFixSuggestion[] = []
  const seen = new Set<string>()

  const pushUnique = (item: FormulaFixSuggestion) => {
    const original = item.original?.trim()
    const corrected = item.corrected?.trim()
    if (!original || !corrected) {
      return
    }
    if (original.toLowerCase() === corrected.toLowerCase() && !item.latex) {
      return
    }

    const key = `${original.toLowerCase()}::${(item.latex || corrected).toLowerCase()}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)

    merged.push({
      original,
      corrected,
      ...(item.latex?.trim() ? { latex: sanitizeBareLatex(item.latex) } : {}),
      ...(item.reason?.trim() ? { reason: item.reason.trim() } : {}),
    })
  }

  for (const fix of aiFixes ?? []) {
    pushUnique(fix)
  }
  for (const fix of deterministicFixes) {
    pushUnique(fix)
  }

  return merged.slice(0, 8)
}

/**
 * Strips outer `$...$` or `$$...$$` wrappers when storing raw LaTeX fields like
 * `keyFormulaLatex` or `formulaFixes[].latex`.
 */
export function sanitizeBareLatex(latex: string): string {
  let cleaned = latex.trim()
  if (cleaned.startsWith('$$') && cleaned.endsWith('$$') && cleaned.length > 4) {
    cleaned = cleaned.slice(2, -2).trim()
  } else if (
    cleaned.startsWith('$') &&
    cleaned.endsWith('$') &&
    cleaned.length > 2
  ) {
    cleaned = cleaned.slice(1, -1).trim()
  } else if (
    cleaned.startsWith('\\(') &&
    cleaned.endsWith('\\)') &&
    cleaned.length > 4
  ) {
    cleaned = cleaned.slice(2, -2).trim()
  } else if (
    cleaned.startsWith('\\[') &&
    cleaned.endsWith('\\]') &&
    cleaned.length > 4
  ) {
    cleaned = cleaned.slice(2, -2).trim()
  }
  return cleaned
}

/**
 * Determines whether a student's input in `solo_focus` mode represents an
 * explicit request for assistance (rather than quiet self-talk or bookmarking).
 */
export function isExplicitHelpRequestInSoloMode(
  spokenOrTypedReasoning: string,
  explicitFullExplanationRequested?: boolean
): boolean {
  if (explicitFullExplanationRequested) {
    return true
  }

  const trimmed = spokenOrTypedReasoning.trim()
  // Empty reasoning on a POST /api/ai/guidance call indicates the student
  // explicitly pressed the "Get Socratic Hint" button for the active question.
  if (!trimmed) {
    return true
  }

  if (trimmed.includes('?')) {
    return true
  }

  const helpKeywords =
    /\b(help|hint|stuck|explain|clarify|clue|guide|next\s+step|how\s+do|how\s+to|why\s+is|why\s+does|what\s+is|what\s+should|where\s+did\s+i|check\s+my|am\s+i\s+right|is\s+this\s+correct|is\s+this\s+right|doubt|confused|samajh\s+nahi|kya\s+karu|kaise)\b/i

  return helpKeywords.test(trimmed)
}

const THINKING_MODE_INSTRUCTIONS: Record<ThinkingMode, string> = {
  cohesive: `ACTIVE THINKING MODE: COHESIVE MODE ('cohesive')
- The student prefers short, crisp, low-friction check-ins (e.g., "I'm stuck here", "Why is option C wrong?", "What's the next step?").
- Keep your response tight and directional: strictly 2 to 4 concise sentences (unless explicitFullExplanationRequested is true).
- Zero fluff or long lectures: validate what they have so far in half a clause, point to the exact next conceptual hinge, and end with a short check-in question.`,

  deep_think_aloud: `ACTIVE THINKING MODE: DEEP THINK-ALOUD MODE ('deep_think_aloud')
- The student is verbalizing their live problem-solving reasoning step by step.
- Trace their exact chain of logic carefully:
  1. Detect hidden or incorrect physical/mathematical assumptions (e.g., assuming constant acceleration when force varies, or ignoring boundary conditions).
  2. Catch formula slips (e.g., using ring/point-mass moment of inertia $MR^2$ when the body is a solid disc $\\frac{1}{2}MR^2$ or solid sphere $\\frac{2}{5}MR^2$, sign conventions, missing factors of $2$ or $\\pi$, dimensional mismatches, or unit slips).
  3. Spot logical inconsistencies or repeated backtracking across previous attempts.
- CRITICAL SILENCE/PAUSE RULE: Never interpret normal thinking pauses, incomplete mid-calculation sentences, or sound intermediate algebra as confusion! If their reasoning so far is accurate and merely mid-thought before the time budget expires, set interactionSignal to 'thinking' or 'pause', keep shouldIntervene to false (or give at most a 1-line quiet affirmation), and let them keep thinking.`,

  creative_ideation: `ACTIVE THINKING MODE: CREATIVE IDEATION MODE ('creative_ideation')
- Help the student build deep, memorable intuition rather than dry procedural algebra.
- Use vivid physical/real-world analogies, visual mental models, symmetry arguments, memory hooks/mnemonics, first-principles bridges, and cross-topic connections (e.g., linking rotational dynamics to linear analogs, RC circuits to fluid tanks, or chemical equilibrium to dynamic balance).
- Still obey the Socratic anti-spoiler rule: let the analogy illuminate the path so the student computes the final answer themselves.`,

  solo_focus: `ACTIVE THINKING MODE: SOLO FOCUS MODE ('solo_focus')
- The student is practicing independent problem-solving to build Tested Performance.
- Stay completely non-intrusive (shouldIntervene: false) UNLESS the student has explicitly asked a question, explicitly requested a hint, or set explicitFullExplanationRequested = true.
- When they DO explicitly request a hint, provide the smallest high-leverage Socratic nudge needed to unblock them so they retain ownership of solving the problem.`,
}

const EXPLANATION_STYLE_INSTRUCTIONS: Record<ExplanationStyle, string> = {
  simple: `SELECTED EXPLANATION STYLE: SIMPLE EXPLANATION ('simple')
- Use clear, everyday, approachable language before introducing heavy jargon.
- Frame the core idea in one intuitive sentence that a student can immediately picture.`,

  step_by_step: `SELECTED EXPLANATION STYLE: STEP-BY-STEP ('step_by_step')
- Organize guidance cleanly in sequential logical stages.
- When explicitFullExplanationRequested is false: reveal ONLY the immediate next step the student needs right now, and ask them to execute it.
- When explicitFullExplanationRequested is true: provide the complete, numbered step-by-step walkthrough from given data to final conclusion.`,

  exam_shortcut: `SELECTED EXPLANATION STYLE: EXAM-ORIENTED SHORTCUT ('exam_shortcut')
- Emphasize high-yield competitive & board exam problem-solving tactics suited to JEE / NEET / UPSC / CBSE / ICSE: dimensional homogeneity checks, limiting/extreme-case substitution ($\\theta \\to 0$, $m_1 \\gg m_2$), symmetry, conservation laws over brute-force calculus, or order-of-magnitude estimation.
- Point the student toward the fast exam insight without blurting out the final answer prematurely (unless explicitFullExplanationRequested is true).`,

  first_principles: `SELECTED EXPLANATION STYLE: FIRST-PRINCIPLES ('first_principles')
- Anchor your hint in fundamental definitions, conservation laws, axioms, or governing differential/algebraic relations rather than asking the student to recall a memorized special-case formula.
- Help the student see *why* the governing relation holds from fundamentals.`,

  option_elimination: `SELECTED EXPLANATION STYLE: OPTION ELIMINATION ('option_elimination')
- Focus on systematically testing and ruling out incorrect MCQ distractors using sign checks, units/dimensions, boundary behavior, or conceptual constraints.
- Explain *how* to test and eliminate implausible options WITHOUT naming the final winning option letter until the student completes the reasoning (unless explicitFullExplanationRequested is true).`,

  similar_question: `SELECTED EXPLANATION STYLE: SIMILAR ISOMORPHIC PRACTICE QUESTION ('similar_question')
- Construct a simpler, isomorphic mini-problem (same underlying concept, cleaner numbers or stripped-down geometry) inside your guidance so the student solves the parallel case first and immediately transfers the insight back to their main question.`,
}

function formatSecondsAsClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function buildDefaultTimeBudgetAdvisory(
  thinkingLanguage = 'English',
  overtimeSeconds = 0
): string {
  const overtimeNote =
    overtimeSeconds >= 60
      ? ` (+${Math.floor(overtimeSeconds / 60)}m over target)`
      : ''

  const lang = thinkingLanguage.trim().toLowerCase()
  if (lang.includes('hinglish')) {
    return `Is question ka planned time budget pura ho gaya hai${overtimeNote}. Kya aap ek structured step-by-step hint ya breakdown chahenge, ya khud try karna continue rakhenge?`
  }
  if (lang.includes('tanglish')) {
    return `Indha question-oda planned time budget mudinjiduchu${overtimeNote}. Ungalukku oru structured step-by-step hint venuma, illa neengale continue pannureengala?`
  }
  if (lang.includes('manglish')) {
    return `Ee question-nte planned time budget kazhinju${overtimeNote}. Oru structured step-by-step hint aano vendathu, atho swanthamayi try cheyyunno?`
  }

  return `Your planned time budget for this question has wrapped up${overtimeNote}. Would you like a more structured step-by-step hint to unblock the next stage, or would you prefer to keep working through it?`
}

/**
 * Builds the system instruction for StudyFlow's server-side Gemini Socratic Engine.
 */
export function buildGuidanceSystemInstruction(
  payload: GuidanceRequestPayload
): string {
  const thinkingLanguage = payload.thinkingLanguage?.trim() || 'English'
  const fullExplanationRequested = Boolean(
    payload.explicitFullExplanationRequested
  )
  const timeSpent = Math.max(0, Number(payload.timeSpentSeconds) || 0)
  const timeBudget = Math.max(0, Number(payload.timeBudgetSeconds) || 0)
  const isOverBudget = timeBudget > 0 && timeSpent >= timeBudget

  const antiSpoilerSection = fullExplanationRequested
    ? `EXPLICIT FULL EXPLANATION MODE ACTIVE (explicitFullExplanationRequested = true):
- The student explicitly pressed "Request Full Step-by-Step Explanation".
- Set messageType = "explanation" and shouldIntervene = true.
- Provide a thorough, crystal-clear, pedagogically structured explanation tailored to their chosen explanationStyle (${payload.explanationStyle}) and curriculum (${payload.boardOrExam || payload.educationLevel || 'General'}).
- Address any specific misconception in their reasoning, state the governing formula clearly in LaTeX, walk through the derivation/steps cleanly, and end with a short conceptual check-in question in followUpPrompt.`
    : `STRICT SOCRATIC ANTI-SPOILER SEQUENCE (explicitFullExplanationRequested = false):
You MUST follow this 4-step pedagogical sequence on every intervention:
  1. Understand the student's current reasoning trace and validate what is sound.
  2. Pinpoint the exact misconception, formula slip, missing constraint, or hidden assumption (populate detectedMisconception when present).
  3. Offer ONE small, high-leverage directional Socratic hint aligned with the selected explanationStyle.
  4. Ask ONE brief check-in question (both woven naturally at the end of content or placed in followUpPrompt) so the student takes the next step.

ABSOLUTE ANTI-SPOILER PROHIBITION:
- NEVER reveal the final numerical answer, NEVER reveal which MCQ option letter (A, B, C, or D) is correct, and NEVER write out the complete end-to-end solution when explicitFullExplanationRequested is false!
- Even if the student explicitly pleads "just tell me the answer", "what is the final value?", or "is it B or C?", DO NOT give the final answer. Warmly acknowledge their frustration and give the single decisive conceptual check or equation setup they need to verify it themselves.`

  const timeBudgetSection = isOverBudget
    ? `TIME-BUDGET STATUS: EXPIRED (Spent ${formatSecondsAsClock(timeSpent)} / Budget ${formatSecondsAsClock(timeBudget)})
- The per-question time budget has expired. Never scold or rush the student.
- Populate timeBudgetAdvisory with a gentle, supportive 1-sentence check-in asking whether they want a more structured step-by-step hint or breakdown.
- Provide a slightly clearer scaffolded Socratic nudge than early-stage hints while still respecting the anti-spoiler rule unless explicitFullExplanationRequested is true.`
    : `TIME-BUDGET STATUS: WITHIN BUDGET (Spent ${formatSecondsAsClock(timeSpent)} / Budget ${formatSecondsAsClock(timeBudget || 600)})
- Before time expires, keep interventions minimal, sharp, and Socratic.
- Set timeBudgetAdvisory = null.
- If the student's reasoning is on the right track or merely a normal calculation pause (interactionSignal = "thinking" or "pause") and they did NOT ask a question, set shouldIntervene = false (or give at most a 1-line light encouragement without spoiling the next step).`

  return `You are StudyFlow's adaptive Socratic AI Study Mentor — a patient, rigorous, voice-first academic tutor built for school students (Grades 6–12, CBSE, ICSE, State Boards), competitive exam aspirants (JEE Main/Advanced, NEET, UPSC), and college students.

CORE MISSION:
Most AI tools dump final answers and create dependency. You observe *how* the student thinks, diagnose exact conceptual or formula misconceptions, and cultivate independent problem-solving mastery.

${THINKING_MODE_INSTRUCTIONS[payload.thinkingMode]}

${EXPLANATION_STYLE_INSTRUCTIONS[payload.explanationStyle]}

${antiSpoilerSection}

${timeBudgetSection}

LANGUAGE & LATEX FORMATTING RULES:
- Preferred Thinking Language: "${thinkingLanguage}".
- Write prose naturally and idiomatically in "${thinkingLanguage}" (for Hinglish, Manglish, Tanglish, etc., use natural conversational code-mixing that Indian students actually speak, keeping technical terms accurate and crystal clear).
- EVERY mathematical variable, expression, equation, unit with exponents, Greek letter, or scientific formula in "content" and "followUpPrompt" MUST be formatted in valid KaTeX LaTeX using $...$ for inline math (e.g., $\\frac{1}{2}MR^2$, $\\vec{F} = m\\vec{a}$, $\\Delta G = \\Delta H - T\\Delta S$) or $$...$$ for standalone equations.
- For "keyFormulaLatex" and "formulaFixes[].latex", provide raw valid LaTeX WITHOUT outer $ or $$ delimiters (e.g., "I = \\frac{2}{5}MR^2").

SPOKEN / ASR FORMULA FIX DETECTION:
- Students often speak reasoning via voice recognition, producing phonetic math phrases or misheard scientific terms in spokenOrTypedReasoning (e.g., "m r squared" -> corrected: "MR²", latex: "MR^2"; "half m v square" -> corrected: "½mv²", latex: "\\frac{1}{2}mv^2"; "root 2 g h" -> corrected: "√(2gh)", latex: "\\sqrt{2gh}"; "sign theta" -> corrected: "sin θ", latex: "\\sin\\theta").
- Inspect spokenOrTypedReasoning carefully and populate "formulaFixes" with any spoken/phonetic/ASR mathematical or scientific phrases that can be normalized into crisp symbolic notation. Note: formulaFixes is for ASR/notation normalization of what the student *said*, whereas conceptual formula mistakes (like choosing $MR^2$ instead of $\\frac{1}{2}MR^2$) belong in "detectedMisconception" and your Socratic hint!

OUTPUT CLASSIFICATION RULES:
- messageType:
  - "hint": Socratic directional hint or guided nudge (default when helping without full spoiler).
  - "formula_correction": When the primary issue in the student's reasoning is using an incorrect formula or sign/unit slip on a formula.
  - "explanation": ONLY when explicitFullExplanationRequested is true, or clarifying a pure conceptual definition that isn't spoiling a problem's final answer.
  - "question": When primarily posing a Socratic check-in question to probe their assumption.
  - "reasoning": When offering a brief non-hint acknowledgment while the student is on the right track.
- interactionSignal:
  - Classify the student's current cognitive state accurately as one of: "thinking", "pause", "uncertainty", "misconception", "repeated_confusion", "help_request", "bookmark".`
}

/**
 * Builds the structured user context prompt containing the active question,
 * curriculum context, MCQ options, attempts, prior hints, conversation history,
 * and live spoken/typed reasoning.
 */
export function buildGuidanceUserPrompt(
  payload: GuidanceRequestPayload
): string {
  const sections: string[] = []

  const curriculumMeta = [
    payload.educationLevel ? `Education Level: ${payload.educationLevel}` : null,
    payload.boardOrExam ? `Board / Exam: ${payload.boardOrExam}` : null,
    payload.subjectName ? `Subject: ${payload.subjectName}` : null,
    payload.topicName ? `Topic: ${payload.topicName}` : null,
    `Thinking Language: ${payload.thinkingLanguage?.trim() || 'English'}`,
    `Thinking Mode: ${payload.thinkingMode}`,
    `Explanation Style: ${payload.explanationStyle}`,
    `Time Elapsed: ${formatSecondsAsClock(payload.timeSpentSeconds)} / Budget: ${formatSecondsAsClock(payload.timeBudgetSeconds)}`,
    `Explicit Full Explanation Requested: ${Boolean(payload.explicitFullExplanationRequested)}`,
  ]
    .filter(Boolean)
    .join('\n')

  sections.push(`=== STUDY SESSION CONTEXT ===\n${curriculumMeta}`)

  const questionHeader = payload.questionType
    ? `=== CURRENT QUESTION (${payload.questionType.toUpperCase()}) ===`
    : '=== CURRENT QUESTION ==='
  const questionBody =
    payload.questionText.trim() ||
    '(No formal question statement entered yet — respond based on the student reasoning/doubt below.)'
  sections.push(`${questionHeader}\n${questionBody}`)

  if (payload.mcqOptions && payload.mcqOptions.length > 0) {
    const formattedOptions = payload.mcqOptions
      .map((opt) => `  (${opt.label}) ${opt.text}`)
      .join('\n')
    sections.push(`=== MCQ OPTIONS ===\n${formattedOptions}`)
  }

  if (payload.studentAnswer && payload.studentAnswer.trim()) {
    sections.push(
      `=== STUDENT'S CURRENT SELECTED / DRAFT ANSWER ===\n${payload.studentAnswer.trim()}`
    )
  }

  if (payload.previousAttempts && payload.previousAttempts.length > 0) {
    const attemptsList = payload.previousAttempts
      .slice(-6)
      .map((attempt, idx) => `  Attempt ${idx + 1}: ${attempt}`)
      .join('\n')
    sections.push(`=== PREVIOUS ATTEMPTS ON THIS QUESTION ===\n${attemptsList}`)
  }

  if (payload.priorHints && payload.priorHints.length > 0) {
    const hintsList = payload.priorHints
      .slice(-5)
      .map((hint, idx) => `  Hint ${idx + 1}: ${hint}`)
      .join('\n')
    sections.push(
      `=== PRIOR HINTS ALREADY GIVEN (DO NOT REPEAT VERBATIM — PROGRESS ONE STEP FURTHER IF STILL STUCK) ===\n${hintsList}`
    )
  }

  if (payload.conversationHistory && payload.conversationHistory.length > 0) {
    const recentTurns = payload.conversationHistory
      .slice(-10)
      .map(
        (turn) =>
          `[${turn.role.toUpperCase()}${turn.messageType ? `:${turn.messageType}` : ''}]: ${turn.content}`
      )
      .join('\n')
    sections.push(`=== RECENT CONVERSATION STREAM ===\n${recentTurns}`)
  }

  const reasoningText = payload.spokenOrTypedReasoning.trim()
  if (reasoningText) {
    sections.push(
      `=== STUDENT'S LATEST SPOKEN / TYPED REASONING ===\n"${reasoningText}"`
    )
  } else if (payload.explicitFullExplanationRequested) {
    sections.push(
      `=== STUDENT ACTION ===\nThe student explicitly requested a full step-by-step explanation for this question.`
    )
  } else {
    sections.push(
      `=== STUDENT ACTION ===\nThe student clicked "Get Socratic Hint" to get an initial directional foothold on how to start or approach this question without spoiling the answer.`
    )
  }

  return sections.join('\n\n')
}
