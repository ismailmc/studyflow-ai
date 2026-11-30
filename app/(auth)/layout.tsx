import type { ReactNode } from 'react';
import Link from 'next/link';
import { BookOpen, Mic, Sparkles } from 'lucide-react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2A1C13] flex flex-col justify-between">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Link
          href="/"
          className="group inline-flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532] rounded-lg"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3D281A] text-[#FFFDF9] shadow-warm transition-colors group-hover:bg-[#B56532]">
            <BookOpen className="h-4 w-4" />
          </span>
          <div className="flex flex-col">
            <span className="font-sans text-base font-bold tracking-tight text-[#2A1C13]">
              StudyFlow
            </span>
            <span className="text-[11px] font-medium text-[#6B5344]">
              Adaptive Thinking Companion
            </span>
          </div>
        </Link>

        <div className="hidden sm:flex items-center gap-2 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] px-3.5 py-1.5 text-xs text-[#6B5344] shadow-warm">
          <Mic className="h-3.5 w-3.5 text-[#B56532]" />
          <span>Voice-first Socratic study workspace</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-6 py-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-10">
        {/* Left Column — Editorial Socratic Study Showcase */}
        <section className="hidden lg:flex flex-col justify-center space-y-7 pr-4">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[#E6DDD0] bg-[#F3ECE1] px-3 py-1 text-xs font-medium text-[#3D281A]">
            <Sparkles className="h-3.5 w-3.5 text-[#B56532]" />
            <span>Built for independent problem-solvers</span>
          </div>

          <div className="space-y-3">
            <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-[#2A1C13] xl:text-4xl">
              Most study tools hand out answers. StudyFlow listens to how you
              think.
            </h1>
            <p className="text-base leading-relaxed text-[#6B5344]">
              Reason aloud through tough derivations, numericals, and conceptual
              questions. StudyFlow spots subtle misconceptions and nudges you
              forward—without spoiling your momentum.
            </p>
          </div>

          {/* Sample Reasoning Dialogue Card */}
          <div className="rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] p-5 shadow-warm space-y-3.5">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5344]">
                Student Think-Aloud · Rotational Mechanics
              </span>
              <p className="font-serif text-sm italic leading-relaxed text-[#2A1C13]">
                &ldquo;I think I should use the moment of inertia formula MR²,
                but something doesn&apos;t seem right for a solid rod rotating
                about its end.&rdquo;
              </p>
            </div>

            <div className="rounded-lg border border-[#C6D8C8] bg-[#F1F5F0] px-3.5 py-2.5 text-xs leading-relaxed text-[#2F4B34]">
              <span className="font-semibold text-[#4A6B50]">
                Socratic Hint:{' '}
              </span>
              Good catch—MR² treats all mass at distance R from the axis. Where
              is the mass distributed along a uniform rod of length L?
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1 text-xs text-[#6B5344]">
            {[
              'CBSE & ICSE',
              'State Boards',
              'JEE & NEET',
              'UPSC',
              'University',
              'English · Hinglish · Manglish · Tanglish',
            ].map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-[#E6DDD0] bg-[#F3ECE1]/70 px-2.5 py-1 font-medium text-[#3D281A]"
              >
                {tag}
              </span>
            ))}
          </div>
        </section>

        {/* Right Column — Auth Card */}
        <section className="mx-auto w-full max-w-md lg:max-w-none">
          <div className="rounded-2xl border border-[#E6DDD0] bg-[#FFFDF9] p-6 shadow-warm-md sm:p-8">
            {children}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mx-auto w-full max-w-6xl px-6 py-5 text-center text-xs text-[#6B5344] sm:text-left">
        <p>
          Privacy-first voice study · Microphone active only when explicitly
          enabled by you.
        </p>
      </footer>
    </div>
  );
}
