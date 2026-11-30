'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileImage,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  mapMimeToDocumentFileType,
  normalizeMimeTypeForUpload,
  type DocumentSubjectOption,
  type StudyDocumentListItem,
} from '@/lib/documents/types'
import { cn } from '@/lib/utils'
import { DocumentAssistant } from './document-assistant'

interface DocumentsWorkspaceProps {
  initialDocuments: StudyDocumentListItem[]
  subjects: DocumentSubjectOption[]
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / (1024 * 1024)).toFixed(2)} MB`
}

function getFileTypeIcon(fileType: StudyDocumentListItem['file_type']) {
  switch (fileType) {
    case 'pptx':
      return Presentation
    case 'image':
      return FileImage
    case 'docx':
      return FileSpreadsheet
    default:
      return FileText
  }
}

function getStatusBadge(status: StudyDocumentListItem['processing_status']) {
  switch (status) {
    case 'ready':
      return {
        label: 'Ready',
        className: 'border-[#4A6B50]/30 bg-[#F1F5F0] text-[#4A6B50]',
      }
    case 'processing':
      return {
        label: 'Processing',
        className: 'border-[#B56532]/30 bg-[#FAF1EA] text-[#B56532]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className: 'border-red-300 bg-red-50 text-red-700',
      }
    default:
      return {
        label: 'Pending',
        className: 'border-[#E6DDD0] bg-[#F3ECE1] text-[#6B5344]',
      }
  }
}

export function DocumentsWorkspace({
  initialDocuments,
  subjects,
}: DocumentsWorkspaceProps) {
  const [documents, setDocuments] =
    useState<StudyDocumentListItem[]>(initialDocuments)
  const [selectedDocId, setSelectedDocId] = useState<string | null>(() => {
    const firstReady = initialDocuments.find(
      (d) => d.processing_status === 'ready'
    )
    return firstReady?.id ?? initialDocuments[0]?.id ?? null
  })

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [topicId, setTopicId] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning'
    message: string
  } | null>(null)

  const availableTopics = useMemo(() => {
    if (!subjectId) return []
    return subjects.find((s) => s.id === subjectId)?.topics ?? []
  }, [subjectId, subjects])

  const totalChunks = useMemo(
    () => documents.reduce((sum, doc) => sum + (doc.chunk_count ?? 0), 0),
    [documents]
  )

  function validateAndStageFile(file: File | null) {
    setFeedback(null)
    if (!file) {
      setSelectedFile(null)
      return
    }

    if (file.size === 0) {
      setFeedback({ type: 'error', message: 'The selected file is empty.' })
      return
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      setFeedback({
        type: 'error',
        message: 'File exceeds the 25 MB maximum upload limit.',
      })
      return
    }

    const normalizedMime = normalizeMimeTypeForUpload(
      file.type || '',
      file.name
    )
    const isAllowed = (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(
      normalizedMime
    )
    const mappedType = mapMimeToDocumentFileType(normalizedMime, file.name)

    if (!isAllowed || !mappedType) {
      setFeedback({
        type: 'error',
        message:
          'Unsupported format. Please upload PDF, DOCX, PPTX, TXT, PNG, JPEG, or WEBP.',
      })
      return
    }

    setSelectedFile(file)
    if (!title.trim()) {
      const stripped = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim()
      setTitle(stripped || file.name)
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedFile || isUploading) return

    setIsUploading(true)
    setFeedback(null)

    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      if (title.trim()) formData.append('title', title.trim())
      if (subjectId) formData.append('subjectId', subjectId)
      if (topicId) formData.append('topicId', topicId)

      const response = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      })

      const data = (await response.json()) as {
        document?: StudyDocumentListItem
        chunkCount?: number
        embeddedCount?: number
        warning?: string | null
        error?: string
      }

      if (!response.ok && !data.document) {
        setFeedback({
          type: 'error',
          message: data.error || 'Document upload failed.',
        })
        return
      }

      if (data.document) {
        const subjectName =
          subjects.find((s) => s.id === data.document?.subject_id)?.name ?? null
        const topicName =
          availableTopics.find((t) => t.id === data.document?.topic_id)?.name ??
          null

        const newItem: StudyDocumentListItem = {
          ...data.document,
          chunk_count: data.chunkCount ?? 0,
          subject_name: subjectName,
          topic_name: topicName,
        }

        setDocuments((prev) => [newItem, ...prev])
        setSelectedDocId(newItem.id)

        if (newItem.processing_status === 'failed') {
          setFeedback({
            type: 'error',
            message:
              data.error ||
              data.warning ||
              newItem.processing_error ||
              'Document uploaded, but text extraction failed.',
          })
        } else if (data.warning) {
          setFeedback({
            type: 'warning',
            message: `Indexed ${data.chunkCount ?? 0} chunks. ${data.warning}`,
          })
        } else {
          setFeedback({
            type: 'success',
            message: `Uploaded "${newItem.title}" (${data.chunkCount ?? 0} chunks, ${data.embeddedCount ?? 0} 768-d embeddings).`,
          })
        }
      }

      setSelectedFile(null)
      setTitle('')
      setTopicId('')
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Network error during upload.',
      })
    } finally {
      setIsUploading(false)
    }
  }

  async function handleDelete(doc: StudyDocumentListItem) {
    if (deletingId) return
    setDeletingId(doc.id)
    setFeedback(null)

    try {
      const response = await fetch(
        `/api/documents/upload?id=${encodeURIComponent(doc.id)}`,
        {
          method: 'DELETE',
        }
      )

      const data = (await response.json()) as {
        deleted?: boolean
        error?: string
      }

      if (!response.ok || !data.deleted) {
        setFeedback({
          type: 'error',
          message: data.error || 'Could not delete document.',
        })
        return
      }

      setDocuments((prev) => {
        const remaining = prev.filter((item) => item.id !== doc.id)
        if (selectedDocId === doc.id) {
          const nextReady = remaining.find(
            (item) => item.processing_status === 'ready'
          )
          setSelectedDocId(nextReady?.id ?? remaining[0]?.id ?? null)
        }
        return remaining
      })

      setFeedback({
        type: 'success',
        message: `Deleted "${doc.title}" and its indexed chunks.`,
      })
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Network error deleting file.',
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* Left Column: Uploader & Document Library */}
      <div className="space-y-6">
        {/* Upload Card */}
        <form
          onSubmit={handleUpload}
          className="rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#2A1C13]">
                Upload Study Material
              </h2>
              <p className="text-xs text-[#6B5344]">
                PDF, DOCX, PPTX, TXT, or Images (PNG/JPEG/WEBP) up to 25 MB
              </p>
            </div>
            <Badge
              variant="outline"
              className="border-[#E6DDD0] bg-[#FAF6F0] font-mono text-[11px] text-[#6B5344]"
            >
              768-d pgvector
            </Badge>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              const dropped = e.dataTransfer.files?.[0] ?? null
              validateAndStageFile(dropped)
            }}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
              isDragging
                ? 'border-[#B56532] bg-[#FAF1EA]'
                : 'border-[#E6DDD0] bg-[#FAF6F0]/70 hover:border-[#B56532]/60 hover:bg-[#FAF6F0]'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.pptx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,image/png,image/jpeg,image/webp"
              onChange={(e) =>
                validateAndStageFile(e.target.files?.[0] ?? null)
              }
            />
            <UploadCloud className="mb-2 h-7 w-7 text-[#B56532]" />
            {selectedFile ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#2A1C13]">
                  {selectedFile.name}
                </p>
                <p className="font-mono text-xs text-[#6B5344]">
                  {formatBytes(selectedFile.size)} · Ready to upload & index
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium text-[#2A1C13]">
                  Drop a study file here, or{' '}
                  <span className="text-[#B56532] underline underline-offset-2">
                    browse
                  </span>
                </p>
                <p className="text-xs text-[#6B5344]">
                  Extracted per-page for grounded citations
                </p>
              </div>
            )}
          </div>

          {selectedFile && (
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#6B5344]">
                  Document Title
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Electrostatics NCERT Chapter 1"
                    className="w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 py-2 text-sm text-[#2A1C13] placeholder:text-[#6B5344]/60 focus:border-[#B56532] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null)
                      setTitle('')
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    className="rounded-lg border border-[#E6DDD0] p-2 text-[#6B5344] hover:bg-[#F3ECE1]"
                    title="Clear selected file"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {subjects.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#6B5344]">
                      Subject (Optional)
                    </label>
                    <select
                      value={subjectId}
                      onChange={(e) => {
                        setSubjectId(e.target.value)
                        setTopicId('')
                      }}
                      className="w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 py-2 text-sm text-[#2A1C13] focus:border-[#B56532] focus:outline-none"
                    >
                      <option value="">All / Unassigned</option>
                      {subjects.map((subject) => (
                        <option key={subject.id} value={subject.id}>
                          {subject.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#6B5344]">
                      Topic (Optional)
                    </label>
                    <select
                      value={topicId}
                      onChange={(e) => setTopicId(e.target.value)}
                      disabled={availableTopics.length === 0}
                      className="w-full rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3 py-2 text-sm text-[#2A1C13] focus:border-[#B56532] focus:outline-none disabled:opacity-50"
                    >
                      <option value="">Any topic</option>
                      {availableTopics.map((topic) => (
                        <option key={topic.id} value={topic.id}>
                          {topic.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={isUploading}
                className="w-full bg-[#B56532] text-[#FFFDF9] hover:bg-[#9C5427]"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Extracting, chunking & generating 768-d embeddings...
                  </>
                ) : (
                  <>
                    <UploadCloud className="mr-2 h-4 w-4" />
                    Upload & Index Document
                  </>
                )}
              </Button>
            </div>
          )}

          {feedback && (
            <div
              className={cn(
                'mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
                feedback.type === 'success' &&
                  'border-[#4A6B50]/30 bg-[#F1F5F0] text-[#4A6B50]',
                feedback.type === 'warning' &&
                  'border-[#B56532]/30 bg-[#FAF1EA] text-[#B56532]',
                feedback.type === 'error' &&
                  'border-red-300 bg-red-50 text-red-700'
              )}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </form>

        {/* Document Library */}
        <div className="rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#2A1C13]">
                Your Document Library
              </h2>
              <p className="font-mono text-xs text-[#6B5344]">
                {documents.length}{' '}
                {documents.length === 1 ? 'document' : 'documents'} ·{' '}
                {totalChunks} indexed {totalChunks === 1 ? 'chunk' : 'chunks'}
              </p>
            </div>
            {selectedDocId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedDocId(null)}
                className="border-[#E6DDD0] text-xs text-[#6B5344] hover:bg-[#F3ECE1]"
              >
                Search All Docs
              </Button>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/60 px-4 py-8 text-center">
              <FileText className="mx-auto mb-2 h-8 w-8 text-[#6B5344]/60" />
              <p className="text-sm font-medium text-[#2A1C13]">
                No study documents uploaded yet
              </p>
              <p className="mt-1 text-xs text-[#6B5344]">
                Upload a PDF, DOCX, PPTX, TXT, or image above to start querying
                with page citations.
              </p>
              <p className="mt-3 font-mono text-[11px] text-[#6B5344]">
                0 documents · 0 indexed chunks
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {documents.map((doc) => {
                const Icon = getFileTypeIcon(doc.file_type)
                const status = getStatusBadge(doc.processing_status)
                const isSelected = selectedDocId === doc.id

                return (
                  <div
                    key={doc.id}
                    className={cn(
                      'rounded-xl border p-3.5 transition-colors',
                      isSelected
                        ? 'border-[#B56532] bg-[#FAF1EA]/60'
                        : 'border-[#E6DDD0] bg-[#FAF6F0]/40 hover:bg-[#FAF6F0]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] text-[#B56532]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-semibold text-[#2A1C13]">
                              {doc.title}
                            </h3>
                            <Badge
                              variant="outline"
                              className="border-[#E6DDD0] bg-[#FFFDF9] font-mono text-[10px] uppercase text-[#6B5344]"
                            >
                              {doc.file_type}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={cn('text-[10px]', status.className)}
                            >
                              {doc.processing_status === 'processing' && (
                                <Clock className="mr-1 h-2.5 w-2.5" />
                              )}
                              {status.label}
                            </Badge>
                          </div>

                          <p className="truncate font-mono text-[11px] text-[#6B5344]">
                            {doc.file_name} · {formatBytes(doc.file_size_bytes)}
                            {doc.page_count
                              ? ` · ${doc.page_count} ${doc.page_count === 1 ? 'page' : 'pages'}`
                              : ''}
                            {` · ${doc.chunk_count} ${doc.chunk_count === 1 ? 'chunk' : 'chunks'}`}
                          </p>

                          {(doc.subject_name || doc.topic_name) && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {doc.subject_name && (
                                <span className="rounded bg-[#F3ECE1] px-2 py-0.5 text-[11px] font-medium text-[#3D281A]">
                                  {doc.subject_name}
                                </span>
                              )}
                              {doc.topic_name && (
                                <span className="rounded bg-[#F3ECE1]/70 px-2 py-0.5 text-[11px] text-[#6B5344]">
                                  {doc.topic_name}
                                </span>
                              )}
                            </div>
                          )}

                          {doc.processing_error && (
                            <p className="text-[11px] text-[#B56532]">
                              {doc.processing_error}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={isSelected ? 'default' : 'outline'}
                          disabled={doc.processing_status !== 'ready'}
                          onClick={() => setSelectedDocId(doc.id)}
                          className={cn(
                            'h-8 text-xs',
                            isSelected
                              ? 'bg-[#B56532] text-[#FFFDF9] hover:bg-[#9C5427]'
                              : 'border-[#E6DDD0] text-[#2A1C13] hover:bg-[#F3ECE1]'
                          )}
                        >
                          <Sparkles className="mr-1 h-3 w-3" />
                          {isSelected ? 'Selected' : 'Select'}
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={deletingId === doc.id}
                          onClick={() => handleDelete(doc)}
                          className="h-8 w-8 p-0 text-[#6B5344] hover:bg-red-50 hover:text-red-700"
                          title="Delete document"
                        >
                          {deletingId === doc.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Grounded Document Assistant */}
      <div className="min-w-0">
        <DocumentAssistant
          documents={documents}
          selectedDocumentId={selectedDocId}
          subjects={subjects}
          onSelectDocument={setSelectedDocId}
        />
      </div>
    </div>
  )
}
