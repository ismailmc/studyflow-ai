import { ShellPageHeader } from '@/components/shell'
import { StudyNotesView } from '@/components/learning/notes/study-notes-view'
import { getStudyNotesPageData } from '@/lib/learning/notes-queries'

export const dynamic = 'force-dynamic'

export default async function StudyNotesPage() {
  const data = await getStudyNotesPageData()
  const noteCount = data.notes.length

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="My Learning"
        title="Study Notes"
        description="Structured post-question takeaways drafted from your reasoning sessions—searchable by subject, topic, and concept."
        badge={`${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`}
        actionLabel="Start Study Session"
        actionHref="/study/new"
        secondaryActionLabel="Mistake Tracker"
        secondaryActionHref="/learning/mistakes"
      />

      {data.queryError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load study notes: {data.queryError}
        </div>
      )}

      <StudyNotesView
        initialNotes={data.notes}
        subjects={data.subjects}
        topics={data.topics}
        userId={data.userId}
        isAuthenticated={data.isAuthenticated}
      />
    </div>
  )
}
