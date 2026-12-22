"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import { SOLUTIONS } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";
import { Reveal, StaggerGrid, StaggerItem } from "./MotionPrimitives";

export function SolutionsSection() {
  return (
    <section
      id="solutions"
      className="bg-[var(--bg-midnight)] py-24 text-[var(--ink-on-dark)] lg:py-32"
    >
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        <Reveal>
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="text-xs tracking-[0.2em] text-[var(--accent-glacier)] uppercase">
                Enterprise Scope
              </p>
              <h2 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-white sm:text-5xl">
                Technology Solutions
              </h2>
            </div>

            <p className="max-w-md text-base text-[var(--ink-on-dark-muted)]">
              End-to-end hardware supply and sizing for offices, institutions, and
              commercial sites.
            </p>
          </div>
        </Reveal>

        {/* Seamless 3×2 Architectural Hairline Grid */}
        <StaggerGrid className="mt-14 grid grid-cols-1 border-t border-l border-[var(--border-dark)] sm:grid-cols-2 lg:grid-cols-3">
          {SOLUTIONS.map((sol) => (
            <StaggerItem
              key={sol.number}
              className="group flex flex-col justify-between border-r border-b border-[var(--border-dark)] bg-[var(--bg-midnight)] p-8 transition-colors duration-400 hover:bg-[var(--bg-midnight-card)] lg:p-10"
            >
              <div>
                <span className="font-display text-sm tracking-[0.16em] text-[var(--accent-glacier)] tabular-nums">
                  {sol.number}
                </span>
                <h3 className="mt-6 font-display text-2xl font-medium text-white transition-colors group-hover:text-[var(--accent-glacier)]">
                  {sol.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--ink-on-dark-muted)]">
                  {sol.caption}
                </p>
              </div>

              <div className="mt-10 flex items-center justify-between border-t border-[var(--border-dark)] pt-5">
                <Link
                  href={`/shop?category=${sol.category}`}
                  className="inline-flex items-center gap-1.5 text-xs tracking-[0.1em] text-white/85 uppercase transition-colors hover:text-[var(--accent-glacier)]"
                >
                  <span>Browse</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>

                <a
                  href={buildGeneralWhatsAppUrl(sol.topic)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs tracking-[0.06em] text-[var(--ink-on-dark-muted)] transition-colors hover:text-white"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-[var(--accent-glacier)]" />
                  <span>Inquire</span>
                </a>
              </div>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </div>
    </section>
  );
}
