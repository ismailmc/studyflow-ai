import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Mic,
  Repeat,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type {
  MistakeAnalytics,
  OverviewKpis,
  RevisionStatistics,
} from '@/lib/progress/analytics-queries';

interface RevisionMistakeSectionProps {
  kpis: OverviewKpis;
  revision: RevisionStatistics;
  mistakes: MistakeAnalytics;
}

export function RevisionMistakeSection({
  kpis,
  revision,
  mistakes,
}: RevisionMistakeSectionProps) {
  const statusItems = [
    {
      key: 'new',
      label: 'New',
      count: revision.flashcardsByStatus.new,
      color: 'bg-[#6B5344]',
    },
    {
      key: 'learning',
      label: 'Learning',
      count: revision.flashcardsByStatus.learning,
      color: 'bg-[#B56532]',
    },
    {
      key: 'review',
      label: 'Review',
      count: revision.flashcardsByStatus.review,
      color: 'bg-[#3D281A]',
    },
    {
      key: 'mastered',
      label: 'Mastered',
      count: revision.flashcardsByStatus.mastered,
      color: 'bg-[#4A6B50]',
    },
  ] as const;

  const maxMistakeOccurrences = Math.max(
    ...mistakes.categories.map((c) => c.occurrences),
    0
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Flashcard SM-2 & Evaluation Mode Breakdown */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-[#B56532]" />
              <CardTitle className="text-base text-[#2A1C13]">
                Flashcard SM-2 &amp; Revision Stats
              </CardTitle>
            </div>
            <Badge variant="success" className="font-mono">
              {kpis.revisionCompletionPercent}% complete
            </Badge>
          </div>
          <CardDescription>
            Spaced-repetition card states, due queue, and response mode
            breakdown.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs text-[#6B5344]">
              <span>Revision Queue Cleared</span>
              <span className="font-mono font-medium text-[#2A1C13]">
                {kpis.totalFlashcards - kpis.dueFlashcards}/
                {kpis.totalFlashcards} cards ({kpis.dueFlashcards} due)
              </span>
            </div>
            <Progress
              value={kpis.revisionCompletionPercent}
              indicatorClassName="bg-[#4A6B50]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {statusItems.map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3"
              >
                <div className="flex items-center gap-1.5 text-xs text-[#6B5344]">
                  <span className={`h-2 w-2 rounded-full ${item.color}`} />
                  <span>{item.label}</span>
                </div>
                <p className="mt-1.5 font-mono text-lg font-semibold text-[#2A1C13]">
                  {item.count}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/70 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[#3D281A]">
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-[#B56532]" />
                Review Evaluations ({kpis.totalReviews} total)
              </span>
              <span className="font-mono text-[#4A6B50]">
                {revision.accuracyPercent}% Good/Mastered · Avg Q{' '}
                {revision.averageQualityScore}/5
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] p-2">
                <p className="text-[11px] text-[#6B5344]">Voice</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#2A1C13]">
                  {revision.reviewsByMode.voice}
                </p>
              </div>
              <div className="rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] p-2">
                <p className="text-[11px] text-[#6B5344]">Text</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#2A1C13]">
                  {revision.reviewsByMode.text}
                </p>
              </div>
              <div className="rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] p-2">
                <p className="text-[11px] text-[#6B5344]">Self-Rated</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#2A1C13]">
                  {revision.reviewsByMode.self_rated}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href="/learning/flashcards/review">
                Start Flashcard Review
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/learning/flashcards">Manage Deck</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 7-Category Mistake Breakdown */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#B56532]" />
              <CardTitle className="text-base text-[#2A1C13]">
                Mistake Pattern Breakdown
              </CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">
                {mistakes.unresolvedCount} open
              </Badge>
              <Badge variant="success" className="font-mono">
                {mistakes.resolvedCount} resolved
              </Badge>
            </div>
          </div>
          <CardDescription>
            Distribution across the 7 official StudyFlow mistake categories.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3 text-center">
            <div>
              <p className="text-[11px] text-[#6B5344]">Total Logged</p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#2A1C13]">
                {mistakes.totalMistakesCount}
              </p>
            </div>
            <div>
              <p className="inline-flex items-center gap-1 text-[11px] text-[#6B5344]">
                <Repeat className="h-3 w-3 text-[#B56532]" />
                Repeated
              </p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#B56532]">
                {mistakes.repeatedMistakesCount}
              </p>
            </div>
            <div>
              <p className="inline-flex items-center gap-1 text-[11px] text-[#6B5344]">
                <CheckCircle2 className="h-3 w-3 text-[#4A6B50]" />
                Resolved
              </p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#4A6B50]">
                {mistakes.resolvedCount}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {mistakes.categories.map((cat) => {
              const barPercent =
                maxMistakeOccurrences > 0
                  ? Math.round((cat.occurrences / maxMistakeOccurrences) * 100)
                  : 0;

              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#2A1C13]">{cat.category}</span>
                    <span className="font-mono text-[#6B5344]">
                      {cat.occurrences}{' '}
                      {cat.occurrences === 1 ? 'occurrence' : 'occurrences'}
                      {cat.repeatedCount > 0 && (
                        <span className="ml-1.5 text-[#B56532]">
                          ({cat.repeatedCount} repeated)
                        </span>
                      )}
                    </span>
                  </div>
                  <Progress
                    value={barPercent}
                    className="h-2"
                    indicatorClassName={
                      cat.repeatedCount > 0 ? 'bg-[#B56532]' : 'bg-[#3D281A]'
                    }
                  />
                </div>
              );
            })}
          </div>

          <div>
            <Button asChild variant="outline" size="sm">
              <Link href="/learning/mistakes">
                Open Mistake Tracker
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
