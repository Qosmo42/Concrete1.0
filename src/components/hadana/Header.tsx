"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { bestSellers, fmt, shopHref } from "@/lib/hadana";
import { useCart } from "./cart";
import { BagIcon, ChevronDown, CloseIcon, MenuIcon } from "./icons";

const DROPS = [
  { label: "Fragrances", sub: [["Men", shopHref(["fragrances", "men"])], ["Women", shopHref(["fragrances", "women"])]] },
  { label: "Accessories", sub: [["Men", shopHref(["accessories", "men"])], ["Women", shopHref(["accessories", "women"])]] },
] as const;

export default function Header() {
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  // idle (never docked) → true (docked) → false (released): no animation on first paint
  const [dock, setDock] = useState<"idle" | "true" | "false">("idle");
  const [bump, setBump] = useState(false);
  const prev = useRef(count);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);

  const path = usePathname();
  const glider = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const activeKey = path.includes("/fragrances") ? "Fragrances" : path.includes("/accessories") ? "Accessories" : path.includes("/purses") ? "Purses" : null;

  // one highlight that slides between items (measure → write CSS vars → CSS transitions transform/width)
  const glideTo = useCallback((el: HTMLElement | null) => {
    const g = glider.current;
    if (!g) return;
    if (!el) { g.dataset.show = "false"; return; }
    // offsets are measured against .hd-notch (the glider's containing block): li offset + item offset
    const li = el.closest("li");
    const place = () => { g.style.setProperty("--gx", `${(li?.offsetLeft ?? 0) + el.offsetLeft}px`); g.style.setProperty("--gw", `${el.offsetWidth}px`); };
    if (g.dataset.show === "true") { place(); return; }
    // first appearance: jump into place while hidden, then fade in — no slide from nowhere
    g.dataset.instant = "true"; place();
    requestAnimationFrame(() => { g.dataset.instant = "false"; g.dataset.show = "true"; });
  }, []);
  const rest = useCallback(() => glideTo(activeKey ? list.current?.querySelector<HTMLElement>(`[data-key="${activeKey}"]`) ?? null : null), [activeKey, glideTo]);
  useEffect(() => { const id = requestAnimationFrame(rest); return () => cancelAnimationFrame(id); }, [rest]);

  useEffect(() => {
    const on = () => setDock((d) => (window.scrollY > 90 ? "true" : d === "idle" ? "idle" : "false"));
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useEffect(() => {
    if (count > prev.current) { setBump(true); const t = setTimeout(() => setBump(false), 500); prev.current = count; return () => clearTimeout(t); }
    prev.current = count;
  }, [count]);


  useEffect(() => {
    const lenis = window.__hdLenis;
    if (open) {
      lenis?.stop();
      document.documentElement.style.overflow = "hidden";
      setTimeout(() => closer.current?.focus(), 50);
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
    lenis?.start();
    document.documentElement.style.overflow = "";
  }, [open]);

  const close = () => { setOpen(false); opener.current?.focus(); };
  let i = 0;

  return (
    <>
      {/* logo scrolls away with the page */}
      <header className="hd-head">
        <div className="hd-wrap hd-nav">
          <Link href="/hadana" className="hd-logo" aria-label="Hadana Store home">
            <Image src="/hadana/site/logo-mark.webp" alt="" width={52} height={52} priority />
          </Link>
        </div>
      </header>

      {/* shopping paths + actions stay; on scroll the pill rises and docks to the top edge as a notch */}
      <div className="hd-dock" data-docked={dock}>
        <div className="hd-wrap hd-nav">
          <span />
          <nav className="hd-notch" aria-label="Shop">
            <ul ref={list} className="main hd-inset" onPointerLeave={rest} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) rest(); }}>
              <span ref={glider} className="hd-glider" data-show="false" aria-hidden />
              {DROPS.map((d) => (
                <li key={d.label}>
                  <span className="lnk" data-key={d.label} tabIndex={0} role="button" aria-haspopup="true" onPointerEnter={(e) => glideTo(e.currentTarget)} onFocus={(e) => glideTo(e.currentTarget)}>{d.label} <ChevronDown /></span>
                  <div className="hd-drop">{d.sub.map(([l, h]) => <Link key={h} href={h}>{l}</Link>)}</div>
                </li>
              ))}
              <li><Link className="lnk" data-key="Purses" href={shopHref(["purses"])} onPointerEnter={(e) => glideTo(e.currentTarget)} onFocus={(e) => glideTo(e.currentTarget)}>Purses</Link></li>
            </ul>
          </nav>
          <div className="hd-actions">
            <Link className="lnk hd-only-d hd-chip-link" href="/hadana/contact">Contact</Link>
            <Link href="/hadana/cart" className="hd-cart" aria-label={`Cart, ${count} items`}>
              <BagIcon />
              <span className="hd-badge" data-bump={bump}>{count}</span>
            </Link>
            <button ref={opener} type="button" className="hd-pill" aria-expanded={open} aria-controls="hd-menu" aria-label="Open menu" onClick={() => setOpen(true)}><span className="hd-only-d">Menu</span> <MenuIcon /></button>
          </div>
        </div>
      </div>

      <div id="hd-menu" className="hd-menu" data-open={open} role="dialog" aria-modal="true" aria-label="Menu" aria-hidden={!open} inert={!open}>
        <button ref={closer} type="button" className="hd-round close" aria-label="Close menu" onClick={close}><CloseIcon /></button>
        <div className="hd-menu-in" onClick={(e) => { if ((e.target as Element).closest("a")) setOpen(false); }}>
          <nav className="big stagger" aria-label="Main">
            <Link href="/hadana" style={{ ["--i" as string]: i++ }}>Home</Link>
            {DROPS.map((d) => (
              <div key={d.label} style={{ ["--i" as string]: i++ }}>
                <Link href={d.sub[0][1]}>{d.label}</Link>
                <div className="sub">{d.sub.map(([l, h]) => <Link key={h} href={h}>{l}</Link>)}</div>
              </div>
            ))}
            <Link href={shopHref(["purses"])} style={{ ["--i" as string]: i++ }}>Purses</Link>
            <Link href="/hadana/contact" style={{ ["--i" as string]: i++ }}>Contact</Link>
          </nav>
          <div className="list stagger">
            <h2 style={{ ["--i" as string]: 2 }}>Best sellers</h2>
            {bestSellers().slice(0, 6).map((p, k) => (
              <Link key={p.id} href={`/hadana/product/${p.slug}`} style={{ ["--i" as string]: k + 3 }}>
                {p.name}<span>{fmt(p.price)} MAD</span>
              </Link>
            ))}
          </div>
          <div className="foot">
            <a href="tel:+212641243693">+212 641 243 693</a>
            <a href="mailto:hamzahadana96@gmail.com">hamzahadana96@gmail.com</a>
            <a href="https://www.instagram.com/hadana.store0/" target="_blank" rel="noreferrer">Instagram ↗</a>
            <span>Cash on delivery · Delivery from 20 MAD</span>
          </div>
        </div>
      </div>
    </>
  );
}
