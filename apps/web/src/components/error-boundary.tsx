import { Button, buttonVariants } from "@oneport-gtm/ui/components/button";
import { cn } from "@oneport-gtm/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { RotateCcw, SearchX, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import type { FallbackProps } from "react-error-boundary";
import { ErrorBoundary as ReactErrorBoundary } from "react-error-boundary";

import { captureHandledError } from "@/observability/sentry";
import { m } from "@/paraglide/messages.js";

interface ErrorFallbackProps {
  error: unknown;
  reset: () => void;
}

interface ErrorStateProps extends ErrorFallbackProps {
  variant: "page" | "section";
}

interface AppErrorBoundaryProps {
  children: ReactNode;
  resetKeys?: unknown[];
  variant: "page" | "section";
}

const reloadPage = () => {
  window.location.reload();
};

const getErrorDetails = (error: unknown) => {
  if (error instanceof Error) {
    return {
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    message: typeof error === "string" ? error : m.error_unknown(),
    stack: undefined,
  };
};

function ErrorState({ error, reset, variant }: ErrorStateProps) {
  const reportedErrorRef = useRef<unknown>(null);
  const { message, stack } = getErrorDetails(error);
  const details = stack ?? message;
  const isPage = variant === "page";

  useEffect(() => {
    if (reportedErrorRef.current === error) {
      return;
    }

    reportedErrorRef.current = error;
    captureHandledError(error, { boundary: variant });
  }, [error, variant]);

  return (
    <div
      className={cn(
        "flex w-full items-center justify-center p-6",
        isPage ? "bg-muted/30 min-h-svh" : "h-full min-h-64"
      )}
      role="alert"
    >
      <section
        className={cn(
          "border-border bg-card text-card-foreground w-full max-w-md rounded-2xl border p-6 shadow-sm",
          isPage && "shadow-md"
        )}
      >
        <div className="flex items-start gap-4">
          <div className="bg-destructive/10 text-destructive flex size-10 shrink-0 items-center justify-center rounded-full">
            <TriangleAlert aria-hidden="true" className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1
              className={cn(
                "font-semibold tracking-tight",
                isPage ? "text-base" : "text-sm"
              )}
            >
              {m.error_title()}
            </h1>
            <p className="text-muted-foreground mt-1 text-xs leading-5">
              {m.error_description()}
            </p>
          </div>
        </div>

        {import.meta.env.DEV && details ? (
          <details className="border-border bg-muted/40 mt-4 rounded-lg border px-3 py-2 text-xs">
            <summary className="text-muted-foreground cursor-pointer font-medium select-none">
              {m.error_details()}
            </summary>
            <pre className="text-muted-foreground mt-2 max-h-40 overflow-auto font-mono text-[11px] leading-4 break-words whitespace-pre-wrap">
              {details}
            </pre>
          </details>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button
            className="rounded-lg"
            onClick={reset}
            size="sm"
            type="button"
          >
            <RotateCcw aria-hidden="true" />
            {m.common_retry()}
          </Button>
          <Button
            className="rounded-lg"
            onClick={reloadPage}
            size="sm"
            type="button"
            variant="outline"
          >
            {m.error_reload()}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function PageErrorFallback({ error, reset }: ErrorFallbackProps) {
  return <ErrorState error={error} reset={reset} variant="page" />;
}

export function SectionErrorFallback({ error, reset }: ErrorFallbackProps) {
  return <ErrorState error={error} reset={reset} variant="section" />;
}

function PageBoundaryFallback({ error, resetErrorBoundary }: FallbackProps) {
  return <PageErrorFallback error={error} reset={resetErrorBoundary} />;
}

function SectionBoundaryFallback({ error, resetErrorBoundary }: FallbackProps) {
  return <SectionErrorFallback error={error} reset={resetErrorBoundary} />;
}

export function AppErrorBoundary({
  children,
  resetKeys,
  variant,
}: AppErrorBoundaryProps) {
  const Fallback =
    variant === "page" ? PageBoundaryFallback : SectionBoundaryFallback;

  return (
    <ReactErrorBoundary FallbackComponent={Fallback} resetKeys={resetKeys}>
      {children}
    </ReactErrorBoundary>
  );
}

export function NotFoundFallback() {
  return (
    <div className="flex h-full min-h-64 items-center justify-center p-6">
      <section className="border-border bg-card text-card-foreground w-full max-w-md rounded-2xl border p-6 text-center shadow-sm">
        <div className="bg-muted text-muted-foreground mx-auto flex size-10 items-center justify-center rounded-full">
          <SearchX aria-hidden="true" className="size-5" />
        </div>
        <h1 className="mt-4 text-base font-semibold tracking-tight">
          {m.not_found_title()}
        </h1>
        <p className="text-muted-foreground mt-1 text-xs leading-5">
          {m.not_found_description()}
        </p>
        <Link
          className={cn(buttonVariants({ size: "sm" }), "mt-5 rounded-lg")}
          to="/"
        >
          {m.not_found_home()}
        </Link>
      </section>
    </div>
  );
}
