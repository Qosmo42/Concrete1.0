"use client";
import Link from "next/link";
import { AnimatePresence, motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Product } from "@/lib/types";
import { ageLabels, lookLabels } from "@/lib/theme";
import { Dew, ProductArt, Texture, type TextureKind } from "./art";
import { rupees, ProductDialog, stepWord } from "./product";
import { useStore } from "./store";

const rise = { hidden: { opacity: 0, y: 36 }, show: { opacity: 1, y: 0 } };
const Reveal = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.div className={className} variants={rise} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-12%" }} transition={{ delay, duration: 0.8 }}>{children}</motion.div>
);

type Budget = { id: string; cap: number; total: number; products: Product[] };

export function Landing({ reel, budgets, count }: { reel: Product[]; budgets: Budget[]; count: number }) {
  const { draft } = useStore();
  const child = draft.age === "a5"; // once we know it's a child, no products or prices
  return (<><Hero reel={reel} /><Story />{!child && <><Reel reel={reel} count={count} /><Budgets budgets={budgets} /></>}<Moods /><End /></>);
}

function Words({ text, from = 0 }: { text: string; from?: number }) {
  return <>{text.split(" ").map((w, i) => <span className="word" key={i}><motion.span initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ delay: 0.1 + (from + i) * 0.07, duration: 0.95 }}>{w}</motion.span>{" "}</span>)}</>;
}

function Hero({ reel }: { reel: Product[] }) {
  const ref = useRef<HTMLElement>(null);
  const { draft, ready, theme } = useStore();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const cols = [useTransform(scrollYProgress, [0, 1], [0, -150]), useTransform(scrollYProgress, [0, 1], [0, 110]), useTransform(scrollYProgress, [0, 1], [0, -270])];
  const pins: ({ p: Product } | { t: TextureKind } | { w: string })[][] = [
    [{ t: "cream" }, { p: reel[1] }, { t: "moon" }, { p: reel[3] }],
    [{ p: reel[0] }, { w: "asleep by eleven" }, { t: "flower" }, { p: reel[6] }],
    [{ t: "citrus" }, { p: reel[2] }, { t: "leaf" }, { p: reel[5] }],
  ];
  return (
    <section className="hero" ref={ref}>
      <div className="hero-text">
        <h1 aria-label="Your skin has a story. Let's understand it."><span aria-hidden="true"><Words text="Your skin has a story." /><br /><Words text="Let's understand it." from={5} /></span></h1>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75 }}>
          <p className="lead">Discover a personal skincare routine shaped around your skin, habits and lifestyle. And your budget.</p>
          <Link href="/start" className="btn">{ready && draft.age ? "Pick up where I left off" : "Discover My Skin"}</Link>
        </motion.div>
        {theme.illustrationStyle === "characters" && <Dew />}
      </div>
      <div className="board" aria-hidden="true">
        {pins.map((col, i) => (
          <motion.div className="board-col" key={i} style={{ y: cols[i] }}>
            {col.map((x, j) => (
              <motion.div key={j} className={`tile t${(i + j) % 3}`} initial={{ opacity: 0, y: 90 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.12 + j * 0.1, duration: 1.1 }}>
                <div className="float" style={{ animationDelay: `${(i * 3 + j) * -1.3}s` }}>{"p" in x ? <ProductArt product={x.p} /> : "t" in x ? <Texture kind={x.t} /> : <p className="note">{x.w}</p>}</div>
              </motion.div>
            ))}
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Story() {
  const rows: { t: TextureKind; h: string; p: string }[] = [
    { t: "moon", h: "How you sleep", p: "Short nights show up on your face. We ask about yours before we suggest a serum." },
    { t: "plate", h: "What you eat and drink", p: "Regular meals, some protein and enough water. No strict diets, and no ten-litre challenges." },
    { t: "citrus", h: "How you meet the sun", p: "If you change one thing, it should be sunscreen. We'll find one you don't mind wearing." },
  ];
  return (
    <section className="story">
      <Reveal className="story-head"><h2>Habits first. Products second.</h2><p className="lead">Sometimes the answer is a better bedtime and nothing to buy. We'll tell you when it is.</p></Reveal>
      {rows.map((r, i) => <StoryRow key={r.h} {...r} flip={i % 2 === 1} />)}
    </section>
  );
}
function StoryRow({ t, h, p, flip }: { t: TextureKind; h: string; p: string; flip: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["-9%", "9%"]);
  return (
    <div className={`row ${flip ? "flip" : ""}`} ref={ref}>
      <div className="row-art"><motion.div style={{ y, scale: 1.2 }}><Texture kind={t} /></motion.div></div>
      <Reveal className="row-text"><h3>{h}</h3><p>{p}</p></Reveal>
    </div>
  );
}

/** Scrolls sideways as you scroll down. Falls back to a normal swipeable strip on phones and with less movement. */
function Reel({ reel, count }: { reel: Product[]; count: number }) {
  const { calm } = useStore();
  const wrap = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null);
  const [dist, setDist] = useState(0);
  const [open, setOpen] = useState<Product | null>(null);
  useEffect(() => {
    const measure = () => setDist(!calm && innerWidth > 900 && track.current ? Math.max(0, track.current.scrollWidth - innerWidth) : 0);
    measure();
    const ro = new ResizeObserver(measure); ro.observe(document.body);
    return () => ro.disconnect();
  }, [calm]);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ["start start", "end end"] });
  const x = useTransform(scrollYProgress, (v) => -v * dist);
  return (
    <section className={`reel ${dist ? "pinned" : ""}`} ref={wrap} style={dist ? { height: `calc(100vh + ${dist}px)` } : undefined}>
      <div className="reel-stick">
        <motion.div className="reel-track" ref={track} style={dist ? { x } : undefined}>
          <div className="reel-intro"><h2>A shelf with opinions</h2><p>{count} products, from pharmacy staples to Korean favourites. Each one has a clear reason to be here.</p><Link href="/explore" className="btn ghost">See the whole shelf</Link></div>
          {reel.map((p, i) => <ReelCard key={p.id} p={p} i={i} progress={scrollYProgress} moving={dist > 0} onOpen={() => setOpen(p)} />)}
        </motion.div>
      </div>
      <ProductDialog product={open} onClose={() => setOpen(null)} />
    </section>
  );
}
function ReelCard({ p, i, progress, moving, onOpen }: { p: Product; i: number; progress: MotionValue<number>; moving: boolean; onOpen: () => void }) {
  const y = useTransform(progress, [0, 1], i % 2 ? [46, -46] : [-34, 34]);
  return (
    <motion.button className={`reel-card r${i % 3}`} style={moving ? { y } : undefined} onClick={onOpen} whileHover="on">
      <motion.span className="reel-art" variants={{ on: { rotate: i % 2 ? 1.4 : -1.4, scale: 1.02 } }}><ProductArt product={p} /></motion.span>
      <span className="pin-brand">{p.brand}</span><span className="reel-purpose">{p.purpose}</span>
    </motion.button>
  );
}

