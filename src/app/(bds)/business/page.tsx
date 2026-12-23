import type { Metadata } from "next";
import Image from "next/image";
import PageMotion from "@/components/PageMotion";
import CommandCentre from "@/components/CommandCentre";
import Growth from "@/components/Growth";
import Faq from "@/components/Faq";
import GoodToKnow from "@/components/GoodToKnow";
import { A, Btn, Bullets, Kinetic, SectionHead, Tag, TextLink } from "@/components/ui";
import { INDUSTRY_LINKS } from "@/lib/links";
import { ArrowUpRight, Browser, Chart, Phone, Plus } from "@/components/icons";

export const metadata: Metadata = { title: "Small Business Websites & Apps in Northern Ireland" };

const PRICES: { sector: string; scope: string; monthly: string; oneoff: string; to: string }[] = [
  { sector: "Takeaways & restaurants", scope: "Collection ordering and kitchen tools", monthly: "From £129/mo", oneoff: "or from £2,995 one-off", to: "/industries/hospitality#package-hearth" },
  { sector: "Hair & beauty", scope: "Website and bookings", monthly: "From £119/mo", oneoff: "or from £1,495 one-off", to: "/industries/salon#package-atelier" },
  { sector: "Boutique retail", scope: "Catalogue website", monthly: "From £99/mo", oneoff: "or from £1,295 one-off", to: "/industries/retail#package-eden" },
  { sector: "Trades & home services", scope: "Enquiries, jobs and scheduling", monthly: "From £129/mo", oneoff: "or from £2,995 one-off", to: "/industries/trades#package-forge" },
  { sector: "Luxury & premium brands", scope: "Signature cinematic website", monthly: "From £149/mo", oneoff: "or from £2,495 one-off", to: "/industries/premium#package-watch" },
  { sector: "Essential website", scope: "Up to 5 pages and enquiry form", monthly: "From £59/mo", oneoff: "Ownership by quotation", to: "/industries/essential" },
  { sector: "Professional services", scope: "Service pages and consultation form", monthly: "From £59/mo", oneoff: "Ownership by quotation", to: "/industries/professional" },
  { sector: "Retail online shop", scope: "Checkout, stock and products", monthly: "From £129/mo", oneoff: "Ownership by quotation", to: "/industries/retail" },
  { sector: "Pet business management", scope: "Daycare bookings, shop and stock scanner", monthly: "From £149/mo", oneoff: "or from £2,995 one-off", to: "/industries/pet" },
  { sector: "Takeaway delivery", scope: "Collection, delivery and drivers", monthly: "From £179/mo", oneoff: "Ownership by quotation", to: "/industries/hospitality#package-hearth" },
];

const FAQ = [
  { q: "What's included in Managed?", a: "Design and setup in the agreed scope, domain renewal, hosting, security updates, backup checks, initial SEO, a monthly report and up to 30 minutes of small edits a month. We aim to reply to support requests within two working days. Bigger changes are quoted." },
  { q: "Is Managed rent-to-own?", a: "No. The subscription pays for the running service. Ownership doesn't transfer over time, but you can buy it separately." },
  { q: "Who owns my domain and data?", a: "You do. The domain is registered in your business's name. We run hosting and DNS while your plan is active and explain data export before launch." },
  { q: "What if I cancel?", a: "Cancel anytime; service runs to the end of the paid month. We export your data and help move your domain. A migration quote is available if you want to host it yourself." },
  { q: "Can I buy it outright?", a: "Yes. Your quote lists what you get, ownership rights, handover and training. No BDS subscription is needed; hosting, domain and payment fees are separate." },
  { q: "How long does it take?", a: "Once content and scope are approved: a simple site in about 1–3 weeks, booking or catalogue sites in 3–6 weeks, bigger systems in phases. A target, not a guarantee. You supply branding, accurate details, images you have rights to and timely feedback." },
  { q: "Will I be top of Google?", a: "We build a search-friendly site, target the right searches and report progress. Rankings depend on search engines and competition, so no position is guaranteed." },
  { q: "What if my business grows?", a: "We review your real usage, then agree upgrade options and cost first. No rebuild where an upgrade will do. Big migrations are tested and quoted." },
  { q: "Any other costs?", a: "Standard setup is included and billing starts at launch. Payment fees, ads, heavy traffic, custom integrations, native apps, hardware and big changes are extra. Complex apps, stock, multi-location systems and data migration are quoted individually. Your written quote confirms scope, VAT and exceptions." },
  { q: "Are the demos real customers?", a: "No. The demos use fictional businesses and data, with no real orders, payments or bookings. We'll only name clients with their permission." },
];

