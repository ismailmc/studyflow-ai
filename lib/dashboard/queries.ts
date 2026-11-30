import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import type {
  EducationLevel,
  FlashcardStatus,
  LearningProgress,
  MistakeCategory,
  StudySessionStatus,
  Subject,
  ThinkingMode,
  Topic,
} from '@/types/database';

export interface DashboardStudentSummary {
  fullName: string | null;
  email: string | null;
  educationLevel: EducationLevel | null;
  classOrYear: string | null;
  boardOrExam: string | null;
  stateBoardName: string | null;
  thinkingLanguage: string;
  defaultThinkingMode: ThinkingMode;
  dailyGoalMinutes: number;
  lastStudyDate: string | null;
}

export interface ActiveSessionSummary {
  id: string;
  title: string;
  status: StudySessionStatus;
  thinkingMode: ThinkingMode;
  subjectName: string | null;
  topicName: string | null;
  durationSeconds: number;
  lastActiveAt: string;
}

export interface DashboardKpis {
  dailyStreakDays: number;
  longestStreakDays: number;
  totalStudySessions: number;
  questionsAttempted: number;
  questionsCompleted: number;
}

export interface TopicMasteryItem {
  id: string;
  subjectId: string;
  subjectName: string;
  topicId: string | null;
  topicName: string;
  chapterNumber: number | null;
  estimatedMasteryScore: number;
  testedPerformanceScore: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCompleted: number;
  soloQuestionsCompleted: number;
  flashcardsMastered: number;
  flashcardsTotal: number;
  lastStudiedAt: string | null;
}

export interface RepeatedMistakeItem {
  id: string;
  mistakeCategory: MistakeCategory;
  questionExcerpt: string | null;
  whatWentWrong: string;
  occurrenceCount: number;
  subjectName: string | null;
  topicName: string | null;
  lastOccurredAt: string;
  sessionId: string | null;
}

export interface DueFlashcardPreviewItem {
  id: string;
  front: string;
  status: FlashcardStatus;
  intervalDays: number;
  nextReviewAt: string;
  subjectName: string | null;
  topicName: string | null;
}

export interface RecentSessionItem {
  id: string;
  title: string;
  status: StudySessionStatus;
  thinkingMode: ThinkingMode;
  isAssisted: boolean;
  subjectName: string | null;
  topicName: string | null;
  durationSeconds: number;
  questionsAttempted: number;
  questionsCompleted: number;
  startedAt: string;
  lastActiveAt: string;
}

export interface SubjectProgressItem {
  key: string;
  subjectId: string | null;
  subjectName: string;
  boardOrExam: string | null;
  isPreferred: boolean;
  hasStudyData: boolean;
  estimatedMasteryScore: number;
  testedPerformanceScore: number;
  topicsTrackedCount: number;
  sessionsCount: number;
  questionsAttempted: number;
  questionsCompleted: number;
  soloQuestionsCompleted: number;
  totalStudySeconds: number;
  lastStudiedAt: string | null;
}

export interface DashboardData {
  isConfigured: boolean;
  isAuthenticated: boolean;
  queryError: string | null;
  student: DashboardStudentSummary;
  activeSession: ActiveSessionSummary | null;
  kpis: DashboardKpis;
  topicMastery: {
    items: TopicMasteryItem[];
    overallEstimatedMastery: number;
    overallTestedPerformance: number;
  };
  repeatedMistakes: {
    unresolvedCount: number;
    items: RepeatedMistakeItem[];
  };
  dueFlashcards: {
    dueCount: number;
    totalCount: number;
    items: DueFlashcardPreviewItem[];
  };
  recentActivity: RecentSessionItem[];
  subjectProgress: SubjectProgressItem[];
}

