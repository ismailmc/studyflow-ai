import Link from 'next/link';
import { CheckCircle2, Flame, HelpCircle, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import type { DashboardKpis } from '@/lib/dashboard/queries';

interface KpiGridProps {
  kpis: DashboardKpis;
}

export function KpiGrid({ kpis }: KpiGridProps) {
  const completionRate =
    kpis.questionsAttempted > 0
      ? Math.round((kpis.questionsCompleted / kpis.questionsAttempted) * 100)
      : 0;

  return (
    <section aria-label="Core study metrics">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Daily Study Streak */}
        <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm transition-shadow hover:shadow-warm-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                  Daily Study Streak
                </p>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="font-mono text-3xl font-bold tracking-tight text-[#2A1C13]">
                    {kpis.dailyStreakDays}
                  </span>
                  <span className="text-sm font-medium text-[#6B5344]">
                    {kpis.dailyStreakDays === 1 ? 'day' : 'days'}
                  </span>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] text-[#B56532]">
                <Flame className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[#E6DDD0]/70 pt-2.5 text-xs text-[#6B5344]">
              <span>Longest streak</span>
              <span className="font-mono font-semibold text-[#3D281A]">
                {kpis.longestStreakDays}d
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 2. Total Study Sessions */}
        <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm transition-shadow hover:shadow-warm-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                  Total Study Sessions
                </p>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="font-mono text-3xl font-bold tracking-tight text-[#2A1C13]">
                    {kpis.totalStudySessions}
                  </span>
                  <span className="text-sm font-medium text-[#6B5344]">
                    {kpis.totalStudySessions === 1 ? 'session' : 'sessions'}
                  </span>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] text-[#3D281A]">
                <Layers className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[#E6DDD0]/70 pt-2.5 text-xs text-[#6B5344]">
              <span>Recorded workspaces</span>
              <Link
                href="/study/history"
                className="font-medium text-[#B56532] hover:underline"
              >
                View history
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* 3. Questions Attempted */}
        <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm transition-shadow hover:shadow-warm-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                  Questions Attempted
                </p>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <span className="font-mono text-3xl font-bold tracking-tight text-[#2A1C13]">
                    {kpis.questionsAttempted}
                  </span>
                  <span className="text-sm font-medium text-[#6B5344]">
                    attempted
                  </span>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] text-[#6B5344]">
                <HelpCircle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[#E6DDD0]/70 pt-2.5 text-xs text-[#6B5344]">
              <span>Across all sessions</span>
              <Link
                href="/study/new"
                className="font-medium text-[#B56532] hover:underline"
              >
                Practice now
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* 4. Questions Completed */}
        <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm transition-shadow hover:shadow-warm-md">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-[#6B5344]">
                  Questions Completed
                </p>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="font-mono text-3xl font-bold tracking-tight text-[#2A1C13]">
                    {kpis.questionsCompleted}
                  </span>
                  <Badge
                    variant={kpis.questionsCompleted > 0 ? 'success' : 'outline'}
                    className="font-mono text-[11px]"
                  >
                    {completionRate}%
                  </Badge>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#4A6B50]/25 bg-[#F1F5F0] text-[#4A6B50]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[#E6DDD0]/70 pt-2.5 text-xs text-[#6B5344]">
              <span>Completion ratio</span>
              <span className="font-mono font-medium text-[#2A1C13]">
                {kpis.questionsCompleted}/{kpis.questionsAttempted}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