const EXTRAS = [
  ["Additional standard content page", "£75–£150 one-off", "Layout/content complexity"],
  ["Basic appointment-request module", "£20–£40/month", "Capacity and workflow; no payments"],
  ["Email reminders / notifications", "£10–£25/month + provider costs", "Volume and provider"],
  ["Online payment or deposit setup", "£150–£300 one-off + provider fees", "Scope, verification and integration"],
  ["Up to 200 clean catalogue rows", "£100–£300 one-off", "Mapping, variants and data cleanup"],
  ["Local SEO & reporting enhancement", "£25–£60/month", "Location count, content and reporting"],
  ["Simple existing-site migration", "£150–£500 one-off", "Redirects, content and tested data migration"],
];

export default function Business() {
  return (
    <PageMotion>
      {/* Hero */}
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-6">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Business websites & apps
            </p>
            <Kinetic as="h1" lines={["Your business.", "Built around you."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
              Websites, online shops and booking systems that fit how you work.
            </p>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal>
              <Btn to="#starting-prices">See prices</Btn>
              <Btn to="/business-showcase" variant="secondary">
                Try live demos
              </Btn>
            </div>
            <p className="mt-6" data-reveal>
              <TextLink to="/starter-shop">Makers & market traders: £29 starter shop</TextLink>
            </p>
          </div>
          <div className="lg:col-span-6">
            <CommandCentre />
          </div>
        </div>
        <nav aria-label="Industries" className="hall mt-12">
          <ul className="flex flex-wrap gap-2">
            {INDUSTRY_LINKS.map((l) => (
              <li key={l.path}>
                <A to={l.path} className="chip transition-colors hover:border-ink hover:text-ink">
                  {l.label} <ArrowUpRight size={14} />
                </A>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      {/* Why BDS */}
      <section className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Why BDS
          </p>
          <SectionHead
            className="mt-4"
            title={["We make the tools that", "work your way, not ours."]}
            lead="No two businesses work the same way. We build around yours — fewer forms, fewer taps, less admin."
          />
          <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
            {[
              { icon: Browser, t: "Branded website", d: "Feels like your business, not a template." },
              { icon: Chart, t: "Useful management", d: "Schedules, enquiries and records in one place." },
              { icon: Phone, t: "Mobile-first", d: "Clear screens for customers and staff, with careful access control." },
            ].map(({ icon: Icon, t, d }) => (
              <div key={t} className="border-t border-iron-strong pt-5" data-reveal>
                <Icon size={24} className="text-link" />
                <h3 className="display-sm mt-4">{t}</h3>
                <p className="mt-3 text-ink-2">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Takeaways feature */}
      <section className="section bg-panel/70">
        <div className="hall grid items-center gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-ink-3" data-reveal>
              Featured · Takeaways
            </p>
            <SectionHead className="mt-4" size="display-md" title={["Own your orders.", "Keep more of every sale."]} />
            <p className="copy mt-6" data-reveal>
              Let regulars order direct, under your own brand. You run the menu and orders, with zero BDS commission.
            </p>
            <p className="fine mt-4">
              Collection ordering is included. Delivery, hardware and other integrations are quoted separately.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Btn to="/industries/hospitality#demo-hearth">Explore the takeaway solution</Btn>
              <Btn to="/industries/hospitality#hearth-commission-calculator" variant="secondary">
                Calculate potential savings
              </Btn>
            </div>
          </div>
          <figure className="lg:col-span-7">
            <div className="device" data-parallax>
              <Image
                src="/shots/takeaway-showroom.webp"
                alt="Fictional takeaway showroom customer website preview"
                width={1366}
                height={854}
                sizes="(min-width:1024px) 720px, 100vw"
                className="h-auto w-full"
              />
            </div>
          </figure>
        </div>
      </section>

      {/* Growth */}
      <section className="section">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-ink-3" data-reveal>
              Room to grow
            </p>
            <SectionHead
              className="mt-4"
              size="display-md"
              title={["Built to grow", "with your business."]}
              lead="Start with what you need. When you outgrow it, we review your real usage and agree the options and cost with you first."
            />
            <div className="mt-6 flex flex-wrap gap-4">
              <TextLink to="#starting-prices">Explore our plans ↓</TextLink>
              <TextLink to="/contact?sector=general&interest=growth">Discuss growth plans</TextLink>
            </div>
          </div>
          <div className="lg:col-span-7">
            <Growth />
          </div>
        </div>
      </section>

      {/* Prices */}
      <section id="starting-prices" className="section scroll-mt-20">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Prices
          </p>
          <SectionHead
            className="mt-4"
            title={["Two ways", "to pay."]}
            lead="Same solutions. Pay monthly and we run it, or buy it once and own it."
          />

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="panel p-7" data-reveal>
              <p className="text-sm font-semibold text-ink-3">Managed · monthly</p>
              <h3 className="display-sm mt-2">We build it. We run it.</h3>
              <div className="mt-5">
                <Tag price="From £59/month" note="No upfront build fee" tilt={-2} />
              </div>
              <Bullets
                className="mt-6"
                items={[
                  "Website and agreed tools",
                  "Hosting, domain and updates",
                  "Backups, SEO and a monthly report",
                  "Small edits and support",
                  "Cancel anytime",
                ]}
              />
            </div>
            <div className="panel-flat p-7" data-reveal>
              <p className="text-sm font-semibold text-ink-3">Ownership · one-off</p>
              <h3 className="display-sm mt-2">Your system. Yours to keep.</h3>
              <div className="mt-5">
                <Tag price="One-off" note="Written quote" tilt={2} />
              </div>
              <Bullets
                className="mt-6"
                items={[
                  "Agreed deliverables and handover",
                  "Training and launch support",
                  "No BDS subscription needed",
                  "Optional BDS maintenance",
                ]}
              />
            </div>
          </div>

          <div className="mt-12 overflow-hidden rounded-[18px] border border-iron bg-panel">
            <table className="w-full text-left">
              <caption className="sr-only">Indicative starting prices by business type</caption>
              <thead className="hidden border-b border-iron bg-ground text-sm text-ink-3 md:table-header-group">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Business</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Scope</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Managed</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">Ownership</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-iron">
                {PRICES.map((p) => (
                  <tr key={p.sector + p.monthly} className="grid grid-cols-2 gap-x-4 px-5 py-4 transition-colors hover:bg-ground md:table-row md:p-0">
                    <th scope="row" className="col-span-2 font-display text-lg font-semibold md:px-5 md:py-4">
                      <A to={p.to} className="hover:text-link">
                        {p.sector}
                      </A>
                    </th>
                    <td className="col-span-2 text-ink-2 md:px-5 md:py-4">{p.scope}</td>
                    <td className="tabular mt-2 font-semibold md:mt-0 md:px-5 md:py-4 md:text-right">{p.monthly}</td>
                    <td className="tabular mt-2 text-right text-ink-2 md:mt-0 md:px-5 md:py-4">
                      <A to={p.to} className="inline-flex items-center gap-1 hover:text-link">
                        {p.oneoff} <ArrowUpRight size={14} />
                      </A>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Btn to="/business-showcase#business-demos">Build your example package</Btn>
          </div>

          <div className="mt-20 grid gap-10 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-4">
              <h3 className="display-md">Common extras</h3>
              <p className="copy mt-4">
                Budget guides, not promises. Included features are never charged twice; your written quote confirms the
                final price.
              </p>
            </div>
            <div className="lg:col-span-8">
              <div className="hidden overflow-hidden rounded-[18px] border border-iron bg-panel sm:block">
                <table className="w-full text-left">
                  <thead className="border-b border-iron bg-ground text-sm text-ink-3">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-semibold">Common add-on</th>
                      <th scope="col" className="px-5 py-3 font-semibold">Guide</th>
                      <th scope="col" className="px-5 py-3 font-semibold">What affects cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-iron">
                    {EXTRAS.map(([a, b, c]) => (
                      <tr key={a}>
                        <th scope="row" className="px-5 py-3.5 font-medium">
                          {a}
                        </th>
                        <td className="tabular px-5 py-3.5 font-semibold">{b}</td>
                        <td className="px-5 py-3.5 text-ink-2">{c}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-iron rounded-[18px] border border-iron bg-panel sm:hidden">
                {EXTRAS.map(([a, b, c]) => (
                  <li key={a} className="px-5 py-4">
                    <p className="font-medium">{a}</p>
                    <p className="tabular mt-1 font-semibold">{b}</p>
                    <p className="mt-1 text-sm text-ink-3">{c}</p>
                  </li>
                ))}
              </ul>
              <p className="fine mt-4">
                Example: Essential at £59/mo plus appointment requests (£20–£40/mo) is about £79–£99/mo, before extras,
                VAT and third-party fees.
              </p>
            </div>
          </div>

          <div className="mt-20">
            <h3 className="display-md">Worked examples</h3>
            <div className="mt-6">

            </div>
            <ul className="grid gap-x-6 gap-y-10 md:grid-cols-3">
              {[
                ["Plumber · Essential site", "£59/month", "£708 a year at the starting rate. Up to five pages."],
                ["Independent retailer · Catalogue", "£99/month", "£1,188 a year. Full shop from £129/mo (£1,548 a year)."],
                ["Salon · Booking workflow", "£119/month", "£1,428 a year at the starting rate."],
              ].map(([t, p, d], i) => (
                <li key={t} className="sign" data-hang>
                  <div className="sign-board h-full p-6">
                    <h4 className="font-display text-lg font-semibold">{t}</h4>
                    <div className="mt-4">
                      <Tag price={p} tilt={i % 2 ? 2 : -2.5} />
                    </div>
                    <p className="mt-4 text-ink-2">{d}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <GoodToKnow
            items={[
              "Starting prices are for one business and the standard scope.",
              "Managed billing starts at launch; cancel anytime.",
              "Extras, third-party fees and any VAT are confirmed in a written quote.",
              "Worked examples and budget guides are illustrations, not quotes; nothing is committed until you agree one.",
              "No universal delivery or uptime guarantee.",
              "Demos use fictional data.",
            ]}
            summary="Good to know: fees, VAT & demos"
          />

          <div className="mt-20 grid gap-10 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-4">
              <h3 className="display-md">Frequently asked questions</h3>
            </div>
            <div className="lg:col-span-8">
              <Faq items={FAQ} />
            </div>
          </div>
        </div>
      </section>

      {/* Switching, security & support */}
      <section id="delivery-confidence" className="section scroll-mt-20 bg-panel/70">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Plan with confidence
          </p>
          <SectionHead
            className="mt-4"
            title={["Switching, security", "and support."]}
            lead="We agree the plan before anything live changes."
          />
          <div className="mt-10 grid gap-8 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            {[
              ["Moving an existing site", "We map pages, redirects and search rankings, then switch in stages with a way back."],
              ["Your data", "Products and customer records imported and checked on a test copy first."],
              ["Backups & recovery", "Backup frequency and restore tests agreed before launch."],
              ["Support", "Normal requests answered within two working days. Urgent cover agreed separately."],
            ].map(([t, d]) => (
              <div key={t} className="border-t border-iron-strong pt-5" data-reveal>
                <h3 className="display-sm">{t}</h3>
                <p className="mt-3 text-ink-2">{d}</p>
              </div>
            ))}
          </div>

          <div className="faq mt-10">
            <details>
              <summary>
                Read the full details
                <Plus size={20} className="plus" />
              </summary>
              <div className="answer space-y-10">
                <div>
                  <h3 className="display-sm">Before launch</h3>
                  <Bullets
                    className="mt-4"
                    items={[
                      "Confirm who can access owner and staff areas; use separate accounts and least-privilege roles, with MFA where supported.",
                      "Use HTTPS, protected secrets, validated forms, abuse controls, patched dependencies, and separate development and production data.",
                      "Agree backup frequency, retention and restore targets; test restoration on a non-production copy before launch.",
                      "Agree what counts as urgent, how to contact us, service reporting, responsibility for payment providers and the response targets in writing.",
                    ]}
                  />
                  <p className="fine mt-4">
                    Example discussion targets (not a promised SLA): daily backup for a low-volume database; a 24-hour
                    recovery-point target and one-working-day restore target if suitable. Higher-volume orders may need
                    more frequent backups and a separate monitored support plan. Final targets are tested and agreed
                    before launch.
                  </p>
                </div>
                <div>
                  <h3 className="display-sm">Growing: a second location</h3>
                  <p className="copy mt-3">
                    Illustrative scenario: a business opens a second site and needs location-specific hours, stock and
                    booking capacity, shared reporting and different staff permissions.
                  </p>
                  <ol className="mt-4">
                    {[
                      ["Map:", "list locations, current stock or booking tools and who needs access."],
                      ["Agree:", "estimate catalogue sizes, monthly orders and peak periods; agree reports and roles."],
                      ["Verify:", "stage the migration, measure capacity, test restore and agree rollout before connecting live systems."],
                    ].map(([t, d], i) => (
                      <li key={t} className="flex gap-5 border-t border-iron py-4">
                        <span className="stall-no">{i + 1}</span>
                        <p className="text-ink-2">
                          <strong className="font-display text-lg text-ink">{t}</strong> {d}
                        </p>
                      </li>
                    ))}
                  </ol>
                  <p className="fine mt-2">
                    Additional location licences, integrations and capacity are quoted separately.
                  </p>
                </div>
                <div>
                  <h3 className="display-sm">Post-quantum security</h3>
                  <p className="copy mt-3">
                    Our Cloudflare-hosted website benefits from provider support for hybrid post-quantum key exchange when
                    a compatible client connects. We use established, standards-based encryption rather than inventing our
                    own. Development prioritises protected secrets, least-privilege access, dependency reviews, timely
                    patches, abuse prevention and tested recovery. We are planning for evolving authentication,
                    certificates and code-signing standards, with staged upgrades as technologies become available.
                  </p>
                  <p className="fine mt-3">
                    Hybrid key exchange is one layer, not complete post-quantum security; coverage depends on hosting,
                    application and device. No system can be guaranteed immune to attack.{" "}
                    <A to="/#post-ai-security" className="textlink">
                      Read the studio&apos;s security note
                    </A>
                    .
                  </p>
                </div>
                <div>
                  <h3 className="display-sm">Example monthly report</h3>
                  <p className="copy mt-3">
                    We explain traffic and search visibility, completed work, issues and next actions.{" "}
                    <A to="/sample-report" className="textlink">
                      See an example report
                    </A>{" "}
                    (a fictional template, not performance evidence). Rankings and results are not guaranteed. Our
                    showcase concepts are not customer testimonials; we publish client references only with permission.
                  </p>
                </div>
              </div>
            </details>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Btn to="/contact?sector=general&interest=migration" variant="secondary">
              Discuss my existing website
            </Btn>
            <Btn to="/contact?interest=growth" variant="secondary">
              Discuss growth plans
            </Btn>
          </div>
        </div>
      </section>

      {/* Closing band */}
      <section className="section">
        <div className="hall">
          <div className="panel grid gap-8 p-7 sm:p-12 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-7">
              <p className="text-sm font-semibold text-ink-3">See our real work</p>
              <Kinetic lines={["Explore a live", "platform by BDS."]} accent={[1]} className="display-lg mt-4" />
              <p className="lede mt-6">
                UAPDisclosureDesk is our own live research platform, not a demo or client project.
              </p>
              <p className="mt-5">
                <TextLink to="/business-showcase#business-management">Explore Business Management</TextLink>
              </p>
            </div>
            <div className="flex flex-col justify-end gap-3 lg:col-span-4 lg:col-start-9">
              <Btn to="/projects/disclosure-desk">Read the case study</Btn>
              <Btn to="/contact?interest=walkthrough" variant="secondary">
                Request a free walkthrough
              </Btn>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
