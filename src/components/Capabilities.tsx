"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Storefront, Rewards, Checkout, Overview } from "./StoreScreens";

const CAPS = [
  { tab: "Websites", no: "01 / DESIGN", title: "Your first impression. Reimagined.", text: "A beautiful, responsive website that gives your business its own unmistakable identity.", points: ["Mobile-friendly storefronts", "Distinctive visual design", "Clear customer journeys"] },
  { tab: "Apps", no: "02 / CONNECT", title: "Stay closer to your customers.", text: "A branded mobile experience that makes it easier for customers to return and discover what is new.", points: ["Customer apps", "Digital rewards concepts", "Useful opt-in updates"] },
  { tab: "Commerce", no: "03 / SELL", title: "Make buying feel effortless.", text: "Bring your products and services together in a clear shopping experience, with checkout suited to your business.", points: ["Product catalogues", "Retailer-controlled checkout", "Collection and delivery options"] },
  { tab: "Business tools", no: "04 / OPERATE", title: "Make the work behind it easier.", text: "Connect the customer experience to practical tools for managing your business, subject to agreed scope.", points: ["Order and booking workflows", "Stock and management tools", "Custom business software"] },
];

export default function Capabilities() {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  const c = CAPS[i];
  const screen = [<Storefront key="a" />, <Rewards key="b" />, <Checkout key="c" ordered={false} onOrder={() => {}} />, <Overview key="d" ordered={false} onReset={() => {}} />][i];

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:gap-6">
      <div className="lg:col-span-6">
        <p className="text-sm font-semibold text-ink-3">BDS / Connected devices · Illustrated mode</p>
        <div className="seg mt-4" role="tablist" aria-label="Capabilities">
          {CAPS.map((x, k) => (
            <button key={x.tab} type="button" role="tab" aria-selected={k === i} aria-controls="cap-panel" onClick={() => setI(k)}>
              {x.tab}
            </button>
          ))}
        </div>
        <div id="cap-panel" role="tabpanel" className="mt-8 min-h-[17rem]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={c.tab}
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -8, transition: { duration: 0.14 } }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="tabular text-sm font-semibold text-ink-3">{c.no}</p>
              <h3 className="display-md mt-3">{c.title}</h3>
              <p className="copy mt-4">{c.text}</p>
              <ul className="mt-5 space-y-2.5">
                {c.points.map((p) => (
                  <li key={p} className="flex gap-3 text-ink-2">
                    <span className="node node-live mt-[0.55em]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>
        </div>
        <p className="tabular mt-6 text-sm text-ink-3">
          0{i + 1} / 04 · Screens show illustrative demo data.
        </p>
      </div>

      <div className="lg:col-span-5 lg:col-start-8">
        <div className="device relative mx-auto aspect-[4/5] w-full max-w-md">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={i}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0, scale: 0.97, rotate: -1 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={reduce ? undefined : { opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              inert
            >
              {screen}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
