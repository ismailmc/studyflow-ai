import { ShellPageHeader } from '@/components/shell'
import { StudyHistoryView } from '@/components/study/history'
import {
  formatTotalArchiveDuration,
  getStudyHistoryData,
} from '@/lib/study/history-queries'

export const dynamic = 'force-dynamic'

export default async function StudyHistoryPage() {
  const historyData = await getStudyHistoryData()

  const badgeLabel = `${historyData.totalSessions} saved ${
    historyData.totalSessions === 1 ? 'session' : 'sessions'
  } · ${formatTotalArchiveDuration(historyData.totalStudySeconds)}`

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="Study Archive"
        title="Study History & Session Restoration"
        description="Reopen past think-aloud sessions with full transcripts, inline formula fixes, Socratic hints, saved notes, and generated flashcards intact."
        badge={badgeLabel}
        actionLabel="New Study Session"
        actionHref="/study/new"
      />

      <StudyHistoryView data={historyData} />
    </div>
  )
}
