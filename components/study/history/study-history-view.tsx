'use client'

import * as React from 'react'
import { FilterX, History, Search } from 'lucide-react'
import { EmptyWorkspaceState } from '@/components/shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  classifyTimelineBucket,
  createEmptyBucketCounts,
  formatTotalArchiveDuration,
  HISTORY_TIMELINE_BUCKETS,
  type HistoryTimelineBucket,
  type StudyHistoryData,
  type StudyHistorySessionItem,
} from './history-utils'
import { SESSION_STATUS_LABELS, THINKING_MODE_OPTIONS } from '@/lib/study/types'
import { cn } from '@/lib/utils'
import type { StudySessionStatus, ThinkingMode } from '@/types/database'
import { SessionHistoryCard } from './session-history-card'

export interface StudyHistoryViewProps {
  data: StudyHistoryData
}

export function StudyHistoryView({ data }: StudyHistoryViewProps) {
  const [searchQuery, setSearchQuery] = React.useState('')
  const [modeFilter, setModeFilter] = React.useState<'all' | ThinkingMode>('all')
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | StudySessionStatus
  >('all')
  const [subjectFilter, setSubjectFilter] = React.useState<string>('all')
  const [activeBucketFilter, setActiveBucketFilter] = React.useState<
    'all' | HistoryTimelineBucket
  >('all')

  // Recompute timezone-accurate timeline buckets on client mount (falls back to server initialBucket during SSR)
  const [clientNow, setClientNow] = React.useState<Date | null>(null)
  React.useEffect(() => {
    setClientNow(new Date())
  }, [])

  const sessionsWithBucket = React.useMemo(() => {
    return data.sessions.map((session) => ({
      ...session,
      resolvedBucket: clientNow
        ? classifyTimelineBucket(
            session.lastActiveAt || session.startedAt,
            clientNow
          )
        : session.initialBucket,
    }))
  }, [clientNow, data.sessions])

  // Search + dropdown filtered sessions (before single-bucket pill filter so bucket badges reflect matching counts)
  const searchAndFieldFiltered = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    return sessionsWithBucket.filter((session) => {
      if (modeFilter !== 'all' && session.thinkingMode !== modeFilter) {
        return false
      }
      if (statusFilter !== 'all' && session.status !== statusFilter) {
        return false
      }
      if (subjectFilter !== 'all' && session.subjectId !== subjectFilter) {
        return false
      }
      if (!q) {
        return true
      }

      const haystack = [
        session.title,
        session.subjectName,
        session.topicName,
        session.boardOrExam,
        session.firstQuestionPreview,
        session.searchableQuestionsText,
        session.learningTakeaway,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()

      return haystack.includes(q)
    })
  }, [
    modeFilter,
    searchQuery,
    sessionsWithBucket,
    statusFilter,
    subjectFilter,
  ])

  const filteredBucketCounts = React.useMemo(() => {
    const counts = createEmptyBucketCounts()
    for (const s of searchAndFieldFiltered) {
      counts[s.resolvedBucket] += 1
    }
    return counts
  }, [searchAndFieldFiltered])

  const groupedByBucket = React.useMemo(() => {
    const groups: Record<
      HistoryTimelineBucket,
      Array<StudyHistorySessionItem & { resolvedBucket: HistoryTimelineBucket }>
    > = {
      Today: [],
      Yesterday: [],
      'Earlier this week': [],
      Earlier: [],
    }

    for (const s of searchAndFieldFiltered) {
      if (
        activeBucketFilter !== 'all' &&
        s.resolvedBucket !== activeBucketFilter
      ) {
        continue
      }
      groups[s.resolvedBucket].push(s)
    }

    return groups
  }, [activeBucketFilter, searchAndFieldFiltered])

  const hasAnyActiveFilter =
    searchQuery.trim().length > 0 ||
    modeFilter !== 'all' ||
    statusFilter !== 'all' ||
    subjectFilter !== 'all' ||
    activeBucketFilter !== 'all'

  const resetAllFilters = () => {
    setSearchQuery('')
    setModeFilter('all')
    setStatusFilter('all')
    setSubjectFilter('all')
    setActiveBucketFilter('all')
  }

  const visibleCount =
    activeBucketFilter === 'all'
      ? searchAndFieldFiltered.length
      : groupedByBucket[activeBucketFilter].length

  return (
    <div className="space-y-6">
      {/* Section 10 Timeline Bucket Indicators (exact counts, 0 when empty) */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filter by timeline period"
      >
        <button
          type="button"
          onClick={() => setActiveBucketFilter('all')}
          className={cn(
            'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors',
            activeBucketFilter === 'all'
              ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
              : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344] hover:bg-[#F3ECE1] hover:text-[#2A1C13]'
          )}
        >
          <span>All Periods</span>
          <span className="ml-1.5 font-mono">
            {searchAndFieldFiltered.length}
          </span>
        </button>

        {HISTORY_TIMELINE_BUCKETS.map((bucket) => {
          const count = filteredBucketCounts[bucket]
          const isSelected = activeBucketFilter === bucket
          return (
            <button
              key={bucket}
              type="button"
              onClick={() =>
                setActiveBucketFilter((curr) =>
                  curr === bucket ? 'all' : bucket
                )
              }
              className={cn(
                'inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                isSelected
                  ? 'border-[#B56532] bg-[#B56532] text-[#FFFDF9]'
                  : 'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344] hover:bg-[#F3ECE1] hover:text-[#2A1C13]'
              )}
            >
              <span>{bucket}</span>
              <span className="mx-1 opacity-60">·</span>
              <span className="font-mono">{count}</span>
            </button>
          )
        })}
      </div>

      {/* Query Error Alert (if any) */}
      {data.queryError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Unable to load study sessions: {data.queryError}
        </div>
      )}

      {/* Search & Filters Bar (shown whenever sessions exist or filters are active) */}
      {data.totalSessions > 0 && (
        <div className="rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-4 shadow-warm">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            {/* Search Input */}
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, question text, subject, topic, or takeaway..."
                className="bg-[#FAF6F0]/60 pl-9 text-sm"
                aria-label="Search study sessions"
              />
            </div>

            {/* Thinking Mode Filter */}
            <div className="md:col-span-3">
              <Select
                value={modeFilter}
                onValueChange={(val) =>
                  setModeFilter(val as 'all' | ThinkingMode)
                }
              >
                <SelectTrigger aria-label="Filter by thinking mode">
                  <SelectValue placeholder="Thinking mode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Thinking Modes</SelectItem>
                  {THINKING_MODE_OPTIONS.map((mode) => (
                    <SelectItem key={mode.value} value={mode.value}>
                      {mode.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Status Filter */}
            <div className="md:col-span-2">
              <Select
                value={statusFilter}
                onValueChange={(val) =>
                  setStatusFilter(val as 'all' | StudySessionStatus)
                }
              >
                <SelectTrigger aria-label="Filter by completion status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {(
                    Object.keys(SESSION_STATUS_LABELS) as StudySessionStatus[]
                  ).map((statusKey) => (
                    <SelectItem key={statusKey} value={statusKey}>
                      {SESSION_STATUS_LABELS[statusKey]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Subject Filter */}
            <div className="md:col-span-2">
              <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                <SelectTrigger aria-label="Filter by subject">
                  <SelectValue placeholder="Subject" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subjects</SelectItem>
                  {data.subjectOptions.map((subj) => (
                    <SelectItem key={subj.key} value={subj.key}>
                      {subj.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {hasAnyActiveFilter && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E6DDD0]/75 pt-2.5 text-xs text-[#6B5344]">
              <span>
                Showing{' '}
                <span className="font-mono font-semibold text-[#2A1C13]">
                  {visibleCount}
                </span>{' '}
                of{' '}
                <span className="font-mono font-semibold text-[#2A1C13]">
                  {data.totalSessions}
                </span>{' '}
                recorded sessions
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetAllFilters}
                className="h-7 gap-1.5 px-2.5 text-xs"
              >
                <FilterX className="h-3.5 w-3.5 text-[#B56532]" />
                <span>Clear filters</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Zero-Mock Empty States vs Timeline Sections */}
      {data.totalSessions === 0 ? (
        <EmptyWorkspaceState
          icon={History}
          title="No study sessions recorded yet"
          description="Once you start solving problems in StudyFlow, your sessions will automatically organise here under Today, Yesterday, Earlier this week, and Earlier for one-click restoration."
          primaryLabel="Start Your First Session"
          primaryHref="/study/new"
          secondaryLabel="Return to Dashboard"
          secondaryHref="/dashboard"
          footnote={`0 sessions · ${formatTotalArchiveDuration(0)} total study duration`}
        />
      ) : visibleCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E6DDD0] bg-[#FFFDF9] px-6 py-12 text-center">
          <p className="font-serif text-lg font-semibold text-[#2A1C13]">
            No sessions match your current search or filters
          </p>
          <p className="mt-1.5 text-sm text-[#6B5344]">
            Try broadening your keywords or resetting the active filters.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resetAllFilters}
            className="mt-4"
          >
            <FilterX className="h-4 w-4 text-[#B56532]" />
            <span>Reset Search &amp; Filters</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {HISTORY_TIMELINE_BUCKETS.map((bucket) => {
            const bucketItems = groupedByBucket[bucket]
            if (bucketItems.length === 0) {
              return null
            }

            return (
              <section key={bucket} className="space-y-3.5">
                <div className="flex items-center justify-between border-b border-[#E6DDD0] pb-2">
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-serif text-xl font-semibold text-[#2A1C13]">
                      {bucket}
                    </h3>
                    <Badge
                      variant="secondary"
                      className="font-mono text-[11px]"
                    >
                      {bucketItems.length}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-3.5">
                  {bucketItems.map((session) => (
                    <SessionHistoryCard key={session.id} session={session} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
