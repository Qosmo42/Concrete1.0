
import Link from "next/link";
import { Suspense } from "react";
import { ShoppingBag } from "lucide-react";

import NavLinks from "@/components/NavLinks";
import NavAuth from "@/components/NavAuth";

export default function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-sm">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xl font-bold text-blue-600"
        >
          <ShoppingBag size={24} />
          CampusMart
        </Link>

        <Suspense
          fallback={
            <div
              role="status"
              aria-label="Loading navigation"
              className="h-9 w-48 animate-pulse rounded-lg bg-slate-100"
            />
          }
        >
          <NavLinks />
        </Suspense>

        <Suspense
          fallback={
            <div
              role="status"
              aria-label="Checking authentication"
              className="h-9 w-32 animate-pulse rounded-lg bg-slate-100"
            />
          }
        >
          <NavAuth />
        </Suspense>
      </div>
    </header>
  );
}
