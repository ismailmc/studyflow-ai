'use client';

import {
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  TrendingUp,
} from 'lucide-react';
import { EmptyWorkspaceState } from '@/components/shell';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProgressAnalyticsData } from '@/lib/progress/analytics-queries';
import { DailyActivityChart } from './daily-activity-chart';
import { MasteryComparisonBanner } from './mastery-comparison-banner';
import { RevisionMistakeSection } from './revision-mistake-section';
import {
  SubjectPerformanceSection,
  TopicMasterySection,
} from './subject-topic-cards';

function formatStudyDuration(seconds: number): string {
  if (seconds <= 0) return '0m';
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function ProgressDashboard({ data }: { data: ProgressAnalyticsData }) {
  const { kpis } = data;
  const hasAnyActivity =
    kpis.totalSessions > 0 ||
    kpis.questionsAttempted > 0 ||
    kpis.totalFlashcards > 0 ||
    data.mistakes.totalMistakesCount > 0;

  return (
    <div className="space-y-6">
      {/* Core Real KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B5344]">
              <span>Daily Streak</span>
              <Flame className="h-4 w-4 text-[#B56532]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#2A1C13]">
              {kpis.currentStreakDays}{' '}
              {kpis.currentStreakDays === 1 ? 'day' : 'days'}
            </p>
            <p className="mt-1 font-mono text-xs text-[#6B5344]">
              Best: {kpis.longestStreakDays}d
            </p>
          </CardContent>
        </Card>

        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B5344]">
              <span>Study Time &amp; Sessions</span>
              <Clock className="h-4 w-4 text-[#B56532]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#2A1C13]">
              {formatStudyDuration(kpis.totalStudySeconds)}
            </p>
            <p className="mt-1 font-mono text-xs text-[#6B5344]">
              {kpis.completedSessions}/{kpis.totalSessions} sessions completed
            </p>
          </CardContent>
        </Card>

        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B5344]">
              <span>Questions Completed</span>
              <CheckCircle2 className="h-4 w-4 text-[#4A6B50]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#4A6B50]">
              {kpis.questionsCompleted}
              <span className="text-sm font-normal text-[#6B5344]">
                /{kpis.questionsAttempted}
              </span>
            </p>
            <p className="mt-1 font-mono text-xs text-[#6B5344]">
              {kpis.soloQuestionsCompleted} solved solo
            </p>
          </CardContent>
        </Card>

        <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-[#6B5344]">
              <span>Flashcards &amp; Revision</span>
              <Brain className="h-4 w-4 text-[#B56532]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#2A1C13]">
              {kpis.revisionCompletionPercent}%
            </p>
            <p className="mt-1 font-mono text-xs text-[#6B5344]">
              {kpis.masteredFlashcards}/{kpis.totalFlashcards} mastered ·{' '}
              {kpis.dueFlashcards} due
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 4-Tab Section 13 Analytics Workspace */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="subjects">
            Subject Performance ({data.subjectPerformance.length})
          </TabsTrigger>
          <TabsTrigger value="topics">
            Topic Mastery ({data.topicMastery.length})
          </TabsTrigger>
          <TabsTrigger value="revision">Revision Statistics</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <MasteryComparisonBanner
            estimatedMasteryAvg={data.estimatedMasteryAvg}
            testedPerformanceAvg={data.testedPerformanceAvg}
            soloQuestionsCompleted={kpis.soloQuestionsCompleted}
            totalReviews={kpis.totalReviews}
          />

          <DailyActivityChart buckets={data.dailyActivity} />

          {!hasAnyActivity && (
            <EmptyWorkspaceState
              icon={TrendingUp}
              title="No learning analytics recorded yet"
              description="Complete questions in StudyFlow, log mistakes, or review flashcards to populate your Estimated Mastery, Tested Performance, and 14-day activity chart."
              primaryLabel="Start First Session"
              primaryHref="/study/new"
              secondaryLabel="Back to Dashboard"
              secondaryHref="/dashboard"
            />
          )}
        </TabsContent>

        <TabsContent value="subjects" className="space-y-4">
          <SubjectPerformanceSection subjects={data.subjectPerformance} />
        </TabsContent>

        <TabsContent value="topics" className="space-y-4">
          <TopicMasterySection topics={data.topicMastery} />
        </TabsContent>

        <TabsContent value="revision" className="space-y-6">
          <RevisionMistakeSection
            kpis={kpis}
            revision={data.revision}
            mistakes={data.mistakes}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
