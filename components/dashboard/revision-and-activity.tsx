import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Clock,
  History,
  RotateCcw,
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
import {
  formatDurationLabel,
  formatThinkingModeLabel,
  type DueFlashcardPreviewItem,
  type RecentSessionItem,
  type RepeatedMistakeItem,
} from '@/lib/dashboard/queries';
import type { StudySessionStatus } from '@/types/database';

interface RevisionAndActivityProps {
  dueFlashcards: {
    dueCount: number;
    totalCount: number;
    items: DueFlashcardPreviewItem[];
  };
  repeatedMistakes: {
    unresolvedCount: number;
    items: RepeatedMistakeItem[];
  };
  recentActivity: RecentSessionItem[];
}

function formatRelativeDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    day: 'numeric',
  }).format(parsed);
}

function getSessionStatusBadge(status: StudySessionStatus) {
  switch (status) {
    case 'completed':
      return (
        <Badge variant="success" className="text-[11px]">
          Completed
        </Badge>
      );
    case 'active':
      return (
        <Badge variant="default" className="text-[11px]">
          Active
        </Badge>
      );
    case 'paused':
      return (
        <Badge variant="secondary" className="text-[11px]">
          Paused
        </Badge>
      );
    case 'abandoned':
      return (
        <Badge variant="outline" className="text-[11px]">
          Ended
        </Badge>
      );
    default:
      return null;
  }
}

