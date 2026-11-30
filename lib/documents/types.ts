import type {
  DocumentFileType,
  DocumentProcessingStatus,
  StudyDocument,
} from '@/types/database'

export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const

export type AllowedDocumentMimeType = (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number]

export interface ExtractedPage {
  pageNumber: number
  text: string
}

export interface DocumentChunkCandidate {
  chunkIndex: number
  pageNumber: number
  content: string
  tokenCount: number
  metadata: {
    charCount: number
    sourcePage: number
    [key: string]: string | number | boolean | null
  }
}

export interface StudyDocumentListItem {
  id: string
  user_id: string
  subject_id: string | null
  topic_id: string | null
  title: string
  file_name: string
  file_type: DocumentFileType
  mime_type: string
  file_size_bytes: number
  storage_path: string
  page_count: number | null
  processing_status: DocumentProcessingStatus
  processing_error: string | null
  summary: string | null
  created_at: string
  updated_at: string
  chunk_count: number
  subject_name?: string | null
  topic_name?: string | null
}

export interface DocumentSubjectOption {
  id: string
  name: string
  topics: Array<{
    id: string
    name: string
  }>
}

export type DocumentAssistantAction =
  | 'summarise'
  | 'explain'
  | 'formulas'
  | 'practice_questions'
  | 'flashcards'
  | 'revision_notes'
  | 'qa'

export interface DocumentCitation {
  chunkId: string
  documentId: string
  documentTitle: string
  pageNumber: number | null
  chunkIndex: number
  similarity?: number
  excerpt: string
}

export interface DocumentChatRequest {
  documentId?: string | null
  action: DocumentAssistantAction
  prompt?: string
  subjectId?: string | null
  topicId?: string | null
  saveToDb?: boolean
}

export interface DocumentChatResponse {
  answer: string
  citations: DocumentCitation[]
  action: DocumentAssistantAction
  savedNoteId?: string | null
  generatedFlashcardIds?: string[]
  usedFallbackSearch?: boolean
}

export function mapMimeToDocumentFileType(
  mimeType: string,
  fileName?: string
): DocumentFileType | null {
  const normalizedMime = mimeType.toLowerCase().trim()
  if (normalizedMime === 'application/pdf') return 'pdf'
  if (
    normalizedMime ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx'
  }
  if (
    normalizedMime ===
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx'
  }
  if (normalizedMime === 'text/plain') return 'txt'
  if (
    normalizedMime === 'image/png' ||
    normalizedMime === 'image/jpeg' ||
    normalizedMime === 'image/webp'
  ) {
    return 'image'
  }

  // Fallback by extension if browser sends generic octet-stream
  if (fileName) {
    const lower = fileName.toLowerCase()
    if (lower.endsWith('.pdf')) return 'pdf'
    if (lower.endsWith('.docx')) return 'docx'
    if (lower.endsWith('.pptx')) return 'pptx'
    if (lower.endsWith('.txt')) return 'txt'
    if (
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp')
    ) {
      return 'image'
    }
  }

  return null
}

export function normalizeMimeTypeForUpload(
  mimeType: string,
  fileName: string
): string {
  if (
    (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(
      mimeType.toLowerCase().trim()
    )
  ) {
    return mimeType.toLowerCase().trim()
  }

  const lower = fileName.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }
  if (lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  }
  if (lower.endsWith('.txt')) return 'text/plain'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'

  return mimeType
}

export type { StudyDocument }
