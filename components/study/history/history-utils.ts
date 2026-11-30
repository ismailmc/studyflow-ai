import type {
  EducationLevel,
  ExplanationStyle,
  StudySessionStatus,
  ThinkingMode,
} from '@/types/database'

export const HISTORY_TIMELINE_BUCKETS = [
  'Today',
  'Yesterday',
  'Earlier this week',
  'Earlier',
] as const

export type HistoryTimelineBucket = (typeof HISTORY_TIMELINE_BUCKETS)[number]

export interface StudyHistorySessionItem {
  id: string
  title: string
  status: StudySessionStatus
  thinkingMode: ThinkingMode
  explanationStyle: ExplanationStyle
  thinkingLanguage: string
  isAssisted: boolean
  educationLevel: EducationLevel | null
  boardOrExam: string | null
  subjectId: string | null
  subjectName: string | null
  topicId: string | null
  topicName: string | null
  chapterNumber: number | null
  durationSeconds: number
  timeBudgetMinutes: number
  questionsAttempted: number
  questionsCompleted: number
  firstQuestionPreview: string | null
  searchableQuestionsText: string
  transcriptTurnsCount: number
  aiResponsesCount: number
  savedNotesCount: number
  flashcardsCount: number
  learningTakeaway: string | null
  startedAt: string
  endedAt: string | null
  lastActiveAt: string
  initialBucket: HistoryTimelineBucket
}

export interface StudyHistorySubjectOption {
  key: string
  label: string
}

export interface StudyHistoryData {
  isConfigured: boolean
  isAuthenticated: boolean
  queryError: string | null
  totalSessions: number
  totalStudySeconds: number
  bucketCounts: Record<HistoryTimelineBucket, number>
  subjectOptions: StudyHistorySubjectOption[]
  sessions: StudyHistorySessionItem[]
}

/**
 * Classifies an ISO timestamp into Section 10's 4 timeline buckets:
 * `Today`, `Yesterday`, `Earlier this week`, and `Earlier`.
 */
export function classifyTimelineBucket(
  isoTimestamp: string,
  referenceNow: Date = new Date()
): HistoryTimelineBucket {
  const target = new Date(isoTimestamp)
  if (Number.isNaN(target.getTime())) {
    return 'Earlier'
  }

  const startOfToday = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  )

  const startOfYesterday = new Date(startOfToday)
  startOfYesterday.setDate(startOfYesterday.getDate() - 1)

  const dayOfWeek = startOfToday.getDay()
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1
  const startOfCalendarWeek = new Date(startOfToday)
  startOfCalendarWeek.setDate(startOfCalendarWeek.getDate() - daysSinceMonday)

  const sixDaysAgo = new Date(startOfToday)
  sixDaysAgo.setDate(sixDaysAgo.getDate() - 6)
  const startOfWeekWindow =
    startOfCalendarWeek.getTime() < sixDaysAgo.getTime()
      ? startOfCalendarWeek
      : sixDaysAgo

  const targetMs = target.getTime()
  if (targetMs >= startOfToday.getTime()) {
    return 'Today'
  }
  if (targetMs >= startOfYesterday.getTime()) {
    return 'Yesterday'
  }
  if (targetMs >= startOfWeekWindow.getTime()) {
    return 'Earlier this week'
  }
  return 'Earlier'
}

export function createEmptyBucketCounts(): Record<
  HistoryTimelineBucket,
  number
> {
  return {
    Today: 0,
    Yesterday: 0,
    'Earlier this week': 0,
    Earlier: 0,
  }
}

export function formatMonospaceDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60

  const pad = (n: number) => String(n).padStart(2, '0')
  if (hours > 0) {
    return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
  }
  return `${pad(minutes)}m ${pad(seconds)}s`
}

export function formatTotalArchiveDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}
