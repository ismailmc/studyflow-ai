import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import type {
  FlashcardRating,
  FlashcardResponseMode,
  FlashcardStatus,
  MistakeCategory,
} from '@/types/database';

export const OFFICIAL_MISTAKE_CATEGORIES: readonly MistakeCategory[] = [
  'Conceptual mistake',
  'Formula mistake',
  'Calculation mistake',
  'Misreading the question',
  'Incorrect assumption',
  'Logical reasoning error',
  'Careless mistake',
] as const;

export interface OverviewKpis {
  currentStreakDays: number;
  longestStreakDays: number;
  totalSessions: number;
  completedSessions: number;
  totalStudySeconds: number;
  questionsAttempted: number;
  questionsCompleted: number;
  soloQuestionsCompleted: number;
  totalReviews: number;
  masteredFlashcards: number;
  dueFlashcards: number;
  totalFlashcards: number;
  revisionCompletionPercent: number;
}

export interface SubjectPerformanceItem {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  estimatedMastery: number;
  testedPerformance: number;
  studySeconds: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCompleted: number;
  soloQuestionsCompleted: number;
  mistakesCount: number;
  repeatedMistakesCount: number;
  flashcardsTotal: number;
  flashcardsMastered: number;
  lastStudiedAt: string | null;
}

export interface TopicMasteryItem {
  topicId: string;
  topicName: string;
  topicCode: string;
  subjectId: string;
  subjectName: string;
  chapterNumber: number | null;
  estimatedMastery: number;
  testedPerformance: number;
  studySeconds: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCompleted: number;
  soloQuestionsCompleted: number;
  mistakesCount: number;
  repeatedMistakesCount: number;
  flashcardsTotal: number;
  flashcardsMastered: number;
  lastStudiedAt: string | null;
}

export interface DailyActivityBucket {
  date: string; // YYYY-MM-DD (UTC)
  label: string; // e.g. "Nov 30"
  studyMinutes: number;
  questionsCompleted: number;
  flashcardReviews: number;
}

export interface MistakeCategoryBreakdownItem {
  category: MistakeCategory;
  count: number;
  occurrences: number;
  unresolvedCount: number;
  repeatedCount: number;
}

export interface MistakeAnalytics {
  totalMistakesCount: number;
  unresolvedCount: number;
  resolvedCount: number;
  repeatedMistakesCount: number;
  categories: MistakeCategoryBreakdownItem[];
}

export interface RevisionStatistics {
  flashcardsByStatus: Record<FlashcardStatus, number>;
  reviewsByMode: Record<FlashcardResponseMode, number>;
  reviewsByRating: Record<FlashcardRating, number>;
  averageQualityScore: number;
  accuracyPercent: number;
}

