import Link from 'next/link';
import {
  ArrowUpRight,
  Award,
  BookMarked,
  GraduationCap,
  ShieldCheck,
  Sparkles,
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
import {
  formatDurationLabel,
  type SubjectProgressItem,
  type TopicMasteryItem,
} from '@/lib/dashboard/queries';

interface MasteryAndSubjectsProps {
  topicMastery: {
    items: TopicMasteryItem[];
    overallEstimatedMastery: number;
    overallTestedPerformance: number;
  };
  subjectProgress: SubjectProgressItem[];
}

export function MasteryAndSubjects({
  topicMastery,
  subjectProgress,
}: MasteryAndSubjectsProps) {
  return (
    <div className="space-y-6">
      {/* Panel 5: Topic Mastery (Estimated Mastery vs Tested Performance) */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardHeader className="border-b border-[#E6DDD0]/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-[#B56532]" />
                <CardTitle>Topic Mastery</CardTitle>
              </div>
              <CardDescription>
                Distinguishes{' '}
                <strong className="font-medium text-[#2A1C13]">
                  Estimated Mastery
                </strong>{' '}
                (assisted think-aloud sessions) from{' '}
                <strong className="font-medium text-[#4A6B50]">
                  Tested Performance
                </strong>{' '}
                (solo completions &amp; flashcard evaluations).
              </CardDescription>
            </div>
            <Link
              href="/progress"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
            >
              <span>Full analytics</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Summary dual-metric bar */}
          <div className="mt-3 grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border border-[#E6DDD0] bg-[#FAF6F0] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#B56532]" />
                <div>
                  <p className="text-xs font-semibold text-[#2A1C13]">
                    Estimated Mastery
                  </p>
                  <p className="text-[11px] text-[#6B5344]">
                    Assisted Socratic sessions
                  </p>
                </div>
              </div>
              <span className="font-mono text-lg font-bold text-[#B56532]">
                {topicMastery.overallEstimatedMastery}%
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#4A6B50]/25 bg-[#F1F5F0] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#4A6B50]" />
                <div>
                  <p className="text-xs font-semibold text-[#2A1C13]">
                    Tested Performance
                  </p>
                  <p className="text-[11px] text-[#6B5344]">
                    Solo focus &amp; recall drills
                  </p>
                </div>
              </div>
              <span className="font-mono text-lg font-bold text-[#4A6B50]">
                {topicMastery.overallTestedPerformance}%
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {topicMastery.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/60 px-6 py-8 text-center">
              <div className="flex items-center gap-3 font-mono text-sm">
                <span className="rounded-md border border-[#E6DDD0] bg-[#FFFDF9] px-2.5 py-1 text-[#B56532]">
                  Estimated: 0%
                </span>
                <span className="rounded-md border border-[#4A6B50]/25 bg-[#F1F5F0] px-2.5 py-1 text-[#4A6B50]">
                  Tested: 0%
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-[#2A1C13]">
                0 topics tracked yet
              </p>
              <p className="mt-1 max-w-md font-serif text-sm text-[#6B5344]">
                Complete assisted problem-solving sessions to build Estimated
                Mastery, or finish Solo Focus problems and flashcard drills to
                record Tested Performance.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link href="/study/new">Start your first topic session</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {topicMastery.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/55 p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[11px]">
                          {item.subjectName}
                        </Badge>
                        {item.chapterNumber !== null && (
                          <span className="font-mono text-xs text-[#6B5344]">
                            Ch. {item.chapterNumber}
                          </span>
                        )}
                      </div>
                      <h4 className="mt-1 font-serif text-base font-semibold text-[#2A1C13]">
                        {item.topicName}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#6B5344]">
                      <span>
                        {item.questionsCompleted}/{item.questionsAttempted}{' '}
                        solved
                      </span>
                      <span>·</span>
                      <span>{item.soloQuestionsCompleted} solo</span>
                      <span>·</span>
                      <span>
                        {item.flashcardsMastered}/{item.flashcardsTotal} cards
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#6B5344]">
                          Estimated Mastery (Assisted)
                        </span>
                        <span className="font-mono font-semibold text-[#B56532]">
                          {item.estimatedMasteryScore}%
                        </span>
                      </div>
                      <Progress
                        value={item.estimatedMasteryScore}
                        aria-label={`${item.topicName} estimated mastery`}
                        indicatorClassName="bg-[#B56532]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#6B5344]">
                          Tested Performance (Solo &amp; Cards)
                        </span>
                        <span className="font-mono font-semibold text-[#4A6B50]">
                          {item.testedPerformanceScore}%
                        </span>
                      </div>
                      <Progress
                        value={item.testedPerformanceScore}
                        aria-label={`${item.topicName} tested performance`}
                        className="bg-[#F1F5F0] border-[#4A6B50]/20"
                        indicatorClassName="bg-[#4A6B50]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Panel 9: Subject-wise Progress */}
      <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm">
        <CardHeader className="border-b border-[#E6DDD0]/70 pb-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-[#3D281A]" />
                <CardTitle>Subject-wise Progress</CardTitle>
              </div>
              <CardDescription>
                Combines your selected study subjects with real mastery and
                completion records.
              </CardDescription>
            </div>
            <Link
              href="/settings"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#B56532] hover:underline"
            >
              <span>Manage subjects</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {subjectProgress.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E6DDD0] bg-[#FAF6F0]/60 px-6 py-8 text-center">
              <BookMarked className="h-7 w-7 text-[#6B5344]" />
              <p className="mt-2.5 text-sm font-semibold text-[#2A1C13]">
                0% subject progress — no subjects selected yet
              </p>
              <p className="mt-1 max-w-md font-serif text-sm text-[#6B5344]">
                Choose your preferred subjects in onboarding or settings, or
                begin a study session to track subject-level mastery from{' '}
                <span className="font-mono">0%</span> upward.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/onboarding">Select preferred subjects</Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link href="/study/new">New session</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {subjectProgress.map((subj) => (
                <div
                  key={subj.key}
                  className="flex flex-col justify-between rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/55 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-[#2A1C13]">
                          {subj.subjectName}
                        </h4>
                        <p className="mt-0.5 font-mono text-xs text-[#6B5344]">
                          {subj.sessionsCount}{' '}
                          {subj.sessionsCount === 1 ? 'session' : 'sessions'} ·{' '}
                          {subj.questionsCompleted}/{subj.questionsAttempted}{' '}
                          questions ·{' '}
                          {formatDurationLabel(subj.totalStudySeconds)}
                        </p>
                      </div>
                      {subj.isPreferred && (
                        <Badge variant="outline" className="text-[11px]">
                          Preferred
                        </Badge>
                      )}
                    </div>

                    <div className="mt-3.5 space-y-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#6B5344]">
                            Estimated Mastery
                          </span>
                          <span className="font-mono font-semibold text-[#2A1C13]">
                            {subj.estimatedMasteryScore}%
                          </span>
                        </div>
                        <Progress
                          value={subj.estimatedMasteryScore}
                          aria-label={`${subj.subjectName} estimated mastery`}
                          className="h-2"
                          indicatorClassName="bg-[#B56532]"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#6B5344]">
                            Tested Performance
                          </span>
                          <span className="font-mono font-semibold text-[#4A6B50]">
                            {subj.testedPerformanceScore}%
                          </span>
                        </div>
                        <Progress
                          value={subj.testedPerformanceScore}
                          aria-label={`${subj.subjectName} tested performance`}
                          className="h-2 bg-[#F1F5F0] border-[#4A6B50]/20"
                          indicatorClassName="bg-[#4A6B50]"
                        />
                      </div>
                    </div>
                  </div>

                  {!subj.hasStudyData && (
                    <p className="mt-3 border-t border-[#E6DDD0]/70 pt-2 text-[11px] text-[#6B5344]">
                      No recorded study sessions yet — starts at{' '}
                      <span className="font-mono font-medium text-[#2A1C13]">
                        0%
                      </span>
                      .
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
