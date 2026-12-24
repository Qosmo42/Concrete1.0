"use client";

import React, { useRef } from "react";
import Image from "next/image";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowRight } from "@phosphor-icons/react";
import { DOUGH_SPRING, POP_SPRING, SILKY_EASE } from "@/components/motion-primitives";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

export function HeroSection() {
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const bgY = useTransform(scrollYProgress, [0, 1], ["0%", "18%"]);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1.02, 1.12]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, -28]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.25]);

  return (
    <section
      ref={heroRef}
      className="relative flex min-h-[calc(100dvh-72px)] items-end overflow-hidden bg-plum md:items-center"
    >
      {/* Full-bleed parallax background photograph */}
      <motion.div
        style={{ y: bgY, scale: bgScale }}
        className="pointer-events-none absolute inset-0"
      >
        <Image
          src="/images/hero-donuts.jpg"
          alt="Koleksi donat brioche Donat Tempo di atas piring keramik"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center brightness-[0.88] contrast-[1.06] saturate-[1.12]"
        />
      </motion.div>

      {/* Rich Deep Plum editorial scrim for crisp cream typography */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#24131F]/92 via-[#331B2B]/65 to-[#24131F]/35 md:bg-gradient-to-r md:from-[#261420]/94 md:via-[#3A2031]/74 md:to-transparent"
      />

      <motion.div
        style={{ y: copyY, opacity: copyOpacity }}
        className="relative z-10 mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 md:py-20 lg:px-8"
      >
        <div className="max-w-xl">
          {/* Authentic brand wordmark with smiling tempo arc */}
          <div className="mb-6 inline-flex flex-col items-start">
            <motion.span
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: SILKY_EASE }}
              className="text-xs font-medium tracking-[0.28em] text-[#E6CFA9] lowercase"
            >
              dapur brioche cipete
            </motion.span>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...DOUGH_SPRING, delay: 0.08 }}
              className="mt-2 font-display text-5xl font-bold leading-[1.02] tracking-tight text-[#F7F1E7] sm:text-6xl lg:text-[4.25rem]"
            >
              donat temp
              <motion.span
                aria-label="o"
                initial={{ scale: 0.2, rotate: -90, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ ...POP_SPRING, delay: 0.26 }}
                whileHover={{ scale: 1.15 }}
                className="relative inline-block size-[0.66em] translate-y-[0.02em] rounded-full border-[0.21em] border-[#F7F1E7] align-baseline"
              />
            </motion.h1>

            <svg
              width="148"
              height="24"
              viewBox="0 0 148 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="mt-2.5 overflow-visible text-[#D8BE95]"
            >
              <motion.path
                d="M4 3C28 21 120 21 144 3"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.32, ease: SILKY_EASE }}
              />
              <motion.circle
                cx="74"
                cy="16.5"
                r="4"
                fill="#F7F1E7"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...POP_SPRING, delay: 0.72 }}
              />
            </svg>
          </div>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.22, ease: SILKY_EASE }}
            className="max-w-[42ch] text-base leading-relaxed text-[#F2E9DD]/92 sm:text-lg"
          >
            Digoreng hangat setiap tiga jam dari adonan kentang fermentasi 18
            jam. Tersedia satuan atau kotak bingkisan.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...DOUGH_SPRING, delay: 0.36 }}
            className="mt-8 flex flex-wrap items-center gap-3.5"
          >
            <motion.a
              href="#box-builder"
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={POP_SPRING}
              className={cn(
                buttonVariants({ size: "lg" }),
                "bg-[#F7F1E7] text-[#2A1724] hover:bg-[#EFE4D4]"
              )}
            >
              <span>Susun Box</span>
              <ArrowRight size={17} weight="bold" aria-hidden="true" />
            </motion.a>
            <motion.a
              href="#menu"
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={POP_SPRING}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "border-[#F7F1E7]/45 bg-[#2A1724]/35 text-[#F7F1E7] hover:border-[#F7F1E7] hover:bg-[#F7F1E7]/15"
              )}
            >
              Lihat Menu
            </motion.a>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}
