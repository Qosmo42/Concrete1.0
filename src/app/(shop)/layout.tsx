
import { Suspense, type ReactNode } from "react";

import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SearchBox from "@/components/SearchBox";

export default function ShopLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <div className="border-b border-slate-200 bg-slate-50 px-6 py-4">
        <div className="mx-auto max-w-7xl">
          <Suspense
            fallback={
              <div className="h-11 w-full animate-pulse rounded-lg bg-slate-200" />
            }
          >
            <SearchBox />
          </Suspense>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
        {children}
      </main>

      <Footer />
    </div>
  );
}
