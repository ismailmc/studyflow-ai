import { ShellPageHeader } from '@/components/shell'
import { FlashcardsManager } from '@/components/learning/flashcards/flashcards-manager'
import {
  getFlashcardsManagerData,
  type FlashcardsManagerData,
} from '@/lib/learning/flashcards-queries'

export const dynamic = 'force-dynamic'

export default async function FlashcardsPage() {
  let userId: string | null = null
  let data: FlashcardsManagerData = {
    cards: [],
    subjects: [],
    topics: [],
    notes: [],
    stats: {
      totalCards: 0,
      dueCards: 0,
      masteredCards: 0,
    },
  }

  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    try {
      const { createClient } = await import('@/lib/supabase/server')
      const supabase = await createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        userId = user.id
        data = await getFlashcardsManagerData(supabase, user.id)
      }
    } catch {
      // Fall back to clean 0 empty state
    }
  }

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="My Learning"
        title="Flashcards & SM-2 Spaced Repetition"
        description="Build active-recall decks manually or from your study notes, scheduled with SM-2 intervals and tested via Audio Drill."
        badge={`${data.stats.dueCards} due now`}
        actionLabel="Launch Audio Drill"
        actionHref="/learning/flashcards/review"
        secondaryActionLabel="From Study Notes"
        secondaryActionHref="/learning/notes"
      />

      <FlashcardsManager
        userId={userId}
        initialCards={data.cards}
        subjects={data.subjects}
        topics={data.topics}
        notes={data.notes}
      />
    </div>
  )
}
