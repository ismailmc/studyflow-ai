import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import type {
  DocumentSubjectOption,
  StudyDocumentListItem,
} from './types'

export async function getUserDocumentsWithCounts(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<StudyDocumentListItem[]> {
  const { data: docs, error: docsError } = await supabase
    .from('study_documents')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (docsError || !docs || docs.length === 0) {
    return []
  }

  const docIds = docs.map((d) => d.id)
  const chunkCounts = new Map<string, number>()

  const { data: chunkRows } = await supabase
    .from('document_chunks')
    .select('document_id')
    .eq('user_id', userId)
    .in('document_id', docIds)

  if (chunkRows) {
    for (const row of chunkRows) {
      chunkCounts.set(
        row.document_id,
        (chunkCounts.get(row.document_id) ?? 0) + 1
      )
    }
  }

  const subjectIds = Array.from(
    new Set(docs.map((d) => d.subject_id).filter((id): id is string => Boolean(id)))
  )
  const topicIds = Array.from(
    new Set(docs.map((d) => d.topic_id).filter((id): id is string => Boolean(id)))
  )

  const subjectNames = new Map<string, string>()
  const topicNames = new Map<string, string>()

  if (subjectIds.length > 0) {
    const { data: subjects } = await supabase
      .from('subjects')
      .select('id, name')
      .in('id', subjectIds)
    if (subjects) {
      for (const s of subjects) {
        subjectNames.set(s.id, s.name)
      }
    }
  }

  if (topicIds.length > 0) {
    const { data: topics } = await supabase
      .from('topics')
      .select('id, name')
      .in('id', topicIds)
    if (topics) {
      for (const t of topics) {
        topicNames.set(t.id, t.name)
      }
    }
  }

  return docs.map((doc) => ({
    ...doc,
    chunk_count: chunkCounts.get(doc.id) ?? 0,
    subject_name: doc.subject_id ? subjectNames.get(doc.subject_id) ?? null : null,
    topic_name: doc.topic_id ? topicNames.get(doc.topic_id) ?? null : null,
  }))
}

export async function getDocumentSubjectOptions(
  supabase: SupabaseClient<Database>
): Promise<DocumentSubjectOption[]> {
  const { data: subjects, error: subjectsError } = await supabase
    .from('subjects')
    .select('id, name')
    .eq('is_official', true)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true })

  if (subjectsError || !subjects || subjects.length === 0) {
    return []
  }

  const subjectIds = subjects.map((s) => s.id)
  const { data: topics } = await supabase
    .from('topics')
    .select('id, name, subject_id')
    .in('subject_id', subjectIds)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true })

  const topicsBySubject = new Map<string, Array<{ id: string; name: string }>>()
  if (topics) {
    for (const topic of topics) {
      const list = topicsBySubject.get(topic.subject_id) ?? []
      list.push({ id: topic.id, name: topic.name })
      topicsBySubject.set(topic.subject_id, list)
    }
  }

  return subjects.map((s) => ({
    id: s.id,
    name: s.name,
    topics: topicsBySubject.get(s.id) ?? [],
  }))
}
