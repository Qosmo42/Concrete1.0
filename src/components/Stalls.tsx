"use client";

import Image from "next/image";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { A } from "./ui";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "./icons";

const WORLDS = [
  { tab: "Essential", img: "/shots/essential-hero.webp", alt: "", brand: "Harbour Lane Grocer / A clear online presence", title: "Essential websites", text: "Premium five-page websites for small businesses. Try the fictional Harbour Lane Grocer.", price: "From £59/month", to: "/industries/essential", demo: "/demos/essential/" },
  { tab: "Retail", img: "/shots/toy-chest-home.webp", alt: "The Toy Chest actual fictional demo screenshot", brand: "The Toy Chest / Shop, rewards & multi-store stock", title: "Retail & online shops", text: "Explore The Toy Chest: a connected shop, app preview, stock, orders and rewards.", price: "From £99/month catalogue · £129/month shop", to: "/industries/retail", demo: "/demos/toy-chest/", extra: { label: "Also explore Edenpurls boutique", to: "/demos/retail/" } },
  { tab: "Trades", img: "/shots/forge-field-landscape.webp", alt: "", brand: "Forge & Field / From enquiry to job", title: "Trades & home services", text: "Generate enquiries, organise jobs and manage quotations.", price: "From £129/month full workflow", to: "/industries/trades", demo: "/demos/trades/" },
  { tab: "Hair & beauty", img: "/shots/atelier-elan-landscape.webp", alt: "", brand: "Atelier Élan / Your diary, connected", title: "Hair & beauty", text: "Online appointment requests and a shared staff diary.", price: "From £119/month", to: "/industries/salon", demo: "/demos/salon/" },
  { tab: "Pet care", img: "/shots/pet-demo-home.webp", alt: "Home from Home Pets actual fictional demo screenshot", brand: "Home from Home Pets / Bookings, shop & management", title: "Pet businesses & daycare", text: "Bookings, pet shop, stock scanner and owner tools.", price: "From £149/month", to: "/industries/pet", demo: "/demos/pet/" },
  { tab: "Takeaways", img: "/shots/hearth-poster.webp", alt: "", brand: "Hearth & Slice / From customer to kitchen", title: "Takeaways & hospitality", text: "Direct ordering, kitchen and delivery workflows.", price: "From £129/month collection", to: "/industries/hospitality", demo: "/takeaway/" },
  { tab: "Premium", img: "/shots/watchmaker-landscape.webp", alt: "", brand: "Watchmaker concept / Design that feels distinctive", title: "Luxury & premium", text: "Cinematic, distinctive websites for your brand.", price: "From £149/month", to: "/industries/premium", demo: "/industries/premium" },
  { tab: "Professional", img: "/shots/professional-demo-home.webp", alt: "Harbour Lane Advisory actual fictional demo screenshot", brand: "Harbour Lane Advisory / A focused enquiry journey", title: "Professional services", text: "A credible information and enquiry website.", price: "From £59/month essential scope", to: "/industries/professional", demo: "/demos/professional/" },
];

/** Eight stalls along one aisle. One is open at a time; all eight are listable. */
export default function Stalls() {
  const [i, setI] = useState(0);
  const [all, setAll] = useState(false);
  const reduce = useReducedMotion();
  const w = WORLDS[i];
  const go = (d: number) => setI((v) => (v + d + WORLDS.length) % WORLDS.length);

  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-ink-3">Choose a world</span>
        <span className="tabular font-semibold text-ink-3">
          0{i + 1} / 08
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" role="tablist" aria-label="Industries">
        {WORLDS.map((x, k) => (
          <button
            key={x.tab}
            role="tab"
            type="button"
            aria-selected={k === i}
            aria-controls="stall-panel"
            onClick={() => {
              setI(k);
              setAll(false);
            }}
            className={`group relative flex min-h-[4.25rem] flex-col justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
              k === i ? "border-ink bg-ink text-white" : "border-iron bg-panel hover:border-iron-strong"
            }`}
          >
            <span className={`tabular text-xs font-semibold ${k === i ? "text-white/70" : "text-ink-3"}`}>0{k + 1}</span>
            <span className="text-[0.95rem] font-semibold leading-tight">{x.tab}</span>
          </button>
        ))}
      </div>

      {!all ? (
        <div id="stall-panel" role="tabpanel" className="panel mt-6 overflow-hidden p-3 sm:p-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={i}
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -8, transition: { duration: 0.14 } }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="grid gap-6 lg:grid-cols-12"
            >
              <A to={w.to} className="relative block aspect-[16/10] overflow-hidden rounded-[14px] border border-iron lg:col-span-7">
                <Image src={w.img} alt={w.alt} fill sizes="(min-width:1024px) 720px, 100vw" className="object-cover object-top" />
                <span className="tabular absolute left-3 top-3 rounded-full bg-panel px-2.5 py-1 text-xs font-semibold">
                  0{i + 1} / Explore
                </span>
              </A>
              <div className="flex flex-col p-2 lg:col-span-5 lg:p-4">
                <p className="text-sm font-semibold text-ink-3">{w.brand}</p>
                <h3 className="display-md mt-2">{w.title}</h3>
                <p className="copy mt-3">{w.text}</p>
                <p className="tabular mt-4 font-semibold text-link">{w.price}</p>
                <A to={w.to} className="textlink mt-4 w-fit">
                  Explore solution <ArrowRight size={15} />
                </A>
                <div className="mt-auto flex flex-col gap-3 pt-8">
                  <A to={w.demo} className="btn btn-primary w-full">
                    Try the working demo
                    <ArrowUpRight size={17} className="arrow" />
                  </A>
                  {w.extra && (
                    <A to={w.extra.to} className="textlink w-fit text-sm">
                      {w.extra.label} <ArrowUpRight size={14} />
                    </A>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      ) : (
        <ul id="stall-panel" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORLDS.map((x, k) => (
            <li key={x.tab} className="panel-flat overflow-hidden">
              <div className="relative aspect-[16/10]">
                <Image src={x.img} alt={x.alt} fill sizes="320px" className="object-cover object-top" />
              </div>
              <div className="p-4">
                <p className="tabular text-xs font-semibold text-ink-3">0{k + 1}</p>
                <h3 className="font-display text-lg font-semibold">{x.title}</h3>
                <p className="tabular mt-1 text-sm font-semibold text-link">{x.price}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  <A to={x.to} className="textlink">
                    Explore solution
                  </A>
                  <A to={x.demo} className="textlink">
                    Try the working demo
                  </A>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => { setAll(false); go(-1); }}>
          <ArrowLeft size={16} /> <span className="hidden sm:inline">Previous</span>
          <span className="sr-only sm:hidden">Previous</span>
        </button>
        <button type="button" className="btn btn-secondary" aria-pressed={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show one" : "View all industries"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => { setAll(false); go(1); }}>
          <span className="hidden sm:inline">Next</span>
          <span className="sr-only sm:hidden">Next</span> <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
