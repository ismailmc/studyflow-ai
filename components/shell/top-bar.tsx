'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChevronRight,
  GraduationCap,
  LogOut,
  Menu,
  Plus,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { resolveRouteMeta } from './nav-config';
import type { ShellUserSummary } from './sidebar';

interface TopBarProps {
  onOpenMobileMenu: () => void;
  user: ShellUserSummary | null;
}

export function TopBar({ onOpenMobileMenu, user }: TopBarProps) {
  const pathname = usePathname();
  const routeMeta = resolveRouteMeta(pathname);

  const displayName =
    user?.fullName?.trim() ||
    (user?.email ? user.email.split('@')[0] : null);
  const examBadge = [user?.boardOrExam, user?.classOrYear]
    .filter(Boolean)
    .join(' · ');

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E6DDD0] bg-[#FAF6F0]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: Mobile Trigger + Section Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="h-9 w-9 shrink-0 lg:hidden"
        >
          <Menu className="h-4 w-4 text-[#2A1C13]" />
        </Button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden font-medium text-[#6B5344] sm:inline">
            {routeMeta.groupTitle}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="hidden h-3.5 w-3.5 shrink-0 text-[#6B5344]/60 sm:inline"
          />
          <h1 className="truncate font-semibold tracking-tight text-[#2A1C13] sm:text-base">
            {routeMeta.pageTitle}
          </h1>
        </div>
      </div>

      {/* Right: Student / Exam Badge, Quick + New Session CTA, Logout */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
        {(displayName || examBadge) && (
          <div className="hidden items-center gap-2 rounded-full border border-[#E6DDD0] bg-[#FFFDF9] px-3 py-1 shadow-warm md:flex">
            <GraduationCap className="h-3.5 w-3.5 text-[#B56532]" />
            {displayName && (
              <span className="max-w-[140px] truncate text-xs font-medium text-[#2A1C13]">
                {displayName}
              </span>
            )}
            {examBadge && (
              <Badge
                variant="secondary"
                className="px-2 py-0 text-[11px] font-medium"
              >
                {examBadge}
              </Badge>
            )}
          </div>
        )}

        <Button asChild size="sm" className="h-9 px-3.5">
          <Link href="/study/new">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New Session</span>
            <span className="sm:hidden">New</span>
          </Link>
        </Button>

        <form action="/auth/signout" method="POST">
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-9 px-3 text-[#6B5344] hover:text-[#2A1C13]"
            title="Sign out of StudyFlow"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log out</span>
          </Button>
        </form>
      </div>
    </header>
  );
}
