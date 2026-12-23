import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 px-4 py-12">
      <Link
        href="/"
        className="mb-8 text-3xl font-bold text-blue-600"
      >
        CampusMart
      </Link>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
        {children}
      </div>

      <Link
        href="/"
        className="mt-6 text-sm text-slate-600 hover:text-blue-600"
      >
        ← Back to Home
      </Link>

      <p className="mt-8 text-center text-xs text-slate-500">
        &copy; 2026 CampusMart. All rights reserved.
      </p>
    </main>
  );
}