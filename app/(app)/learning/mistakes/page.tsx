import { ShellPageHeader } from '@/components/shell'
import { MistakeTrackerView } from '@/components/learning/mistakes/mistake-tracker-view'
import { getMistakeTrackerPageData } from '@/lib/learning/notes-queries'

export const dynamic = 'force-dynamic'

export default async function MistakeTrackerPage() {
  const data = await getMistakeTrackerPageData()

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="My Learning"
        title="Mistake Tracker"
        description="Identify recurring error patterns across subjects so you eliminate conceptual gaps, formula slips, and exam-day traps."
        badge={`${data.unresolvedCount} unresolved`}
        actionLabel="New Study Session"
        actionHref="/study/new"
        secondaryActionLabel="Study Notes"
        secondaryActionHref="/learning/notes"
      />

      {data.queryError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to load mistake records: {data.queryError}
        </div>
      )}

      <MistakeTrackerView
        initialRecords={data.records}
        subjects={data.subjects}
        topics={data.topics}
        userId={data.userId}
        isAuthenticated={data.isAuthenticated}
      />
    </div>
  )
}
