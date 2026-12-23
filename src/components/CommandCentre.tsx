"use client";

import Image from "next/image";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { A } from "./ui";
import { ArrowRight, ArrowUpRight } from "./icons";

/* Local fictional simulation, mirrored from the live site: no API, storage or real business operations. */
const MODES = {
  retail: {
    tab: "Retail",
    title: "Retail overview",
    labels: ["Orders", "Sales", "Units in stock"],
    base: [12, 348, 48],
    delta: [1, 24, -1],
    money: [1],
    chart: "Orders this week",
    event: "New online order",
    detail: "Amber candle · £24",
    action: "Simulate an order",
    done: "Order received · sales and stock updated.",
    image: "edenpurls-clean-preview.webp",
    href: "/industries/retail",
    cap: 48,
  },
  booking: {
    tab: "Bookings",
    title: "Booking diary",
    labels: ["Appointments", "Slots left", "Requests"],
    base: [8, 6, 3],
    delta: [1, -1, 0],
    money: [] as number[],
    chart: "Appointments this week",
    event: "Appointment request",
    detail: "Consultation · 14:00",
    action: "Confirm a sample booking",
    done: "Booking confirmed · one fewer available slot.",
    image: "atelier-elan-home.webp",
    href: "/industries/salon",
    cap: 6,
  },
  trades: {
    tab: "Trades",
    title: "Job pipeline",
    labels: ["New enquiries", "Quotes sent", "Scheduled jobs"],
    base: [5, 3, 4],
    delta: [1, 0, 0],
    money: [] as number[],
    chart: "Enquiries this week",
    event: "New job enquiry",
    detail: "Kitchen renovation · callback",
    action: "Receive an enquiry",
    done: "New enquiry added to the sample pipeline.",
    image: "forge-field-home.webp",
    href: "/industries/trades",
    cap: 100,
  },
  food: {
    tab: "Takeaway",
    title: "Kitchen overview",
    labels: ["Orders", "Sales", "In kitchen"],
    base: [18, 426, 4],
    delta: [1, 18, 1],
    money: [1],
    chart: "Orders this week",
    event: "New collection order",
    detail: "Pizza order · £18",
    action: "Simulate a food order",
    done: "Order received · kitchen queue and sales updated.",
    image: "hearth-slice-clean-preview.webp",
    href: "/industries/hospitality",
    cap: 100,
  },
};
type Mode = keyof typeof MODES;
const BARS = [34, 58, 45, 72, 61, 88, 70];
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

