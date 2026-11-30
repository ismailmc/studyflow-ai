import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowRight,
  BookOpenCheck,
  Brain,
  FileText,
  Headphones,
  Mic,
  NotebookPen,
  ShieldCheck,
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

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const isConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (isConfigured) {
    let destination: string | null = null;
    try {
      const { createClient } = await import('@/lib/supabase/server');
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('onboarding_completed')
          .eq('id', user.id)
          .maybeSingle();

        destination =
          profile && profile.onboarding_completed === false
            ? '/onboarding'
            : '/dashboard';
      }
    } catch {
      destination = null;
    }

    if (destination) {
      redirect(destination);
    }
  }

  return (
    <div className="min-h-screen bg-paper-texture text-[#2A1C13]">
      {/* Top Header */}
      <header className="border-b border-[#E6DDD0] bg-[#FAF6F0]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3D281A] text-[#FFFDF9] shadow-warm">
              <BookOpenCheck className="h-5 w-5 text-[#F3ECE1]" />
            </div>
            <div>
              <span className="font-serif text-lg font-semibold tracking-tight text-[#2A1C13]">
                StudyFlow
              </span>
              <span className="ml-2 hidden text-xs font-medium text-[#6B5344] sm:inline">
                Voice-First Adaptive Learning Companion
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/signup">
                <span>Get started</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Badge variant="secondary" className="px-3 py-1 text-xs">
              CBSE · ICSE · State Boards · JEE · NEET · UPSC · University
            </Badge>

            <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-[#2A1C13] sm:text-5xl">
              Most study tools hand out answers.{' '}
              <span className="text-[#B56532]">
                StudyFlow listens to how you think.
              </span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[#6B5344] sm:text-lg">
              Reason aloud through Physics, Mathematics, Organic Chemistry, or GS
              questions in English, Hinglish, Manglish, Tanglish, or your
              preferred language. StudyFlow spots formula slips and conceptual
              gaps—offering Socratic hints without interrupting natural thinking
              pauses.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild size="lg">
                <Link href="/signup">
                  <span>Create student account</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/login">Sign in to workspace</Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#6B5344]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4A6B50]/25 bg-[#F1F5F0] px-3 py-1 font-medium text-[#4A6B50]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Explicit microphone control · Zero secret recording
              </span>
              <span className="font-mono">
                4 Thinking Modes · SM-2 Spaced Revision · Grounded PDF RAG
              </span>
            </div>
          </div>

          {/* Example Socratic Dialogue Illustration Card (Non-metric product explanation) */}
          <div className="lg:col-span-5">
            <Card className="border-[#E6DDD0] bg-[#FFFDF9] shadow-warm-lg">
              <CardHeader className="border-b border-[#E6DDD0]/80 bg-[#F3ECE1]/55">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="bg-[#FFFDF9] font-mono text-[11px]">
                    Deep Think-Aloud Mode
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6B50]">
                    <Mic className="h-3.5 w-3.5" />
                    Socratic Co-Pilot
                  </span>
                </div>
                <CardTitle className="pt-2 font-serif text-base">
                  Rotational Mechanics — Solid Cylinder vs Thin Ring
                </CardTitle>
                <CardDescription>
                  How StudyFlow guides independent problem solving without
                  giving away the final answer:
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                <div className="rounded-xl border border-[#E6DDD0] bg-[#FAF6F0] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B5344]">
                    Student reasoning aloud
                  </p>
                  <p className="mt-1 font-serif text-sm italic leading-relaxed text-[#2A1C13]">
                    &ldquo;I think I should use the moment of inertia formula{' '}
                    <span className="font-mono not-italic text-[#3D281A]">
                      I = MR²
                    </span>{' '}
                    for the rolling solid cylinder, but something doesn&apos;t
                    seem right...&rdquo;
                  </p>
                </div>

                <div className="rounded-xl border border-[#4A6B50]/30 bg-[#F1F5F0] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4A6B50]">
                    StudyFlow directional hint
                  </p>
                  <p className="mt-1 font-serif text-sm leading-relaxed text-[#2A1C13]">
                    Good instinct pausing there—where is the mass distributed in
                    a solid cylinder compared to a hollow thin ring where all
                    mass sits at radius{' '}
                    <span className="font-mono text-[#3D281A]">R</span>?
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Core Capabilities Grid */}
        <section className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="bg-[#FFFDF9]">
            <CardHeader>
              <Brain className="mb-2 h-5 w-5 text-[#B56532]" />
              <CardTitle className="text-base">Four Thinking Modes</CardTitle>
              <CardDescription>
                Switch between Cohesive, Deep Think-Aloud, Creative Ideation, and
                quiet Solo Focus with per-question time budgets.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-[#FFFDF9]">
            <CardHeader>
              <NotebookPen className="mb-2 h-5 w-5 text-[#B56532]" />
              <CardTitle className="text-base">
                Notes &amp; Mistake Tracker
              </CardTitle>
              <CardDescription>
                Turn misconceptions, formula slips, and careless errors into
                structured takeaways and targeted revision questions.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-[#FFFDF9]">
            <CardHeader>
              <Headphones className="mb-2 h-5 w-5 text-[#B56532]" />
              <CardTitle className="text-base">Audio Flashcard Drill</CardTitle>
              <CardDescription>
                Practice active recall hands-free with SM-2 spaced repetition,
                countdown timers, and spoken answer evaluation.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-[#FFFDF9]">
            <CardHeader>
              <FileText className="mb-2 h-5 w-5 text-[#B56532]" />
              <CardTitle className="text-base">Grounded Study Docs</CardTitle>
              <CardDescription>
                Upload textbooks, class notes, and PDFs for chapter summaries,
                formula extraction, and page-cited Q&amp;A.
              </CardDescription>
            </CardHeader>
          </Card>
        </section>
      </main>
    </div>
  );
}