export function RevisionAndActivity({
  dueFlashcards,
  repeatedMistakes,
  recentActivity,
}: RevisionAndActivityProps) {
  return (
    <div className="space-y-6">
      {/* Panel 7: Due Flashcards (SM-2 Spaced Repetition) */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardHeader className="border-b border-[#E6DDD0]/70 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BrainCircuit className="h-5 w-5 text-[#B56532]" />
                <CardTitle>Flashcards Awaiting Revision</CardTitle>
              </div>
              <CardDescription>
                SM-2 spaced repetition cards due right now
              </CardDescription>
            </div>
            <Badge
              variant={dueFlashcards.dueCount > 0 ? 'default' : 'outline'}
              className="font-mono text-xs"
            >
              {dueFlashcards.dueCount} due
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          <div className="flex items-center justify-between rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-4 py-3">
            <div>
              <p className="text-xs font-medium text-[#6B5344]">
                Awaiting review today
              </p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-[#2A1C13]">
                {dueFlashcards.dueCount}{' '}
                <span className="font-sans text-xs font-normal text-[#6B5344]">
                  of {dueFlashcards.totalCount} total cards
                </span>
              </p>
            </div>
            <Button
              asChild
              variant={dueFlashcards.dueCount > 0 ? 'default' : 'outline'}
              size="sm"
              className="gap-1.5"
            >
              <Link href="/learning/flashcards/review">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Audio Drill</span>
              </Link>
            </Button>
          </div>

          {dueFlashcards.items.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/50 px-4 py-5 text-center">
              <p className="text-sm font-medium text-[#2A1C13]">
                <span className="font-mono">0</span> flashcards awaiting
                revision
              </p>
              <p className="mt-1 font-serif text-xs leading-relaxed text-[#6B5344]">
                {dueFlashcards.totalCount === 0
                  ? 'Generate flashcards from your study notes or uploaded chapters to start spaced-repetition recall.'
                  : 'You are caught up on every scheduled card for now.'}
              </p>
              <Link
                href="/learning/flashcards"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
              >
                <span>Open flashcard deck</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {dueFlashcards.items.map((card) => (
                <div
                  key={card.id}
                  className="rounded-lg border border-[#E6DDD0] bg-[#FAF6F0]/60 px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B5344]">
                    <span className="truncate font-medium">
                      {card.subjectName ?? 'General'}
                      {card.topicName ? ` · ${card.topicName}` : ''}
                    </span>
                    <span className="shrink-0 font-mono">
                      {card.intervalDays}d interval
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 font-serif text-sm text-[#2A1C13]">
                    {card.front}
                  </p>
                </div>
              ))}
              <div className="pt-1 text-right">
                <Link
                  href="/learning/flashcards/review"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
                >
                  <span>Review all due flashcards</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Panel 6: Repeated Mistakes */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardHeader className="border-b border-[#E6DDD0]/70 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-[#B56532]" />
                <CardTitle>Repeated Mistakes</CardTitle>
              </div>
              <CardDescription>
                Unresolved misconceptions ordered by recurrence
              </CardDescription>
            </div>
            <Badge
              variant={
                repeatedMistakes.unresolvedCount > 0 ? 'secondary' : 'outline'
              }
              className="font-mono text-xs"
            >
              {repeatedMistakes.unresolvedCount} unresolved
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {repeatedMistakes.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/50 px-4 py-6 text-center">
              <p className="text-sm font-medium text-[#2A1C13]">
                <span className="font-mono">0</span> unresolved mistakes logged
              </p>
              <p className="mt-1 font-serif text-xs leading-relaxed text-[#6B5344]">
                Formula slips, conceptual gaps, and recurring errors spotted
                during think-aloud problem solving appear here automatically.
              </p>
              <Link
                href="/learning/mistakes"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
              >
                <span>Open Mistake Tracker</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {repeatedMistakes.items.map((mistake) => (
                <div
                  key={mistake.id}
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary" className="text-[11px]">
                      {mistake.mistakeCategory}
                    </Badge>
                    <span className="rounded bg-[#3D281A] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FFFDF9]">
                      ×{mistake.occurrenceCount}
                    </span>
                  </div>
                  <p className="mt-2 font-serif text-sm text-[#2A1C13]">
                    {mistake.whatWentWrong}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#6B5344]">
                    <span className="truncate">
                      {mistake.subjectName ?? 'General'}
                      {mistake.topicName ? ` · ${mistake.topicName}` : ''}
                    </span>
                    <span className="font-mono">
                      {formatRelativeDate(mistake.lastOccurredAt)}
                    </span>
                  </div>
                </div>
              ))}
              <div className="pt-1 text-right">
                <Link
                  href="/learning/mistakes"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
                >
                  <span>Inspect all in Mistake Tracker</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Panel 8: Recent Study Activity */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardHeader className="border-b border-[#E6DDD0]/70 pb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-[#3D281A]" />
                <CardTitle>Recent Study Activity</CardTitle>
              </div>
              <CardDescription>
                Latest study sessions with thinking mode &amp; duration
              </CardDescription>
            </div>
            <Link
              href="/study/history"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
            >
              <span>All history</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {recentActivity.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/50 px-4 py-6 text-center">
              <p className="text-sm font-medium text-[#2A1C13]">
                <span className="font-mono">0</span> study sessions recorded yet
              </p>
              <p className="mt-1 font-serif text-xs leading-relaxed text-[#6B5344]">
                Every problem session you start—including transcripts, Socratic
                hints, and takeaways—is saved here for instant restoration.
              </p>
              <Button asChild variant="default" size="sm" className="mt-3.5">
                <Link href="/study/new">Start First Session</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {recentActivity.map((session) => (
                <Link
                  key={session.id}
                  href={`/study/${session.id}`}
                  className="group block rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/55 p-3.5 transition-colors hover:border-[#B56532]/50 hover:bg-[#FAF6F0]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-serif text-sm font-semibold text-[#2A1C13] group-hover:text-[#B56532]">
                      {session.title}
                    </h4>
                    {getSessionStatusBadge(session.status)}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B5344]">
                    {session.subjectName && (
                      <span className="font-medium text-[#3D281A]">
                        {session.subjectName}
                      </span>
                    )}
                    <span>
                      {formatThinkingModeLabel(session.thinkingMode)}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" />
                      {formatDurationLabel(session.durationSeconds)}
                    </span>
                    <span>·</span>
                    <span className="font-mono">
                      {session.questionsCompleted}/{session.questionsAttempted}{' '}
                      q
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
