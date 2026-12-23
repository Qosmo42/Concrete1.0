
"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  UserRound,
  Mail,
  LockKeyhole,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";

import { registerAction } from "@/actions/auth";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function RegisterForm() {
  const [state, formAction, pending] =
    useActionState(registerAction, {});

  function fieldError(field: string) {
    const message = state.errors?.[field]?.[0];

    if (!message) {
      return null;
    }

    return (
      <p className="mt-1 text-sm text-red-600">
        {message}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-slate-900">
          Create an account
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Join the CampusMart marketplace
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

      <form action={formAction} className="space-y-4">
        <fieldset
          disabled={pending}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="name"
              className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700"
            >
              <UserRound size={16} />
              Full name
            </label>

            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder="Enter your full name"
              required
              minLength={2}
              maxLength={100}
              className={inputClass}
            />

            {fieldError("name")}
          </div>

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

            {fieldError("email")}
          </div>

          <div>
            <label
              htmlFor="role"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Account type
            </label>

            <select
              id="role"
              name="role"
              defaultValue="BUYER"
              required
              className={inputClass}
            >
              <option value="BUYER">
                Buyer — Shop and reserve products
              </option>

              <option value="VENDOR">
                Vendor — Sell products
              </option>
            </select>

            {fieldError("role")}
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
              autoComplete="new-password"
              placeholder="At least 8 characters"
              required
              minLength={8}
              maxLength={72}
              className={inputClass}
            />

            {fieldError("password")}
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Confirm password
            </label>

            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              required
              minLength={8}
              maxLength={72}
              className={inputClass}
            />

            {fieldError("confirmPassword")}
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
                Creating account...
              </>
            ) : (
              "Create Account"
            )}
          </button>
        </fieldset>
      </form>

      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-semibold text-blue-600 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
