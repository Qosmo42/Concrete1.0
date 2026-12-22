"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, MessageCircle } from "lucide-react";
import { HERO_SLIDES } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";
import { EDITORIAL_EASE } from "./MotionPrimitives";

const SLIDE_INTERVAL_MS = 6500;

export function HeroSection() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const slide = HERO_SLIDES[index];

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [paused]);

  const handlePrev = () =>
    setIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  const handleNext = () => setIndex((prev) => (prev + 1) % HERO_SLIDES.length);

  return (
    <section
      className="relative overflow-hidden bg-[var(--bg-canvas)] pt-10 pb-20 lg:pt-16 lg:pb-28"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left Editorial Column */}
          <div className="lg:col-span-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={slide.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.55, ease: EDITORIAL_EASE }}
              >
                <div className="flex items-center gap-3 text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  <span className="tabular-nums">0{index + 1} / 0{HERO_SLIDES.length}</span>
                  <span className="h-[1px] w-8 bg-[var(--accent-cobalt)]/40" />
                  <span>{slide.eyebrow}</span>
                </div>

                <h1 className="mt-6 font-display text-5xl font-medium leading-[1.04] tracking-[-0.02em] text-[var(--ink-navy)] sm:text-6xl lg:text-[4.15rem]">
                  {slide.headline}
                  <br />
                  <span className="italic text-[var(--accent-cobalt)]">
                    {slide.italicWord}
                  </span>
                </h1>

                <p className="mt-6 max-w-md text-lg leading-relaxed text-[var(--ink-slate)]">
                  {slide.subline}
                </p>

                <div className="mt-10 flex flex-wrap items-center gap-4">
                  <Link
                    href={slide.primaryCta.href}
                    className="inline-flex items-center gap-2.5 rounded-full bg-[var(--ink-navy)] px-7 py-3.5 text-sm tracking-[0.03em] text-white transition-all duration-300 hover:bg-[var(--accent-cobalt)]"
                  >
                    <span>{slide.primaryCta.label}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>

                  <a
                    href={buildGeneralWhatsAppUrl(slide.secondaryCta.topic)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-white px-6 py-3.5 text-sm tracking-[0.03em] text-[var(--ink-navy)] transition-all duration-300 hover:border-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
                  >
                    <MessageCircle className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    <span>{slide.secondaryCta.label}</span>
                  </a>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Minimal Architectural Slide Controls */}
            <div className="mt-12 flex items-center gap-6 border-t border-[var(--border-hairline)] pt-7 lg:mt-16">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrev}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
                  aria-label="Previous slide"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-hairline)] text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-navy)] hover:bg-[var(--bg-ice)]"
                  aria-label="Next slide"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-1 items-center gap-2.5">
                {HERO_SLIDES.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    className="group relative h-6 flex-1 py-2.5 focus:outline-none"
                    aria-label={`View slide ${i + 1}: ${item.eyebrow}`}
                  >
                    <span className="block h-[2px] w-full bg-[var(--border-hairline)] overflow-hidden">
                      {i === index && (
                        <motion.span
                          key={`progress-${index}-${paused}`}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: paused ? 0 : SLIDE_INTERVAL_MS / 1000,
                            ease: "linear",
                          }}
                          className="block h-full w-full origin-left bg-[var(--ink-navy)]"
                        />
                      )}
                      {i < index && (
                        <span className="block h-full w-full bg-[var(--ink-navy)]/50" />
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Architectural Visual Stage */}
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-ice)]">
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={slide.id}
                    initial={{ opacity: 0, scale: 1.045 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.99 }}
                    transition={{ duration: 0.8, ease: EDITORIAL_EASE }}
                    className="absolute inset-0"
                  >
                    <Image
                      src={slide.image}
                      alt={slide.eyebrow}
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 58vw"
                      className="object-cover"
                    />
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Clean Frosted Bottom Spec Bar */}
              <div className="flex items-center justify-between gap-4 border-t border-[var(--border-hairline)] bg-white/95 px-6 py-4 backdrop-blur-sm">
                <p className="truncate text-xs tracking-[0.12em] text-[var(--ink-slate)] uppercase">
                  {slide.specCaption}
                </p>
                <Link
                  href="/shop"
                  className="shrink-0 text-xs font-medium tracking-[0.08em] text-[var(--accent-cobalt)] uppercase transition-colors hover:text-[var(--ink-navy)]"
                >
                  Full Catalog →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
