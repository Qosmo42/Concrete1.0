"use client";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isAnswered, tidy, visibleOptions, visibleQuestions, visibleScreens, type Draft, type Question, type Section } from "@/lib/questions";
import { Dew, Texture, type TextureKind } from "./art";
import { Bloom } from "./bloom";
import { useStore } from "./store";

const art: Record<Section, TextureKind> = { You: "flower", Skin: "cream", Budget: "wallet", Rest: "moon", Food: "plate", "Sun and care": "citrus", Grooming: "comb" };
const PLACE = "mgg:place";

export function Quiz() {
  const { draft, setDraft, setPrefs, prefs, setResult, ready, theme } = useStore();
  const router = useRouter();
  const [id, setId] = useState("you");
  const [dir, setDir] = useState(1);
  const [tried, setTried] = useState(false);
  const [grownUp, setGrownUp] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const stuck = useRef<ReturnType<typeof setTimeout>>(undefined);
  const head = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => { try { setId(localStorage.getItem(PLACE) ?? "you"); } catch { /* start from the top */ } }, []);

  useEffect(() => () => clearTimeout(stuck.current), []);

  const list = visibleScreens(draft);
  const index = Math.max(0, list.findIndex((s) => s.id === id));
  const screen = list[index];
  const kid = draft.age === "a5";
  const questions = visibleQuestions(screen, draft);
  const gaps = questions.filter((q) => !isAnswered(q, draft));
  const needsGrownUp = kid && screen.id === "you" && !grownUp;

  const last = index === list.length - 1;
  useEffect(() => { if (ready && last) router.prefetch("/results"); }, [ready, last, router]);

  const go = (n: number) => {
    setDir(n > index ? 1 : -1); setTried(false); setId(list[n].id);
    try { localStorage.setItem(PLACE, list[n].id); } catch { /* fine */ }
    window.scrollTo({ top: 0 });
    setTimeout(() => head.current?.focus({ preventScroll: true }), 60);
  };
  const answer = (q: Question, v: string) => {
    let value: string | string[] = v;
    if (q.kind === "multi") {
      const now = (draft[q.id] as string[] | undefined) ?? [];
      const alone = v === "none" || v === "private"; // these can't sit next to other answers
      value = now.includes(v) ? now.filter((x) => x !== v) : alone ? [v] : [...now.filter((x) => x !== "none" && x !== "private"), v];
      if (q.max && value.length > q.max) return;
    }
    const next = { ...draft, [q.id]: value } as Draft;
    setDraft(q.id === "age" ? tidy(next) : next); setResult(null);
    if (q.id === "age") { setPrefs({ themeAge: next.age! }); setGrownUp(false); }
    if (q.id === "look") setPrefs({ look: next.look! });
  };
  const submit = () => {
    if (leaving) return;
    if (gaps.length || needsGrownUp) {
      setTried(true);
      setTimeout(() => form.current?.querySelector<HTMLElement>("[data-gap] input")?.focus(), 30);
      return;
    }
    if (index < list.length - 1) return go(index + 1);
    try { localStorage.removeItem(PLACE); } catch { /* fine */ }
    setLeaving(true);
    // On a patchy connection the in-app page change can hang, so fall back to a normal page load.
    stuck.current = setTimeout(() => window.location.assign("/results"), 5000);
    router.push("/results");
  };

  const sections = [...new Set(list.map((s) => s.section))];
  const petals = sections.map((s) => {
    const qs = list.filter((x) => x.section === s).flatMap((x) => visibleQuestions(x, draft)).filter((q) => q.id !== "look");
    const share = qs.length ? qs.filter((q) => isAnswered(q, draft)).length / qs.length : 1;
    return { id: s, label: s, level: (share === 0 ? 0 : share < 0.5 ? 1 : share < 1 ? 2 : 3) as 0 | 1 | 2 | 3 };
  });

  if (!ready) return <div className="quiz loading" aria-busy="true"><p className="sr">Opening your questions</p></div>;

  return (
    <div className="quiz">
      <aside className="quiz-side">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={screen.section} className="quiz-art" initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}><Texture kind={art[screen.section]} /></motion.div>
        </AnimatePresence>
        {theme.illustrationStyle === "characters" ? <Dew mood={screen.id === "sleep" ? "sleepy" : screen.id === "sun" ? "sunny" : "happy"} /> : <div className="quiz-bloom"><Bloom petals={petals} active={screen.section} label={`${petals.filter((p) => p.level === 3).length} of ${petals.length} sections finished`} /></div>}
      </aside>
      <form ref={form} className="quiz-main" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="progress">
          <span>{screen.section}</span>
          <div className="track" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={list.length} aria-valuenow={index + 1}><motion.i animate={{ scaleX: (index + 1) / list.length }} initial={false} /></div>
          <span>{index + 1} of {list.length}</span>
        </div>
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={screen.id} custom={dir} variants={{ in: (d: number) => ({ opacity: 0, x: d * 48 }), on: { opacity: 1, x: 0 }, out: (d: number) => ({ opacity: 0, x: d * -48 }) }} initial="in" animate="on" exit="out" transition={{ duration: 0.32 }}>
            <h1 ref={head} tabIndex={-1}>{kid ? screen.kidTitle ?? screen.title : screen.title}</h1>
            {screen.intro && !kid && <p className="lead">{screen.intro}</p>}
            {questions.map((q, i) => <Field key={q.id} q={q} draft={q.id === "look" ? { ...draft, look: prefs.look } : draft} kid={kid} solo={questions.length === 1 && !!screen.intro} delay={i * 0.06} gap={tried && gaps.includes(q)} onAnswer={(v) => answer(q, v)} />)}
            <AnimatePresence>
              {kid && screen.id === "you" && (
                <motion.div className="grownup" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <h2>Go and get a grown-up!</h2><p>Grown-ups: this version is about healthy habits. It shows no products or prices, and answers stay on this device apart from the moment we work out the tips.</p>
                  <label className="check"><input type="checkbox" checked={grownUp} onChange={(e) => setGrownUp(e.target.checked)} /> I'm a parent or guardian and I'm here to help</label>
                  {tried && needsGrownUp && <p className="error" role="alert">A parent or guardian needs to tick this box first.</p>}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>
        <div className="quiz-nav">
          {index > 0 ? <button type="button" className="btn ghost" onClick={() => go(index - 1)}>Back</button> : <span />}
          <button type="submit" className="btn" aria-disabled={leaving}>{leaving ? "One moment…" : last ? (kid ? "Show my tips" : "See my routine") : "Continue"}</button>
        </div>
      </form>
    </div>
  );
}

