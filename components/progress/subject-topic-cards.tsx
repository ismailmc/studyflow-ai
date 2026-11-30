import { BookOpen, Layers } from 'lucide-react';
import { EmptyWorkspaceState } from '@/components/shell';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type {
  SubjectPerformanceItem,
  TopicMasteryItem,
} from '@/lib/progress/analytics-queries';

function formatHours(seconds: number): string {
  if (seconds <= 0) return '0.0h';
  const hours = seconds / 3600;
  if (hours < 0.1) {
    return `${Math.max(1, Math.round(seconds / 60))}m`;
  }
  return `${hours.toFixed(1)}h`;
}

function DualMasteryBars({
  estimatedMastery,
  testedPerformance,
}: {
  estimatedMastery: number;
  testedPerformance: number;
}) {
  return (
    <div className="space-y-2.5">
      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-[#6B5344]">Estimated Mastery</span>
          <span className="font-mono font-semibold text-[#B56532]">
            {estimatedMastery}%
          </span>
        </div>
        <Progress
          value={estimatedMastery}
          className="h-2"
          indicatorClassName="bg-[#B56532]"
        />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-[#6B5344]">Tested Performance</span>
          <span className="font-mono font-semibold text-[#4A6B50]">
            {testedPerformance}%
          </span>
        </div>
        <Progress
          value={testedPerformance}
          className="h-2"
          indicatorClassName="bg-[#4A6B50]"
        />
      </div>
    </div>
  );
}

export function SubjectPerformanceSection({
  subjects,
}: {
  subjects: SubjectPerformanceItem[];
}) {
  if (subjects.length === 0) {
    return (
      <EmptyWorkspaceState
        icon={BookOpen}
        title="No subject performance data yet"
        description="Start a study session or create flashcards tagged to a subject to see Estimated Mastery vs. Tested Performance per subject."
        primaryLabel="Start Study Session"
        primaryHref="/study/new"
        secondaryLabel="Open Flashcards"
        secondaryHref="/learning/flashcards"
      />
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {subjects.map((subject) => (
        <Card key={subject.subjectId} className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {subject.subjectCode}
                </Badge>
                <CardTitle className="mt-2 text-base text-[#2A1C13]">
                  {subject.subjectName}
                </CardTitle>
              </div>
              <span className="font-mono text-xs text-[#6B5344]">
                {formatHours(subject.studySeconds)} studied
              </span>
            </div>
            <CardDescription>
              {subject.sessionsCount}{' '}
              {subject.sessionsCount === 1 ? 'session' : 'sessions'} ·{' '}
              {subject.flashcardsMastered}/{subject.flashcardsTotal} flashcards
              mastered
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DualMasteryBars
              estimatedMastery={subject.estimatedMastery}
              testedPerformance={subject.testedPerformance}
            />

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-2.5 text-center">
              <div>
                <p className="text-[11px] text-[#6B5344]">Questions (Solo)</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#2A1C13]">
                  {subject.soloQuestionsCompleted}/{subject.questionsCompleted}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B5344]">Mistakes</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#2A1C13]">
                  {subject.mistakesCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6B5344]">Repeated</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#B56532]">
                  {subject.repeatedMistakesCount}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function TopicMasterySection({
  topics,
}: {
  topics: TopicMasteryItem[];
}) {
  if (topics.length === 0) {
    return (
      <EmptyWorkspaceState
        icon={Layers}
        title="No topic mastery records yet"
        description="Tag your study sessions, questions, or flashcards with specific topics to track chapter-level Estimated Mastery and Tested Performance."
        primaryLabel="Start Topic Session"
        primaryHref="/study/new"
        secondaryLabel="View Mistake Tracker"
        secondaryHref="/learning/mistakes"
      />
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {topics.map((topic) => (
        <Card key={topic.topicId} className="border-[#E6DDD0] bg-[#FFFDF9]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary" className="text-[11px]">
                {topic.subjectName}
              </Badge>
              {topic.chapterNumber !== null && (
                <span className="font-mono text-[11px] text-[#6B5344]">
                  Ch. {topic.chapterNumber}
                </span>
              )}
            </div>
            <CardTitle className="pt-1.5 text-sm font-semibold text-[#2A1C13]">
              {topic.topicName}
            </CardTitle>
            <CardDescription className="font-mono text-[11px]">
              {formatHours(topic.studySeconds)} · {topic.soloQuestionsCompleted}/
              {topic.questionsCompleted} solo qs
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <DualMasteryBars
              estimatedMastery={topic.estimatedMastery}
              testedPerformance={topic.testedPerformance}
            />
            <div className="flex items-center justify-between border-t border-[#E6DDD0] pt-2.5 text-xs text-[#6B5344]">
              <span>
                Mistakes:{' '}
                <strong className="font-mono text-[#2A1C13]">
                  {topic.mistakesCount}
                </strong>
              </span>
              <span>
                Repeated:{' '}
                <strong className="font-mono text-[#B56532]">
                  {topic.repeatedMistakesCount}
                </strong>
              </span>
              <span>
                Cards:{' '}
                <strong className="font-mono text-[#4A6B50]">
                  {topic.flashcardsMastered}/{topic.flashcardsTotal}
                </strong>
              </span>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
