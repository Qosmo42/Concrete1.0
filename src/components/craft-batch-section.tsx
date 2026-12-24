"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import { BATCH_SCHEDULE } from "@/data/menu";
import { cn } from "cn";

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function CraftBatchSection() {
  const reduceMotion = useReducedMotion();
  const [nextBatchTime, setNextBatchTime] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const upcoming =
      BATCH_SCHEDULE.find((slot) => parseMinutes(slot.time) >= currentMinutes) ??
      BATCH_SCHEDULE[0];
    setNextBatchTime(upcoming.time);
  }, []);

  return (
    <section
      id="batch"
      className="scroll-mt-20 py-20 md:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Editorial intro paired with signature tempo pendulum */}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
              Ritme Goreng Harian
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              Seperti namanya, tempo kami ditentukan oleh fermentasi 18 jam dan
              empat waktu penggorengan terbatas setiap hari.
            </p>
          </div>

          {/* Signature swinging tempo pendulum motif */}
          <div
            aria-hidden="true"
            className="hidden md:flex flex-col items-center pb-1"
          >
            <svg
              width="124"
              height="36"
              viewBox="0 0 124 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="text-gold"
            >
              <path
                d="M12 6C30 28 94 28 112 6"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle
                cx="62"
                cy="25"
                r="5"
                className="tempo-pendulum-dot fill-primary dark:fill-gold"
              />
            </svg>
            <span className="mt-1 font-mono text-[10px] tracking-[0.2em] text-muted-foreground uppercase">
              empat batch harian
            </span>
          </div>
        </div>

        {/* Asymmetric editorial spread */}
        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <motion.figure
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-surface">
              <Image
                src="/images/craft-dough.jpg"
                alt="Tangan pembuat roti membentuk adonan donat brioche fermentasi di meja kayu"
                fill
                sizes="(max-width: 1024px) 100vw, 58vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3.5 text-sm leading-relaxed text-muted-foreground">
              Adonan kentang kukus dan mentega kultur dibentuk manual setiap
              subuh sebelum digoreng per batch.
            </figcaption>
          </motion.figure>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-between rounded-2xl bg-plum p-7 text-cream sm:p-8 lg:col-span-5"
          >
            <div>
              <h3 className="font-display text-2xl font-bold text-cream">
                Jadwal Batch Hangat
              </h3>
              <p className="mt-1.5 text-sm text-cream/80">
                Pesan sebelum jam batch untuk mendapatkan donat paling segar.
              </p>
            </div>

            <div className="mt-7 divide-y divide-cream/15">
              {BATCH_SCHEDULE.map((slot) => {
                const isNext = nextBatchTime === slot.time;
                return (
                  <div
                    key={slot.time}
                    className={cn(
                      "flex items-start gap-4 py-4 first:pt-0 last:pb-0",
                      isNext && "text-cream"
                    )}
                  >
                    <span
                      className={cn(
                        "font-mono text-base font-bold tabular-nums",
                        isNext ? "text-[#E6CFA9]" : "text-cream/85"
                      )}
                    >
                      {slot.time}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-cream">
                          {slot.title}
                        </p>
                        {isNext && (
                          <span className="rounded-full bg-[#E6CFA9] px-2.5 py-0.5 text-[10px] font-bold text-[#261420]">
                            Berikutnya
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-cream/75">
                        {slot.note}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>

          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-center rounded-2xl border border-gold/55 border-t-[3px] border-t-gold bg-surface/80 p-7 sm:p-9 lg:col-span-5"
          >
            <span className="mb-3 font-mono text-[10px] font-semibold tracking-[0.2em] text-primary-text uppercase">
              Adonan Inti
            </span>
            <h3 className="font-display text-2xl font-bold leading-snug text-foreground">
              Kentang kukus asli, tanpa pelembut buatan.
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Fermentasi dingin semalaman membangun serat brioche yang ringan,
              empuk sampai malam, dan tidak terasa berminyak.
            </p>
          </motion.div>

          <motion.figure
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-surface">
              <Image
                src="/images/gift-box.jpg"
                alt="Kotak kemasan donat putih matte berisi enam varian donat Donat Tempo"
                fill
                sizes="(max-width: 1024px) 100vw, 58vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3.5 text-sm leading-relaxed text-muted-foreground">
              Kotak makanan food-grade rapi untuk hantaran rumah maupun rapat
              kantor di seluruh Cirebon.
            </figcaption>
          </motion.figure>
        </div>
      </div>
    </section>
  );
}
