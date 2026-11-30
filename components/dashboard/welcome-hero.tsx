import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Compass,
  Globe,
  Play,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  formatDurationLabel,
  formatThinkingModeLabel,
  type ActiveSessionSummary,
  type DashboardStudentSummary,
} from '@/lib/dashboard/queries';

interface WelcomeHeroProps {
  isConfigured: boolean;
  queryError: string | null;
  student: DashboardStudentSummary;
  activeSession: ActiveSessionSummary | null;
}

function getFirstName(fullName: string | null): string | null {
  if (!fullName) return null;
  const trimmed = fullName.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0] ?? null;
}

function formatExamBadge(student: DashboardStudentSummary): string | null {
  const parts: string[] = [];
  if (student.boardOrExam) {
    if (
      student.boardOrExam.toLowerCase() === 'state board' &&
      student.stateBoardName
    ) {
      parts.push(student.stateBoardName);
    } else {
      parts.push(student.boardOrExam);
    }
  }
  if (student.classOrYear) {
    parts.push(student.classOrYear);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function WelcomeHero({
  isConfigured,
  queryError,
  student,
  activeSession,
}: WelcomeHeroProps) {
  const firstName = getFirstName(student.fullName);
  const examBadge = formatExamBadge(student);

  return (
    <div className="space-y-4">
      {!isConfigured && (
        <div
          role="status"
          className="rounded-xl border border-[#B56532]/35 bg-[#FFFDF9] p-4 shadow-warm"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3ECE1] text-[#B56532]">
                <AlertCircle className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#2A1C13]">
                  Supabase environment not configured yet
                </p>
                <p className="text-sm leading-relaxed text-[#6B5344]">
                  Copy{' '}
                  <code className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-xs text-[#3D281A]">
                    .env.example
                  </code>{' '}
                  to{' '}
                  <code className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-xs text-[#3D281A]">
                    .env.local
                  </code>{' '}
                  and add{' '}
                  <code className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-xs text-[#3D281A]">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{' '}
                  and{' '}
                  <code className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-xs text-[#3D281A]">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{' '}
                  to connect live student sessions and analytics. Showing clean{' '}
                  <span className="font-mono font-medium text-[#2A1C13]">0</span>{' '}
                  empty states below.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {isConfigured && queryError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-[#FFFDF9] p-4 text-sm text-[#2A1C13] shadow-warm"
        >
          <div className="flex items-center gap-2 font-medium text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Database connection notice</span>
          </div>
          <p className="mt-1 text-xs text-[#6B5344]">{queryError}</p>
        </div>
      )}

      <Card className="overflow-hidden border-[#E6DDD0] bg-[#FFFDF9] shadow-warm-md">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {examBadge ? (
                  <Badge variant="secondary" className="gap-1.5 py-1">
                    <BookOpen className="h-3.5 w-3.5 text-[#B56532]" />
                    <span>{examBadge}</span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="gap-1.5 py-1">
                    <Sparkles className="h-3.5 w-3.5 text-[#B56532]" />
                    <span>Adaptive Voice Study Workspace</span>
                  </Badge>
                )}

                <Badge variant="outline" className="gap-1.5 py-1">
                  <Globe className="h-3.5 w-3.5 text-[#6B5344]" />
                  <span>Thinking in {student.thinkingLanguage}</span>
                </Badge>

                <Badge variant="outline" className="gap-1.5 py-1">
                  <Compass className="h-3.5 w-3.5 text-[#6B5344]" />
                  <span>
                    {formatThinkingModeLabel(student.defaultThinkingMode)}
                  </span>
                </Badge>

                <Badge variant="outline" className="gap-1.5 py-1 font-mono">
                  <Target className="h-3.5 w-3.5 text-[#4A6B50]" />
                  <span>{student.dailyGoalMinutes}m daily goal</span>
                </Badge>
              </div>

              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight text-[#2A1C13] sm:text-3xl">
                  {firstName
                    ? `Welcome back, ${firstName}.`
                    : 'Welcome to StudyFlow.'}
                </h1>
                <p className="font-serif text-base leading-relaxed text-[#6B5344]">
                  Reason aloud through problems at your own pace—your voice
                  co-pilot listens for misconceptions and offers directional
                  hints without giving away the answer.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row xl:items-center">
              {activeSession ? (
                <Button
                  asChild
                  variant="roast"
                  size="lg"
                  className="gap-2.5 shadow-warm"
                >
                  <Link href={`/study/${activeSession.id}`}>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Continue Studying</span>
                    <span className="rounded bg-[#FFFDF9]/15 px-1.5 py-0.5 font-mono text-xs">
                      {activeSession.status === 'paused' ? 'Paused' : 'Active'}
                    </span>
                  </Link>
                </Button>
              ) : (
                <div className="flex flex-col items-stretch sm:items-start">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled
                    aria-disabled="true"
                    title="No active or paused session to resume yet"
                    className="gap-2 border-[#E6DDD0] bg-[#FAF6F0] text-[#6B5344] opacity-80"
                  >
                    <Play className="h-4 w-4" />
                    <span>Continue Studying</span>
                    <span className="rounded bg-[#F3ECE1] px-1.5 py-0.5 font-mono text-xs text-[#6B5344]">
                      0 active
                    </span>
                  </Button>
                </div>
              )}

              <Button asChild variant="default" size="lg" className="gap-2">
                <Link href="/study/new">
                  <Plus className="h-4 w-4" />
                  <span>New Study Session</span>
                </Link>
              </Button>
            </div>
          </div>

          {activeSession ? (
            <div className="mt-5 flex flex-col gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex h-2 w-2 rounded-full bg-[#4A6B50]" />
                <span className="font-medium text-[#2A1C13]">
                  In-progress session:
                </span>
                <span className="font-serif text-[#3D281A]">
                  {activeSession.title}
                </span>
                {activeSession.subjectName && (
                  <Badge variant="secondary" className="text-xs">
                    {activeSession.subjectName}
                    {activeSession.topicName
                      ? ` · ${activeSession.topicName}`
                      : ''}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-[#6B5344]">
                <span className="font-mono">
                  {formatDurationLabel(activeSession.durationSeconds)} logged
                </span>
                <Link
                  href={`/study/${activeSession.id}`}
                  className="inline-flex items-center gap-1 font-medium text-[#B56532] hover:underline"
                >
                  <span>Resume workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-1.5 rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/70 px-4 py-3 text-xs text-[#6B5344] sm:flex-row sm:items-center sm:justify-between">
              <span>
                No active or paused study session right now. Start a new session
                to practice a problem with voice or text guidance.
              </span>
              {!student.boardOrExam && (
                <Link
                  href="/settings"
                  className="inline-flex shrink-0 items-center gap-1 font-medium text-[#B56532] hover:underline"
                >
                  <span>Personalize preferences</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
