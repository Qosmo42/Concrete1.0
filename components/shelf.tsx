"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { Concern, Product, Step } from "@/lib/types";
import { Texture } from "./art";
import { Pin, ProductDialog, stepWord } from "./product";
import { useStore } from "./store";

const concerns: [Concern, string][] = [["acne", "Acne"], ["spots", "Dark spots"], ["dullness", "Dullness"], ["dehydration", "Dehydration"], ["pores", "Pores"], ["lines", "Fine lines"], ["barrier", "Irritation"]];
const prices: [string, string, (n: number | null) => boolean][] = [["all", "Any price", () => true], ["low", "Up to ₹400", (n) => n !== null && n <= 400], ["mid", "₹401 to ₹800", (n) => n !== null && n > 400 && n <= 800], ["high", "Over ₹800", (n) => n !== null && n > 800]];
const shapes = ["tall", "mid", "short", "mid", "tall", "short", "mid"];

export function Shelf({ products }: { products: Product[] }) {
  const { result, draft, ready } = useStore();
  const child = ready && draft.age === "a5";
  const [step, setStep] = useState<Step | "all" | "kids">("all");
  const [concern, setConcern] = useState<Concern | "all">("all");
  const [price, setPrice] = useState("all");
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState<Product | null>(null);


  const why = new Map(result?.picks.map((p) => [p.product.id, p.reasons[0]]));
  const fits = prices.find((p) => p[0] === price)![2];
  // Children see only the kids' shelf. Everyone else sees it behind the "For kids" chip.
  const forKids = child || step === "kids";
  const shown = products.filter((p) => (forKids ? !!p.kids : p.kids !== "only") && (step === "all" || step === "kids" || p.step === step) && (concern === "all" || p.concerns.includes(concern)) && fits(p.price) && (!mine || why.has(p.id)));
  const clear = () => { setStep("all"); setConcern("all"); setPrice("all"); setMine(false); };

  return (
    <div className="shelf">
      <div className="shelf-head"><h1>{child ? "The kids' shelf" : "The shelf"}</h1><p className="lead">{child ? "Gentle things for 5 to 11 year olds. Look through it with a grown-up." : "Wander around. Tap anything to see what it does and how to use it."}</p></div>
      <div className="filters">
        <div className="chips" role="group" aria-label="Step">{(child ? ["all", "cleanser", "moisturiser", "sunscreen"] as const : ["all", ...Object.keys(stepWord) as Step[], "kids"] as const).map((s) => <button key={s} className="chip" aria-pressed={step === s} onClick={() => setStep(s)}>{s === "all" ? "Everything" : s === "kids" ? "For kids" : stepWord[s]}</button>)}</div>
        <div className="filter-row">
          <label>Concern<select value={concern} onChange={(e) => setConcern(e.target.value as Concern | "all")}><option value="all">Any concern</option>{concerns.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Price<select value={price} onChange={(e) => setPrice(e.target.value)}>{prices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {why.size > 0 && <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only my routine</label>}
          <p className="small" role="status">{shown.length} {shown.length === 1 ? "product" : "products"}</p>
        </div>
      </div>
      {shown.length === 0 ? <div className="empty"><Texture kind="leaf" /><h2>Nothing matches all of that</h2><p>Try a wider price range or a different concern.</p><button className="btn" onClick={clear}>Clear filters</button></div> : (
        <div className="wall">
          <AnimatePresence>{shown.map((p, i) => (
            <motion.div key={p.id} className="wall-item" initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -6% 0px" }} exit={{ opacity: 0 }} transition={{ delay: (i % 4) * 0.06, duration: 0.6 }}>
              <Pin product={p} shape={shapes[products.indexOf(p) % shapes.length]} why={why.get(p.id)} onOpen={() => setOpen(p)} />
            </motion.div>))}</AnimatePresence>
        </div>
      )}
      <ProductDialog product={open} reasons={result?.picks.find((p) => p.product.id === open?.id)?.reasons} onClose={() => setOpen(null)} />
    </div>
  );
}
