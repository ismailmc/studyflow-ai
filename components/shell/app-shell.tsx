'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { LogOut } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { MotionProvider } from './motion-provider';
import { Sidebar, type ShellUserSummary } from './sidebar';
import { TopBar } from './top-bar';

const SIDEBAR_STORAGE_KEY = 'studyflow.sidebar.collapsed';

interface AppShellProps {
  user: ShellUserSummary | null;
  children: React.ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (stored === 'true') {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors in restricted privacy contexts
    }
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleToggleCollapse = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  return (
    <MotionProvider>
      <div className="flex min-h-screen w-full bg-paper-texture text-[#2A1C13]">
      {/* Desktop Sticky Collapsible Sidebar */}
      <div className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0">
        <Sidebar
          collapsed={collapsed}
          onToggleCollapse={handleToggleCollapse}
          user={user}
        />
      </div>

      {/* Mobile Slide-Over Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="flex w-[290px] flex-col p-0 bg-[#F3ECE1]"
        >
          <SheetTitle className="sr-only">StudyFlow Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Navigate across Dashboard, Study, My Learning, Progress, and Settings
          </SheetDescription>
          <div className="flex-1 overflow-hidden">
            <Sidebar
              collapsed={false}
              user={user}
              isMobileDrawer
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
          <div className="border-t border-[#E6DDD0] p-3">
            <form action="/auth/signout" method="POST">
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="w-full justify-center text-[#6B5344] hover:text-[#2A1C13]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log out</span>
              </Button>
            </form>
          </div>
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onOpenMobileMenu={() => setMobileOpen(true)}
          user={user}
        />
        <main className="flex-1">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-[1380px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8 2xl:max-w-[1440px]"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
    </MotionProvider>
  );
}
