
import type { Metadata } from "next";
import { Suspense } from "react";

import LoginForm from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "Login",
  description: "Sign in to your CampusMart account.",
};

type Props = {
  searchParams: Promise<{
    next?: string | string[];
  }>;
};

async function LoginContent({
  searchParams,
}: Props) {
  const params = await searchParams;

  const next =
    typeof params.next === "string"
      ? params.next
      : undefined;

  return <LoginForm next={next} />;
}

export default function LoginPage({
  searchParams,
}: Props) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          className="space-y-4 motion-safe:animate-pulse"
        >
          <div className="mx-auto h-8 w-48 rounded bg-slate-200" />

          <div className="h-12 rounded-lg bg-slate-200" />

          <div className="h-12 rounded-lg bg-slate-200" />

          <div className="h-12 rounded-lg bg-slate-200" />

          <span className="sr-only">
            Loading login form
          </span>
        </div>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