function clampScore(value: number | null | undefined): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 0;
  }
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function createEmptyDashboardData(options?: {
  isConfigured?: boolean;
  isAuthenticated?: boolean;
  queryError?: string | null;
}): DashboardData {
  return {
    isConfigured: options?.isConfigured ?? false,
    isAuthenticated: options?.isAuthenticated ?? false,
    queryError: options?.queryError ?? null,
    student: {
      fullName: null,
      email: null,
      educationLevel: null,
      classOrYear: null,
      boardOrExam: null,
      stateBoardName: null,
      thinkingLanguage: 'English',
      defaultThinkingMode: 'cohesive',
      dailyGoalMinutes: 30,
      lastStudyDate: null,
    },
    activeSession: null,
    kpis: {
      dailyStreakDays: 0,
      longestStreakDays: 0,
      totalStudySessions: 0,
      questionsAttempted: 0,
      questionsCompleted: 0,
    },
    topicMastery: {
      items: [],
      overallEstimatedMastery: 0,
      overallTestedPerformance: 0,
    },
    repeatedMistakes: {
      unresolvedCount: 0,
      items: [],
    },
    dueFlashcards: {
      dueCount: 0,
      totalCount: 0,
      items: [],
    },
    recentActivity: [],
    subjectProgress: [],
  };
}

export function formatThinkingModeLabel(mode: ThinkingMode): string {
  switch (mode) {
    case 'cohesive':
      return 'Cohesive Mode';
    case 'deep_think_aloud':
      return 'Deep Think-Aloud';
    case 'creative_ideation':
      return 'Creative Ideation';
    case 'solo_focus':
      return 'Solo Focus';
    default:
      return 'Cohesive Mode';
  }
}

export function formatDurationLabel(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds || 0));
  if (safeSeconds === 0) {
    return '0m';
  }
  if (safeSeconds < 60) {
    return `${safeSeconds}s`;
  }
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

/**
 * Queries real database-driven StudyFlow metrics for the authenticated student.
 * Strictly zero mock data: returns clean `0` / `[]` empty states when unconfigured
 * or when a newly onboarded student has not yet recorded study sessions.
 */
