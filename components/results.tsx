"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Pick, Result } from "@/lib/engine";
import { missingAnswers, type Answers } from "@/lib/questions";
import type { Product, Slot } from "@/lib/types";
import { Dew, ProductArt, Texture } from "./art";
import { Bloom } from "./bloom";
import { BestBuy, priceText, ProductDialog, rupees, stepWord } from "./product";
import { useStore } from "./store";

const caps: { id: NonNullable<Answers["budget"]>; label: string }[] = [
  { id: "b1000", label: "₹1,000" }, { id: "b2000", label: "₹2,000" }, { id: "b4000", label: "₹4,000" }, { id: "any", label: "No limit" },
];

export function Results() {
  const { draft, setDraft, result, setResult, ready, reset } = useStore();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (answers: typeof draft) => {
    const me = ++latest.current;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/recommend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(answers), signal: AbortSignal.timeout(12000) });
      const data = await res.json();
      if (me !== latest.current) return; // a newer budget choice is already on its way
      if (!res.ok) throw new Error(data.error);
      setResult(data);
    } catch (e) {
      if (me === latest.current) setError(e instanceof Error && e.message && e.name !== "TimeoutError" && !/fetch|JSON/i.test(e.message) ? e.message : "We couldn't reach the server. Check your connection and try again.");
    } finally { if (me === latest.current) setBusy(false); }
  }, [setResult]);

  const unfinished = !draft.age || missingAnswers(draft).length > 0;
  const asked = useRef(false);
  useEffect(() => { if (ready && !unfinished && !asked.current) { asked.current = true; void load(draft); } }, [ready, unfinished, draft, load]);

  if (!ready) return <Waiting />;
  if (unfinished) return <Notice title="Your routine starts with a few questions" text={draft.age ? "You're partway through. Your answers are saved." : "It takes about four minutes."}><Link href="/start" className="btn">{draft.age ? "Keep going" : "Discover My Skin"}</Link></Notice>;
  if (error && !result) return <Notice title="That didn't work" text={error}><button className="btn" onClick={() => load(draft)}>Try again</button></Notice>;
  if (!result) return <Waiting />;
  return <Report r={result} busy={busy} error={error} budget={draft.budget}
    onBudget={(budget) => { const d = { ...draft, budget }; setDraft(d); void load(d); }}
    onRestart={() => { reset(); router.push("/start"); }} />;
}

const Waiting = () => <div className="waiting" aria-busy="true"><div className="spin"><Texture kind="flower" /></div><p role="status">Matching your answers to the shelf</p></div>;
const Notice = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <div className="notice"><h1>{title}</h1><p className="lead">{text}</p>{children}</div>;

const rise = { hidden: { opacity: 0, y: 34 }, show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.08, duration: 0.7, ease: [0.22, 1, 0.36, 1] as const } }) };
const Show = ({ children, className, i = 0 }: { children: ReactNode; className?: string; i?: number }) => <motion.div className={className} custom={i} variants={rise} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-8%" }}>{children}</motion.div>;

