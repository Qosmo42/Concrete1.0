"use client";

import { useEffect } from "react";
import "./globals.css";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("CampusMart global error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center">
          <h1 className="text-4xl font-bold text-slate-900">
            Application Error
          </h1>

          <p className="mt-4 text-slate-600">
            CampusMart encountered an unexpected problem.
          </p>

          <button
            type="button"
            onClick={reset}
            className="mt-8 rounded-lg bg-blue-600 px-6 py-3 font-medium text-white"
          >
            Try Again
          </button>
        </main>
      </body>
    </html>
  );
}