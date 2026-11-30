import type { Database, MistakeCategory } from '@/types/database'

export const OFFICIAL_MISTAKE_CATEGORIES: readonly MistakeCategory[] = [
  'Conceptual mistake',
  'Formula mistake',
  'Calculation mistake',
  'Misreading the question',
  'Incorrect assumption',
  'Logical reasoning error',
  'Careless mistake',
] as const

export type StudyNoteRow = Database['public']['Tables']['study_notes']['Row']
export type MistakeRecordRow = Database['public']['Tables']['mistake_records']['Row']
export type SubjectOption = Pick<
  Database['public']['Tables']['subjects']['Row'],
  'id' | 'name' | 'code' | 'board_or_exam'
>
export type TopicOption = Pick<
  Database['public']['Tables']['topics']['Row'],
  'id' | 'subject_id' | 'name' | 'code'
>

export interface EnrichedStudyNote extends StudyNoteRow {
  resolved_subject_name: string | null
  resolved_topic_name: string | null
  flashcard_count: number
}

export interface StudyNotesPageData {
  isConfigured: boolean
  isAuthenticated: boolean
  userId: string | null
  queryError: string | null
  notes: EnrichedStudyNote[]
  subjects: SubjectOption[]
  topics: TopicOption[]
}

export interface EnrichedMistakeRecord extends MistakeRecordRow {
  resolved_subject_name: string | null
  resolved_topic_name: string | null
}

export interface MistakeTrackerPageData {
  isConfigured: boolean
  isAuthenticated: boolean
  userId: string | null
  queryError: string | null
  records: EnrichedMistakeRecord[]
  subjects: SubjectOption[]
  topics: TopicOption[]
  categoryCounts: Record<MistakeCategory, number>
  unresolvedCount: number
  resolvedCount: number
}

export function createEmptyCategoryCounts(): Record<MistakeCategory, number> {
  return {
    'Conceptual mistake': 0,
    'Formula mistake': 0,
    'Calculation mistake': 0,
    'Misreading the question': 0,
    'Incorrect assumption': 0,
    'Logical reasoning error': 0,
    'Careless mistake': 0,
  }
}
