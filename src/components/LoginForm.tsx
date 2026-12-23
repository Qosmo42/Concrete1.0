
"use client";

import { useActionState } from "react";
import Link from "next/link";

import {
  Mail,
  LockKeyhole,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { loginAction } from "@/actions/auth";

type Props = {
  next?: string;
};

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function LoginForm({
  next,
}: Props) {
  const [state, formAction, pending] =
    useActionState(loginAction, {});

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-slate-900">
          Welcome back
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Sign in to your CampusMart account
        </p>
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle
            size={18}
            className="mt-0.5 shrink-0"
          />

          <span>{state.error}</span>
        </div>
      )}

      <form
        action={formAction}
        className="space-y-4"
      >
        <input
          type="hidden"
          name="next"
          value={next ?? ""}
        />

        <fieldset
          disabled={pending}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="email"
              className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700"
            >
              <Mail size={16} />
              Email address
            </label>

            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="student@example.com"
              required
              maxLength={254}
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700"
            >
              <LockKeyhole size={16} />
              Password
            </label>

            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              required
              maxLength={72}
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? (
              <>
                <LoaderCircle
                  size={18}
                  className="animate-spin"
                />
                Signing in...
              </>
            ) : (
              "Sign In"
            )}
          </button>
        </fieldset>
      </form>

      <p className="text-center text-sm text-slate-600">
        Don&apos;t have an account?{" "}
        <Link
          href="/register"
          className="font-semibold text-blue-600 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