function Report({ r, busy, error, budget, onBudget, onRestart }: { r: Result; busy: boolean; error: string | null; budget?: string; onBudget: (b: NonNullable<Answers["budget"]>) => void; onRestart: () => void }) {
  const [habit, setHabit] = useState(() => [...r.habits].sort((a, b) => a.level - b.level)[0].id);
  const [open, setOpen] = useState<Product | null>(null);
  const now = r.habits.find((h) => h.id === habit) ?? r.habits[0];
  const nav = [["habits", "Habits"], ["routine", "Routine"], ...(r.picks.length ? [["products", "Products"], ["inside", "Ingredients"]] : []), ["care", r.kid ? "For grown-ups" : "Take care"]];
  const pickOf = (p: Product | null) => r.picks.find((x) => x.product.id === p?.id);

  return (
    <div className="report">
      <section className="report-top">
        <div>
          <motion.h1 initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9 }}>{r.headline}</motion.h1>
          <motion.p className="lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }}>{r.summary}</motion.p>
        </div>
        <motion.div className={`verdict ${r.verdict.kind}`} initial={{ opacity: 0, y: 40, rotate: 2 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ delay: 0.3 }}>
          {r.kid && <Dew />}<h2>{r.verdict.title}</h2><p>{r.verdict.text}</p>
        </motion.div>
      </section>

      <nav className="jump" aria-label="On this page">{nav.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}</nav>

      <section id="habits" className="habits">
        <Show className="habits-bloom"><Bloom petals={r.habits} active={now.id} onPick={setHabit} label="Your habits. Longer petals are going well, shorter ones could use some care." /><p className="small">Longer petals are going well. This comes from your answers and isn't a skin measurement.</p></Show>
        <div>
          <Show><h2>{r.kid ? "Your habit flower" : "What your days are doing"}</h2></Show>
          <div className="chips" role="group" aria-label="Choose a habit">{r.habits.map((h) => <button key={h.id} className="chip" aria-pressed={h.id === now.id} onClick={() => setHabit(h.id)}>{h.label}</button>)}</div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={now.id} className="habit" aria-live="polite" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
              <p className={`level l${now.level}`}>{["", "Start here", "Getting there", "Going well"][now.level]}</p>
              <p className="habit-seen">{now.seen}</p><p>{now.tryThis ?? "Nothing to change. Keep doing this."}</p>
            </motion.div>
          </AnimatePresence>
          {r.niceToHave.length > 0 && <details className="more"><summary>Small extras, if you feel like it</summary><ul>{r.niceToHave.map((n) => <li key={n}>{n}</li>)}</ul></details>}
        </div>
      </section>

      <Routine r={r} onOpen={setOpen} />

      {(
        <section id="products" className="products" aria-busy={busy}>
          {r.picks.length > 0 ? <>
            <div className="products-head">
              <Show><h2>{r.kid ? "Your gentle basics" : "Your starting shelf"}</h2>{r.kid && <p className="lead">For a grown-up to pick up. Everything here is mild and made for children, or for the whole family.</p>}
                <p className="total" aria-live="polite">{rupees(r.budget.total)}<span>{r.kid ? "for all three" : r.budget.cap === null ? "in total" : r.budget.over ? `in total, ${rupees(r.budget.total - r.budget.cap)} over your budget. This is the lowest we can go safely.` : `in total, ${rupees(r.budget.left ?? 0)} under your budget`}</span></p>
                <p className="small">{r.budget.hasEstimates ? "Includes some estimated prices. " : ""}Prices are approximate, so check before you buy.</p></Show>
              {!r.kid && <fieldset className="rebudget"><legend>Change my budget</legend><div className="chips">{caps.map((c) => <button type="button" key={c.id} className="chip" aria-pressed={budget === c.id} onClick={() => onBudget(c.id)}>{c.label}</button>)}</div>{error && <p className="error" role="alert">{error}</p>}</fieldset>}
            </div>
            <motion.div className="picks" layout><AnimatePresence mode="popLayout">{r.picks.map((p, i) => <PickCard key={p.product.id} p={p} i={i} onOpen={setOpen} />)}</AnimatePresence></motion.div>
          </> : <Notice title="Your shelf is already full" text="You told us you have the basics and like them, so we haven't added anything." ><Link href="/explore" className="btn ghost">Browse anyway</Link></Notice>}
          {r.optional.length > 0 && <Show className="optional"><h3>Later, if you want</h3><p className="small">Not needed now, and not in your total.</p>{r.optional.map((o) => <button key={o.product.id} className="opt" onClick={() => setOpen(o.product)}><span className="opt-art"><ProductArt product={o.product} sizes="90px" /></span><span><strong>{o.product.brand} {o.product.name}</strong>{o.reason}<em>{priceText(o.product)}</em></span></button>)}</Show>}
        </section>
      )}

      {r.ingredients.length > 0 && <section id="inside" className="inside"><Show><h2>What's inside, in plain words</h2></Show><div className="inside-list">{r.ingredients.map((g) => <details key={g.name}><summary>{g.name}</summary><p>{g.does}</p><p className="small">In {g.foundIn.join(" and ")}</p></details>)}</div></section>}

      <section id="care" className="care"><h2>{r.kid ? "A note for grown-ups" : "Take care"}</h2><ul>{r.precautions.map((p) => <li key={p}>{p}</li>)}</ul></section>
      <section className="again"><Link href="/explore" className="btn">{r.kid ? "See all the kids' products" : "Explore the whole shelf"}</Link><Link href="/start" className="btn ghost">Edit my answers</Link><button className="linkish" onClick={onRestart}>Clear everything and start over</button></section>
      <ProductDialog product={open} reasons={pickOf(open)?.reasons} onClose={() => setOpen(null)} />
    </div>
  );
}

function Routine({ r, onOpen }: { r: Result; onOpen: (p: Product) => void }) {
  const [slot, setSlot] = useState<Slot>("am");
  return (
    <section id="routine" className={`routine ${slot}`}>
      <div className="routine-head"><h2>{slot === "am" ? "Your morning" : "Your evening"}</h2>
        <div className="switch" role="group" aria-label="Time of day">{(["am", "pm"] as const).map((s) => <button key={s} aria-pressed={slot === s} onClick={() => setSlot(s)}>{slot === s && <motion.i layoutId="knob" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}<span>{s === "am" ? "Morning" : "Evening"}</span></button>)}</div></div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.ol key={slot} initial="hidden" animate="show" exit={{ opacity: 0, y: -16, transition: { duration: 0.2 } }}>
          {r.routine[slot].map((s, i) => (
            <motion.li key={s.title} custom={i} variants={rise}>
              <span className="num">{i + 1}</span>
              <div><h3>{s.title}</h3>{s.pick && <button className="linkish" onClick={() => onOpen(s.pick!)}>{s.pick.brand} {s.pick.name}</button>}<p>{s.note}</p></div>
            </motion.li>
          ))}
        </motion.ol>
      </AnimatePresence>
    </section>
  );
}

function PickCard({ p, i, onOpen }: { p: Pick; i: number; onOpen: (p: Product) => void }) {
  return (
    <motion.article className="pick" layout custom={i} variants={rise} initial="hidden" whileInView="show" viewport={{ once: true }} exit={{ opacity: 0, scale: 0.95 }}>
      <button className="pick-art" onClick={() => onOpen(p.product)} aria-label={`See details for ${p.product.brand} ${p.product.name}`}><ProductArt product={p.product} /></button>
      <div className="pick-text">
        <p className="pin-brand">{p.product.brand}<em>{priceText(p.product)}</em></p>
        <h3>{p.product.name}</h3>
        <p className="small">{stepWord[p.product.step]}, {p.product.skin.length === 4 ? "all skin types" : `${p.product.skin.join(", ")} skin`}</p>
        <p>{p.reasons[0] ?? p.product.purpose}</p>
        <BestBuy product={p.product} />
        {p.swaps.map((s) => <button key={s.kind} className="swap" onClick={() => onOpen(s.product)}><b>{s.kind === "saver" ? `Save ${rupees(s.difference)}` : `Spend ${rupees(s.difference)} more`}</b> {s.product.brand} {s.product.name}</button>)}
        <button className="linkish" onClick={() => onOpen(p.product)}>How to use it</button>
      </div>
    </motion.article>
  );
}
