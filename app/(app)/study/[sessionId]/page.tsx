import { Compass, FileQuestion, Lock } from 'lucide-react'
import { EmptyWorkspaceState } from '@/components/shell'
import { StudyWorkspaceShell } from '@/components/study/study-workspace-shell'
import {
  type StudyWorkspaceLoadedData,
  isValidUuid,
  loadStudySessionWorkspace,
} from '@/lib/study/session-queries'
import { isSupabaseConfigured } from '@/lib/supabase/env'

export const dynamic = 'force-dynamic'

interface StudySessionWorkspacePageProps {
  params: Promise<{ sessionId: string }>
  searchParams?: Promise<{
    questionId?: string | string[]
    q?: string | string[]
  }>
}

function resolveRequestedQuestionId(
  questions: StudyWorkspaceLoadedData['questions'],
  rawParam: string | undefined
): string | null {
  if (!rawParam || questions.length === 0) {
    return null
  }

  const trimmed = rawParam.trim()
  if (isValidUuid(trimmed)) {
    const match = questions.find((q) => q.id === trimmed)
    if (match) return match.id
  }

  const numeric = Number.parseInt(trimmed.replace(/^q/i, ''), 10)
  if (!Number.isNaN(numeric) && numeric >= 1 && numeric <= questions.length) {
    return questions[numeric - 1]?.id ?? null
  }

  return null
}

export default async function StudySessionWorkspacePage({
  params,
  searchParams,
}: StudySessionWorkspacePageProps) {
  const { sessionId } = await params
  const resolvedSearch = searchParams ? await searchParams : {}
  const rawQuestionParam =
    (Array.isArray(resolvedSearch.questionId)
      ? resolvedSearch.questionId[0]
      : resolvedSearch.questionId) ??
    (Array.isArray(resolvedSearch.q) ? resolvedSearch.q[0] : resolvedSearch.q)

  if (!isSupabaseConfigured()) {
    return (
      <EmptyWorkspaceState
        icon={Compass}
        title="Supabase Configuration Required"
        description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to load and restore real study sessions."
        primaryLabel="Configure Session"
        primaryHref="/study/new"
        secondaryLabel="Back to Dashboard"
        secondaryHref="/dashboard"
      />
    )
  }

  let loaded: StudyWorkspaceLoadedData = {
    isAuthenticated: false,
    userId: null,
    session: null,
    subject: null,
    topic: null,
    questions: [],
    messages: [],
    transcripts: [],
    attachmentsByQuestionId: {},
  }

  try {
    const { createClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    loaded = await loadStudySessionWorkspace(supabase, sessionId)
  } catch {
    // Graceful fallback if database migration has not been applied yet
  }

  if (!loaded.isAuthenticated) {
    return (
      <EmptyWorkspaceState
        icon={Lock}
        title="Sign In to Open Study Session"
        description="Your problem sheets, voice transcripts, and Socratic hints are private to your account."
        primaryLabel="Sign In"
        primaryHref={`/login?next=/study/${encodeURIComponent(sessionId)}`}
        secondaryLabel="Back to Home"
        secondaryHref="/"
      />
    )
  }

  if (!loaded.session) {
    return (
      <EmptyWorkspaceState
        icon={FileQuestion}
        title="Study Session Not Found"
        description="This study session could not be found in your account or may have been deleted. Start a fresh problem session or browse your saved history."
        primaryLabel="Start New Session"
        primaryHref="/study/new"
        secondaryLabel="View Study History"
        secondaryHref="/study/history"
      />
    )
  }

  const initialQuestionId = resolveRequestedQuestionId(
    loaded.questions,
    rawQuestionParam
  )

  return (
    <StudyWorkspaceShell
      initialSession={loaded.session}
      subjectName={loaded.subject?.name ?? null}
      topicName={loaded.topic?.name ?? null}
      initialQuestions={loaded.questions}
      initialMessages={loaded.messages}
      initialTranscripts={loaded.transcripts}
      initialAttachments={loaded.attachmentsByQuestionId}
      initialQuestionId={initialQuestionId}
    />
  )
}
