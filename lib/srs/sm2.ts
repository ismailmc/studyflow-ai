import type { FlashcardRating, FlashcardStatus } from '@/types/database'

export interface Sm2CardState {
  easeFactor: number
  intervalDays: number
  repetitions: number
  lapses: number
  status?: FlashcardStatus
}

export interface Sm2ReviewInput {
  card: Sm2CardState
  rating: FlashcardRating
  /** Optional explicit SM-2 quality score (0..5). If omitted, derived from `rating`. */
  qualityScore?: number
  /** Reference timestamp (defaults to current time). */
  now?: Date
}

export interface Sm2ReviewResult {
  rating: FlashcardRating
  qualityScore: number
  previousEaseFactor: number
  easeFactor: number
  previousIntervalDays: number
  intervalDays: number
  repetitions: number
  lapses: number
  status: FlashcardStatus
  nextReviewAt: string
  lastReviewedAt: string
}

export const DEFAULT_EASE_FACTOR = 2.5
export const MIN_EASE_FACTOR = 1.3

const RATING_TO_QUALITY: Record<FlashcardRating, number> = {
  review_again: 1,
  hard: 3,
  good: 4,
  mastered: 5,
}

/**
 * Maps a StudyFlow FlashcardRating to an SM-2 quality score (0..5),
 * or clamps an explicit numeric quality score into [0, 5].
 */
export function ratingToQualityScore(
  rating: FlashcardRating,
  explicitQuality?: number
): number {
  if (typeof explicitQuality === 'number' && Number.isFinite(explicitQuality)) {
    return Math.min(5, Math.max(0, Math.round(explicitQuality)))
  }
  return RATING_TO_QUALITY[rating]
}

/**
 * Pure SM-2 spaced repetition calculation.
 *
 * - Ratings -> SM-2 quality `q`:
 *   `review_again` -> 1, `hard` -> 3, `good` -> 4, `mastered` -> 5
 * - Ease factor update:
 *   `EF' = max(1.3, EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))`
 * - Repetitions & lapses:
 *   - `q < 3`: `repetitions = 0`, `lapses += 1`, `intervalDays = 1` (re-queued for next day; card stays in `'learning'`)
 *   - `q >= 3`: `repetitions += 1`, `intervalDays = 1` (rep 1), `6` (rep 2), `round(prevInterval * EF')` (rep >= 3)
 * - Status:
 *   - `q < 3` -> `'learning'`
 *   - `rating === 'mastered'` and `repetitions >= 2` -> `'mastered'`
 *   - `repetitions >= 3` and `intervalDays >= 21` and `q >= 4` -> `'mastered'`
 *   - `repetitions === 1` -> `'learning'`
 *   - otherwise -> `'review'`
 */
export function calculateSm2NextReview(input: Sm2ReviewInput): Sm2ReviewResult {
  const now = input.now ?? new Date()
  const q = ratingToQualityScore(input.rating, input.qualityScore)

  const prevEase =
    typeof input.card.easeFactor === 'number' && Number.isFinite(input.card.easeFactor)
      ? Math.max(MIN_EASE_FACTOR, input.card.easeFactor)
      : DEFAULT_EASE_FACTOR

  const prevInterval =
    typeof input.card.intervalDays === 'number' && Number.isFinite(input.card.intervalDays)
      ? Math.max(0, Math.round(input.card.intervalDays))
      : 0

  const prevReps =
    typeof input.card.repetitions === 'number' && Number.isFinite(input.card.repetitions)
      ? Math.max(0, Math.floor(input.card.repetitions))
      : 0

  const prevLapses =
    typeof input.card.lapses === 'number' && Number.isFinite(input.card.lapses)
      ? Math.max(0, Math.floor(input.card.lapses))
      : 0

  const diff = 5 - q
  const rawEase = prevEase + (0.1 - diff * (0.08 + diff * 0.02))
  const nextEase = Math.round(Math.max(MIN_EASE_FACTOR, rawEase) * 100) / 100

  let nextReps: number
  let nextLapses = prevLapses
  let nextInterval: number

  if (q < 3) {
    nextReps = 0
    nextLapses = prevLapses + 1
    nextInterval = 1
  } else {
    nextReps = prevReps + 1
    if (nextReps === 1) {
      nextInterval = 1
    } else if (nextReps === 2) {
      nextInterval = 6
    } else {
      const baseInterval = Math.max(1, prevInterval)
      nextInterval = Math.max(1, Math.round(baseInterval * nextEase))
    }

    // Hard slightly tempers very long jumps while preserving SM-2 progression
    if (input.rating === 'hard' && nextReps >= 3) {
      nextInterval = Math.max(prevInterval + 1, Math.round(nextInterval * 0.85))
    }
  }

  let nextStatus: FlashcardStatus
  if (q < 3) {
    nextStatus = 'learning'
  } else if (
    (input.rating === 'mastered' && nextReps >= 2) ||
    (nextReps >= 3 && nextInterval >= 21 && q >= 4)
  ) {
    nextStatus = 'mastered'
  } else if (nextReps === 1) {
    nextStatus = 'learning'
  } else {
    nextStatus = 'review'
  }

  const nextReviewDate = new Date(now.getTime() + nextInterval * 24 * 60 * 60 * 1000)

  return {
    rating: input.rating,
    qualityScore: q,
    previousEaseFactor: Math.round(prevEase * 100) / 100,
    easeFactor: nextEase,
    previousIntervalDays: prevInterval,
    intervalDays: nextInterval,
    repetitions: nextReps,
    lapses: nextLapses,
    status: nextStatus,
    nextReviewAt: nextReviewDate.toISOString(),
    lastReviewedAt: now.toISOString(),
  }
}

export function formatIntervalLabel(days: number): string {
  if (days <= 0) return 'Now'
  if (days === 1) return '1d'
  if (days < 30) return `${days}d`
  if (days < 365) {
    const months = Math.round(days / 30)
    return `${months}mo`
  }
  const years = Math.round((days / 365) * 10) / 10
  return `${years}y`
}

/**
 * Computes human-readable next-review interval previews for all 4 rating buttons.
 */
export function getRatingPreviewIntervals(
  card: Sm2CardState
): Record<FlashcardRating, string> {
  const ratings: FlashcardRating[] = ['review_again', 'hard', 'good', 'mastered']
  const now = new Date()

  const result = {} as Record<FlashcardRating, string>
  for (const rating of ratings) {
    const preview = calculateSm2NextReview({ card, rating, now })
    result[rating] = formatIntervalLabel(preview.intervalDays)
  }
  return result
}
