"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowRight, AlertCircle } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#001C48] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white shadow-2xl border border-[#D7E5EE] p-8 sm:p-10">
        <div className="text-center pb-6 border-b border-[#E5EEF4]">
          <div className="w-11 h-11 bg-[#001C48] text-[#9AF4EE] mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="mt-4 font-serif text-2xl tracking-[0.16em] uppercase text-[#001C48]">
            Crescent &amp; Co.
          </h1>
          <p className="mt-1 text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Administrator Sign In
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2"
            >
              Administrator Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@crescentandco.law"
              className="w-full h-11 px-4 border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full h-11 px-4 border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#7CEBE4] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <span>{loading ? "Signing In..." : "Access Dashboard"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E5EEF4] text-center">
          <Link
            href="/"
            className="text-xs text-[#4B5B73] hover:text-[#001C48] underline underline-offset-4"
          >
            Return to Public Website
          </Link>
        </div>
      </div>
    </div>
  );
}
