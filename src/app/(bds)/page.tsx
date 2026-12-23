import Image from "next/image";
import PageMotion from "@/components/PageMotion";
import Journey from "@/components/Journey";
import LiquidHeadline from "@/components/LiquidHeadline";
import HeroFloor from "@/components/HeroFloor";
import Showroom from "@/components/Showroom";
import GoodToKnow from "@/components/GoodToKnow";
import { A, Btn, Bullets, Kinetic, SectionHead, Tag, TextLink } from "@/components/ui";
import { INDUSTRY_LINKS, EMAIL } from "@/lib/links";
import { Shield, Key, Route, ArrowUpRight } from "@/components/icons";

const SCOPES = [
  {
    title: "Essential websites",
    price: "From £59/month",
    text: "Up to five pages, hosting, domain and support.",
    link: { label: "See Essential", to: "/industries/essential" },
  },
  {
    title: "Retail & online shops",
    price: "From £99/month",
    text: "A product catalogue. Full shop with checkout and stock from £129/month.",
    link: { label: "See retail demos", to: "/industries/retail" },
  },
  {
    title: "Trades & services",
    price: "From £129/month",
    text: "Enquiries, quotes and job scheduling in one place.",
    link: { label: "See trades demos", to: "/industries/trades" },
  },
];

export default function Home() {
  return (
    <PageMotion>
      {/* ───────────── Hero ───────────── */}
      <section className="relative z-[1] flex bg-ground min-h-[min(860px,calc(100svh-var(--header-h)))] items-center pb-40 pt-12 sm:pt-16 lg:pb-48 lg:pt-20">
        <HeroFloor />
        <div className="hero-mist" aria-hidden />
        <div className="hall relative z-[1] grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <LiquidHeadline>
              <Kinetic as="h1" lines={["More customers.", "Less hassle."]} className="display-poster liquid" />
            </LiquidHeadline>
            <p className="lede mt-6" data-reveal>
              Websites, online shops and booking tools for local businesses in Northern Ireland. Try the live demos first, then get a written quote.
            </p>
            <div className="mt-10" data-reveal>
              <span className="well">
                <Btn to="/contact?interest=walkthrough" className="cta-glow">
                  Book a walkthrough
                </Btn>
              </span>
            </div>
          </div>
        </div>
        <A to="/business#starting-prices" className="price-sticker" aria-label="Websites from £59 a month. See prices">
          <span className="price-sticker__from">from</span>
          <span className="price-sticker__num">£59</span>
          <span className="price-sticker__per">a month</span>
        </A>
      </section>

      {/* ───────────── Journey (pinned) ───────────── */}
      <section id="journey" className="section scroll-mt-24">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            01 — See it work
          </p>
          <SectionHead
            className="mt-4"
            title={["One idea.", "Every screen."]}
            lead="Watch one fictional shop grow from website to app to dashboard. Try the sample order on the way."
          />
          <div className="mt-14">
            <Journey />
          </div>
        </div>
      </section>

      {/* ───────────── Showroom ───────────── */}
      <section className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            02 — Your industry
          </p>
          <SectionHead
            className="mt-4"
            title={["Same care.", "Different businesses."]}
            lead="Pick your industry to see how the look and customer journey change."
          />
          <div className="mt-12">
            <Showroom />
          </div>
          <nav aria-label="Industries" className="mt-10">
            <ul className="flex flex-wrap gap-2">
              {INDUSTRY_LINKS.map((l) => (
                <li key={l.path} data-reveal>
                  <A to={l.path} className="chip transition-colors hover:border-ink hover:text-ink">
                    {l.label} <ArrowUpRight size={14} />
                  </A>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-8" data-reveal>
            <TextLink to="/business-showcase">Browse all eight live demos ↗</TextLink>
          </p>
        </div>
      </section>

      {/* ───────────── Prices ───────────── */}
      <section id="prices" className="section bg-panel/70">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            03 — Prices
          </p>
          <SectionHead
            className="mt-4"
            title={["Start simple.", "Grow when you're ready."]}
            lead="Monthly prices with standard setup included. Or buy it outright."
          />
          <div className="mt-6">

          </div>
          <ul className="grid gap-x-6 gap-y-10 md:grid-cols-3">
            {SCOPES.map((s, i) => (
              <li key={s.title} className="sign" data-hang>
                <div className="sign-board flex h-full flex-col p-6">
                  <div className="flex items-center justify-between">
                    <span className="stall-no">{i + 1}</span>
                    <Tag price={s.price} tilt={i % 2 ? 2 : -2.5} />
                  </div>
                  <h3 className="display-sm mt-6">{s.title}</h3>
                  <p className="mt-3 flex-1 text-ink-2">{s.text}</p>
                  <TextLink to={s.link.to} className="mt-5">
                    {s.link.label}
                  </TextLink>
                </div>
              </li>
            ))}
          </ul>

          <div className="sign mt-10" data-hang>
            <div className="sign-board flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-5">
                <p className="tabular font-display text-5xl font-extrabold leading-none tracking-[-0.04em]">
                  £29<span className="text-xl font-semibold tracking-tight text-ink-3">/mo</span>
                </p>
                <p className="max-w-md text-ink-2">
                  <span className="chip mr-2">Proposed</span>
                  Starter shop for makers and market traders. Up to 50 products, your own checkout, no BDS commission.
                </p>
              </div>
              <TextLink to="/starter-shop">Explore the starter shop</TextLink>
            </div>
          </div>

          <GoodToKnow
            items={[
              "All demos are fictional: no real orders, payments or bookings.",
              "Managed plans: standard setup included, cancel anytime. Buying outright is also possible.",
              "Extras, third-party fees and any VAT are confirmed in writing before work starts.",
              "The £29 starter plan is proposed; setup, domain, payment fees and support are confirmed before you commit.",
            ]}
            summary="Good to know: fees, VAT & demos"
          />
          <div className="mt-6">
            <Btn to="/business#starting-prices" variant="secondary">
              Compare all prices
            </Btn>
          </div>
        </div>
      </section>

      {/* ───────────── Real work ───────────── */}
      <section className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Real work
          </p>
          <SectionHead className="mt-4" title={["A live platform,", "not just a concept."]} />
          <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-5">
              <h3 className="display-md">UAPDisclosureDesk</h3>
              <p className="copy mt-4" data-reveal>
                Our own public research platform: source-linked news, a searchable archive and writing tools. Built and
                run by BDS, not a client commission.
              </p>
              <Bullets
                className="mt-6"
                items={[
                  "Search and filter records",
                  "Editing, citations and research boards",
                  "Responsive web and Android app",
                ]}
              />
              <div className="mt-7 flex flex-wrap gap-3">
                <Btn to="/projects/disclosure-desk">Read the case study</Btn>
                <Btn to="https://uapdisclosuredesk.com/" variant="secondary">
                  Visit the live platform
                </Btn>
              </div>
            </div>
            <figure className="lg:col-span-7">
              <div className="device overflow-hidden" data-parallax>
                <div className="browser-bar" aria-hidden>
                  <i />
                  <i />
                  <i />
                  <span className="ml-3 text-xs text-ink-3">uapdisclosuredesk.com</span>
                </div>
                <Image
                  src="/shots/disclosure-desk-live-home-hero.webp"
                  alt="Earlier screenshot of the live UAPDisclosureDesk website"
                  width={1536}
                  height={501}
                  sizes="(min-width:1024px) 720px, 100vw"
                  className="h-auto w-full"
                />
              </div>
              <figcaption className="mt-3 text-sm text-ink-3">
                Screenshot, November 2026. The live site may look newer.
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* ───────────── People + approach ───────────── */}
      <section className="section bg-panel/70">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Who you&apos;re working with
          </p>
          <Kinetic
            as="h2"
            lines={["Not the way software", "says you should work.", "The way you actually do."]}
            accent={[2]}
            className="display-lg mt-4"
          />
          <ul className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
            {[
              {
                t: "Talk to the founder",
                d: "Your first chat is with Gary, about how your business runs.",
                l: { label: "Meet Gary", to: "/about" },
              },
              {
                t: "Try before you decide",
                d: "Click through the customer side and the owner tools first.",
                l: { label: "Open the demos", to: "/business-showcase" },
              },
              {
                t: "Know the cost up front",
                d: "Scope, price and support agreed in writing. No commitment on the first call.",
                l: { label: "How we plan support", to: "/business#delivery-confidence" },
              },
            ].map((x) => (
              <li key={x.t} className="border-t-2 border-ink pt-5" data-reveal>
                <h3 className="display-sm">{x.t}</h3>
                <p className="mt-3 text-ink-2">{x.d}</p>
                <TextLink to={x.l.to} className="mt-4">
                  {x.l.label}
                </TextLink>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────────── Security ───────────── */}
      <section id="post-ai-security" className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Security
          </p>
          <SectionHead
            className="mt-4"
            title={["Built for the", "post-quantum era."]}
            lead="After the UK NCSC's December 2026 call to act, we're moving our sites to post-quantum-ready security, step by step."
          />
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Key,
                t: "Future-ready connections",
                d: "Hybrid post-quantum key exchange through Cloudflare, on supported devices.",
              },
              {
                icon: Shield,
                t: "Secure by habit",
                d: "Protected secrets, minimal access, prompt patches and tested backups.",
              },
              {
                icon: Route,
                t: "A clear upgrade path",
                d: "Staged upgrades as new standards arrive.",
              },
            ].map(({ icon: Icon, t, d }) => (
              <div key={t} className="border-t border-iron-strong pt-5" data-reveal>
                <Icon size={24} className="text-link" />
                <h3 className="display-sm mt-4">{t}</h3>
                <p className="mt-3 text-ink-2">{d}</p>
              </div>
            ))}
          </div>
          <p className="fine mt-10">
            One layer of protection, not complete post-quantum security. No system is immune to attack. Informed by{" "}
            <A to="https://www.ncsc.gov.uk/news/ncsc-advises-urgent-action-on-migration-to-post-quantum-cryptography" className="textlink">
              NCSC guidance
            </A>
            ,{" "}
            <A to="https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/" className="textlink">
              Cloudflare&apos;s post-quantum roadmap
            </A>{" "}
            and{" "}
            <A to="https://openai.com/index/joint-statement-recent-advances-cryptography/" className="textlink">
              the joint cryptography announcement
            </A>
            .
          </p>
          <p className="mt-6">
            <TextLink to="/business#delivery-confidence">Our security and support approach</TextLink>
          </p>
        </div>
      </section>

      {/* ───────────── Studio projects ───────────── */}
      <section id="projects" className="section bg-panel/70">
        <div className="hall grid gap-10 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-ink-3" data-reveal>
              Beyond client work
            </p>
            <SectionHead
              className="mt-4"
              size="display-md"
              title={["Original studio", "projects."]}
              lead="Software, games and fiction we make for ourselves."
            />
          </div>
          <ul className="divide-y divide-iron border-y border-iron lg:col-span-6 lg:col-start-7">
            {[
              ["Apps & research tools", "/apps"],
              ["Games", "/games"],
              ["The Unknown · original fiction", "/projects/the-unknown"],
            ].map(([l, to]) => (
              <li key={to}>
                <A
                  to={to}
                  className="group flex items-center justify-between py-6 font-display text-[clamp(1.4rem,2.6vw,2rem)] font-semibold tracking-tight"
                >
                  {l}
                  <ArrowUpRight size={24} className="text-ink-3 transition-transform duration-500 group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-ink" />
                </A>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────────── Close ───────────── */}
      <section className="section">
        <div className="hall">
          <div className="panel relative overflow-hidden px-6 py-14 sm:px-12 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-6">
              <div className="lg:col-span-7">
                <p className="text-sm font-semibold text-ink-3">04 — Let&apos;s talk</p>
                <Kinetic lines={["What could we", "build for you?"]} accent={[1]} className="display-lg mt-4" />
                <p className="lede mt-6">
                  Tell us what you&apos;d like to improve. A free 15-minute walkthrough, no pressure and no promises we
                  can&apos;t keep.
                </p>
              </div>
              <div className="flex flex-col justify-end gap-5 lg:col-span-4 lg:col-start-9">
                <div className="flex flex-wrap gap-3">
                  <Btn to="/contact?interest=walkthrough">Request a free walkthrough</Btn>
                  <Btn to={`mailto:${EMAIL}`} variant="secondary">
                    Email us
                  </Btn>
                </div>
                <p className="text-sm text-ink-3">
                  Based in Northern Ireland, working across Belfast, Bangor and Ards &amp; North Down.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
