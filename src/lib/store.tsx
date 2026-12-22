"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { product, FREE_FROM } from "./catalog";
import { price, sanitize, type Design } from "./design";

/** Een regel bewaart alleen ids. Naam, kleur, foto en gewicht worden altijd uit de variant gelezen,
 *  zodat winkelwagen en productpagina nooit uit elkaar kunnen lopen. */
export type StdLine = { key: string; kind: "std"; pid: string; vid: string; size: string; qty: number };
export type Views = Partial<Record<"front" | "back" | "thumb", string>>;
export type CustomLine = { key: string; kind: "custom"; design: Design; views: Views; qty: number };
export type CartLine = StdLine | CustomLine;
export type Saved = { id: string; design: Design; thumb?: string; at: number };
export type Order = { id: string; at: number; lines: CartLine[]; subtotal: number; total: number; method: string; step: number; to: { name: string; city: string; country: string } };
type State = { cart: CartLine[]; saved: Saved[]; orders: Order[] };
const KEY = "iibxng.v1", EMPTY: State = { cart: [], saved: [], orders: [] };

export const unit = (l: CartLine) => (l.kind === "std" ? product(l.pid)?.cents ?? 0 : price(l.design));
export const subtotal = (c: CartLine[]) => c.reduce((s, l) => s + unit(l) * l.qty, 0);
export const isFree = (cents: number) => cents >= FREE_FROM;
export const lineKey = (pid: string, vid: string, size: string) => [pid, vid, size].join("|");

const okLine = (l: CartLine): CartLine | null => {
  const qty = Math.min(20, Math.max(1, Math.floor(Number(l?.qty)) || 1));
  if (l?.kind === "std") { const p = product(l.pid); return p?.inStock && p.variants.some((v) => v.id === l.vid) && p.sizes.includes(l.size) ? { ...l, key: lineKey(l.pid, l.vid, l.size), qty } : null; }
  if (l?.kind === "custom") { const d = sanitize(l.design); return d ? { ...l, design: d, qty, views: l.views ?? {} } : null; }
  return null;
};
function read(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!s) return EMPTY;
    return {
      cart: (s.cart ?? []).map(okLine).filter(Boolean),
      saved: (s.saved ?? []).flatMap((x: Saved) => { const d = sanitize(x.design); return d ? [{ ...x, design: d }] : []; }),
      orders: Array.isArray(s.orders) ? s.orders : [],
    };
  } catch { return EMPTY; }
}

type Api = State & {
  ready: boolean; failed: boolean; count: number; open: boolean; setOpen: (b: boolean) => void;
  add: (pid: string, vid: string, size: string) => void; addCustom: (d: Design, v: Views) => void; qty: (key: string, n: number) => void;
  save: (d: Design, thumb?: string, id?: string) => string; dup: (id: string) => void; del: (id: string) => void;
  place: (o: Omit<Order, "id" | "at" | "lines" | "subtotal" | "total" | "step">) => string;
};
const Ctx = createContext<Api | null>(null);
export const useStore = () => useContext(Ctx)!;
const rid = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [s, set] = useState<State>(EMPTY), [ready, setReady] = useState(false), [open, setOpen] = useState(false), [failed, setFailed] = useState(false);
  const cur = useRef(s);
  useEffect(() => { const r = read(); cur.current = r; set(r); setReady(true); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  const up = useCallback((f: (s: State) => State) => {
    const n = f(cur.current); cur.current = n; set(n);
    try { localStorage.setItem(KEY, JSON.stringify(n)); setFailed(false); } catch { setFailed(true); }
  }, []);
  const api = useMemo<Api>(() => ({
    ...s, ready, failed, open, setOpen, count: s.cart.reduce((a, l) => a + l.qty, 0),
    add: (pid, vid, size) => {
      const key = lineKey(pid, vid, size);
      up((x) => ({ ...x, cart: x.cart.some((l) => l.key === key) ? x.cart.map((l) => (l.key === key ? { ...l, qty: Math.min(20, l.qty + 1) } : l)) : [...x.cart, { key, kind: "std", pid, vid, size, qty: 1 }] }));
      setOpen(true);
    },
    addCustom: (design, views) => { up((x) => ({ ...x, cart: [...x.cart, { key: "c-" + rid(), kind: "custom", design: structuredClone(design), views, qty: 1 }] })); setOpen(true); },
    qty: (key, n) => up((x) => ({ ...x, cart: n < 1 ? x.cart.filter((l) => l.key !== key) : x.cart.map((l) => (l.key === key ? { ...l, qty: Math.min(20, n) } : l)) })),
    save: (design, thumb, id) => {
      const nid = id && cur.current.saved.some((x) => x.id === id) ? id : rid(), e: Saved = { id: nid, design: structuredClone(design), thumb, at: Date.now() };
      up((x) => ({ ...x, saved: [e, ...x.saved.filter((y) => y.id !== nid)].slice(0, 30) })); return nid;
    },
    dup: (id) => up((x) => { const o = x.saved.find((y) => y.id === id); return o ? { ...x, saved: [{ ...structuredClone(o), id: rid(), at: Date.now() + 1, design: { ...o.design, name: (o.design.name + " 2").slice(0, 40) } }, ...x.saved] } : x; }),
    del: (id) => up((x) => ({ ...x, saved: x.saved.filter((y) => y.id !== id) })),
    place: (o) => {
      const id = "TEST-" + rid().toUpperCase();
      up((x) => ({ ...x, cart: [], orders: [{ ...o, id, at: Date.now(), lines: x.cart, subtotal: subtotal(x.cart), total: subtotal(x.cart), step: 1 }, ...x.orders].slice(0, 10) })); return id;
    },
  }), [s, ready, failed, open, up]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