export async function getDashboardData(): Promise<DashboardData> {
  if (!isSupabaseConfigured()) {
    return createEmptyDashboardData({
      isConfigured: false,
      isAuthenticated: false,
    });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return createEmptyDashboardData({
        isConfigured: true,
        isAuthenticated: false,
      });
    }

    const nowIso = new Date().toISOString();

    const [
      profileRes,
      preferencesRes,
      activeSessionRes,
      totalSessionsCountRes,
      questionsAttemptedCountRes,
      questionsCompletedCountRes,
      learningProgressRes,
      unresolvedMistakesCountRes,
      unresolvedMistakesRes,
      dueFlashcardsCountRes,
      totalFlashcardsCountRes,
      dueFlashcardsPreviewRes,
      recentSessionsRes,
    ] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('study_sessions')
        .select(
          'id, title, status, thinking_mode, subject_id, topic_id, duration_seconds, last_active_at'
        )
        .eq('user_id', user.id)
        .in('status', ['active', 'paused'])
        .order('last_active_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('study_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      supabase
        .from('study_questions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      supabase
        .from('study_questions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'completed'),
      supabase
        .from('learning_progress')
        .select('*')
        .eq('user_id', user.id)
        .order('last_studied_at', { ascending: false }),
      supabase
        .from('mistake_records')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_resolved', false),
      supabase
        .from('mistake_records')
        .select(
          'id, session_id, subject_id, topic_id, mistake_category, question_excerpt, what_went_wrong, occurrence_count, last_occurred_at'
        )
        .eq('user_id', user.id)
        .eq('is_resolved', false)
        .order('occurrence_count', { ascending: false })
        .order('last_occurred_at', { ascending: false })
        .limit(5),
      supabase
        .from('flashcards')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .lte('next_review_at', nowIso),
      supabase
        .from('flashcards')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id),
      supabase
        .from('flashcards')
        .select(
          'id, front, status, interval_days, next_review_at, subject_id, topic_id'
        )
        .eq('user_id', user.id)
        .lte('next_review_at', nowIso)
        .order('next_review_at', { ascending: true })
        .limit(3),
      supabase
        .from('study_sessions')
        .select(
          'id, title, status, thinking_mode, is_assisted, subject_id, topic_id, duration_seconds, questions_attempted, questions_completed, started_at, last_active_at'
        )
        .eq('user_id', user.id)
        .order('last_active_at', { ascending: false })
        .limit(6),
    ]);

    const profile = profileRes.data;
    const preferences = preferencesRes.data;
    const activeSessionRow = activeSessionRes.data;
    const progressRows: LearningProgress[] = learningProgressRes.data ?? [];
    const mistakeRows = unresolvedMistakesRes.data ?? [];
    const dueCardRows = dueFlashcardsPreviewRes.data ?? [];
    const recentSessionRows = recentSessionsRes.data ?? [];

    const preferredSubjectIds = preferences?.preferred_subject_ids ?? [];
    const preferredSubjectNames = preferences?.preferred_subjects ?? [];

    // Collect distinct subject & topic UUIDs referenced across user records
    const subjectIdsSet = new Set<string>();
    const topicIdsSet = new Set<string>();

    for (const id of preferredSubjectIds) {
      if (id) subjectIdsSet.add(id);
    }
    if (activeSessionRow?.subject_id) {
      subjectIdsSet.add(activeSessionRow.subject_id);
    }
    if (activeSessionRow?.topic_id) {
      topicIdsSet.add(activeSessionRow.topic_id);
    }
    for (const row of progressRows) {
      if (row.subject_id) subjectIdsSet.add(row.subject_id);
      if (row.topic_id) topicIdsSet.add(row.topic_id);
    }
    for (const row of mistakeRows) {
      if (row.subject_id) subjectIdsSet.add(row.subject_id);
      if (row.topic_id) topicIdsSet.add(row.topic_id);
    }
    for (const row of dueCardRows) {
      if (row.subject_id) subjectIdsSet.add(row.subject_id);
      if (row.topic_id) topicIdsSet.add(row.topic_id);
    }
    for (const row of recentSessionRows) {
      if (row.subject_id) subjectIdsSet.add(row.subject_id);
      if (row.topic_id) topicIdsSet.add(row.topic_id);
    }

    const subjectIds = Array.from(subjectIdsSet);
    const topicIds = Array.from(topicIdsSet);

    const [subjectsRes, topicsRes] = await Promise.all([
      subjectIds.length > 0
        ? supabase
            .from('subjects')
            .select('id, code, name, board_or_exam')
            .in('id', subjectIds)
        : Promise.resolve({ data: [] as Pick<Subject, 'id' | 'code' | 'name' | 'board_or_exam'>[] }),
      topicIds.length > 0
        ? supabase
            .from('topics')
            .select('id, subject_id, code, name, chapter_number')
            .in('id', topicIds)
        : Promise.resolve({
            data: [] as Pick<
              Topic,
              'id' | 'subject_id' | 'code' | 'name' | 'chapter_number'
            >[],
          }),
    ]);

    const subjectMap = new Map<
      string,
      Pick<Subject, 'id' | 'code' | 'name' | 'board_or_exam'>
    >();
    for (const subj of subjectsRes.data ?? []) {
      subjectMap.set(subj.id, subj);
    }

    const topicMap = new Map<
      string,
      Pick<Topic, 'id' | 'subject_id' | 'code' | 'name' | 'chapter_number'>
    >();
    for (const top of topicsRes.data ?? []) {
      topicMap.set(top.id, top);
    }

    // 1. Active session summary for `Continue Studying`
    const activeSession: ActiveSessionSummary | null = activeSessionRow
      ? {
          id: activeSessionRow.id,
          title: activeSessionRow.title,
          status: activeSessionRow.status,
          thinkingMode: activeSessionRow.thinking_mode,
          subjectName: activeSessionRow.subject_id
            ? (subjectMap.get(activeSessionRow.subject_id)?.name ?? null)
            : null,
          topicName: activeSessionRow.topic_id
            ? (topicMap.get(activeSessionRow.topic_id)?.name ?? null)
            : null,
          durationSeconds: activeSessionRow.duration_seconds ?? 0,
          lastActiveAt: activeSessionRow.last_active_at,
        }
      : null;

    // 2. Topic Mastery items (Section 11: Estimated Mastery vs Tested Performance)
    const topicMasteryItems: TopicMasteryItem[] = progressRows.map((row) => {
      const subjectInfo = subjectMap.get(row.subject_id);
      const topicInfo = row.topic_id ? topicMap.get(row.topic_id) : undefined;

      return {
        id: row.id,
        subjectId: row.subject_id,
        subjectName: subjectInfo?.name ?? 'General Subject',
        topicId: row.topic_id,
        topicName: topicInfo?.name ?? 'Subject Overview',
        chapterNumber: topicInfo?.chapter_number ?? null,
        estimatedMasteryScore: clampScore(row.estimated_mastery_score),
        testedPerformanceScore: clampScore(row.tested_performance_score),
        sessionsCount: row.sessions_count ?? 0,
        questionsAttempted: row.questions_attempted ?? 0,
        questionsCompleted: row.questions_completed ?? 0,
        soloQuestionsCompleted: row.solo_questions_completed ?? 0,
        flashcardsMastered: row.flashcards_mastered ?? 0,
        flashcardsTotal: row.flashcards_total ?? 0,
        lastStudiedAt: row.last_studied_at,
      };
    });

    const overallEstimatedMastery =
      topicMasteryItems.length > 0
        ? Math.round(
            topicMasteryItems.reduce(
              (acc, item) => acc + item.estimatedMasteryScore,
              0
            ) / topicMasteryItems.length
          )
        : 0;

    const overallTestedPerformance =
      topicMasteryItems.length > 0
        ? Math.round(
            topicMasteryItems.reduce(
              (acc, item) => acc + item.testedPerformanceScore,
              0
            ) / topicMasteryItems.length
          )
        : 0;

    // 3. Repeated Mistakes (unresolved, ordered by occurrence_count DESC)
    const repeatedMistakeItems: RepeatedMistakeItem[] = mistakeRows.map(
      (row) => ({
        id: row.id,
        mistakeCategory: row.mistake_category,
        questionExcerpt: row.question_excerpt,
        whatWentWrong: row.what_went_wrong,
        occurrenceCount: row.occurrence_count ?? 1,
        subjectName: row.subject_id
          ? (subjectMap.get(row.subject_id)?.name ?? null)
          : null,
        topicName: row.topic_id
          ? (topicMap.get(row.topic_id)?.name ?? null)
          : null,
        lastOccurredAt: row.last_occurred_at,
        sessionId: row.session_id,
      })
    );

    // 4. Due Flashcards preview
    const dueFlashcardItems: DueFlashcardPreviewItem[] = dueCardRows.map(
      (row) => ({
        id: row.id,
        front: row.front,
        status: row.status,
        intervalDays: row.interval_days ?? 0,
        nextReviewAt: row.next_review_at,
        subjectName: row.subject_id
          ? (subjectMap.get(row.subject_id)?.name ?? null)
          : null,
        topicName: row.topic_id
          ? (topicMap.get(row.topic_id)?.name ?? null)
          : null,
      })
    );

    // 5. Recent Study Activity
    const recentActivity: RecentSessionItem[] = recentSessionRows.map(
      (row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        thinkingMode: row.thinking_mode,
        isAssisted: row.is_assisted,
        subjectName: row.subject_id
          ? (subjectMap.get(row.subject_id)?.name ?? null)
          : null,
        topicName: row.topic_id
          ? (topicMap.get(row.topic_id)?.name ?? null)
          : null,
        durationSeconds: row.duration_seconds ?? 0,
        questionsAttempted: row.questions_attempted ?? 0,
        questionsCompleted: row.questions_completed ?? 0,
        startedAt: row.started_at,
        lastActiveAt: row.last_active_at,
      })
    );

    // 6. Subject-wise Progress: combines user_preferences.preferred_subjects + real learning_progress
    interface SubjectAccumulator {
      subjectId: string;
      subjectName: string;
      boardOrExam: string | null;
      estimatedSum: number;
      testedSum: number;
      rowCount: number;
      topicIds: Set<string>;
      sessionsCount: number;
      questionsAttempted: number;
      questionsCompleted: number;
      soloQuestionsCompleted: number;
      totalStudySeconds: number;
      lastStudiedAt: string | null;
    }

    const progressBySubjectId = new Map<string, SubjectAccumulator>();

    for (const row of progressRows) {
      const subj = subjectMap.get(row.subject_id);
      const existing = progressBySubjectId.get(row.subject_id);

      if (!existing) {
        const topicSet = new Set<string>();
        if (row.topic_id) topicSet.add(row.topic_id);

        progressBySubjectId.set(row.subject_id, {
          subjectId: row.subject_id,
          subjectName: subj?.name ?? 'Subject',
          boardOrExam: subj?.board_or_exam ?? null,
          estimatedSum: clampScore(row.estimated_mastery_score),
          testedSum: clampScore(row.tested_performance_score),
          rowCount: 1,
          topicIds: topicSet,
          sessionsCount: row.sessions_count ?? 0,
          questionsAttempted: row.questions_attempted ?? 0,
          questionsCompleted: row.questions_completed ?? 0,
          soloQuestionsCompleted: row.solo_questions_completed ?? 0,
          totalStudySeconds: row.total_study_seconds ?? 0,
          lastStudiedAt: row.last_studied_at,
        });
      } else {
        existing.estimatedSum += clampScore(row.estimated_mastery_score);
        existing.testedSum += clampScore(row.tested_performance_score);
        existing.rowCount += 1;
        if (row.topic_id) existing.topicIds.add(row.topic_id);
        existing.sessionsCount += row.sessions_count ?? 0;
        existing.questionsAttempted += row.questions_attempted ?? 0;
        existing.questionsCompleted += row.questions_completed ?? 0;
        existing.soloQuestionsCompleted += row.solo_questions_completed ?? 0;
        existing.totalStudySeconds += row.total_study_seconds ?? 0;
        if (
          row.last_studied_at &&
          (!existing.lastStudiedAt ||
            row.last_studied_at > existing.lastStudiedAt)
        ) {
          existing.lastStudiedAt = row.last_studied_at;
        }
      }
    }

    const subjectProgress: SubjectProgressItem[] = [];
    const includedSubjectIds = new Set<string>();
    const includedLowerNames = new Set<string>();

    // First: preferred subjects by ID
    for (const prefId of preferredSubjectIds) {
      const subj = subjectMap.get(prefId);
      if (!subj || includedSubjectIds.has(prefId)) continue;

      const stats = progressBySubjectId.get(prefId);
      includedSubjectIds.add(prefId);
      includedLowerNames.add(subj.name.trim().toLowerCase());

      subjectProgress.push({
        key: `subj-${prefId}`,
        subjectId: prefId,
        subjectName: subj.name,
        boardOrExam: subj.board_or_exam,
        isPreferred: true,
        hasStudyData: Boolean(stats && stats.rowCount > 0),
        estimatedMasteryScore: stats
          ? Math.round(stats.estimatedSum / stats.rowCount)
          : 0,
        testedPerformanceScore: stats
          ? Math.round(stats.testedSum / stats.rowCount)
          : 0,
        topicsTrackedCount: stats ? stats.topicIds.size : 0,
        sessionsCount: stats?.sessionsCount ?? 0,
        questionsAttempted: stats?.questionsAttempted ?? 0,
        questionsCompleted: stats?.questionsCompleted ?? 0,
        soloQuestionsCompleted: stats?.soloQuestionsCompleted ?? 0,
        totalStudySeconds: stats?.totalStudySeconds ?? 0,
        lastStudiedAt: stats?.lastStudiedAt ?? null,
      });
    }

    // Second: preferred subject names (when stored as display names during onboarding)
    for (const rawName of preferredSubjectNames) {
      const cleanName = rawName.trim();
      if (!cleanName) continue;
      const lowerName = cleanName.toLowerCase();
      if (includedLowerNames.has(lowerName)) continue;

      // Match against any learning_progress subject with the same name
      let matchedStats: SubjectAccumulator | undefined;
      for (const acc of progressBySubjectId.values()) {
        if (
          !includedSubjectIds.has(acc.subjectId) &&
          acc.subjectName.trim().toLowerCase() === lowerName
        ) {
          matchedStats = acc;
          break;
        }
      }

      if (matchedStats) {
        includedSubjectIds.add(matchedStats.subjectId);
      }
      includedLowerNames.add(lowerName);

      subjectProgress.push({
        key: matchedStats
          ? `subj-${matchedStats.subjectId}`
          : `pref-${lowerName}`,
        subjectId: matchedStats?.subjectId ?? null,
        subjectName: matchedStats?.subjectName ?? cleanName,
        boardOrExam:
          matchedStats?.boardOrExam ?? profile?.board_or_exam ?? null,
        isPreferred: true,
        hasStudyData: Boolean(matchedStats && matchedStats.rowCount > 0),
        estimatedMasteryScore: matchedStats
          ? Math.round(matchedStats.estimatedSum / matchedStats.rowCount)
          : 0,
        testedPerformanceScore: matchedStats
          ? Math.round(matchedStats.testedSum / matchedStats.rowCount)
          : 0,
        topicsTrackedCount: matchedStats ? matchedStats.topicIds.size : 0,
        sessionsCount: matchedStats?.sessionsCount ?? 0,
        questionsAttempted: matchedStats?.questionsAttempted ?? 0,
        questionsCompleted: matchedStats?.questionsCompleted ?? 0,
        soloQuestionsCompleted: matchedStats?.soloQuestionsCompleted ?? 0,
        totalStudySeconds: matchedStats?.totalStudySeconds ?? 0,
        lastStudiedAt: matchedStats?.lastStudiedAt ?? null,
      });
    }

    // Third: any remaining subjects with real learning_progress rows
    for (const acc of progressBySubjectId.values()) {
      if (includedSubjectIds.has(acc.subjectId)) continue;
      includedSubjectIds.add(acc.subjectId);

      subjectProgress.push({
        key: `subj-${acc.subjectId}`,
        subjectId: acc.subjectId,
        subjectName: acc.subjectName,
        boardOrExam: acc.boardOrExam,
        isPreferred: false,
        hasStudyData: acc.rowCount > 0,
        estimatedMasteryScore:
          acc.rowCount > 0 ? Math.round(acc.estimatedSum / acc.rowCount) : 0,
        testedPerformanceScore:
          acc.rowCount > 0 ? Math.round(acc.testedSum / acc.rowCount) : 0,
        topicsTrackedCount: acc.topicIds.size,
        sessionsCount: acc.sessionsCount,
        questionsAttempted: acc.questionsAttempted,
        questionsCompleted: acc.questionsCompleted,
        soloQuestionsCompleted: acc.soloQuestionsCompleted,
        totalStudySeconds: acc.totalStudySeconds,
        lastStudiedAt: acc.lastStudiedAt,
      });
    }

    const metaFullName =
      typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name
        : null;

    return {
      isConfigured: true,
      isAuthenticated: true,
      queryError: null,
      student: {
        fullName: profile?.full_name ?? metaFullName,
        email: profile?.email ?? user.email ?? null,
        educationLevel: profile?.education_level ?? null,
        classOrYear: profile?.class_or_year ?? null,
        boardOrExam: profile?.board_or_exam ?? null,
        stateBoardName: profile?.state_board_name ?? null,
        thinkingLanguage: preferences?.thinking_language ?? 'English',
        defaultThinkingMode: preferences?.default_thinking_mode ?? 'cohesive',
        dailyGoalMinutes: preferences?.daily_goal_minutes ?? 30,
        lastStudyDate: profile?.last_study_date ?? null,
      },
      activeSession,
      kpis: {
        dailyStreakDays: profile?.current_streak_days ?? 0,
        longestStreakDays: profile?.longest_streak_days ?? 0,
        totalStudySessions: totalSessionsCountRes.count ?? 0,
        questionsAttempted: questionsAttemptedCountRes.count ?? 0,
        questionsCompleted: questionsCompletedCountRes.count ?? 0,
      },
      topicMastery: {
        items: topicMasteryItems.slice(0, 6),
        overallEstimatedMastery,
        overallTestedPerformance,
      },
      repeatedMistakes: {
        unresolvedCount: unresolvedMistakesCountRes.count ?? 0,
        items: repeatedMistakeItems,
      },
      dueFlashcards: {
        dueCount: dueFlashcardsCountRes.count ?? 0,
        totalCount: totalFlashcardsCountRes.count ?? 0,
        items: dueFlashcardItems,
      },
      recentActivity,
      subjectProgress,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unable to load dashboard records from Supabase.';
    return createEmptyDashboardData({
      isConfigured: true,
      isAuthenticated: false,
      queryError: message,
    });
  }
}
