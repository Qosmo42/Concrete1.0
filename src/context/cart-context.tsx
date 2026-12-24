"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { BOX_CONFIGS, MENU_ITEMS } from "@/data/menu";

export interface SingleCartLine {
  kind: "single";
  key: string;
  menuItemId: string;
  quantity: number;
}

export interface BoxCartLine {
  kind: "box";
  key: string;
  boxId: "box-6" | "box-12";
  size: 6 | 12;
  unitPrice: number;
  items: Record<string, number>;
  quantity: number;
}

export type CartLine = SingleCartLine | BoxCartLine;

interface CartContextValue {
  lines: CartLine[];
  totalItems: number;
  subtotal: number;
  boxSavings: number;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  checkoutOpen: boolean;
  setCheckoutOpen: (open: boolean) => void;
  addSingle: (menuItemId: string, qty?: number) => void;
  updateSingleQty: (menuItemId: string, qty: number) => void;
  getSingleQty: (menuItemId: string) => number;
  addCustomBox: (boxId: "box-6" | "box-12", items: Record<string, number>) => void;
  updateBoxQty: (key: string, qty: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
}

const STORAGE_KEY = "donat-tempo-cart-v1";

const CartContext = createContext<CartContextValue | null>(null);

function makeBoxKey(boxId: "box-6" | "box-12", items: Record<string, number>): string {
  const sortedEntries = Object.entries(items)
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, count]) => `${id}:${count}`)
    .join("|");
  return `box:${boxId}:${sortedEntries}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CartLine[];
        if (Array.isArray(parsed)) {
          setLines(parsed);
        }
      }
    } catch {
      // Ignore malformed storage data
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // Ignore storage quota errors
    }
  }, [lines, hydrated]);

  const addSingle = useCallback((menuItemId: string, qty = 1) => {
    if (qty <= 0) return;
    setLines((prev) => {
      const key = `single:${menuItemId}`;
      const existing = prev.find((line) => line.key === key);
      if (existing && existing.kind === "single") {
        return prev.map((line) =>
          line.key === key
            ? { ...line, quantity: line.quantity + qty }
            : line
        );
      }
      return [...prev, { kind: "single", key, menuItemId, quantity: qty }];
    });
  }, []);

  const updateSingleQty = useCallback((menuItemId: string, qty: number) => {
    const key = `single:${menuItemId}`;
    setLines((prev) => {
      if (qty <= 0) {
        return prev.filter((line) => line.key !== key);
      }
      const existing = prev.find((line) => line.key === key);
      if (!existing) {
        return [...prev, { kind: "single", key, menuItemId, quantity: qty }];
      }
      return prev.map((line) =>
        line.key === key ? { ...line, quantity: qty } : line
      );
    });
  }, []);

  const getSingleQty = useCallback(
    (menuItemId: string) => {
      const found = lines.find((line) => line.key === `single:${menuItemId}`);
      return found?.quantity ?? 0;
    },
    [lines]
  );

  const addCustomBox = useCallback(
    (boxId: "box-6" | "box-12", items: Record<string, number>) => {
      const config = BOX_CONFIGS[boxId];
      const cleanItems: Record<string, number> = {};
      for (const [id, count] of Object.entries(items)) {
        if (count > 0) cleanItems[id] = count;
      }
      const key = makeBoxKey(boxId, cleanItems);
      setLines((prev) => {
        const existing = prev.find((line) => line.key === key);
        if (existing && existing.kind === "box") {
          return prev.map((line) =>
            line.key === key
              ? { ...line, quantity: line.quantity + 1 }
              : line
          );
        }
        return [
          ...prev,
          {
            kind: "box",
            key,
            boxId,
            size: config.size,
            unitPrice: config.price,
            items: cleanItems,
            quantity: 1,
          },
        ];
      });
    },
    []
  );

  const updateBoxQty = useCallback((key: string, qty: number) => {
    setLines((prev) => {
      if (qty <= 0) {
        return prev.filter((line) => line.key !== key);
      }
      return prev.map((line) =>
        line.key === key ? { ...line, quantity: qty } : line
      );
    });
  }, []);

  const removeItem = useCallback((key: string) => {
    setLines((prev) => prev.filter((line) => line.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setLines([]);
  }, []);

  const { totalItems, subtotal, boxSavings } = useMemo(() => {
    const itemMap = new Map(MENU_ITEMS.map((item) => [item.id, item]));
    let count = 0;
    let total = 0;
    let savings = 0;

    for (const line of lines) {
      count += line.quantity;
      if (line.kind === "single") {
        const menuItem = itemMap.get(line.menuItemId);
        if (menuItem) {
          total += menuItem.price * line.quantity;
        }
      } else {
        total += line.unitPrice * line.quantity;
        let singleEquivalent = 0;
        for (const [id, qty] of Object.entries(line.items)) {
          const menuItem = itemMap.get(id);
          if (menuItem) {
            singleEquivalent += menuItem.price * qty;
          }
        }
        if (singleEquivalent > line.unitPrice) {
          savings += (singleEquivalent - line.unitPrice) * line.quantity;
        }
      }
    }

    return { totalItems: count, subtotal: total, boxSavings: savings };
  }, [lines]);

  const value = useMemo(
    () => ({
      lines,
      totalItems,
      subtotal,
      boxSavings,
      cartOpen,
      setCartOpen,
      checkoutOpen,
      setCheckoutOpen,
      addSingle,
      updateSingleQty,
      getSingleQty,
      addCustomBox,
      updateBoxQty,
      removeItem,
      clearCart,
    }),
    [
      lines,
      totalItems,
      subtotal,
      boxSavings,
      cartOpen,
      checkoutOpen,
      addSingle,
      updateSingleQty,
      getSingleQty,
      addCustomBox,
      updateBoxQty,
      removeItem,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}
