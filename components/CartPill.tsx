"use client";

import { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { useCart, cartCount } from "@/lib/store";

export default function CartPill() {
  const items = useCart((s) => s.items);
  const setOpen = useCart((s) => s.setOpen);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  const count = mounted ? cartCount(items) : 0;

  return (
    <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>
      <ShoppingBag size={15} /> View cart{count > 0 ? ` · ${count}` : ""}
    </button>
  );
}
