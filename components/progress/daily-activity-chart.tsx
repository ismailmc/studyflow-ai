'use client';

import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type { DailyActivityBucket } from '@/lib/progress/analytics-queries';
import { cn } from '@/lib/utils';

type ActivityMetric = 'studyMinutes' | 'questionsCompleted' | 'flashcardReviews';

const METRIC_META: Record<
  ActivityMetric,
  { label: string; unit: string; colorClass: string }
> = {
  studyMinutes: {
    label: 'Study Minutes',
    unit: 'min',
    colorClass: 'bg-[#B56532]',
  },
  questionsCompleted: {
    label: 'Questions Solved',
    unit: 'qs',
    colorClass: 'bg-[#4A6B50]',
  },
  flashcardReviews: {
    label: 'Flashcard Reviews',
    unit: 'rev',
    colorClass: 'bg-[#3D281A]',
  },
};

interface DailyActivityChartProps {
  buckets: DailyActivityBucket[];
}

export function DailyActivityChart({ buckets }: DailyActivityChartProps) {
  const [metric, setMetric] = useState<ActivityMetric>('studyMinutes');
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const meta = METRIC_META[metric];
  const values = buckets.map((b) => b[metric]);
  const maxValue = Math.max(...values, 0);
  const totalValue = values.reduce((sum, v) => sum + v, 0);

  const activeBucket =
    buckets.find((b) => b.date === hoveredDate) ??
    buckets[buckets.length - 1] ??
    null;

  return (
    <Card className="border-[#E6DDD0] bg-[#FFFDF9]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#B56532]" />
              <CardTitle className="text-base text-[#2A1C13]">
                14-Day Daily Activity
              </CardTitle>
            </div>
            <CardDescription className="mt-1">
              Real daily totals from study sessions, completed questions, and
              flashcard reviews.
            </CardDescription>
          </div>

          <div className="inline-flex rounded-xl border border-[#E6DDD0] bg-[#F3ECE1] p-1">
            {(Object.keys(METRIC_META) as ActivityMetric[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setMetric(key)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                  metric === key
                    ? 'bg-[#FFFDF9] text-[#2A1C13] shadow-warm'
                    : 'text-[#6B5344] hover:text-[#2A1C13]'
                )}
              >
                {METRIC_META[key].label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Live hovered/latest summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 text-[#6B5344]">
            <span>14-day total:</span>
            <span className="font-mono font-semibold text-[#2A1C13]">
              {totalValue} {meta.unit}
            </span>
          </div>
          {activeBucket && (
            <div className="flex flex-wrap items-center gap-3 font-mono text-[#2A1C13]">
              <span className="text-[#6B5344]">{activeBucket.label}:</span>
              <span>{activeBucket.studyMinutes}m</span>
              <span>{activeBucket.questionsCompleted}q</span>
              <span>{activeBucket.flashcardReviews}r</span>
            </div>
          )}
        </div>

        {/* Responsive 14-bar chart with flat 0 baseline when empty */}
        <div className="relative pt-4">
          <div className="flex h-44 items-end gap-1.5 border-b border-[#E6DDD0] pb-2 sm:gap-2">
            {buckets.map((bucket) => {
              const value = bucket[metric];
              const heightPercent =
                maxValue > 0 && value > 0
                  ? Math.max(8, Math.round((value / maxValue) * 100))
                  : 0;
              const isHovered = hoveredDate === bucket.date;

              return (
                <div
                  key={bucket.date}
                  onMouseEnter={() => setHoveredDate(bucket.date)}
                  onMouseLeave={() => setHoveredDate(null)}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end"
                >
                  {/* Tooltip */}
                  <div
                    className={cn(
                      'pointer-events-none absolute -top-6 z-10 whitespace-nowrap rounded-md border border-[#E6DDD0] bg-[#3D281A] px-1.5 py-0.5 font-mono text-[10px] text-[#FFFDF9] opacity-0 transition-opacity group-hover:opacity-100',
                      isHovered && 'opacity-100'
                    )}
                  >
                    {bucket.label}: {value} {meta.unit}
                  </div>

                  {heightPercent > 0 ? (
                    <div
                      className={cn(
                        'w-full max-w-[28px] rounded-t-md transition-all duration-200',
                        meta.colorClass,
                        isHovered ? 'opacity-100' : 'opacity-85'
                      )}
                      style={{ height: `${heightPercent}%` }}
                      aria-label={`${bucket.label}: ${value} ${meta.unit}`}
                    />
                  ) : (
                    <div
                      className="h-[2px] w-full max-w-[28px] rounded-full bg-[#E6DDD0]"
                      aria-label={`${bucket.label}: 0 ${meta.unit}`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-1 font-mono text-[10px] text-[#6B5344]">
            <span>{buckets[0]?.label ?? ''}</span>
            <span>{buckets[Math.floor(buckets.length / 2)]?.label ?? ''}</span>
            <span>{buckets[buckets.length - 1]?.label ?? ''}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