function Budgets({ budgets }: { budgets: Budget[] }) {
  const [i, setI] = useState(0);
  const b = budgets[i];
  return (
    <section className="money">
      <Reveal className="money-text">
        <h2>Good skin isn't a price bracket</h2>
        <p>Tell us what you can spend on the whole routine and we'll stay under it. Here's the same person at three budgets: combination skin, dark spots, a bit dull.</p>
        <div className="chips" role="group" aria-label="Budget">{budgets.map((x, n) => <button key={x.id} className="chip big" aria-pressed={n === i} onClick={() => setI(n)}>Up to {rupees(x.cap)}</button>)}</div>
        <p className="money-total" aria-live="polite">{rupees(b.total)} <span>for {b.products.length} products, at approximate prices</span></p>
      </Reveal>
      <div className="money-shelf">
        <AnimatePresence mode="popLayout" initial={false}>
          {b.products.map((p, n) => (
            <motion.figure key={p.id} layout initial={{ opacity: 0, y: 60, rotate: 3 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, y: -30 }} transition={{ delay: n * 0.06, duration: 0.55 }}>
              <div className="money-art"><ProductArt product={p} /></div><figcaption><span className="pin-brand">{stepWord[p.step]}</span>{p.brand}, {rupees(p.price ?? 0)}</figcaption>
            </motion.figure>
          ))}
        </AnimatePresence>
      </div>
    </section>
  );
}

function Moods() {
  const { prefs, setPrefs, theme } = useStore();
  const text: Record<string, string> = {
    a5: "Big buttons, a friend called Dew, and three gentle basics.", a12: "Taped-up pages and louder colours.", a16: "Taped-up pages and louder colours.",
    a20: "Full editorial, all the movement.", a31: "Quieter pages, clearer details.", a51: "Larger text, strong contrast, very little movement.",
  };
  return (
    <section className="moods">
      <Reveal>
        <h2>It dresses to suit you</h2>
        <p className="lead">Try one on. The whole site changes with it, and your recommendations don't.</p>
        <div className="mood-list" role="group" aria-label="Mood">{ageLabels.map((m) => <button key={m.id} aria-pressed={prefs.themeAge === m.id || (m.id === "a16" && prefs.themeAge === "a12")} onClick={() => setPrefs({ themeAge: m.id })}>{m.mood}</button>)}</div>
        <p className="mood-text" aria-live="polite">{text[theme.ageGroup]}</p>
        <div className="chips center" role="group" aria-label="Style">{lookLabels.map((l) => <button key={l.id} className="chip big" aria-pressed={prefs.look === l.id} onClick={() => setPrefs({ look: l.id })}>{l.label}</button>)}</div>
      </Reveal>
    </section>
  );
}

const End = () => (
  <section className="end"><Reveal><h2>Ready when you are</h2><p className="lead">It takes about four minutes. You can stop and come back.</p><Link href="/start" className="btn light">Discover My Skin</Link></Reveal></section>
);
