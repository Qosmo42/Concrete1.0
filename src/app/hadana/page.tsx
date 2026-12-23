import Image from "next/image";
import Link from "next/link";
import { ALL, bestSellers, fmt, shopHref } from "@/lib/hadana";
import Loader from "@/components/hadana/Loader";
import { INTRO_PRE } from "@/lib/hadana-intro";
import Hero from "@/components/hadana/Hero";
import Ring from "@/components/hadana/Ring";
import { Wave } from "@/components/hadana/Footer";
import { ArrowUpRight, CashIcon, HeadsetIcon, MedalIcon, TruckIcon } from "@/components/hadana/icons";

const BRANDS = ["lataffa", "maison-alhambra", "david-jones", "armaf", "gucci", "lv", "armani"];
const count = (c: string) => ALL.filter((p) => p.category === c).length;
const first = (c: string) => ALL.find((p) => p.category === c)!.images[0];

const ARCHES = [
  { name: "Fragrances", n: count("fragrance"), line: "Olfactory signatures that transcend time and place.", cta: "Shop all scents", href: shopHref(["fragrances", "men"]), img: "/hadana/cut/khamrah.webp", mult: false },
  { name: "Purses", n: count("purse"), line: "Structured silhouettes crafted for modern utility and quiet luxury.", cta: "Discover handbags", href: shopHref(["purses"]), img: first("purse"), mult: true },
  { name: "Accessories", n: count("accessory"), line: "Watches and fine pieces designed to elevate the everyday.", cta: "Explore accessories", href: shopHref(["accessories", "men"]), img: first("accessory"), mult: true },
];

const PERKS = [
  [TruckIcon, "Home delivery", "Available from 20 MAD, across Morocco."],
  [MedalIcon, "Premium products", "Sourced for durability, performance and lasting appeal."],
  [CashIcon, "Pay on delivery", "Cash on delivery. Pay when it’s in your hands."],
  [HeadsetIcon, "Customer support", "Call us anytime, 24/7."],
] as const;

export default function HadanaHome() {
  const best = bestSellers().slice(0, 6); // only real best sellers — no padding with other products
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: INTRO_PRE }} />
      <Loader />
      <Hero />
      <Wave over top="transparent" bottom="var(--hd-band)" />
      <div className="hd-band">

      <section id="collections" className="hd-wrap hd-sec hd-cols" aria-labelledby="col-title">
        <div className="hd-cols-head">
          <h2 id="col-title" className="hd-display hd-h2"><span className="pre">Shop by</span><em>collection</em></h2>
          <p className="hd-lede">Three houses under one roof — scent, leather and the pieces you wear every day.</p>
        </div>
        {/* editorial index rows: one collection per line; the thumbnail widens on hover */}
        <ol className="hd-rows">
          {ARCHES.map((a, i) => (
            <li key={a.name}>
              <Link href={a.href} className="hd-row-link">
                <span className="no">0{i + 1}</span>
                <span className="thumb"><Image src={a.img} alt="" width={240} height={240} className={a.mult ? "mult" : undefined} /></span>
                <span className="txt">
                  <b>{a.name}</b>
                  <small>{a.line}</small>
                </span>
                <span className="n">{a.n} pieces</span>
                <span className="go" aria-hidden><ArrowUpRight /></span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      </div>
      <Wave top="var(--hd-band)" bottom="var(--hd-cream)" flip />
      <section className="hd-brands" aria-labelledby="brands-title">
        <h2 id="brands-title" data-rise>Brands we bring to you</h2>
        <div className="hd-marquee" data-rise>
          <div className="track">
            {[0, 1].map((k) => (
              <ul key={k} aria-hidden={k === 1 || undefined}>
                {BRANDS.map((b) => (
                  <li key={b}><Image src={`/hadana/site/brands_${b}.webp`} alt={k === 0 ? b.replace("-", " ") : ""} width={140} height={48} /></li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </section>

      <Wave top="var(--hd-cream)" bottom="var(--hd-sand)" />
      <section className="hd-sand-band" aria-labelledby="best-title">
        <div className="hd-wrap hd-sec">
          <div className="hd-sec-head" data-rise>
            <h2 id="best-title" className="hd-display hd-h2">Best <em>sellers</em></h2>
            <Link href={shopHref(["fragrances", "men"])} className="hd-link" style={{ color: "var(--hd-green)" }}>View all products</Link>
          </div>
          <div className="hd-best">
            {best.map((p, i) => {
              const from = p.variants.length > 1 ? Math.min(...p.variants.map((v) => v.price)) : null;
              const alt = p.images[1];
              const size = p.name.match(/(\d+)\s?ml/i)?.[1];
              const kind = p.name.match(/extrait|eau de parfum|eau de toilette|parfum/i)?.[0];
              return (
                <Link key={p.id} href={`/hadana/product/${p.slug}`} className="hd-pcard" data-rise style={{ ["--i" as string]: i % 3 }}>
                  <div className="pic">
                    <span className="hd-tag">Best seller</span>
                    <span className="hd-price-tag">{fmt(p.price)} <i>MAD</i></span>
                    <Image src={p.images[0]} alt="" width={420} height={420} className={alt ? "has-alt" : undefined} />
                    {alt && <Image src={alt} alt="" width={420} height={420} className="alt" />}
                  </div>
                  <div className="body">
                    <small>{p.brand}</small>
                    <h3>{p.name}</h3>
                    <p className="meta">
                      {size && <span>{size} ml</span>}
                      {kind && <span>{kind.replace(/\b\w/g, (c) => c.toUpperCase())}</span>}
                      {!size && !kind && <span>{p.category === "purse" ? "Purse" : "Accessory"}</span>}
                      {from !== null && from < p.price && <em>Try 10 ml · {fmt(from)} MAD</em>}
                    </p>
                    <span className="cta">View product <ArrowUpRight /></span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
      <Wave top="var(--hd-sand)" bottom="var(--hd-cream)" flip />

      <Ring />

      <section className="hd-wrap hd-perks" aria-label="Why shop with us">
        {PERKS.map(([Icon, t, d], i) => (
          <div key={t} className="hd-perk" data-rise style={{ ["--i" as string]: i }}>
            <span className="ico"><Icon /></span>
            <b>{t}</b>
            <span>{d}</span>
          </div>
        ))}
      </section>
    </>
  );
}
