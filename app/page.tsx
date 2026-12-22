import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Leaf,
  MapPin,
  RotateCcw,
  Scissors,
  ShoppingBag,
  Star,
  Truck,
} from "lucide-react";
import { products, categories, type Category } from "@/data/products";
import { testimonials } from "@/data/testimonials";
import { showroomMapUrl, site } from "@/data/site";
import { asset } from "@/lib/base";
import Hero from "@/components/Hero";
import Marquee from "@/components/Marquee";
import ProductCard from "@/components/ProductCard";
import Reveal from "@/components/Reveal";
import TryTheLook from "@/components/TryTheLook";
import PickKurti from "@/components/PickKurti";
import Rail from "@/components/Rail";
import MuseReels from "@/components/MuseReels";
import CartPill from "@/components/CartPill";

const categoryImages: Record<Category, string> = {
  "Daily Wear": asset("/images/products/mustard-front.webp"),
  Printed: asset("/images/products/royal-blue.webp"),
  Festive: asset("/images/products/ivory-front.webp"),
  Straight: asset("/images/products/meera-front.webp"),
};

const categoryNotes: Record<Category, string> = {
  "Daily Wear": "All-day ease",
  Printed: "Hand-block stories",
  Festive: "Zari light",
  Straight: "Clean lines",
};

