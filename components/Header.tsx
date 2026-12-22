"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, Search, ShoppingBag, X } from "lucide-react";
import { nav, site } from "@/data/site";
import { useCart, cartCount } from "@/lib/store";
import Logo from "./Logo";

export default function Header() {
  const items = useCart((s) => s.items);
  const setOpen = useCart((s) => s.setOpen);
  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMounted(true), []);

  const count = mounted ? cartCount(items) : 0;

  return (
    <>
      <div className="announcement">
        Pure Cotton Kurti’s · <span>Free shipping over ₹999</span> · 7-Day Returns
      </div>
      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand" aria-label={`${site.name} — home`}>
            <Logo />
            <span className="brand-text">
              <strong>Lakshmi</strong>
              <small>Kurti Collection</small>
            </span>
          </Link>

          <nav className="main-nav" aria-label="Primary">
            {nav.map((item) => (
              <Link key={item.label} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="header-actions">
            <Link href="/shop/" className="icon-btn" aria-label="Search the collection">
              <Search size={19} strokeWidth={2} />
            </Link>
            <button
              className="icon-btn"
              onClick={() => setOpen(true)}
              aria-label={`Open cart${count ? `, ${count} item${count > 1 ? "s" : ""}` : ""}`}
            >
              <ShoppingBag size={19} strokeWidth={2} />
              {count > 0 && <span className="cart-count">{count}</span>}
            </button>
            <button
              className="icon-btn menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        <div className={`container mobile-nav${menuOpen ? " open" : ""}`}>
          {nav.map((item) => (
            <Link key={item.label} href={item.href} onClick={() => setMenuOpen(false)}>
              {item.label}
            </Link>
          ))}
        </div>
      </header>
    </>
  );
}
