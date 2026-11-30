import { BookMarked, FileSpreadsheet, Quote } from 'lucide-react'
import { DocumentsWorkspace } from '@/components/learning/documents/documents-workspace'
import { FeaturePillarCard, ShellPageHeader } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import {
  getDocumentSubjectOptions,
  getUserDocumentsWithCounts,
} from '@/lib/documents/queries'
import type {
  DocumentSubjectOption,
  StudyDocumentListItem,
} from '@/lib/documents/types'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const SUPPORTED_FORMATS = ['PDF', 'DOCX', 'PPTX', 'Images', 'TXT'] as const

export default async function StudyDocumentsPage() {
  let documents: StudyDocumentListItem[] = []
  let subjects: DocumentSubjectOption[] = []

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        ;[documents, subjects] = await Promise.all([
          getUserDocumentsWithCounts(supabase, user.id),
          getDocumentSubjectOptions(supabase),
        ])
      }
    } catch {
      documents = []
      subjects = []
    }
  }

  const totalChunks = documents.reduce(
    (sum, doc) => sum + (doc.chunk_count ?? 0),
    0
  )

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="My Learning"
        title="Study Documents & Grounded Assistant"
        description="Upload NCERT chapters, lecture slides, reference PDFs, or handwritten question sheets for semantic search and page-cited study actions."
        badge={`${documents.length} uploaded · ${totalChunks} chunks`}
        actionLabel="Start Study Session"
        actionHref="/study/new"
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#6B5344]">
          Supported file types:
        </span>
        {SUPPORTED_FORMATS.map((fmt) => (
          <Badge key={fmt} variant="secondary" className="font-mono text-xs">
            {fmt}
          </Badge>
        ))}
      </div>

      <DocumentsWorkspace initialDocuments={documents} subjects={subjects} />

      <div className="grid gap-4 md:grid-cols-3">
        <FeaturePillarCard
          icon={BookMarked}
          title="Chapter Summaries & Notes"
          summary="Condense dense textbook chapters into structured revision notes and practice questions."
          meta="Grounded RAG"
        />
        <FeaturePillarCard
          icon={FileSpreadsheet}
          title="Formula & Theorem Extraction"
          summary="Pull key equations, conditions of validity, and dimensional checks directly from your PDFs."
          meta="pgvector 768d"
        />
        <FeaturePillarCard
          icon={Quote}
          title="Explicit Page Citations"
          summary="Every answer cites exact document pages or slide numbers—never fabricated references."
          meta="Strict RLS"
        />
      </div>
    </div>
  )
}
