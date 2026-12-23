"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";

type ErrorStateProps = {
  reset: () => void;
};

export default function ErrorState({
  reset,
}: ErrorStateProps) {
  return (
    <section className="flex min-h-96 flex-col items-center justify-center px-6 py-16 text-center">
      <div className="rounded-full bg-red-100 p-5">
        <AlertTriangle
          size={40}
          className="text-red-600"
        />
      </div>

      <h1 className="mt-6 text-3xl font-bold">
        Something Went Wrong
      </h1>

      <p className="mt-4 max-w-md text-slate-600">
        We encountered an unexpected error while
        loading this page. Please try again.
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700"
        >
          <RefreshCw size={18} />
          Try Again
        </button>

        <Link
          href="/"
          className="rounded-lg border border-slate-300 bg-white px-6 py-3 font-medium hover:bg-slate-100"
        >
          Go Home
        </Link>
      </div>
    </section>
  );
}