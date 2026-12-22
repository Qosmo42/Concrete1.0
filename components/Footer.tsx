"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUp, Check, MapPin } from "lucide-react";
import { nav, showroomMapUrl, site } from "@/data/site";
import { products } from "@/data/products";
import Logo from "./Logo";

const swatches = Array.from(
  new Map(products.map((p) => [p.color.hex, p.color.name])).entries()
).slice(0, 8);

export default function Footer() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  const subscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) setSubscribed(true);
  };

  return (
    <footer>
      <div className="container" style={{ paddingInline: 0, width: "min(1240px, 100% - 40px)" }}>
        <div className="footer-panel">
          <div className="footer-top">
            <div>
              <h2>Woven with heritage. Draped for today.</h2>
              <p style={{ color: "#cbbfab", marginTop: 14, maxWidth: "44ch", fontSize: 15 }}>
                {site.tagline} — pure cotton kurtis from Surat, delivered
                thoughtfully to your doorstep.
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <Logo size={58} />
              <span className="footer-brand-big">LAKSHMI</span>
            </div>
          </div>

          <div className="footer-cols">
            <div>
              <h4>Shop</h4>
              <Link href="/shop/">All pieces</Link>
              <Link href="/shop/?category=Daily%20Wear">Daily Wear</Link>
              <Link href="/shop/?category=Printed">Printed</Link>
              <Link href="/shop/?category=Festive">Festive</Link>
              <Link href="/shop/?category=Straight">Straight</Link>
            </div>
            <div>
              <h4>Explore</h4>
              {nav.map((item) => (
                <Link key={item.label} href={item.href}>
                  {item.label}
                </Link>
              ))}
              <a href={site.instagram} target="_blank" rel="noreferrer">
                Instagram {site.instagramHandle}
              </a>
            </div>
            <div>
              <h4>Showroom</h4>
              <ul>
                {site.showroom.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <a
                href={showroomMapUrl}
                target="_blank"
                rel="noreferrer"
                style={{ display: "inline-flex", gap: 8, alignItems: "center", marginTop: 10, color: "#D9B878", fontWeight: 700, fontSize: 14.5 }}
              >
                <MapPin size={16} /> Get directions
              </a>
            </div>
            <div>
              <h4>Stay updated</h4>
              <p style={{ fontSize: 14.5, color: "#e8d9c8" }}>
                New collections, restocks and styling notes — delivered thoughtfully.
              </p>
              {subscribed ? (
                <p style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 14, color: "var(--gold-soft)", fontWeight: 700, fontSize: 14.5 }}>
                  <Check size={17} /> You’re on the list. Welcome!
                </p>
              ) : (
                <form className="newsletter-form" onSubmit={subscribe}>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Your email address"
                    aria-label="Email address for newsletter"
                  />
                  <button type="submit" className="btn btn-gold btn-sm">
                    Subscribe
                  </button>
                </form>
              )}
              <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase", color: "#b7a08d", marginTop: 22 }}>
                Choose a cotton to weave it in
              </p>
              <div className="swatch-row" aria-label="Collection colours">
                {swatches.map(([hex, name]) => (
                  <Link key={hex} href="/shop/" className="swatch" style={{ background: hex }} title={name} aria-label={`Shop ${name} kurtis`} />
                ))}
              </div>
            </div>
          </div>

          <div className="footer-bar">
            <span>
              © {new Date().getFullYear()} {site.name}. Demo storefront — sample catalogue.
            </span>
            <button
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              style={{ display: "inline-flex", gap: 7, alignItems: "center", fontWeight: 700, color: "#e8d9c8" }}
            >
              Back to top <ArrowUp size={15} />
            </button>
          </div>
        </div>
      </div>
      <div style={{ height: 26 }} />
    </footer>
  );
}
