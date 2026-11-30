import crypto from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { chunkExtractedPages } from '@/lib/documents/chunker'
import {
  formatPgVectorLiteral,
  generateEmbeddingsBatch,
} from '@/lib/documents/embeddings'
import { extractPagesFromDocument } from '@/lib/documents/extractors'
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  mapMimeToDocumentFileType,
  normalizeMimeTypeForUpload,
} from '@/lib/documents/types'
import {
  buildRateLimitHeaders,
  checkGuidanceRateLimit,
  resolveRateLimitKey,
} from '@/lib/ai/rate-limit'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const maxDuration = 60

const STORAGE_BUCKET = 'study-documents'
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function sanitizeFileName(name: string): string {
  const base = name.trim() || 'document'
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)
}

function defaultTitleFromFileName(fileName: string): string {
  const stripped = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  return stripped || fileName || 'Untitled Document'
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase is not configured.' },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const rateKey = `doc-upload:${resolveRateLimitKey(request, user.id)}`
  const rateResult = checkGuidanceRateLimit(rateKey, {
    maxRequests: 15,
    windowMs: 60_000,
  })
  const rateHeaders = {
    'Cache-Control': 'no-store',
    ...buildRateLimitHeaders(rateResult),
  }

  if (!rateResult.allowed) {
    return NextResponse.json(
      {
        error: `Too many document uploads. Please wait ${rateResult.retryAfterSeconds}s before uploading another file.`,
        retryAfterSeconds: rateResult.retryAfterSeconds,
      },
      { status: 429, headers: rateHeaders }
    )
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json(
      { error: 'Invalid multipart/form-data payload.' },
      { status: 400 }
    )
  }

  const fileEntry = formData.get('file')
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: 'A document file is required.' },
      { status: 400 }
    )
  }

  if (fileEntry.size === 0) {
    return NextResponse.json(
      { error: 'Uploaded file is empty.' },
      { status: 400 }
    )
  }

  if (fileEntry.size > MAX_DOCUMENT_SIZE_BYTES) {
    return NextResponse.json(
      { error: 'File exceeds the 25 MB maximum upload size.' },
      { status: 400 }
    )
  }

  const normalizedMime = normalizeMimeTypeForUpload(
    fileEntry.type || '',
    fileEntry.name
  )

  if (
    !(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(normalizedMime)
  ) {
    return NextResponse.json(
      {
        error:
          'Unsupported file type. Allowed formats: PDF, DOCX, PPTX, TXT, PNG, JPEG, WEBP.',
      },
      { status: 400 }
    )
  }

  const fileType = mapMimeToDocumentFileType(normalizedMime, fileEntry.name)
  if (!fileType) {
    return NextResponse.json(
      { error: 'Could not determine document type.' },
      { status: 400 }
    )
  }

  const rawTitle = formData.get('title')
  const title =
    typeof rawTitle === 'string' && rawTitle.trim().length > 0
      ? rawTitle.trim().slice(0, 160)
      : defaultTitleFromFileName(fileEntry.name)

  const rawSubjectId = formData.get('subjectId')
  const subjectId =
    typeof rawSubjectId === 'string' && UUID_REGEX.test(rawSubjectId.trim())
      ? rawSubjectId.trim()
      : null

  const rawTopicId = formData.get('topicId')
  const topicId =
    typeof rawTopicId === 'string' && UUID_REGEX.test(rawTopicId.trim())
      ? rawTopicId.trim()
      : null

  const buffer = Buffer.from(await fileEntry.arrayBuffer())
  const sanitizedName = sanitizeFileName(fileEntry.name)
  const storagePath = `${user.id}/documents/${crypto.randomUUID()}-${sanitizedName}`

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: normalizedMime,
      upsert: false,
    })

  if (uploadError) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadError.message}` },
      { status: 500 }
    )
  }

  const { data: insertedDoc, error: insertError } = await supabase
    .from('study_documents')
    .insert({
      user_id: user.id,
      subject_id: subjectId,
      topic_id: topicId,
      title,
      file_name: fileEntry.name,
      file_type: fileType,
      mime_type: normalizedMime,
      file_size_bytes: fileEntry.size,
      storage_path: storagePath,
      processing_status: 'processing',
    })
    .select('*')
    .single()

  if (insertError || !insertedDoc) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath])
    return NextResponse.json(
      {
        error: `Failed to create document record: ${insertError?.message || 'Unknown error'}`,
      },
      { status: 500 }
    )
  }

  try {
    const extraction = await extractPagesFromDocument(
      buffer,
      fileType,
      normalizedMime
    )
    const chunks = chunkExtractedPages(extraction.pages)

    if (chunks.length === 0) {
      const errorMsg =
        extraction.warning ||
        'No extractable text content was found in this document.'

      const { data: failedDoc } = await supabase
        .from('study_documents')
        .update({
          page_count: extraction.pageCount,
          processing_status: 'failed',
          processing_error: errorMsg,
        })
        .eq('id', insertedDoc.id)
        .eq('user_id', user.id)
        .select('*')
        .single()

      return NextResponse.json(
        {
          document: failedDoc || insertedDoc,
          chunkCount: 0,
          embeddedCount: 0,
          warning: errorMsg,
        },
        { status: 201 }
      )
    }

    const embeddings = await generateEmbeddingsBatch(
      chunks.map((c) => c.content)
    )
    const embeddedCount = embeddings.filter((e) => e !== null).length

    const chunkRows = chunks.map((chunk, idx) => {
      const vec = embeddings[idx]
      return {
        document_id: insertedDoc.id,
        user_id: user.id,
        chunk_index: chunk.chunkIndex,
        page_number: chunk.pageNumber,
        content: chunk.content,
        token_count: chunk.tokenCount,
        embedding: vec ? formatPgVectorLiteral(vec) : null,
        metadata: chunk.metadata,
      }
    })

    const BATCH_SIZE = 50
    for (let i = 0; i < chunkRows.length; i += BATCH_SIZE) {
      const batch = chunkRows.slice(i, i + BATCH_SIZE)
      const { error: chunkInsertError } = await supabase
        .from('document_chunks')
        .insert(batch)

      if (chunkInsertError) {
        throw new Error(`Chunk insert failed: ${chunkInsertError.message}`)
      }
    }

    let processingNote: string | null = extraction.warning || null
    if (embeddedCount === 0 && chunks.length > 0) {
      processingNote =
        'Chunks indexed for keyword search, but 768-d embeddings were skipped (GEMINI_API_KEY unavailable or embedding quota reached).'
    }

    const { data: readyDoc, error: updateError } = await supabase
      .from('study_documents')
      .update({
        page_count: extraction.pageCount,
        processing_status: 'ready',
        processing_error: processingNote,
      })
      .eq('id', insertedDoc.id)
      .eq('user_id', user.id)
      .select('*')
      .single()

    if (updateError) {
      throw new Error(`Document status update failed: ${updateError.message}`)
    }

    return NextResponse.json(
      {
        document: readyDoc || insertedDoc,
        chunkCount: chunks.length,
        embeddedCount,
        warning: processingNote,
      },
      { status: 201 }
    )
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Document processing failed.'

    const { data: failedDoc } = await supabase
      .from('study_documents')
      .update({
        processing_status: 'failed',
        processing_error: message,
      })
      .eq('id', insertedDoc.id)
      .eq('user_id', user.id)
      .select('*')
      .single()

    return NextResponse.json(
      {
        document: failedDoc || insertedDoc,
        chunkCount: 0,
        embeddedCount: 0,
        error: message,
      },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase is not configured.' },
      { status: 503 }
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const rateKey = `doc-upload:${resolveRateLimitKey(request, user.id)}`
  const rateResult = checkGuidanceRateLimit(rateKey, {
    maxRequests: 15,
    windowMs: 60_000,
  })
  const rateHeaders = {
    'Cache-Control': 'no-store',
    ...buildRateLimitHeaders(rateResult),
  }

  if (!rateResult.allowed) {
    return NextResponse.json(
      {
        error: `Too many document uploads. Please wait ${rateResult.retryAfterSeconds}s before uploading another file.`,
        retryAfterSeconds: rateResult.retryAfterSeconds,
      },
      { status: 429, headers: rateHeaders }
    )
  }

  let docId = request.nextUrl.searchParams.get('id')?.trim() || ''
  if (!docId) {
    try {
      const body = (await request.json()) as { id?: string }
      docId = body?.id?.trim() || ''
    } catch {
      docId = ''
    }
  }

  if (!UUID_REGEX.test(docId)) {
    return NextResponse.json(
      { error: 'Valid document id is required.' },
      { status: 400 }
    )
  }

  const { data: existingDoc, error: fetchError } = await supabase
    .from('study_documents')
    .select('id, storage_path')
    .eq('id', docId)
    .eq('user_id', user.id)
    .single()

  if (fetchError || !existingDoc) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  if (existingDoc.storage_path) {
    const { error: storageError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove([existingDoc.storage_path])

    if (storageError) {
      console.warn(
        `[documents/upload] Storage removal warning for ${existingDoc.storage_path}:`,
        storageError.message
      )
    }
  }

  const { error: deleteError } = await supabase
    .from('study_documents')
    .delete()
    .eq('id', docId)
    .eq('user_id', user.id)

  if (deleteError) {
    return NextResponse.json(
      { error: `Failed to delete document: ${deleteError.message}` },
      { status: 500 }
    )
  }

  return NextResponse.json({ deleted: true, id: docId })
}
