import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  PlusCircle,
  History,
  NotebookPen,
  AlertTriangle,
  Layers,
  Headphones,
  FileText,
  TrendingUp,
  Settings,
  Sparkles,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  exact?: boolean;
}

export interface NavGroup {
  id: 'dashboard' | 'study' | 'learning' | 'progress' | 'settings';
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    items: [
      {
        label: 'Overview',
        href: '/dashboard',
        icon: LayoutDashboard,
        description: 'Study progress & recent activity',
        exact: true,
      },
    ],
  },
  {
    id: 'study',
    title: 'Study',
    items: [
      {
        label: 'New Session',
        href: '/study/new',
        icon: PlusCircle,
        description: 'Start a think-aloud problem workspace',
        exact: true,
      },
      {
        label: 'Study History',
        href: '/study/history',
        icon: History,
        description: 'Past sessions & saved takeaways',
        exact: true,
      },
    ],
  },
  {
    id: 'learning',
    title: 'My Learning',
    items: [
      {
        label: 'Study Notes',
        href: '/learning/notes',
        icon: NotebookPen,
        description: 'Structured post-question takeaways',
      },
      {
        label: 'Mistake Tracker',
        href: '/learning/mistakes',
        icon: AlertTriangle,
        description: 'Conceptual & formula error log',
      },
      {
        label: 'Flashcards',
        href: '/learning/flashcards',
        icon: Layers,
        description: 'SM-2 spaced repetition decks',
        exact: true,
      },
      {
        label: 'Audio Drill',
        href: '/learning/flashcards/review',
        icon: Headphones,
        description: 'Voice-first flashcard revision',
      },
      {
        label: 'Study Documents',
        href: '/learning/documents',
        icon: FileText,
        description: 'Uploaded books, PDFs & RAG assistant',
      },
    ],
  },
  {
    id: 'progress',
    title: 'Progress',
    items: [
      {
        label: 'Learning Progress',
        href: '/progress',
        icon: TrendingUp,
        description: 'Mastery analytics & revision stats',
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    items: [
      {
        label: 'Settings',
        href: '/settings',
        icon: Settings,
        description: 'Profile, language, voice & privacy',
      },
    ],
  },
];

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function isActiveStudySessionRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/study/') &&
    pathname !== '/study/new' &&
    pathname !== '/study/history'
  );
}

export interface RouteMeta {
  groupTitle: string;
  pageTitle: string;
  icon: LucideIcon;
}

export function resolveRouteMeta(pathname: string): RouteMeta {
  if (isActiveStudySessionRoute(pathname)) {
    return {
      groupTitle: 'Study',
      pageTitle: 'Active Session Workspace',
      icon: Sparkles,
    };
  }

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isNavItemActive(pathname, item)) {
        return {
          groupTitle: group.title,
          pageTitle: item.label === 'Overview' ? 'Dashboard' : item.label,
          icon: item.icon,
        };
      }
    }
  }

  return {
    groupTitle: 'StudyFlow',
    pageTitle: 'Workspace',
    icon: LayoutDashboard,
  };
}
