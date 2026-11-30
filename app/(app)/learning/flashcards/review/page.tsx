import { ShellPageHeader } from '@/components/shell'
import { AudioDrillPlayer } from '@/components/learning/flashcards/audio-drill-player'
import {
  getDueFlashcardsData,
  type DueFlashcardsData,
} from '@/lib/learning/flashcards-queries'

export const dynamic = 'force-dynamic'

interface ReviewPageProps {
  searchParams: Promise<{
    subjectId?: string
    mode?: string
  }>
}

export default async function FlashcardsReviewPage({
  searchParams,
}: ReviewPageProps) {
  const resolvedParams = await searchParams
  const subjectId = resolvedParams.subjectId ?? null
  const mode = resolvedParams.mode ?? null

  let userId: string | null = null
  let data: DueFlashcardsData = {
    cards: [],
    totalDeckCount: 0,
    dueCount: 0,
    voiceAutoPlay: false,
    voiceSpeed: 1.0,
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
        data = await getDueFlashcardsData(supabase, user.id, {
          subjectId,
          mode,
        })
      }
    } catch {
      // Fall back to clean 0 empty state
    }
  }

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="Audio Flashcard Drill"
        title="Spaced Repetition Review"
        description="Listen to each question, think within your countdown budget, speak or type your answer, and rate your recall with SM-2."
        badge={
          mode === 'all'
            ? `${data.cards.length} cards (all)`
            : `${data.dueCount} due`
        }
        secondaryActionLabel="Back to Deck"
        secondaryActionHref="/learning/flashcards"
      />

      <AudioDrillPlayer
        userId={userId}
        initialCards={data.cards}
        totalDeckCount={data.totalDeckCount}
        initialVoiceAutoPlay={data.voiceAutoPlay}
        initialVoiceSpeed={data.voiceSpeed}
        practiceAllMode={mode === 'all'}
      />
    </div>
  )
}
