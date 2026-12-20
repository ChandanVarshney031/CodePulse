"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import axios from "axios";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { MobileNav } from "@/components/layout/mobile-nav";
import { DashboardBreadcrumbs } from "@/components/layout/breadcrumbs";
import { CommandPalette } from "@/components/layout/command-palette";
import { ShortcutsModal } from "@/components/modals/shortcuts-modal";
import { PageTransition } from "@/components/animations/page-transition";
import { SessionTimeoutModal } from "@/components/feedback/session-timeout-modal";
import { useIsMobile } from "@/hooks/use-mobile";
import { useShortcuts } from "@/hooks/use-shortcuts";
import {
  clearAuthToken,
  useCurrentUser,
  useHasAuthToken,
} from "@/hooks/api/use-auth";
import { OfflineBanner } from "@/components/feedback/offline-banner";
import { BattleSocketProvider } from "@/components/providers/battle-socket-provider";
import { DashboardPageSkeleton } from "@/components/layout/dashboard-skeleton";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [retryState, setRetryState] = useState<{ attempt: number; secondsLeft: number }>({
    attempt: 0,
    secondsLeft: 2,
  });
  const isMobile = useIsMobile();
  const router = useRouter();
  const hasToken = useHasAuthToken();
  const { data: user, isLoading, isError, error, refetch } = useCurrentUser();
  const isUnauthorizedError =
    axios.isAxiosError(error) && error.response?.status === 401;
  const shouldAutoRetry = hasToken && isError && !isUnauthorizedError;

  const showShortcuts = useCallback(() => setShortcutsOpen(true), []);
  useShortcuts({
    onShowHelp: showShortcuts,
    disabled: shortcutsOpen || commandPaletteOpen,
  });

  useEffect(() => {
    if (!hasToken) {
      // During SSR hydration, useSyncExternalStore commits getServerSnapshot (false)
      // before switching to the client snapshot; verify localStorage before redirecting.
      try {
        if (
          localStorage.getItem("devbattle_session_active") === "1" ||
          Boolean(localStorage.getItem("devbattle_token"))
        ) {
          return;
        }
      } catch {
        // Proceed with redirect if storage is inaccessible
      }
      router.replace("/login");
    }
  }, [hasToken, router]);

  useEffect(() => {
    if (hasToken && isError && isUnauthorizedError) {
      clearAuthToken();
      router.replace("/login");
    }
  }, [hasToken, isError, isUnauthorizedError, router]);

  useEffect(() => {
    if (!shouldAutoRetry) {
      return;
    }

    const timer = window.setInterval(() => {
      setRetryState((prev) => {
        if (prev.secondsLeft > 1) {
          return { ...prev, secondsLeft: prev.secondsLeft - 1 };
        }
        const nextAttempt = prev.attempt + 1;
        const nextDelay = Math.min(30, Math.pow(2, Math.min(nextAttempt, 5)));
        return { attempt: nextAttempt, secondsLeft: nextDelay };
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [shouldAutoRetry]);

  useEffect(() => {
    if (shouldAutoRetry && retryState.attempt > 0) {
      void refetch();
    }
  }, [shouldAutoRetry, retryState.attempt, refetch]);

  const handleManualRetry = useCallback(() => {
    setRetryState({ attempt: 0, secondsLeft: 2 });
    void refetch();
  }, [refetch]);

  if (hasToken && isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2
          className="h-7 w-7 animate-spin text-primary"
          aria-label="Checking your session"
        />
      </div>
    );
  }

  if (!hasToken) {
    return (
      <div data-testid="dashboard-auth-skeleton" className="min-h-screen p-6">
        <DashboardPageSkeleton />
      </div>
    );
  }

  if (isError) {
    if (isUnauthorizedError) {
      return (
        <div data-testid="dashboard-auth-skeleton" className="min-h-screen p-6">
          <DashboardPageSkeleton />
        </div>
      );
    }
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center"
      >
        <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-foreground">
          Waking up backend...
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          We couldn&apos;t verify your session yet because the API server may be
          starting up or temporarily unreachable. Retrying automatically in{" "}
          <span className="font-mono font-semibold text-foreground">
            {retryState.secondsLeft}s
          </span>{" "}
          (attempt {retryState.attempt + 1}).
        </p>
        <button
          type="button"
          onClick={handleManualRetry}
          className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground"
        >
          Retry now
        </button>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <BattleSocketProvider>
      <div className="relative min-h-screen bg-background">
        {/* Sidebar */}
        <Sidebar />

        {/* Main content area — offset by sidebar width */}
        <motion.div
          className={cn(
            "flex min-h-screen flex-col transition-[margin] duration-300 ease-out",
            !isMobile && "ml-[256px]",
          )}
        >
          {/* Topbar */}
          <Topbar onOpenCommandPalette={() => setCommandPaletteOpen(true)} />

          {/* Page content */}
          <main className="flex-1 px-4 pt-6 pb-20 md:px-6 md:py-6 lg:px-8">
            <DashboardBreadcrumbs />
            <PageTransition>{children}</PageTransition>
          </main>
        </motion.div>

        {/* Mobile Bottom Navigation */}
        <MobileNav />
        <OfflineBanner />

        {/* Command Palette (global overlay) */}
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
        />

        {/* Keyboard Shortcuts Guide Modal */}
        <ShortcutsModal
          isOpen={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
        {/* Session Inactivity Timeout Warning Modal */}
        <SessionTimeoutModal />
      </div>
    </BattleSocketProvider>
  );
}
