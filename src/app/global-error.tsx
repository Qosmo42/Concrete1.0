"use client";

import { ErrorFallback } from "./_components/error-fallback";
import "./globals.css";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <title>Kesalahan Aplikasi — Amir App</title>
        <ErrorFallback
          error={error}
          retry={retry}
          title="Kesalahan Sistem"
          description="Terjadi kesalahan fatal pada aplikasi. Silakan muat ulang atau kembali ke beranda."
          logLabel="[Global Error Boundary]:"
        />
      </body>
    </html>
  );
}