function Field({ q, draft, kid, solo, gap, delay, onAnswer }: { q: Question; draft: Draft; kid: boolean; solo: boolean; gap: boolean; delay: number; onAnswer: (v: string) => void }) {
  const value = draft[q.id];
  const has = (v: string) => (Array.isArray(value) ? (value as string[]).includes(v) : value === v);
  const full = q.kind === "multi" && !!q.max && Array.isArray(value) && value.length >= q.max;
  const tip = q.tip?.(draft);
  const options = visibleOptions(q, draft);
  return (
    <motion.fieldset className={`field ${options.length === 2 ? "pair" : options.every((o) => !o.note && o.label.length < 12) ? "brief" : ""}`} data-gap={gap || undefined} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }} aria-describedby={gap ? `${q.id}-err` : undefined}>
      <legend className={solo ? "sr" : ""}>{kid ? q.kidText ?? q.text : q.text}</legend>
      {q.help && !kid && <p className="small">{q.help}</p>}
      <div className="answers">
        {options.map((o) => {
          const on = has(o.value), off = full && !on && o.value !== "none";
          return (
            <label key={o.value} className={`answer ${on ? "on" : ""} ${off ? "off" : ""}`}>
              <input type={q.kind === "multi" ? "checkbox" : "radio"} name={q.id} value={o.value} checked={on} disabled={off} onChange={() => onAnswer(o.value)} />
              <span>{o.label}{o.note && <small>{o.note}</small>}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l5 5L20 7" /></svg>
            </label>
          );
        })}
      </div>
      <AnimatePresence>{tip && <motion.p className="tip" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{tip}</motion.p>}</AnimatePresence>
      {gap && <p className="error" id={`${q.id}-err`} role="alert">Please choose an answer to continue.</p>}
    </motion.fieldset>
  );
}
