"use client";

import Image from "next/image";
import Link from "next/link";
import { ALL, fmt, shopHref } from "@/lib/hadana";
import { useCart } from "./cart";

export default function CartView() {
  const { lines, total, setQty, priceOf } = useCart();
  const rows = lines.flatMap((l) => { const p = ALL.find((x) => x.id === l.id); return p ? [{ ...l, p }] : []; });
  if (!rows.length)
    return (
      <div className="py-24 text-center">
        <p className="text-[15px] text-[#6b665f]">Your cart is empty.</p>
        <Link href={shopHref(["fragrances", "men"])} className="hd-btn big mt-6">Continue shopping</Link>
      </div>
    );
  const msg = encodeURIComponent(
    `Hello Hadana Store, I'd like to order:\n${rows.map((r) => `- ${r.qty} × ${r.p.name} (${r.size}) — ${fmt(priceOf(r.id, r.size) * r.qty)} MAD`).join("\n")}\nTotal: ${fmt(total)} MAD (cash on delivery)`,
  );
  return (
    <div className="grid gap-10 pb-16 lg:grid-cols-[1fr_320px]">
      <div>
        {rows.map((r) => (
          <div key={r.id + r.size} className="hd-row">
            <Image src={r.p.images[0]} alt="" width={72} height={72} />
            <div>
              <Link href={`/hadana/product/${r.p.slug}`} className="font-medium">{r.p.name}</Link>
              <p className="text-[11px] uppercase tracking-wider text-[#6b665f]">{r.size}</p>
              <div className="hd-qty mt-2">
                <button type="button" aria-label="Decrease" onClick={() => setQty(r.id, r.size, r.qty - 1)}>−</button>
                <span className="w-6 text-center text-[12px]">{r.qty}</span>
                <button type="button" aria-label="Increase" onClick={() => setQty(r.id, r.size, r.qty + 1)}>+</button>
              </div>
            </div>
            <p className="font-medium tabular-nums">{fmt(priceOf(r.id, r.size) * r.qty)} MAD</p>
          </div>
        ))}
      </div>
      <aside className="h-fit rounded-lg bg-[#f4efe8] p-6">
        <h2 className="text-[16px]">Order summary</h2>
        <p className="mt-4 flex justify-between text-[15px]"><span>Total</span><b className="tabular-nums">{fmt(total)} MAD</b></p>
        <p className="mt-2 text-[11px] text-[#6b665f]">Cash on delivery · delivery from 20 MAD</p>
        <a className="hd-btn big mt-6 w-full" href={`https://wa.me/212641243693?text=${msg}`} target="_blank" rel="noreferrer">Order via WhatsApp</a>
      </aside>
    </div>
  );
}
