'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  BookOpenCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  NAV_GROUPS,
  isNavItemActive,
  isActiveStudySessionRoute,
} from './nav-config';

export interface ShellUserSummary {
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
  boardOrExam: string | null;
  classOrYear: string | null;
  educationLevel: string | null;
}

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  user: ShellUserSummary | null;
  isMobileDrawer?: boolean;
  onNavigate?: () => void;
}

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = name?.trim() || email?.trim() || 'SF';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  user,
  isMobileDrawer = false,
  onNavigate,
}: SidebarProps) {
  const pathname = usePathname();
  const inActiveSession = isActiveStudySessionRoute(pathname);
  const compact = collapsed && !isMobileDrawer;

  const displayName =
    user?.fullName?.trim() ||
    (user?.email ? user.email.split('@')[0] : 'Student');
  const academicContext = [user?.boardOrExam, user?.classOrYear]
    .filter(Boolean)
    .join(' · ');

  const activeNavLayoutId = isMobileDrawer
    ? 'studyflow-active-nav-mobile'
    : 'studyflow-active-nav';

  return (
    <motion.aside
      aria-label="Primary navigation"
      initial={false}
      animate={isMobileDrawer ? undefined : { width: compact ? 76 : 290 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className={cn(
        'flex h-full flex-col overflow-hidden bg-[#F3ECE1] text-[#2A1C13] select-none',
        isMobileDrawer
          ? 'w-full'
          : 'border-r border-[#E6DDD0]'
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-[#E6DDD0] px-4',
          compact ? 'justify-center px-2' : 'justify-between'
        )}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className={cn(
            'group flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]/35',
            compact && 'justify-center'
          )}
          title="StudyFlow Dashboard"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3D281A] text-[#FFFDF9] shadow-warm transition-transform duration-150 group-hover:scale-[1.02]">
            <BookOpenCheck className="h-5 w-5 text-[#F3ECE1]" />
          </div>
          {!compact && (
            <div className="flex flex-col leading-tight">
              <span className="font-serif text-[17px] font-semibold tracking-tight text-[#2A1C13]">
                StudyFlow
              </span>
              <span className="text-[11px] font-medium text-[#6B5344]">
                Think Aloud · Master Deeply
              </span>
            </div>
          )}
        </Link>

        {!isMobileDrawer && !compact && onToggleCollapse && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="h-8 w-8 text-[#6B5344] hover:bg-[#E6DDD0]/60 hover:text-[#2A1C13]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Expand rail button when collapsed */}
      {!isMobileDrawer && compact && onToggleCollapse && (
        <div className="flex justify-center border-b border-[#E6DDD0]/60 py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="h-8 w-8 text-[#6B5344] hover:bg-[#E6DDD0]/60 hover:text-[#2A1C13]"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1">
            {!compact ? (
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B5344]">
                {group.title}
              </p>
            ) : (
              <div className="mx-auto my-1 h-px w-6 bg-[#E6DDD0]" />
            )}

            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(pathname, item);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={compact ? `${group.title}: ${item.label}` : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]/35',
                        compact && 'justify-center px-2 py-2.5',
                        active
                          ? 'font-semibold text-[#2A1C13]'
                          : 'font-medium text-[#6B5344] hover:bg-[#FFFDF9]/65 hover:text-[#2A1C13]'
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId={activeNavLayoutId}
                          aria-hidden="true"
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 34,
                          }}
                          className="absolute inset-0 rounded-xl border border-[#E6DDD0] bg-[#FFFDF9] shadow-warm"
                        >
                          {!compact && (
                            <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[#B56532]" />
                          )}
                        </motion.span>
                      )}
                      <Icon
                        className={cn(
                          'relative z-10 h-[18px] w-[18px] shrink-0 transition-colors',
                          active
                            ? 'text-[#B56532]'
                            : 'text-[#6B5344] group-hover:text-[#2A1C13]'
                        )}
                      />
                      {!compact && (
                        <span className="relative z-10 truncate">{item.label}</span>
                      )}
                    </Link>
                  </li>
                );
              })}

              {/* Highlight dynamic /study/[sessionId] route inside Study group */}
              {group.id === 'study' && inActiveSession && (
                <li>
                  <Link
                    href={pathname}
                    onClick={onNavigate}
                    title={compact ? 'Study: Active Session' : undefined}
                    aria-current="page"
                    className={cn(
                      'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#2A1C13]',
                      compact && 'justify-center px-2'
                    )}
                  >
                    <motion.span
                      layoutId={activeNavLayoutId}
                      aria-hidden="true"
                      transition={{
                        type: 'spring',
                        stiffness: 380,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-xl border border-[#B56532]/35 bg-[#FFFDF9] shadow-warm"
                    >
                      {!compact && (
                        <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-[#B56532]" />
                      )}
                    </motion.span>
                    <Sparkles className="relative z-10 h-[18px] w-[18px] shrink-0 text-[#B56532]" />
                    {!compact && (
                      <span className="relative z-10 flex items-center gap-2 truncate">
                        Active Session
                        <span className="h-2 w-2 rounded-full bg-[#4A6B50]" />
                      </span>
                    )}
                  </Link>
                </li>
              )}
            </ul>
          </div>
        ))}
      </nav>

      {/* Student Footer Card */}
      <div className="shrink-0 border-t border-[#E6DDD0] p-3">
        <Link
          href="/settings"
          onClick={onNavigate}
          title={compact ? `${displayName}${academicContext ? ` (${academicContext})` : ''}` : undefined}
          className={cn(
            'flex items-center gap-3 rounded-xl border border-[#E6DDD0]/80 bg-[#FFFDF9]/80 p-2.5 transition-colors hover:bg-[#FFFDF9]',
            compact && 'justify-center p-2'
          )}
        >
          <Avatar className="h-8 w-8 border-[#E6DDD0]">
            {user?.avatarUrl ? (
              <AvatarImage src={user.avatarUrl} alt={displayName} />
            ) : null}
            <AvatarFallback className="bg-[#3D281A] text-[11px] font-semibold text-[#FFFDF9]">
              {getInitials(user?.fullName, user?.email)}
            </AvatarFallback>
          </Avatar>

          {!compact && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#2A1C13]">
                {displayName}
              </p>
              {academicContext ? (
                <p className="truncate text-[11px] text-[#6B5344]">
                  {academicContext}
                </p>
              ) : (
                <Badge
                  variant="outline"
                  className="mt-0.5 h-4 px-1.5 text-[10px] font-normal"
                >
                  {user ? 'Complete profile' : 'Local preview'}
                </Badge>
              )}
            </div>
          )}
        </Link>
      </div>
    </motion.aside>
  );
}
