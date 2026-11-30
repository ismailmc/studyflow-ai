import type {
  EducationLevel,
  ExplanationStyle,
  Json,
  QuestionStatus,
  QuestionType,
  StudyDocument,
  StudyQuestion,
  StudySession,
  StudySessionMessage,
  StudySessionStatus,
  ThinkingMode,
  VoiceTranscript,
} from '@/types/database'

export interface McqOptionItem {
  id: string
  label: string
  text: string
}

export interface ActiveQuestionContext {
  question: StudyQuestion | null
  mcqOptions: McqOptionItem[]
  timeSpentSeconds: number
  timeBudgetSeconds: number
  isTimerRunning: boolean
  previousAttempts: string[]
}

export interface VoiceCopilotPanelProps {
  session: StudySession
  subjectName: string | null
  topicName: string | null
  activeQuestionContext: ActiveQuestionContext
  initialMessages: StudySessionMessage[]
  initialTranscripts: VoiceTranscript[]
  onSessionModeChange?: (mode: ThinkingMode, style: ExplanationStyle) => void
  onHintReceived?: (questionId: string) => void
}

export interface QuestionAttachmentPreview {
  storagePath: string | null
  signedUrl: string | null
  document: StudyDocument | null
}

export interface ThinkingModeMeta {
  value: ThinkingMode
  label: string
  shortLabel: string
  tagline: string
  description: string
  isAssisted: boolean
}

export const THINKING_MODE_OPTIONS: ThinkingModeMeta[] = [
  {
    value: 'cohesive',
    label: 'Cohesive Mode',
    shortLabel: 'Cohesive',
    tagline: 'Short, focused nudges when stuck',
    description:
      'Designed for crisp check-ins ("What is the next step?", "Why is option C right?") without long lectures.',
    isAssisted: true,
  },
  {
    value: 'deep_think_aloud',
    label: 'Deep Think-Aloud',
    shortLabel: 'Think-Aloud',
    tagline: 'Speak your full reasoning step by step',
    description:
      'Follows your reasoning trace, spots wrong assumptions or formula slips, and stays quiet during normal calculation pauses.',
    isAssisted: true,
  },
  {
    value: 'creative_ideation',
    label: 'Creative Ideation',
    shortLabel: 'Creative',
    tagline: 'Analogies, mental models & memory hooks',
    description:
      'Explores concepts via intuitive analogies, visual models, cross-topic connections, and recall techniques.',
    isAssisted: true,
  },
  {
    value: 'solo_focus',
    label: 'Solo Focus Mode',
    shortLabel: 'Solo Focus',
    tagline: 'Quiet independent practice + bookmarks',
    description:
      'AI stays silent unless explicitly asked. Drop study bookmarks and solve independently for Tested Performance.',
    isAssisted: false,
  },
]

export interface ExplanationStyleMeta {
  value: ExplanationStyle
  label: string
  description: string
}

export const EXPLANATION_STYLE_OPTIONS: ExplanationStyleMeta[] = [
  {
    value: 'simple',
    label: 'Simple explanation',
    description: 'Plain, intuitive language with minimal jargon.',
  },
  {
    value: 'step_by_step',
    label: 'Step-by-step explanation',
    description: 'Ordered logical progression through each step.',
  },
  {
    value: 'exam_shortcut',
    label: 'Exam-oriented shortcut',
    description: 'Dimensional checks, symmetry & fast exam heuristics.',
  },
  {
    value: 'first_principles',
    label: 'First-principles explanation',
    description: 'Build up from fundamental laws and definitions.',
  },
  {
    value: 'option_elimination',
    label: 'Explain why other options are incorrect',
    description: 'Eliminate distractors using physical/logical constraints.',
  },
  {
    value: 'similar_question',
    label: 'Give me a similar practice question',
    description: 'Learn via an isomorphic warm-up problem.',
  },
]

export interface QuestionTypeMeta {
  value: QuestionType
  label: string
  placeholder: string
}