export interface ProgressAnalyticsData {
  kpis: OverviewKpis;
  estimatedMasteryAvg: number;
  testedPerformanceAvg: number;
  subjectPerformance: SubjectPerformanceItem[];
  topicMastery: TopicMasteryItem[];
  dailyActivity: DailyActivityBucket[];
  mistakes: MistakeAnalytics;
  revision: RevisionStatistics;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function toUtcDateKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function formatShortDateLabel(dateKey: string): string {
  const parsed = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function buildEmptyDailyBuckets(days = 14): DailyActivityBucket[] {
  const buckets: DailyActivityBucket[] = [];
  const now = new Date();
  const todayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const dayDate = new Date(todayUtc - offset * 86_400_000);
    const dateKey = dayDate.toISOString().slice(0, 10);
    buckets.push({
      date: dateKey,
      label: formatShortDateLabel(dateKey),
      studyMinutes: 0,
      questionsCompleted: 0,
      flashcardReviews: 0,
    });
  }

  return buckets;
}

export function createEmptyProgressAnalytics(): ProgressAnalyticsData {
  return {
    kpis: {
      currentStreakDays: 0,
      longestStreakDays: 0,
      totalSessions: 0,
      completedSessions: 0,
      totalStudySeconds: 0,
      questionsAttempted: 0,
      questionsCompleted: 0,
      soloQuestionsCompleted: 0,
      totalReviews: 0,
      masteredFlashcards: 0,
      dueFlashcards: 0,
      totalFlashcards: 0,
      revisionCompletionPercent: 0,
    },
    estimatedMasteryAvg: 0,
    testedPerformanceAvg: 0,
    subjectPerformance: [],
    topicMastery: [],
    dailyActivity: buildEmptyDailyBuckets(14),
    mistakes: {
      totalMistakesCount: 0,
      unresolvedCount: 0,
      resolvedCount: 0,
      repeatedMistakesCount: 0,
      categories: OFFICIAL_MISTAKE_CATEGORIES.map((category) => ({
        category,
        count: 0,
        occurrences: 0,
        unresolvedCount: 0,
        repeatedCount: 0,
      })),
    },
    revision: {
      flashcardsByStatus: {
        new: 0,
        learning: 0,
        review: 0,
        mastered: 0,
      },
      reviewsByMode: {
        voice: 0,
        text: 0,
        self_rated: 0,
      },
      reviewsByRating: {
        review_again: 0,
        hard: 0,
        good: 0,
        mastered: 0,
      },
      averageQualityScore: 0,
      accuracyPercent: 0,
    },
  };
}

interface EntityAccumulator {
  sessionsCount: number;
  assistedSessionsCount: number;
  studySeconds: number;
  questionsAttempted: number;
  questionsCompleted: number;
  assistedQuestionsAttempted: number;
  assistedQuestionsCompleted: number;
  soloQuestionsAttempted: number;
  soloQuestionsCompleted: number;
  soloCorrectCount: number;
  mistakesCount: number;
  repeatedMistakesCount: number;
  flashcardsTotal: number;
  flashcardsMastered: number;
  reviewQualitySum: number;
  reviewCount: number;
  lpEstimatedSum: number;
  lpEstimatedCount: number;
  lpTestedSum: number;
  lpTestedCount: number;
  lastStudiedAt: string | null;
}

function createEntityAccumulator(): EntityAccumulator {
  return {
    sessionsCount: 0,
    assistedSessionsCount: 0,
    studySeconds: 0,
    questionsAttempted: 0,
    questionsCompleted: 0,
    assistedQuestionsAttempted: 0,
    assistedQuestionsCompleted: 0,
    soloQuestionsAttempted: 0,
    soloQuestionsCompleted: 0,
    soloCorrectCount: 0,
    mistakesCount: 0,
    repeatedMistakesCount: 0,
    flashcardsTotal: 0,
    flashcardsMastered: 0,
    reviewQualitySum: 0,
    reviewCount: 0,
    lpEstimatedSum: 0,
    lpEstimatedCount: 0,
    lpTestedSum: 0,
    lpTestedCount: 0,
    lastStudiedAt: null,
  };
}

function maxIsoDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function computeEstimatedMasteryScore(acc: EntityAccumulator): number {
  if (acc.lpEstimatedCount > 0) {
    return clampPercent(acc.lpEstimatedSum / acc.lpEstimatedCount);
  }
  if (acc.assistedQuestionsAttempted > 0) {
    return clampPercent(
      (acc.assistedQuestionsCompleted / acc.assistedQuestionsAttempted) * 100
    );
  }
  if (acc.questionsAttempted > 0 && acc.assistedSessionsCount > 0) {
    return clampPercent(
      (acc.questionsCompleted / acc.questionsAttempted) * 100
    );
  }
  return 0;
}

function computeTestedPerformanceScore(acc: EntityAccumulator): number {
  const signals: number[] = [];

  if (acc.lpTestedCount > 0) {
    signals.push(acc.lpTestedSum / acc.lpTestedCount);
  }
  if (acc.soloQuestionsCompleted > 0) {
    // Reward solo completion accuracy (defaulting to 100% if is_correct is null)
    const soloAccuracy =
      (acc.soloCorrectCount / acc.soloQuestionsCompleted) * 100;
    signals.push(soloAccuracy);
  } else if (acc.soloQuestionsAttempted > 0) {
    signals.push(0);
  }
  if (acc.reviewCount > 0) {
    // quality_score is 0..5 -> convert to 0..100
    const avgQualityPct = (acc.reviewQualitySum / acc.reviewCount / 5) * 100;
    signals.push(avgQualityPct);
  }

  if (signals.length === 0) return 0;
  const total = signals.reduce((sum, val) => sum + val, 0);
  return clampPercent(total / signals.length);
}

/**
 * Fetches and aggregates real-data learning analytics for the authenticated user
 * across all StudyFlow Phase 1-5 database tables. Returns clean zero/empty
 * defaults when unauthenticated, unconfigured, or for new users.
 */
export async function getProgressAnalytics(): Promise<ProgressAnalyticsData> {
  if (!isSupabaseConfigured()) {
    return createEmptyProgressAnalytics();
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return createEmptyProgressAnalytics();
    }

    const [
      profileRes,
      sessionsRes,
      questionsRes,
      mistakesRes,
      flashcardsRes,
      reviewsRes,
      progressRes,
      subjectsRes,
      topicsRes,
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('current_streak_days, longest_streak_days')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('study_sessions')
        .select(
          'id, subject_id, topic_id, status, is_assisted, duration_seconds, started_at, last_active_at'
        )
        .eq('user_id', user.id),
      supabase
        .from('study_questions')
        .select(
          'id, session_id, subject_id, topic_id, status, is_correct, used_hints_count, solved_independently, updated_at'
        )
        .eq('user_id', user.id),
      supabase
        .from('mistake_records')
        .select(
          'id, subject_id, topic_id, mistake_category, occurrence_count, is_resolved'
        )
        .eq('user_id', user.id),
      supabase
        .from('flashcards')
        .select('id, subject_id, topic_id, status, next_review_at')
        .eq('user_id', user.id),
      supabase
        .from('flashcard_reviews')
        .select(
          'id, flashcard_id, response_mode, rating, quality_score, reviewed_at'
        )
        .eq('user_id', user.id),
      supabase
        .from('learning_progress')
        .select(
          'subject_id, topic_id, estimated_mastery_score, tested_performance_score, last_studied_at'
        )
        .eq('user_id', user.id),
      supabase.from('subjects').select('id, name, code'),
      supabase
        .from('topics')
        .select('id, subject_id, name, code, chapter_number'),
    ]);