export default function HomePage() {
  const worn = [...products]
    .sort((a, b) => Number(b.badge != null) - Number(a.badge != null))
    .slice(0, 8);

  return (
    <>
      <Hero />
      <Marquee />

      {/* Four moods — arch cards */}
      <section className="section-pad container" aria-labelledby="cat-heading">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">The Lakshmi archive</span>
            <h2 id="cat-heading">Four Moods. Timeless Cotton.</h2>
          </div>
          <p>
            Woven by hand, worn for a lifetime. Four small collections — from quiet
            mornings to festive evenings.
          </p>
        </Reveal>
        <div className="arch-grid">
          {categories
            .filter((c): c is Category => c !== "All")
            .map((cat, i) => (
              <Reveal key={cat} delay={i * 0.08}>
                <Link href={`/shop/?category=${encodeURIComponent(cat)}`} className="arch-card">
                  <span className="arch-frame">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={categoryImages[cat]} alt={`${cat} kurtis`} loading="eager" fetchPriority="high" decoding="async" />
                  </span>
                  <h3>{cat}</h3>
                  <span>{categoryNotes[cat]}</span>
                </Link>
              </Reveal>
            ))}
        </div>
      </section>

      <TryTheLook />
      <PickKurti />
      <Rail />

      {/* Worn in light — horizontal muse row */}
      <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="worn-heading">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">The muse arc</span>
            <h2 id="worn-heading">Draped in devotion. Worn in light.</h2>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <CartPill />
            <Link href="/shop/" className="btn btn-outline btn-sm">
              Shop the rail <ArrowRight size={15} />
            </Link>
          </div>
        </Reveal>
        <p style={{ color: "var(--muted)", maxWidth: "62ch", margin: "-18px 0 26px" }}>
          Twelve silks of the old atelier floor — chikankari, bandhani, hand-block —
          photographed as they are meant to be worn. Pause on a drape, add it to your cart.
        </p>
        <div className="snap-row">
          {worn.map((p) => (
            <div key={p.slug} className="worn-card-wrap">
              <ProductCard product={p} />
            </div>
          ))}
        </div>
      </section>

      <MuseReels />

      {/* Story split */}
      <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="story-heading">
        <div className="split">
          <Reveal className="split-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/images/story.webp")} alt="Inside the Lakshmi Kurti Collection atelier in Surat" loading="lazy" decoding="async" />
          </Reveal>
          <Reveal className="split-copy" delay={0.1}>
            <span className="eyebrow">From our atelier</span>
            <h2 id="story-heading">Stitched in Surat,<br />worn everywhere.</h2>
            <p>
              Every Lakshmi kurti begins as a roll of pure cotton in our Surat workshop —
              cut by hand, sewn in small batches, and checked thread by thread before it
              ever reaches your wardrobe.
            </p>
            <ul className="value-list">
              <li>
                <span className="v-icon"><Leaf size={18} /></span>
                <div>
                  <strong>Pure cotton, always</strong>
                  <p>No blends pretending to be cotton. Just breathable, honest fabric.</p>
                </div>
              </li>
              <li>
                <span className="v-icon"><Scissors size={18} /></span>
                <div>
                  <strong>Hand-finished details</strong>
                  <p>Pintucks, hand-guided embroidery and hems that are finished to last.</p>
                </div>
              </li>
              <li>
                <span className="v-icon"><ShoppingBag size={18} /></span>
                <div>
                  <strong>Made in small batches</strong>
                  <p>When a favourite sells out we restock it — that is the whole system.</p>
                </div>
              </li>
            </ul>
            <Link href="/our-story/" className="btn btn-primary">
              Read our story <ArrowRight size={16} />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* Reviews */}
      <section className="reviews-band" aria-labelledby="reviews-heading">
        <div className="container section-pad">
          <Reveal className="section-head">
            <div>
              <span className="eyebrow">Client love</span>
              <h2 id="reviews-heading">Worn & loved</h2>
            </div>
            <p>From our “Reviews” and “Happy Customer” highlights — thank you for letting us be part of your everyday.</p>
          </Reveal>
          <div className="grid-reviews">
            {testimonials.map((t, i) => (
              <Reveal key={t.name} as="span" delay={i * 0.08}>
                <figure className="review-card" style={{ height: "100%" }}>
                  <span className="stars" aria-label="Rated 5 out of 5">
                    {Array.from({ length: 5 }).map((_, s) => (
                      <Star key={s} size={15} fill="currentColor" strokeWidth={0} />
                    ))}
                  </span>
                  <blockquote>“{t.quote}”</blockquote>
                  <figcaption className="review-who">
                    <strong>{t.name}</strong>
                    <span>{t.detail}</span>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Trust */}
      <section className="container section-pad" aria-label="Store promises">
        <div className="trust-grid">
          {[
            { icon: <Leaf size={22} />, title: "Pure Cotton", text: "Breathable natural fabric, made for Indian summers." },
            { icon: <RotateCcw size={22} />, title: "7-Day Returns", text: site.policies.returns },
            { icon: <Truck size={22} />, title: "Fast Dispatch", text: site.policies.shipping },
            { icon: <ShoppingBag size={22} />, title: "Order on WhatsApp", text: "Message us your size and we’ll take it from there." },
          ].map((item, i) => (
            <Reveal key={item.title} delay={i * 0.07}>
              <div className="trust-item">
                <span className="t-icon">{item.icon}</span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Visit */}
      <section className="container" id="visit" style={{ paddingBottom: "clamp(70px,9vw,120px)" }} aria-labelledby="visit-heading">
        <div className="visit-grid">
          <Reveal className="visit-card">
            <span className="eyebrow light">Visit us</span>
            <h2 id="visit-heading">The Surat showroom</h2>
            <address>
              {site.showroom.lines.map((line) => (
                <span key={line} style={{ display: "block" }}>{line}</span>
              ))}
            </address>
            <div className="visit-row">
              <Clock size={17} style={{ color: "var(--gold-soft)" }} />
              <span>{site.showroom.hours} · Open all week for fittings</span>
            </div>
            <div className="visit-row">
              <MapPin size={17} style={{ color: "var(--gold-soft)" }} />
              <span>Opposite Surat Civil Court, Athwalines</span>
            </div>
            <a
              href={showroomMapUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-gold"
              style={{ marginTop: 28, alignSelf: "flex-start" }}
            >
              Get directions <ArrowRight size={16} />
            </a>
          </Reveal>
          <Reveal className="visit-media" delay={0.1}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/images/showroom.webp")} alt="Inside the Lakshmi Kurti Collection showroom, Surat" loading="lazy" decoding="async" />
          </Reveal>
        </div>
      </section>
    </>
  );
}
