import React from "react";
import { PublicShell } from "@/components/layout/PublicShell";
import { CrescentButton, IsometricCubePattern } from "@/components/ui/GeometricMotifs";

export default function NotFoundPage() {
  return (
    <PublicShell>
      <section className="bg-[#001C48] text-white overflow-hidden">
        <div className="max-w-4xl mx-auto px-6 xl:px-8 py-24 sm:py-32 text-center">
          <p className="text-xs uppercase tracking-[0.26em] text-[#18D2D8] font-semibold">
            Error 404
          </p>
          <h1 className="mt-4 font-serif text-4xl sm:text-6xl font-normal">
            Page not found
          </h1>
          <p className="mt-5 text-base text-white/75 max-w-lg mx-auto">
            The resource you requested could not be located or may have moved within our
            chambers archive.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <CrescentButton href="/" variant="mint">
              Return Home
            </CrescentButton>
            <CrescentButton href="/insights" variant="outline">
              Explore Insights
            </CrescentButton>
          </div>
        </div>
        <IsometricCubePattern variant="hero" />
      </section>
    </PublicShell>
  );
}
