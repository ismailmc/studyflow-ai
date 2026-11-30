'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BookMarked,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Lightbulb,
  Mic,
  Sparkles,
} from 'lucide-react'
import { MathText } from '@/components/study/math-renderer'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  formatMonospaceDuration,
  type StudyHistorySessionItem,
} from './history-utils'
import { SESSION_STATUS_LABELS, THINKING_MODE_OPTIONS } from '@/lib/study/types'
import type { StudySessionStatus } from '@/types/database'

export interface SessionHistoryCardProps {
  session: StudyHistorySessionItem
}

function getStatusBadgeVariant(
  status: StudySessionStatus
): BadgeProps['variant'] {
  switch (status) {
    case 'completed':
      return 'success'
    case 'active':
      return 'default'
    case 'paused':
      return 'secondary'
    case 'abandoned':
    default:
      return 'outline'
  }
}

function formatSessionTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function truncateQuestionExcerpt(raw: string, maxChars = 240): string {
  const normalized = raw.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxChars) {
    return normalized
  }
  return `${normalized.slice(0, maxChars).trimEnd()}…`
}

export function SessionHistoryCard({ session }: SessionHistoryCardProps) {
  const modeMeta = THINKING_MODE_OPTIONS.find(
    (m) => m.value === session.thinkingMode
  )

  return (
    <Card className="border-[#E6DDD0] bg-[#FFFDF9] transition-all hover:border-[#B56532]/40 hover:shadow-warm-md">
      <CardContent className="p-5 sm:p-6">
        {/* Top Row: Badges + Last Active Timestamp */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={getStatusBadgeVariant(session.status)}>
              {SESSION_STATUS_LABELS[session.status] ?? session.status}
            </Badge>

            <Badge variant="secondary">
              {modeMeta?.shortLabel ?? session.thinkingMode}
            </Badge>

            {session.boardOrExam && (
              <Badge variant="outline" className="font-mono text-[11px]">
                {session.boardOrExam}
              </Badge>
            )}

            {session.subjectName && (
              <Badge
                variant="outline"
                className="border-[#B56532]/30 bg-[#FAF6F0] text-[#3D281A]"
              >
                {session.subjectName}
              </Badge>
            )}

            {session.topicName && (
              <Badge variant="outline" className="text-[#6B5344]">
                {session.chapterNumber
                  ? `Ch ${session.chapterNumber} · ${session.topicName}`
                  : session.topicName}
              </Badge>
            )}
          </div>

          <span className="font-mono text-xs text-[#6B5344]">
            {formatSessionTimestamp(session.lastActiveAt || session.startedAt)}
          </span>
        </div>

        {/* Title + Restore Session CTA */}
        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <h3 className="font-serif text-lg font-semibold leading-snug text-[#2A1C13]">
              <Link
                href={`/study/${session.id}`}
                className="transition-colors hover:text-[#B56532]"
              >
                {session.title}
              </Link>
            </h3>

            {/* First Question Excerpt with safe KaTeX rendering */}
            {session.firstQuestionPreview ? (
              <div className="rounded-xl border border-[#E6DDD0]/80 bg-[#FAF6F0]/80 px-3.5 py-2.5 font-serif text-sm leading-relaxed text-[#2A1C13]">
                <MathText
                  text={truncateQuestionExcerpt(session.firstQuestionPreview)}
                />
              </div>
            ) : (
              <p className="text-xs italic text-[#6B5344]">
                No question statement saved in this session yet.
              </p>
            )}
          </div>

          <div className="shrink-0 sm:pl-3">
            <Button asChild size="sm" className="w-full sm:w-auto">
              <Link href={`/study/${session.id}`}>
                <span>Restore Session</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        {/* Learning Takeaway Callout (when saved by student) */}
        {session.learningTakeaway && session.learningTakeaway.trim() && (
          <div className="mt-3.5 rounded-xl border border-[#4A6B50]/25 bg-[#F1F5F0] px-3.5 py-2.5 text-xs text-[#2A1C13]">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4A6B50]">
              <Sparkles className="h-3 w-3" />
              <span>Learning Takeaway</span>
            </div>
            <div className="font-serif text-[13px] leading-relaxed text-[#2A1C13]">
              <MathText text={session.learningTakeaway.trim()} />
            </div>
          </div>
        )}

        {/* Metrics Footer Strip */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#E6DDD0]/80 pt-3 text-xs text-[#6B5344]">
          <span
            className="inline-flex items-center gap-1.5"
            title="Duration recorded in session"
          >
            <Clock className="h-3.5 w-3.5 text-[#B56532]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {formatMonospaceDuration(session.durationSeconds)}
            </span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            title="Questions completed / attempted"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#4A6B50]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {session.questionsCompleted}/{session.questionsAttempted}
            </span>
            <span>questions</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            title="Voice & typed reasoning turns"
          >
            <Mic className="h-3.5 w-3.5 text-[#B56532]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {session.transcriptTurnsCount}
            </span>
            <span>
              {session.transcriptTurnsCount === 1 ? 'transcript' : 'transcripts'}
            </span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            title="AI Socratic hints & explanations"
          >
            <Lightbulb className="h-3.5 w-3.5 text-[#B56532]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {session.aiResponsesCount}
            </span>
            <span>{session.aiResponsesCount === 1 ? 'AI hint' : 'AI hints'}</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            title="Structured study notes saved from this session"
          >
            <FileText className="h-3.5 w-3.5 text-[#6B5344]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {session.savedNotesCount}
            </span>
            <span>{session.savedNotesCount === 1 ? 'note' : 'notes'}</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            title="Flashcards linked to this session"
          >
            <Layers className="h-3.5 w-3.5 text-[#6B5344]" />
            <span className="font-mono font-medium text-[#2A1C13]">
              {session.flashcardsCount}
            </span>
            <span>
              {session.flashcardsCount === 1 ? 'flashcard' : 'flashcards'}
            </span>
          </span>

          {!session.isAssisted && (
            <span className="ml-auto inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#4A6B50]">
              <BookMarked className="h-3 w-3" />
              <span>Solo / Tested</span>
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