    const empty = createEmptyProgressAnalytics();

    const profile = profileRes.data;
    const sessions = sessionsRes.data ?? [];
    const questions = questionsRes.data ?? [];
    const mistakes = mistakesRes.data ?? [];
    const flashcards = flashcardsRes.data ?? [];
    const reviews = reviewsRes.data ?? [];
    const progressRows = progressRes.data ?? [];
    const subjects = subjectsRes.data ?? [];
    const topics = topicsRes.data ?? [];

    const subjectMeta = new Map(subjects.map((s) => [s.id, s]));
    const topicMeta = new Map(topics.map((t) => [t.id, t]));
    const sessionAssistedMap = new Map(
      sessions.map((s) => [s.id, s.is_assisted])
    );
    const flashcardMap = new Map(flashcards.map((f) => [f.id, f]));

    // 1. Overview KPIs
    const totalSessions = sessions.length;
    const completedSessions = sessions.filter(
      (s) => s.status === 'completed'
    ).length;
    const totalStudySeconds = sessions.reduce(
      (sum, s) => sum + Math.max(0, Number(s.duration_seconds ?? 0)),
      0
    );

    const questionsAttempted = questions.length;
    const completedQuestions = questions.filter(
      (q) => q.status === 'completed'
    );
    const questionsCompleted = completedQuestions.length;
    const soloQuestionsCompleted = completedQuestions.filter(
      (q) => q.solved_independently === true
    ).length;

    const nowIso = new Date().toISOString();
    const totalFlashcards = flashcards.length;
    const masteredFlashcards = flashcards.filter(
      (f) => f.status === 'mastered'
    ).length;
    const dueFlashcards = flashcards.filter(
      (f) => f.next_review_at <= nowIso
    ).length;
    const totalReviews = reviews.length;

    const revisionCompletionPercent =
      totalFlashcards > 0
        ? clampPercent(
            ((totalFlashcards - dueFlashcards) / totalFlashcards) * 100
          )
        : 0;

    // 2. Daily Activity (Last 14 Days)
    const dailyActivity = buildEmptyDailyBuckets(14);
    const dailyMap = new Map(dailyActivity.map((b) => [b.date, b]));

