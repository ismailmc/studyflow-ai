import { ShellPageHeader } from '@/components/shell'
import { NewSessionBuilder } from '@/components/study/new-session-builder'
import {
  type NewSessionBootstrapData,
  loadNewSessionBootstrap,
} from '@/lib/study/session-queries'
import { isSupabaseConfigured } from '@/lib/supabase/env'

export const dynamic = 'force-dynamic'

export default async function NewStudySessionPage() {
  const configured = isSupabaseConfigured()

  let bootstrap: NewSessionBootstrapData = {
    isAuthenticated: false,
    userId: null,
    profile: null,
    preferences: null,
    subjects: [],
    topics: [],
  }

  if (configured) {
    try {
      const { createClient } = await import('@/lib/supabase/server')
      const supabase = await createClient()
      bootstrap = await loadNewSessionBootstrap(supabase)
    } catch {
      // Safe fallback if Supabase tables are not migrated yet
    }
  }

  const profileBadge =
    [bootstrap.profile?.board_or_exam, bootstrap.profile?.class_or_year]
      .filter(Boolean)
      .join(' · ') || undefined

  return (
    <div className="space-y-6">
      <ShellPageHeader
        eyebrow="Study Workspace"
        title="Start a New Study Session"
        description="Select your syllabus scope, thinking mode, and per-question time budget—then enter or attach your problem to begin."
        badge={profileBadge}
        secondaryActionLabel="Session History"
        secondaryActionHref="/study/history"
      />

      <NewSessionBuilder
        supabaseConfigured={configured}
        isAuthenticated={bootstrap.isAuthenticated}
        userId={bootstrap.userId}
        profile={bootstrap.profile}
        preferences={bootstrap.preferences}
        subjects={bootstrap.subjects}
        topics={bootstrap.topics}
      />
    </div>
  )
}