export const QUESTION_TYPE_OPTIONS: QuestionTypeMeta[] = [
  {
    value: 'mcq',
    label: 'MCQ (Single Choice)',
    placeholder:
      'e.g. A uniform solid cylinder of mass $M$ and radius $R$ rolls without slipping down an inclined plane of angle $\\theta$. Find the linear acceleration of its centre of mass.',
  },
  {
    value: 'numerical',
    label: 'Numerical Value',
    placeholder:
      'e.g. Calculate the work done (in Joules) when $2\\text{ mol}$ of an ideal gas expands isothermally at $300\\text{ K}$ from $V_1 = 2\\text{ L}$ to $V_2 = 10\\text{ L}$.',
  },
  {
    value: 'subjective',
    label: 'Subjective / Short Answer',
    placeholder:
      'e.g. Explain why transition elements exhibit variable oxidation states and form coloured coordination complexes.',
  },
  {
    value: 'derivation',
    label: 'Proof / Derivation',
    placeholder:
      'e.g. Derive the expression for moment of inertia of a uniform thin rod of mass $M$ and length $L$ about an axis perpendicular to its length passing through its centre.',
  },
  {
    value: 'case_study',
    label: 'Case Study / Passage',
    placeholder:
      'Paste the passage or case-study context followed by the specific sub-question you are solving...',
  },
]

export const TIME_BUDGET_PRESETS = [5, 10, 15, 20, 30] as const

export const THINKING_LANGUAGES = [
  'English',
  'Hinglish',
  'Hindi',
  'Manglish',
  'Tanglish',
  'Bengali',
  'Marathi',
  'Telugu',
  'Kannada',
  'Gujarati',
] as const

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  school: 'School (Grades 6–12)',
  competitive: 'Competitive Exams',
  college: 'College / University',
}

export const BOARD_OPTIONS_BY_LEVEL: Record<EducationLevel, string[]> = {
  school: ['CBSE', 'ICSE', 'State Board'],
  competitive: ['JEE', 'NEET', 'UPSC'],
  college: ['College'],
}

export const SESSION_STATUS_LABELS: Record<StudySessionStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  abandoned: 'Abandoned',
}

export const QUESTION_STATUS_LABELS: Record<QuestionStatus, string> = {
  in_progress: 'In Progress',
  completed: 'Completed',
  skipped: 'Skipped',
  needs_review: 'Needs Review',
}

export function createDefaultMcqOptions(): McqOptionItem[] {
  return [
    { id: 'opt-a', label: 'A', text: '' },
    { id: 'opt-b', label: 'B', text: '' },
    { id: 'opt-c', label: 'C', text: '' },
    { id: 'opt-d', label: 'D', text: '' },
  ]
}

export function parseMcqOptions(raw: Json | null | undefined): McqOptionItem[] {
  if (!raw || !Array.isArray(raw)) {
    return []
  }

  const parsed: McqOptionItem[] = []
  raw.forEach((entry, index) => {
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const record = entry as Record<string, Json | undefined>
      const fallbackLabel = String.fromCharCode(65 + index)
      const label =
        typeof record.label === 'string' && record.label.trim().length > 0
          ? record.label.trim()
          : fallbackLabel
      const id =
        typeof record.id === 'string' && record.id.trim().length > 0
          ? record.id.trim()
          : `opt-${label.toLowerCase()}-${index}`
      const text = typeof record.text === 'string' ? record.text : ''
      parsed.push({ id, label, text })
    } else if (typeof entry === 'string') {
      const label = String.fromCharCode(65 + index)
      parsed.push({ id: `opt-${label.toLowerCase()}`, label, text: entry })
    }
  })

  return parsed
}

export function serializeMcqOptions(options: McqOptionItem[]): Json {
  return options.map((opt) => ({
    id: opt.id,
    label: opt.label,
    text: opt.text,
  }))
}