    for (const session of sessions) {
      const key = toUtcDateKey(session.started_at);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.studyMinutes += Math.round(
          Math.max(0, Number(session.duration_seconds ?? 0)) / 60
        );
      }
    }

    for (const q of completedQuestions) {
      const key = toUtcDateKey(q.updated_at);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.questionsCompleted += 1;
      }
    }

    for (const review of reviews) {
      const key = toUtcDateKey(review.reviewed_at);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.flashcardReviews += 1;
      }
    }

    // 3. Mistake Analytics
    const categoryStats = new Map<
      MistakeCategory,
      MistakeCategoryBreakdownItem
    >(
      OFFICIAL_MISTAKE_CATEGORIES.map((category) => [
        category,
        {
          category,
          count: 0,
          occurrences: 0,
          unresolvedCount: 0,
          repeatedCount: 0,
        },
      ])
    );

    let unresolvedCount = 0;
    let resolvedCount = 0;
    let repeatedMistakesCount = 0;

    for (const m of mistakes) {
      const occ = Math.max(1, Number(m.occurrence_count ?? 1));
      const isRepeated = occ > 1;
      if (m.is_resolved) {
        resolvedCount += 1;
      } else {
        unresolvedCount += 1;
      }
      if (isRepeated) {
        repeatedMistakesCount += 1;
      }

      const item = categoryStats.get(m.mistake_category);
      if (item) {
        item.count += 1;
        item.occurrences += occ;
        if (!m.is_resolved) item.unresolvedCount += 1;
        if (isRepeated) item.repeatedCount += 1;
      }
    }

    // 4. Revision Statistics
    const flashcardsByStatus: Record<FlashcardStatus, number> = {
      new: 0,
      learning: 0,
      review: 0,
      mastered: 0,
    };
    for (const card of flashcards) {
      flashcardsByStatus[card.status] += 1;
    }

    const reviewsByMode: Record<FlashcardResponseMode, number> = {
      voice: 0,
      text: 0,
      self_rated: 0,
    };
    const reviewsByRating: Record<FlashcardRating, number> = {
      review_again: 0,
      hard: 0,
      good: 0,
      mastered: 0,
    };
    let qualitySum = 0;
    let accurateReviews = 0;

    for (const rev of reviews) {
      reviewsByMode[rev.response_mode] += 1;
      reviewsByRating[rev.rating] += 1;
      qualitySum += Number(rev.quality_score ?? 0);
      if (rev.rating === 'good' || rev.rating === 'mastered') {
        accurateReviews += 1;
      }
    }

    const averageQualityScore =
      totalReviews > 0
        ? Math.round((qualitySum / totalReviews) * 10) / 10
        : 0;
    const accuracyPercent =
      totalReviews > 0 ? clampPercent((accurateReviews / totalReviews) * 100) : 0;

    // 5. Per-Subject & Per-Topic Accumulators (Estimated Mastery vs Tested Performance)
    const subjectAccMap = new Map<string, EntityAccumulator>();
    const topicAccMap = new Map<string, EntityAccumulator>();

    const getSubjectAcc = (subjectId: string): EntityAccumulator => {
      let acc = subjectAccMap.get(subjectId);
      if (!acc) {
        acc = createEntityAccumulator();
        subjectAccMap.set(subjectId, acc);
      }
      return acc;
    };

    const getTopicAcc = (topicId: string): EntityAccumulator => {
      let acc = topicAccMap.get(topicId);
      if (!acc) {
        acc = createEntityAccumulator();
        topicAccMap.set(topicId, acc);
      }
      return acc;
    };

    for (const s of sessions) {
      const targets: EntityAccumulator[] = [];
      if (s.subject_id) targets.push(getSubjectAcc(s.subject_id));
      if (s.topic_id) targets.push(getTopicAcc(s.topic_id));

      for (const acc of targets) {
        acc.sessionsCount += 1;
        if (s.is_assisted) acc.assistedSessionsCount += 1;
        acc.studySeconds += Math.max(0, Number(s.duration_seconds ?? 0));
        acc.lastStudiedAt = maxIsoDate(acc.lastStudiedAt, s.last_active_at);
      }
    }

    for (const q of questions) {
      const targets: EntityAccumulator[] = [];
      if (q.subject_id) targets.push(getSubjectAcc(q.subject_id));
      if (q.topic_id) targets.push(getTopicAcc(q.topic_id));

      const sessionAssisted = sessionAssistedMap.get(q.session_id) ?? true;
      const isAssistedQuestion =
        sessionAssisted || !q.solved_independently || q.used_hints_count > 0;
      const isCompleted = q.status === 'completed';

      for (const acc of targets) {
        acc.questionsAttempted += 1;
        if (isCompleted) acc.questionsCompleted += 1;

        if (isAssistedQuestion) {
          acc.assistedQuestionsAttempted += 1;
          if (isCompleted) acc.assistedQuestionsCompleted += 1;
        }

        if (q.solved_independently) {
          acc.soloQuestionsAttempted += 1;
          if (isCompleted) {
            acc.soloQuestionsCompleted += 1;
            if (q.is_correct !== false) {
              acc.soloCorrectCount += 1;
            }
          }
        }
      }
    }

    for (const m of mistakes) {
      const targets: EntityAccumulator[] = [];
      if (m.subject_id) targets.push(getSubjectAcc(m.subject_id));
      if (m.topic_id) targets.push(getTopicAcc(m.topic_id));

      const isRepeated = Number(m.occurrence_count ?? 1) > 1;
      for (const acc of targets) {
        acc.mistakesCount += 1;
        if (isRepeated) acc.repeatedMistakesCount += 1;
      }
    }

    for (const card of flashcards) {
      const targets: EntityAccumulator[] = [];
      if (card.subject_id) targets.push(getSubjectAcc(card.subject_id));
      if (card.topic_id) targets.push(getTopicAcc(card.topic_id));

      for (const acc of targets) {
        acc.flashcardsTotal += 1;
        if (card.status === 'mastered') acc.flashcardsMastered += 1;
      }
    }

    for (const rev of reviews) {
      const card = flashcardMap.get(rev.flashcard_id);
      if (!card) continue;
      const targets: EntityAccumulator[] = [];
      if (card.subject_id) targets.push(getSubjectAcc(card.subject_id));
      if (card.topic_id) targets.push(getTopicAcc(card.topic_id));

      for (const acc of targets) {
        acc.reviewCount += 1;
        acc.reviewQualitySum += Number(rev.quality_score ?? 0);
      }
    }

    for (const lp of progressRows) {
      const est = Number(lp.estimated_mastery_score ?? 0);
      const test = Number(lp.tested_performance_score ?? 0);

      if (lp.topic_id) {
        const tAcc = getTopicAcc(lp.topic_id);
        if (est > 0) {
          tAcc.lpEstimatedSum += est;
          tAcc.lpEstimatedCount += 1;
        }
        if (test > 0) {
          tAcc.lpTestedSum += test;
          tAcc.lpTestedCount += 1;
        }
        tAcc.lastStudiedAt = maxIsoDate(tAcc.lastStudiedAt, lp.last_studied_at);
      } else if (lp.subject_id) {
        const sAcc = getSubjectAcc(lp.subject_id);
        if (est > 0) {
          sAcc.lpEstimatedSum += est;
          sAcc.lpEstimatedCount += 1;
        }
        if (test > 0) {
          sAcc.lpTestedSum += test;
          sAcc.lpTestedCount += 1;
        }
        sAcc.lastStudiedAt = maxIsoDate(sAcc.lastStudiedAt, lp.last_studied_at);
      }
    }

    const subjectPerformance: SubjectPerformanceItem[] = Array.from(
      subjectAccMap.entries()
    )
      .map(([subjectId, acc]) => {
        const meta = subjectMeta.get(subjectId);
        return {
          subjectId,
          subjectName: meta?.name ?? 'General Subject',
          subjectCode: meta?.code ?? 'SUB',
          estimatedMastery: computeEstimatedMasteryScore(acc),
          testedPerformance: computeTestedPerformanceScore(acc),
          studySeconds: acc.studySeconds,
          sessionsCount: acc.sessionsCount,
          questionsAttempted: acc.questionsAttempted,
          questionsCompleted: acc.questionsCompleted,
          soloQuestionsCompleted: acc.soloQuestionsCompleted,
          mistakesCount: acc.mistakesCount,
          repeatedMistakesCount: acc.repeatedMistakesCount,
          flashcardsTotal: acc.flashcardsTotal,
          flashcardsMastered: acc.flashcardsMastered,
          lastStudiedAt: acc.lastStudiedAt,
        };
      })
      .sort((a, b) => b.studySeconds - a.studySeconds);

    const topicMastery: TopicMasteryItem[] = Array.from(topicAccMap.entries())
      .map(([topicId, acc]) => {
        const tMeta = topicMeta.get(topicId);
        const sMeta = tMeta ? subjectMeta.get(tMeta.subject_id) : undefined;
        return {
          topicId,
          topicName: tMeta?.name ?? 'General Topic',
          topicCode: tMeta?.code ?? 'TOP',
          subjectId: tMeta?.subject_id ?? '',
          subjectName: sMeta?.name ?? 'General Subject',
          chapterNumber: tMeta?.chapter_number ?? null,
          estimatedMastery: computeEstimatedMasteryScore(acc),
          testedPerformance: computeTestedPerformanceScore(acc),
          studySeconds: acc.studySeconds,
          sessionsCount: acc.sessionsCount,
          questionsAttempted: acc.questionsAttempted,
          questionsCompleted: acc.questionsCompleted,
          soloQuestionsCompleted: acc.soloQuestionsCompleted,
          mistakesCount: acc.mistakesCount,
          repeatedMistakesCount: acc.repeatedMistakesCount,
          flashcardsTotal: acc.flashcardsTotal,
          flashcardsMastered: acc.flashcardsMastered,
          lastStudiedAt: acc.lastStudiedAt,
        };
      })
      .sort((a, b) => b.testedPerformance - a.testedPerformance);

    // Overall Estimated Mastery & Tested Performance averages
    let estimatedMasteryAvg = 0;
    let testedPerformanceAvg = 0;

    if (progressRows.length > 0) {
      const estRows = progressRows.filter(
        (r) => Number(r.estimated_mastery_score ?? 0) > 0
      );
      const testRows = progressRows.filter(
        (r) => Number(r.tested_performance_score ?? 0) > 0
      );
      if (estRows.length > 0) {
        estimatedMasteryAvg = clampPercent(
          estRows.reduce(
            (sum, r) => sum + Number(r.estimated_mastery_score ?? 0),
            0
          ) / estRows.length
        );
      }
      if (testRows.length > 0) {
        testedPerformanceAvg = clampPercent(
          testRows.reduce(
            (sum, r) => sum + Number(r.tested_performance_score ?? 0),
            0
          ) / testRows.length
        );
      }
    }

    if (estimatedMasteryAvg === 0 && subjectPerformance.length > 0) {
      const active = subjectPerformance.filter((s) => s.estimatedMastery > 0);
      if (active.length > 0) {
        estimatedMasteryAvg = clampPercent(
          active.reduce((sum, s) => sum + s.estimatedMastery, 0) / active.length
        );
      }
    }

    if (testedPerformanceAvg === 0) {
      const globalSignals: number[] = [];
      if (soloQuestionsCompleted > 0) {
        const soloCompletedRows = completedQuestions.filter(
          (q) => q.solved_independently === true
        );
        const soloCorrect = soloCompletedRows.filter(
          (q) => q.is_correct !== false
        ).length;
        globalSignals.push((soloCorrect / soloCompletedRows.length) * 100);
      }
      if (totalReviews > 0) {
        globalSignals.push((averageQualityScore / 5) * 100);
      }
      if (globalSignals.length > 0) {
        testedPerformanceAvg = clampPercent(
          globalSignals.reduce((s, v) => s + v, 0) / globalSignals.length
        );
      }
    }

    return {
      kpis: {
        currentStreakDays: profile?.current_streak_days ?? 0,
        longestStreakDays: profile?.longest_streak_days ?? 0,
        totalSessions,
        completedSessions,
        totalStudySeconds,
        questionsAttempted,
        questionsCompleted,
        soloQuestionsCompleted,
        totalReviews,
        masteredFlashcards,
        dueFlashcards,
        totalFlashcards,
        revisionCompletionPercent,
      },
      estimatedMasteryAvg,
      testedPerformanceAvg,
      subjectPerformance,
      topicMastery,
      dailyActivity,
      mistakes: {
        totalMistakesCount: mistakes.length,
        unresolvedCount,
        resolvedCount,
        repeatedMistakesCount,
        categories: Array.from(categoryStats.values()),
      },
      revision: {
        flashcardsByStatus,
        reviewsByMode,
        reviewsByRating,
        averageQualityScore,
        accuracyPercent,
      },
    };
  } catch {
    return createEmptyProgressAnalytics();
  }
}
