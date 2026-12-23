"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ProductArt } from "./StoreScreens";
import { ArrowLeft, ArrowRight } from "./icons";

const SECTORS = [
  { word: "MAKE.", name: "Retail & makers", brand: "willow & wick", title: "Make your collection impossible to miss.", desc: "Give your customers a beautiful place to discover products, browse your range and buy directly from you.", headline: "Made for little moments.", tint: "#e6f4f1", items: [["candle", "Amber candle", "£12.99"], ["mug", "Studio mug", "£14.99"], ["bag", "Market basket", "£19.99"]] },
  { word: "STYLE.", name: "Clothing", brand: "little & co.", title: "Give your style a stage.", desc: "Present your clothing collections with a clear product range, sizes and a branded customer journey.", headline: "Everyday, elevated.", tint: "#eeeafb", items: [["shirt", "Everyday tee", "£14.00"], ["tote", "Weekend tote", "£18.00"], ["box", "Gift set", "£25.00"]] },
  { word: "GLOW.", name: "Salons", brand: "atelier studio", title: "From inspiration to appointment.", desc: "Showcase services, treatments and booking tools that fit your day.", headline: "Make time for you.", tint: "#f9eaf1", items: [["bottle", "Hair care", "View service"], ["box", "Gift voucher", "View service"], ["bottle", "Consultation", "Enquire"]] },
  { word: "PLAY.", name: "Pet businesses", brand: "paws & co.", title: "Make their next adventure easier.", desc: "Present your products and services with clear collection or booking options.", headline: "For little adventures.", tint: "#e7f0f8", items: [["bottle", "Travel bottle", "£10.99"], ["tote", "Everyday carry bag", "£11.99"], ["box", "Pet gift box", "£18.99"]] },
  { word: "TASTE.", name: "Food & takeaway", brand: "hearth kitchen", title: "Bring your menu to life.", desc: "Let customers discover their favourites and explore direct ordering options.", headline: "Good food. Good mood.", tint: "#fbece3", items: [["pizza", "House pizza", "£11.99"], ["box", "Meal deal", "£15.99"], ["box", "Takeaway box", "View menu"]] },
];

export default function Showroom() {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  const s = SECTORS[i];
  const go = (d: number) => setI((v) => (v + d + SECTORS.length) % SECTORS.length);

  return (
    <div>
      <div className="seg" role="tablist" aria-label="Business type">
        {SECTORS.map((x, k) => (
          <button key={x.name} role="tab" type="button" aria-selected={k === i} aria-controls="showroom-panel" onClick={() => setI(k)}>
            {x.name}
          </button>
        ))}
      </div>

      <div id="showroom-panel" role="tabpanel" className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="relative overflow-hidden rounded-[22px] border border-iron-strong lg:col-span-7" style={{ background: s.tint }}>
          <div className="flex items-center justify-between px-5 pt-4 text-sm">
            <span className="font-semibold text-ink-2">BDS / Immersive showroom</span>
            <span className="tabular font-semibold text-ink-3">
              0{i + 1} / 05
            </span>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={s.word}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.4 }}
              className="relative px-5 pb-6"
            >
              <motion.p
                aria-hidden
                initial={reduce ? false : { y: "40%", opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-[clamp(4rem,13vw,9.5rem)] font-extrabold leading-[0.85] tracking-[-0.05em] text-ink/90"
              >
                {s.word}
              </motion.p>
              <div className="mt-4 rounded-2xl border border-iron bg-panel/90 p-4 sm:ml-auto sm:max-w-md">
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-bold">{s.brand}</span>
                  <span className="text-xs text-ink-3">Fictional design example</span>
                </div>
                <p className="mt-1 text-ink-2">{s.headline}</p>
                <ul className="mt-3 grid grid-cols-3 gap-2">
                  {s.items.map(([k, n, p], idx) => (
                    <motion.li
                      key={n}
                      initial={reduce ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.12 + idx * 0.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-xl border border-iron bg-panel p-2"
                    >
                      <ProductArt kind={k} className="mx-auto h-12 w-12" />
                      <p className="mt-1 truncate text-[0.75rem] font-semibold">{n}</p>
                      <p className="tabular text-[0.75rem] text-ink-3">{p}</p>
                    </motion.li>
                  ))}
                </ul>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="flex flex-col justify-center lg:col-span-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={s.name}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-sm font-semibold text-ink-3">{s.name}</p>
              <h3 className="display-md mt-2">{s.title}</h3>
              <p className="copy mt-4">{s.desc}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-6 flex gap-2">
            <button type="button" className="btn btn-secondary min-h-11 px-3" aria-label="Previous business" onClick={() => go(-1)}>
              <ArrowLeft size={18} />
            </button>
            <button type="button" className="btn btn-secondary min-h-11 px-3" aria-label="Next business" onClick={() => go(1)}>
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
