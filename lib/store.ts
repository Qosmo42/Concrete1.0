"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CartItem = {
  slug: string;
  name: string;
  price: number;
  size: string;
  qty: number;
  image: string;
  color: string;
};

type CartState = {
  items: CartItem[];
  open: boolean;
  setOpen: (open: boolean) => void;
  add: (item: CartItem) => void;
  remove: (slug: string, size: string) => void;
  setQty: (slug: string, size: string, qty: number) => void;
  clear: () => void;
};

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      open: false,
      setOpen: (open) => set({ open }),
      add: (item) =>
        set((state) => {
          const existing = state.items.find(
            (i) => i.slug === item.slug && i.size === item.size
          );
          if (existing) {
            return {
              open: true,
              items: state.items.map((i) =>
                i.slug === item.slug && i.size === item.size
                  ? { ...i, qty: i.qty + item.qty }
                  : i
              ),
            };
          }
          return { items: [...state.items, item], open: true };
        }),
      remove: (slug, size) =>
        set((state) => ({
          items: state.items.filter(
            (i) => !(i.slug === slug && i.size === size)
          ),
        })),
      setQty: (slug, size, qty) =>
        set((state) => ({
          items: state.items
            .map((i) =>
              i.slug === slug && i.size === size
                ? { ...i, qty: Math.max(1, Math.min(10, qty)) }
                : i
            )
            .filter((i) => i.qty > 0),
        })),
      clear: () => set({ items: [] }),
    }),
    {
      name: "lakshmi-cart",
      partialize: (state) => ({ items: state.items }),
    }
  )
);

export const cartCount = (items: CartItem[]) =>
  items.reduce((sum, i) => sum + i.qty, 0);

export const cartTotal = (items: CartItem[]) =>
  items.reduce((sum, i) => sum + i.qty * i.price, 0);