export default function CommandCentre() {
  const [mode, setMode] = useState<Mode>("retail");
  const [count, setCount] = useState(0);
  const reduce = useReducedMotion();
  const m = MODES[mode];
  const capped = count >= m.cap;
  const status = capped
    ? "Sample capacity reached. Reset to try again."
    : count
      ? m.done
      : "Try an action to see the system update.";

  return (
    <div className="panel relative p-4 sm:p-5" aria-label="BDS command centre, a fictional simulation" role="group">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink-2">
          BDS / Command centre <span className="ml-2 rounded-full border border-iron px-2 py-0.5 text-xs text-ink-3">Simulation</span>
        </p>
        <span className="flex items-center gap-2 text-xs font-medium text-ok">
          <span className="relative inline-flex h-2 w-2 rounded-full bg-ok" aria-hidden /> Demo online
        </span>
      </div>

      <div className="seg mt-4" role="group" aria-label="Business type">
        {(Object.keys(MODES) as Mode[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={mode === k}
            onClick={() => {
              setMode(k);
              setCount(0);
            }}
          >
            {MODES[k].tab}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_9.5rem]">
        <div className="rounded-2xl border border-iron bg-ground p-4">
          <p className="text-xs font-semibold text-ink-3">Your business / today</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h3
              key={m.title}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.12 } }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-1 font-display text-2xl font-bold tracking-tight"
            >
              {m.title}
            </motion.h3>
          </AnimatePresence>

          <dl className="mt-4 grid grid-cols-3 gap-2">
            {m.labels.map((l, i) => {
              const n = m.base[i] + count * m.delta[i];
              const v = (m.money.includes(i) ? "£" : "") + n.toLocaleString("en-GB");
              const changed = count > 0 && m.delta[i] !== 0;
              return (
                <div key={l} className="rounded-xl border border-iron bg-panel px-3 py-2.5">
                  <dt className="text-[0.78rem] leading-tight text-ink-3">{l}</dt>
                  <dd className="tabular mt-1 flex items-baseline gap-1.5 overflow-hidden font-display text-[1.6rem] font-bold leading-none">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={v}
                        initial={reduce ? false : { y: "100%", opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={reduce ? undefined : { y: "-100%", opacity: 0 }}
                        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                        className="inline-block"
                      >
                        {v}
                      </motion.span>
                    </AnimatePresence>
                    {changed && (
                      <span className="text-xs font-semibold text-ink-3">
                        {m.delta[i] > 0 ? "+" : "−"}
                        {(m.money.includes(i) ? "£" : "") + Math.abs(m.delta[i] * count)}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>

          <div className="mt-3 grid gap-2 sm:grid-cols-[1.3fr_1fr]">
            <figure className="rounded-xl border border-iron bg-panel p-3">
              <figcaption className="flex justify-between text-[0.78rem] text-ink-3">
                <span>{m.chart}</span>
                <span>Sample data</span>
              </figcaption>
              <div className="mt-2 flex h-20 items-end gap-1.5" aria-hidden>
                {BARS.map((b, i) => (
                  <motion.span
                    key={i}
                    className="flex-1 rounded-t-[4px]"
                    style={{ background: i === 6 ? "var(--grad)" : "var(--color-iron)" }}
                    animate={{ height: `${Math.min(100, b + (i === 6 ? count * 5 : 0))}%` }}
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 26 }}
                  />
                ))}
              </div>
              <div className="mt-1 flex gap-1.5 text-center text-[0.7rem] text-ink-3" aria-hidden>
                {DAYS.map((d, i) => (
                  <span key={i} className="flex-1">
                    {d}
                  </span>
                ))}
              </div>
            </figure>
            <div className="rounded-xl border border-iron bg-panel p-3">
              <p className="text-[0.78rem] font-semibold text-ink-3">Customer activity</p>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={mode + count}
                  initial={reduce ? false : { opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ duration: 0.35 }}
                  className="mt-2"
                >
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ArrowUpRight size={15} className="text-link" />
                    {m.event}
                  </p>
                  <p className="text-sm text-ink-3">{m.detail}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary min-h-11 flex-1 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={capped}
              onClick={() => setCount((c) => c + 1)}
            >
              {m.action}
              <ArrowRight size={16} className="arrow" />
            </button>
            <button type="button" className="btn btn-secondary min-h-11" onClick={() => setCount(0)}>
              Reset
            </button>
          </div>
          <p className="mt-2 text-sm text-ink-3" role="status" aria-live="polite">
            {status}
          </p>
        </div>

        <div className="hidden flex-col sm:flex">
          <div className="device relative aspect-[9/17] w-full rounded-[22px] p-1.5" data-hang>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={m.image}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="relative h-full w-full overflow-hidden rounded-[17px]"
              >
                <Image
                  src={`/shots/${m.image}`}
                  alt={`Fictional ${mode} customer view`}
                  fill
                  sizes="160px"
                  className="object-cover object-top"
                />
              </motion.div>
            </AnimatePresence>
          </div>
          <p className="mt-2 text-center text-xs text-ink-3">Customer view</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-ink-3">Customer experience → Owner tools</span>
        <A to={m.href} className="textlink">
          Explore the full demo <ArrowUpRight size={15} />
        </A>
      </div>
    </div>
  );
}
