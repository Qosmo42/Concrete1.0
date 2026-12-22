"use client";

import { useEffect } from "react";
import Link from "next/link";

interface ErrorWithDigest {
  digest?: string;
}

function getErrorDigest(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = (error as ErrorWithDigest).digest;
    return typeof digest === "string" ? digest : undefined;
  }
  return undefined;
}

export interface ErrorFallbackProps {
  error: unknown;
  retry: () => void;
  title: string;
  description: string;
  logLabel?: string;
}

export function ErrorFallback({
  error,
  retry,
  title,
  description,
  logLabel = "[Error Boundary]:",
}: ErrorFallbackProps) {
  useEffect(() => {
    console.error(logLabel, error);
  }, [error, logLabel]);

  const digest = getErrorDigest(error);

  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-6 py-24 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-xs">
        <p className="text-sm font-semibold tracking-widest text-destructive uppercase">
          500
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          {description}
        </p>
        {digest ? (
          <p className="mt-3 font-mono text-xs text-muted-foreground">
            Ref: {digest}
          </p>
        ) : null}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Coba Lagi
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-6 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </main>
  );
}
