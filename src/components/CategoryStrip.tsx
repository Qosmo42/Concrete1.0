"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Laptop,
  Monitor,
  Mouse,
  Network,
  Printer,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { CATEGORIES, CategoryItem } from "@/data/site";
import { Reveal, StaggerGrid, StaggerItem } from "./MotionPrimitives";

const ICON_MAP: Record<CategoryItem["icon"], React.ComponentType<{ className?: string }>> = {
  laptop: Laptop,
  printer: Printer,
  monitor: Monitor,
  network: Network,
  shield: ShieldCheck,
  zap: Zap,
  mouse: Mouse,
};

export function CategoryStrip() {
  return (
    <section className="bg-[var(--bg-canvas)] py-20 lg:py-28">
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        <Reveal>
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                Departments
              </p>
              <h2 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-[var(--ink-navy)] sm:text-4xl">
                Browse by Category
              </h2>
            </div>

            <Link
              href="/shop"
              className="group inline-flex items-center gap-2 text-sm text-[var(--ink-slate)] transition-colors hover:text-[var(--accent-cobalt)]"
            >
              <span>View all hardware</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </div>
        </Reveal>

        <StaggerGrid className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7">
          {CATEGORIES.map((category) => {
            const Icon = ICON_MAP[category.icon];
            return (
              <StaggerItem key={category.id}>
                <Link
                  href={`/shop?category=${category.id}`}
                  className="group flex h-full flex-col justify-between border border-[var(--border-hairline)] bg-white p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--accent-cobalt)]/50 hover:bg-[var(--bg-ice)]/60 hover:shadow-[0_14px_30px_-22px_rgba(8,21,41,0.25)]"
                >
                  <div className="inline-flex h-11 w-11 items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-ice)] text-[var(--ink-navy)] transition-colors duration-300 group-hover:border-[var(--accent-cobalt)] group-hover:bg-[var(--ink-navy)] group-hover:text-white">
                    <Icon className="h-5 w-5 stroke-[1.5]" />
                  </div>

                  <div className="mt-8">
                    <h3 className="font-display text-lg font-medium text-[var(--ink-navy)] transition-colors group-hover:text-[var(--accent-cobalt)]">
                      {category.shortLabel}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {category.countLabel}
                    </p>
                  </div>
                </Link>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </div>
    </section>
  );
}
