import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

interface MasteryComparisonBannerProps {
  estimatedMasteryAvg: number;
  testedPerformanceAvg: number;
  soloQuestionsCompleted: number;
  totalReviews: number;
}

export function MasteryComparisonBanner({
  estimatedMasteryAvg,
  testedPerformanceAvg,
  soloQuestionsCompleted,
  totalReviews,
}: MasteryComparisonBannerProps) {
  const hasAnySignal =
    estimatedMasteryAvg > 0 ||
    testedPerformanceAvg > 0 ||
    soloQuestionsCompleted > 0 ||
    totalReviews > 0;
  const gap = estimatedMasteryAvg - testedPerformanceAvg;

  return (
    <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base text-[#2A1C13]">
              Estimated Mastery vs. Tested Performance
            </CardTitle>
            <CardDescription className="mt-1">
              Assisted study sessions build intuition; unassisted Solo Focus
              and spaced-repetition recall prove retention.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DDD0] bg-[#FAF6F0] px-2.5 py-1 font-medium text-[#3D281A]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#B56532]" />
              Estimated Mastery (Assisted)
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4A6B50]/25 bg-[#F1F5F0] px-2.5 py-1 font-medium text-[#4A6B50]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4A6B50]" />
              Tested Performance (Solo &amp; Recall)
            </span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary">Assisted Sessions</Badge>
              <span className="font-mono text-xl font-semibold text-[#B56532]">
                {estimatedMasteryAvg}%
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#6B5344]">
              Derived from guided think-aloud problem solving where Socratic
              hints or step checks assisted completion.
            </p>
            <Progress
              value={estimatedMasteryAvg}
              className="mt-3 h-3"
              indicatorClassName="bg-[#B56532]"
            />
          </div>

          <div className="rounded-xl border border-[#4A6B50]/20 bg-[#F1F5F0]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="success">Unassisted &amp; Recall</Badge>
              <span className="font-mono text-xl font-semibold text-[#4A6B50]">
                {testedPerformanceAvg}%
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#6B5344]">
              Verified strictly from{' '}
              <span className="font-mono font-medium text-[#2A1C13]">
                {soloQuestionsCompleted}
              </span>{' '}
              solo completions and{' '}
              <span className="font-mono font-medium text-[#2A1C13]">
                {totalReviews}
              </span>{' '}
              flashcard evaluations.
            </p>
            <Progress
              value={testedPerformanceAvg}
              className="mt-3 h-3"
              indicatorClassName="bg-[#4A6B50]"
            />
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-4 py-3 text-xs text-[#6B5344]">
          {!hasAnySignal ? (
            <>
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#B56532]" />
              <span>
                No mastery signals recorded yet. Complete a study session or
                review flashcards to start calibrating Estimated Mastery against
                Tested Performance.
              </span>
            </>
          ) : gap > 15 ? (
            <>
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B56532]" />
              <span>
                Your Estimated Mastery is{' '}
                <span className="font-mono font-semibold text-[#2A1C13]">
                  +{gap}%
                </span>{' '}
                higher than your Tested Performance. Switch to{' '}
                <strong className="text-[#2A1C13]">Solo Focus</strong> or clear
                due flashcards to verify independent recall.
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4A6B50]" />
              <span>
                Well calibrated: your independent Tested Performance closely
                matches your assisted Estimated Mastery.
              </span>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
