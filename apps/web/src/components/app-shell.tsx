import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AppErrorBoundary } from "@/components/error-boundary";
import { m } from "@/paraglide/messages.js";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  return (
    <div className="bg-background text-foreground flex h-svh w-full overflow-hidden">
      <aside
        aria-label={m.sidebar_label()}
        className="border-sidebar-border bg-sidebar text-sidebar-foreground flex w-52 shrink-0 flex-col border-r"
      >
        <div className="border-sidebar-border flex h-10 shrink-0 items-center gap-2 border-b px-3.5">
          <span
            aria-hidden="true"
            className="relative flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] border-orange-500/80"
          >
            <span className="size-1.5 rounded-full bg-orange-500" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight">
            Oneport
          </span>
        </div>
        <div className="flex-1" />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="border-border bg-muted/40 flex h-10 shrink-0 items-center border-b" />

        <main className="bg-muted/30 min-h-0 flex-1 overflow-hidden">
          <AppErrorBoundary resetKeys={[pathname]} variant="section">
            <div className="h-full overflow-y-auto">{children}</div>
          </AppErrorBoundary>
        </main>
      </div>
    </div>
  );
}
