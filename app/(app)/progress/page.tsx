import { ProgressDashboard } from '@/components/progress/progress-dashboard';
import { ShellPageHeader } from '@/components/shell';
import { getProgressAnalytics } from '@/lib/progress/analytics-queries';

export const dynamic = 'force-dynamic';

export default async function LearningProgressPage() {
  const analytics = await getProgressAnalytics();

  return (
    <div className="space-y-8">
      <ShellPageHeader
        eyebrow="Analytics"
        title="Learning Progress & Mastery"
        description="Real metrics computed from your study sessions, completed questions, mistake resolutions, and spaced-repetition reviews."
        actionLabel="Start Study Session"
        actionHref="/study/new"
        secondaryActionLabel="Mistake Tracker"
        secondaryActionHref="/learning/mistakes"
      />

      <ProgressDashboard data={analytics} />
    </div>
  );
}
