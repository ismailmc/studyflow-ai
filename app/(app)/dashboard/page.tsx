import type { Metadata } from 'next';
import { KpiGrid } from '@/components/dashboard/kpi-grid';
import { MasteryAndSubjects } from '@/components/dashboard/mastery-and-subjects';
import { RevisionAndActivity } from '@/components/dashboard/revision-and-activity';
import { WelcomeHero } from '@/components/dashboard/welcome-hero';
import { getDashboardData } from '@/lib/dashboard/queries';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard — StudyFlow',
  description:
    'Your adaptive voice-first study workspace overview, mastery metrics, and due revision items.',
};

export default async function DashboardPage() {
  const data = await getDashboardData();

  return (
    <div className="space-y-6 pb-10">
      <WelcomeHero
        isConfigured={data.isConfigured}
        queryError={data.queryError}
        student={data.student}
        activeSession={data.activeSession}
      />

      <KpiGrid kpis={data.kpis} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <MasteryAndSubjects
            topicMastery={data.topicMastery}
            subjectProgress={data.subjectProgress}
          />
        </div>
        <div className="xl:col-span-5">
          <RevisionAndActivity
            dueFlashcards={data.dueFlashcards}
            repeatedMistakes={data.repeatedMistakes}
            recentActivity={data.recentActivity}
          />
        </div>
      </div>
    </div>
  );
}
