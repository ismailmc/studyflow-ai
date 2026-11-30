import { NextResponse, type NextRequest } from 'next/server'
import { GoogleGenAI, Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import {
  formatPgVectorLiteral,
  generateEmbedding768,
} from '@/lib/documents/embeddings'
import type { DocumentCitation } from '@/lib/documents/types'
import type { Database, Json } from '@/types/database'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const MATCH_THRESHOLD = 0.38
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type CanonicalDocumentAction =
  | 'qa'
  | 'summarize'
  | 'explain_topic'
  | 'extract_formulas'
  | 'practice_questions'
  | 'generate_flashcards'
  | 'revision_notes'

const ACTION_ALIASES: Record<string, CanonicalDocumentAction> = {
  qa: 'qa',
  summarize: 'summarize',
  summarise: 'summarize',
  explain_topic: 'explain_topic',
  explain: 'explain_topic',
  extract_formulas: 'extract_formulas',
  formulas: 'extract_formulas',
  practice_questions: 'practice_questions',
  generate_flashcards: 'generate_flashcards',
  flashcards: 'generate_flashcards',
  revision_notes: 'revision_notes',
}

const BROAD_FALLBACK_ACTIONS: ReadonlySet<CanonicalDocumentAction> = new Set([
  'summarize',
  'extract_formulas',
  'revision_notes',
  'practice_questions',
  'generate_flashcards',
])

interface RetrievedChunk {
  id: string
  document_id: string
  document_title: string
  chunk_index: number
  page_number: number | null
  content: string
  similarity?: number
  metadata?: Json
}

interface RawGeminiCitation {
  chunkId?: string
  documentId?: string
  pageNumber?: number | null
  chunkIndex?: number
  excerpt?: string
}

interface RawGeminiFlashcard {
  front?: string
  back?: string
  hint?: string
  explanation?: string
}

interface RawGeminiRevisionNote {
  title?: string
  correctConcept?: string
  importantFormula?: string
  whatToRemember?: string
  revisionQuestion?: string
  tags?: string[]
}

interface RawGeminiDocumentChatJson {
  supportedByDocument?: boolean
  unsupportedWarning?: string
  answer?: string
  citations?: RawGeminiCitation[]
  flashcards?: RawGeminiFlashcard[]
  revisionNote?: RawGeminiRevisionNote
}

export interface DocumentChatApiSuccess {
  ok: true
  supported: boolean
  warning: string | null
  answer: string
  citations: DocumentCitation[]
  action: CanonicalDocumentAction
  generatedFlashcardsCount: number
  generatedFlashcardIds: string[]
  generatedNotesCount: number
  savedNoteId: string | null
  usedFallbackSearch: boolean
}

const documentChatBodySchema = z.object({
  action: z.string().trim().min(1, 'Document assistant action is required.'),
  documentId: z
    .string()
    .trim()
    .uuid('Invalid documentId format.')
    .nullable()
    .optional(),
  query: z.string().max(8000).optional(),
  prompt: z.string().max(8000).optional(),
  saveGeneratedItems: z.boolean().optional(),
  saveToDb: z.boolean().optional(),
  subjectId: z.string().trim().uuid().nullable().optional(),
  topicId: z.string().trim().uuid().nullable().optional(),
})

export interface DocumentChatApiError {
  ok: false
  error: {
    code:
      | 'UNAUTHORIZED'
      | 'BAD_REQUEST'
      | 'NOT_FOUND'
      | 'RATE_LIMITED'
      | 'AI_UNCONFIGURED'
      | 'UPSTREAM_ERROR'
      | 'INTERNAL_ERROR'
    message: string
    issues?: Array<{ path: string; message: string }>
    retryAfterSeconds?: number
  }
}

const DOCUMENT_CHAT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    supportedByDocument: {
      type: Type.BOOLEAN,
      description:
        'True ONLY if the retrieved source passages actually contain enough evidence to answer the request. False if the passages are off-topic or missing the requested facts.',
    },
    unsupportedWarning: {
      type: Type.STRING,
      description:
        'If supportedByDocument is false, explain clearly what information is missing from the uploaded document. Empty string if supported.',
    },
    answer: {
      type: Type.STRING,
      description:
        'Clear, well-structured Markdown answer using LaTeX ($...$ or $$...$$) for math/formulas, grounded strictly in the retrieved passages.',
    },
    citations: {
      type: Type.ARRAY,
      description:
        'List of source passages from the provided chunks that directly support the answer. NEVER invent chunkId, documentId, pageNumber, or chunkIndex.',
      items: {
        type: Type.OBJECT,
        properties: {
          chunkId: { type: Type.STRING },
          documentId: { type: Type.STRING },
          pageNumber: { type: Type.INTEGER, nullable: true },
          chunkIndex: { type: Type.INTEGER },
          excerpt: {
            type: Type.STRING,
            description: 'Short verbatim quote (15-40 words) from that chunk.',
          },
        },
        required: ['chunkId', 'documentId', 'chunkIndex', 'excerpt'],
      },
    },
    flashcards: {
      type: Type.ARRAY,
      description:
        'Only populated when action is generate_flashcards and supportedByDocument is true. Produce 4-8 concise, high-yield study flashcards.',
      items: {
        type: Type.OBJECT,
        properties: {
          front: { type: Type.STRING },
          back: { type: Type.STRING },
          hint: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ['front', 'back'],
      },
    },
    revisionNote: {
      type: Type.OBJECT,
      nullable: true,
      description:
        'Only populated when action is revision_notes and supportedByDocument is true.',
      properties: {
        title: { type: Type.STRING },
        correctConcept: { type: Type.STRING },
        importantFormula: { type: Type.STRING },
        whatToRemember: { type: Type.STRING },
        revisionQuestion: { type: Type.STRING },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['title', 'correctConcept', 'whatToRemember'],
    },
  },
  required: ['supportedByDocument', 'unsupportedWarning', 'answer', 'citations'],
}

function jsonError(
  status: number,
  code: DocumentChatApiError['error']['code'],
  message: string,
  headers?: Record<string, string>,
  retryAfterSeconds?: number,
  issues?: Array<{ path: string; message: string }>
): NextResponse<DocumentChatApiError> {
  return NextResponse.json<DocumentChatApiError>(
    {
      ok: false,
      error: {
        code,
        message,
        ...(issues && issues.length > 0 ? { issues } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      },
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ...(headers ?? {}),
      },
    }
  )
}

function defaultQueryForAction(action: CanonicalDocumentAction): string {
  switch (action) {
    case 'summarize':
      return 'Summarize the main concepts, key definitions, and structure of this document.'
    case 'explain_topic':
      return 'Explain the core topic covered in this document.'
    case 'extract_formulas':
      return 'Extract all mathematical formulas, equations, laws, and key definitions from this document.'
    case 'practice_questions':
      return 'Generate practice questions with step-by-step solutions based on this document.'
    case 'generate_flashcards':
      return 'Generate high-yield study flashcards from the key concepts and formulas in this document.'
    case 'revision_notes':
      return 'Create structured revision notes summarizing key concepts, formulas, and takeaways.'
    case 'qa':
      return ''
  }
}

function buildSystemInstruction(action: CanonicalDocumentAction): string {
  const baseRules = [
    'You are StudyFlow Document AI, a strictly grounded academic study assistant.',
    'CRITICAL GROUNDING RULES:',
    '1. Answer ONLY using facts, definitions, formulas, and examples explicitly present in the numbered [Chunk ...] source passages provided by the user.',
    '2. NEVER fabricate citations, page numbers, chunk IDs, or facts outside the retrieved passages.',
    '3. If the retrieved passages do not contain enough information to answer the user query, set supportedByDocument=false, write a clear unsupportedWarning explaining what is missing, and state clearly in answer that the uploaded document does not contain enough information to answer.',
    '4. For every claim you make from the passages, include a matching entry in citations using the EXACT chunkId, documentId, pageNumber, and chunkIndex from the passage header, plus a short verbatim excerpt.',
    '5. Format mathematical expressions using LaTeX ($...$ for inline, $$...$$ for display blocks).',
  ]

  const actionSpecific: Record<CanonicalDocumentAction, string> = {
    qa: 'Action: Grounded Q&A. Directly answer the student question using only the retrieved passages, citing exact pages/chunks.',
    summarize:
      'Action: Summarize Chapter/Document. Provide a clear, structured summary with bulleted key takeaways and section highlights from the passages.',
    explain_topic:
      'Action: Explain Topic. Teach the requested topic clearly step-by-step using only explanations and examples grounded in the passages.',
    extract_formulas:
      'Action: Extract Formulas & Key Principles. List every formula, equation, law, and symbol definition found in the passages in clean LaTeX, noting where each appears.',
    practice_questions:
      'Action: Practice Questions. Create 3 to 5 exam-style practice questions (with brief answers/hints) strictly based on the concepts in the passages.',
    generate_flashcards:
      'Action: Generate Flashcards. Populate the flashcards array with 4 to 8 high-yield front/back/hint/explanation cards grounded in the passages, and summarize what was generated in answer.',
    revision_notes:
      'Action: Revision Notes. Populate the revisionNote object (title, correctConcept, importantFormula, whatToRemember, revisionQuestion, tags) grounded in the passages, and present the formatted revision note in answer.',
  }

  return `${baseRules.join('\n')}\n\n${actionSpecific[action]}`
}

function buildUserPrompt(
  action: CanonicalDocumentAction,
  query: string,
  chunks: RetrievedChunk[]
): string {
  const passagesText = chunks
    .map((chunk, idx) => {
      const pageLabel =
        chunk.page_number !== null ? `Page ${chunk.page_number}` : 'Page N/A'
      const simLabel =
        typeof chunk.similarity === 'number'
          ? ` | Similarity: ${(chunk.similarity * 100).toFixed(1)}%`
          : ''
      return [
        `--- PASSAGE ${idx + 1} ---`,
        `[Chunk #${chunk.chunk_index}, ${pageLabel}, Document: "${chunk.document_title}", chunkId: ${chunk.id}, documentId: ${chunk.document_id}${simLabel}]`,
        chunk.content.trim(),
      ].join('\n')
    })
    .join('\n\n')

  return [
    `ACTION: ${action}`,
    `USER REQUEST: ${query}`,
    '',
    'RETRIEVED SOURCE PASSAGES:',
    passagesText,
  ].join('\n')
}

function sanitizeCitations(
  rawCitations: RawGeminiCitation[] | undefined,
  chunks: RetrievedChunk[]
): DocumentCitation[] {
  if (!Array.isArray(rawCitations) || chunks.length === 0) {
    return []
  }

  const byChunkId = new Map<string, RetrievedChunk>()
  const byDocAndIndex = new Map<string, RetrievedChunk>()
  for (const chunk of chunks) {
    byChunkId.set(chunk.id, chunk)
    byDocAndIndex.set(`${chunk.document_id}:${chunk.chunk_index}`, chunk)
  }

  const seenIds = new Set<string>()
  const validated: DocumentCitation[] = []

  for (const raw of rawCitations) {
    const matched =
      (raw.chunkId ? byChunkId.get(raw.chunkId.trim()) : undefined) ??
      (raw.documentId && typeof raw.chunkIndex === 'number'
        ? byDocAndIndex.get(`${raw.documentId.trim()}:${raw.chunkIndex}`)
        : undefined)

    if (!matched || seenIds.has(matched.id)) {
      continue
    }

    seenIds.add(matched.id)
    const rawExcerpt = typeof raw.excerpt === 'string' ? raw.excerpt.trim() : ''
    const fallbackExcerpt = matched.content.replace(/\s+/g, ' ').trim().slice(0, 220)
    const excerpt =
      rawExcerpt.length >= 12
        ? rawExcerpt.slice(0, 260)
        : fallbackExcerpt

    validated.push({
      chunkId: matched.id,
      documentId: matched.document_id,
      documentTitle: matched.document_title,
      pageNumber: matched.page_number,
      chunkIndex: matched.chunk_index,
      ...(typeof matched.similarity === 'number'
        ? { similarity: matched.similarity }
        : {}),
      excerpt,
    })
  }

  return validated
}

export async function POST(
  request: NextRequest
): Promise<NextResponse<DocumentChatApiSuccess | DocumentChatApiError>> {
  let rateHeaders: Record<string, string> = {}

  try {
    if (!isSupabaseConfigured()) {
      return jsonError(
        503,
        'AI_UNCONFIGURED',
        'Supabase is not configured for document retrieval.'
      )
    }

    // 1. Authenticate user
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return jsonError(
        401,
        'UNAUTHORIZED',
        'You must be signed in to use the StudyFlow Document Assistant.'
      )
    }

    // 2. Enforce sliding-window rate limit
    const rateKey = resolveRateLimitKey(request, user.id)
    const rateResult = checkGuidanceRateLimit(rateKey)
    rateHeaders = buildRateLimitHeaders(rateResult)

    if (!rateResult.allowed) {
      return jsonError(
        429,
        'RATE_LIMITED',
        `Too many document AI requests. Please wait ${rateResult.retryAfterSeconds}s before trying again.`,
        rateHeaders,
        rateResult.retryAfterSeconds
      )
    }

    // 3. Parse and validate request body
    let rawJson: unknown
    try {
      rawJson = await request.json()
    } catch {
      return jsonError(400, 'BAD_REQUEST', 'Malformed JSON body.', rateHeaders)
    }

    const parsedBody = documentChatBodySchema.safeParse(rawJson)
    if (!parsedBody.success) {
      return jsonError(
        400,
        'BAD_REQUEST',
        parsedBody.error.issues[0]?.message || 'Invalid JSON payload.',
        rateHeaders,
        undefined,
        parsedBody.error.issues.map((issue) => ({
          path: issue.path.join('.') || 'body',
          message: issue.message,
        }))
      )
    }

    const body = parsedBody.data
    const rawAction = body.action
    const action = ACTION_ALIASES[rawAction]
    if (!action) {
      return jsonError(
        400,
        'BAD_REQUEST',
        'Unsupported document assistant action.',
        rateHeaders
      )
    }

    const documentId = body.documentId ?? null

    const rawQuery = (body.query ?? body.prompt ?? '').trim()

    if ((action === 'qa' || action === 'explain_topic') && !rawQuery) {
      return jsonError(
        400,
        'BAD_REQUEST',
        'Please enter a question or topic to look up in your document.',
        rateHeaders
      )
    }

    const effectiveQuery = rawQuery || defaultQueryForAction(action)
    const saveGeneratedItems =
      typeof body.saveGeneratedItems === 'boolean'
        ? body.saveGeneratedItems
        : typeof body.saveToDb === 'boolean'
          ? body.saveToDb
          : true

    const requestedSubjectId = body.subjectId ?? null
    const requestedTopicId = body.topicId ?? null

    // 4. Verify document ownership if documentId is provided
    let docTitle = 'Uploaded Document'
    let docSubjectId: string | null = null
    let docTopicId: string | null = null

    if (documentId) {
      const { data: docRow, error: docError } = await supabase
        .from('study_documents')
        .select('id, user_id, title, subject_id, topic_id, processing_status')
        .eq('id', documentId)
        .maybeSingle()

      if (docError || !docRow || docRow.user_id !== user.id) {
        return jsonError(
          404,
          'NOT_FOUND',
          'Document not found or you do not have permission to access it.',
          rateHeaders
        )
      }

      docTitle = docRow.title
      docSubjectId = docRow.subject_id
      docTopicId = docRow.topic_id
    }

    // 5. Check Gemini API key
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
      return jsonError(
        503,
        'AI_UNCONFIGURED',
        'GEMINI_API_KEY is not configured on the server.',
        rateHeaders
      )
    }

    // 6. Grounded retrieval via match_document_chunks RPC
    const matchCount = action === 'summarize' ? 10 : 6
    let retrievedChunks: RetrievedChunk[] = []
    let usedFallbackSearch = false

    const queryEmbedding = await generateEmbedding768(effectiveQuery)

    if (queryEmbedding) {
      const vectorLiteral = formatPgVectorLiteral(queryEmbedding)
      const { data: rpcRows, error: rpcError } = await supabase.rpc(
        'match_document_chunks',
        {
          query_embedding: vectorLiteral,
          match_threshold: MATCH_THRESHOLD,
          match_count: matchCount,
          filter_document_id: documentId,
        }
      )

      if (rpcError) {
        console.warn('[documents/chat] match_document_chunks RPC error:', rpcError.message)
      } else if (Array.isArray(rpcRows) && rpcRows.length > 0) {
        const docIds = Array.from(new Set(rpcRows.map((r) => r.document_id)))
        const titleMap = new Map<string, string>()
        if (documentId) {
          titleMap.set(documentId, docTitle)
        } else if (docIds.length > 0) {
          const { data: docs } = await supabase
            .from('study_documents')
            .select('id, title')
            .in('id', docIds)
          for (const d of docs ?? []) {
            titleMap.set(d.id, d.title)
          }
        }

        retrievedChunks = rpcRows.map((row) => ({
          id: row.id,
          document_id: row.document_id,
          document_title: titleMap.get(row.document_id) ?? docTitle,
          chunk_index: row.chunk_index,
          page_number: row.page_number,
          content: row.content,
          similarity: row.similarity,
          metadata: row.metadata,
        }))
      }
    }

    // Fallback ONLY for broad chapter/document actions when a specific documentId is selected
    // and vector search returned fewer than 3 chunks (or embeddings were null).
    // Strictly keep qa and explain_topic bound to similarity matches!
    if (
      documentId &&
      BROAD_FALLBACK_ACTIONS.has(action) &&
      retrievedChunks.length < 3
    ) {
      const { data: orderedChunks, error: fallbackError } = await supabase
        .from('document_chunks')
        .select('id, document_id, chunk_index, page_number, content, metadata')
        .eq('document_id', documentId)
        .order('chunk_index', { ascending: true })
        .limit(10)

      if (!fallbackError && Array.isArray(orderedChunks) && orderedChunks.length > 0) {
        usedFallbackSearch = true
        const existingIds = new Set(retrievedChunks.map((c) => c.id))
        for (const row of orderedChunks) {
          if (!existingIds.has(row.id)) {
            retrievedChunks.push({
              id: row.id,
              document_id: row.document_id,
              document_title: docTitle,
              chunk_index: row.chunk_index,
              page_number: row.page_number,
              content: row.content,
              metadata: row.metadata,
            })
          }
        }
      }
    }

    // 7. Zero-chunk guard: NEVER call Gemini to hallucinate
    if (retrievedChunks.length === 0) {
      return NextResponse.json<DocumentChatApiSuccess>(
        {
          ok: true,
          supported: false,
          warning:
            'Not supported by the uploaded document: no matching passages were found in your indexed pages.',
          answer:
            'I could not find evidence in the uploaded document to answer this question. Try rephrasing with terms from your notes, or select a document that covers this topic.',
          citations: [],
          action,
          generatedFlashcardsCount: 0,
          generatedFlashcardIds: [],
          generatedNotesCount: 0,
          savedNoteId: null,
          usedFallbackSearch: false,
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store', ...rateHeaders },
        }
      )
    }

    // 8. Grounded generation via @google/genai
    const ai = new GoogleGenAI({ apiKey })
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL

    let rawText: string | undefined
    try {
      const response = await ai.models.generateContent({
        model,
        contents: buildUserPrompt(action, effectiveQuery, retrievedChunks),
        config: {
          systemInstruction: buildSystemInstruction(action),
          temperature: action === 'practice_questions' ? 0.35 : 0.2,
          responseMimeType: 'application/json',
          responseSchema: DOCUMENT_CHAT_RESPONSE_SCHEMA,
        },
      })
      rawText = response.text
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Upstream Gemini request failed.'
      return jsonError(502, 'UPSTREAM_ERROR', msg, rateHeaders)
    }

    if (!rawText || !rawText.trim()) {
      return jsonError(
        502,
        'UPSTREAM_ERROR',
        'The document AI returned an empty response. Please try again.',
        rateHeaders
      )
    }

    let parsed: RawGeminiDocumentChatJson
    try {
      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
      parsed = JSON.parse(cleaned) as RawGeminiDocumentChatJson
    } catch {
      return jsonError(
        502,
        'UPSTREAM_ERROR',
        'The document AI returned an unreadable response format. Please try again.',
        rateHeaders
      )
    }

    const supported =
      typeof parsed.supportedByDocument === 'boolean'
        ? parsed.supportedByDocument
        : true

    const warning = !supported
      ? parsed.unsupportedWarning?.trim() ||
        'Not supported by the uploaded document: the retrieved passages do not contain enough evidence to answer this request.'
      : parsed.unsupportedWarning?.trim() || null

    const validatedCitations = supported
      ? sanitizeCitations(parsed.citations, retrievedChunks)
      : []

    const answer =
      typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim()
        : warning ||
          'I could not find enough supporting information in the retrieved passages.'

    // 9. Persist generated flashcards or revision notes when requested & supported
    const resolvedSubjectId = requestedSubjectId ?? docSubjectId
    const resolvedTopicId = requestedTopicId ?? docTopicId

    let generatedFlashcardIds: string[] = []
    let savedNoteId: string | null = null

    if (
      supported &&
      saveGeneratedItems &&
      action === 'generate_flashcards' &&
      Array.isArray(parsed.flashcards) &&
      parsed.flashcards.length > 0
    ) {
      const rowsToInsert: Database['public']['Tables']['flashcards']['Insert'][] =
        parsed.flashcards
          .filter(
            (fc) =>
              typeof fc.front === 'string' &&
              fc.front.trim().length > 0 &&
              typeof fc.back === 'string' &&
              fc.back.trim().length > 0
          )
          .slice(0, 10)
          .map((fc) => ({
            user_id: user.id,
            subject_id: resolvedSubjectId,
            topic_id: resolvedTopicId,
            source_document_id: documentId,
            front: fc.front!.trim(),
            back: fc.back!.trim(),
            hint: fc.hint?.trim() || null,
            explanation: fc.explanation?.trim() || null,
            status: 'new',
            ease_factor: 2.5,
            interval_days: 0,
            repetitions: 0,
            lapses: 0,
          }))

      if (rowsToInsert.length > 0) {
        const { data: insertedCards, error: insertError } = await supabase
          .from('flashcards')
          .insert(rowsToInsert)
          .select('id')

        if (!insertError && Array.isArray(insertedCards)) {
          generatedFlashcardIds = insertedCards.map((c) => c.id)
        }
      }
    }

    if (
      supported &&
      saveGeneratedItems &&
      action === 'revision_notes' &&
      parsed.revisionNote &&
      typeof parsed.revisionNote.title === 'string' &&
      parsed.revisionNote.title.trim().length > 0
    ) {
      let subjectName: string | null = null
      let topicName: string | null = null

      if (resolvedSubjectId) {
        const { data: subj } = await supabase
          .from('subjects')
          .select('name')
          .eq('id', resolvedSubjectId)
          .maybeSingle()
        subjectName = subj?.name ?? null
      }
      if (resolvedTopicId) {
        const { data: top } = await supabase
          .from('topics')
          .select('name')
          .eq('id', resolvedTopicId)
          .maybeSingle()
        topicName = top?.name ?? null
      }

      const notePayload: Database['public']['Tables']['study_notes']['Insert'] = {
        user_id: user.id,
        subject_id: resolvedSubjectId,
        topic_id: resolvedTopicId,
        title: parsed.revisionNote.title.trim(),
        subject_name: subjectName,
        topic_name: topicName,
        correct_concept: parsed.revisionNote.correctConcept?.trim() || answer,
        important_formula: parsed.revisionNote.importantFormula?.trim() || null,
        what_to_remember: parsed.revisionNote.whatToRemember?.trim() || null,
        revision_question: parsed.revisionNote.revisionQuestion?.trim() || null,
        tags: Array.isArray(parsed.revisionNote.tags)
          ? parsed.revisionNote.tags
              .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
              .slice(0, 6)
          : ['document-ai', docTitle],
        is_auto_drafted: true,
      }

      const { data: insertedNote, error: noteError } = await supabase
        .from('study_notes')
        .insert(notePayload)
        .select('id')
        .single()

      if (!noteError && insertedNote) {
        savedNoteId = insertedNote.id
      }
    }

    return NextResponse.json<DocumentChatApiSuccess>(
      {
        ok: true,
        supported,
        warning,
        answer,
        citations: validatedCitations,
        action,
        generatedFlashcardsCount: generatedFlashcardIds.length,
        generatedFlashcardIds,
        generatedNotesCount: savedNoteId ? 1 : 0,
        savedNoteId,
        usedFallbackSearch,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store', ...rateHeaders },
      }
    )
  } catch (err) {
    console.error('[documents/chat] Unexpected error:', err)
    return jsonError(
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred while querying your document.',
      rateHeaders
    )
  }
}
