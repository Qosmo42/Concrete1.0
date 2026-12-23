"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ALL } from "@/lib/hadana";

type Line = { id: string; size: string; qty: number };
type Ctx = {
  lines: Line[];
  count: number;
  total: number;
  add: (id: string, size: string) => void;
  setQty: (id: string, size: string, qty: number) => void;
  priceOf: (id: string, size: string) => number;
};
const CartCtx = createContext<Ctx | null>(null);
const KEY = "hadana-cart-v1";

export function priceOf(id: string, size: string) {
  const p = ALL.find((x) => x.id === id);
  if (!p) return 0;
  return p.variants.find((v) => v.size === size)?.price ?? p.price;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // hydrate from localStorage after mount (server render has no storage)
    const id = requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) setLines(JSON.parse(raw));
      } catch {}
      setReady(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(lines));
  }, [lines, ready]);

  const add = useCallback((id: string, size: string) => {
    setLines((l) => {
      const i = l.findIndex((x) => x.id === id && x.size === size);
      if (i < 0) return [...l, { id, size, qty: 1 }];
      return l.map((x, k) => (k === i ? { ...x, qty: x.qty + 1 } : x));
    });
  }, []);
  const setQty = useCallback((id: string, size: string, qty: number) => {
    setLines((l) => l.flatMap((x) => (x.id === id && x.size === size ? (qty > 0 ? [{ ...x, qty }] : []) : [x])));
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      total: lines.reduce((n, l) => n + l.qty * priceOf(l.id, l.size), 0),
      add,
      setQty,
      priceOf,
    }),
    [lines, add, setQty],
  );
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}
