import type { Metadata } from "next";
import PageMotion from "@/components/PageMotion";
import CommandCentre from "@/components/CommandCentre";
import Stalls from "@/components/Stalls";
import { Btn, Kinetic, SectionHead, TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "Live Business Website Demos in Northern Ireland" };

function Quad({ items }: { items: [string, string, string?][] }) {
  return (
    <div className="mt-12 grid gap-8 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
      {items.map(([k, t, d], i) => (
        <div key={t} className="border-t border-iron-strong pt-5" data-reveal>
          <p className="tabular text-sm font-semibold text-ink-3">{k || `0${i + 1}`}</p>
          <h3 className="display-sm mt-2">{t}</h3>
          {d && <p className="mt-3 text-ink-2">{d}</p>}
        </div>
      ))}
    </div>
  );
}

export default function Showcase() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-6">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Live demos
            </p>
            <Kinetic as="h1" lines={["See what BDS", "could build for you."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
              Try a real website, booking system, shop or dashboard for your industry.
            </p>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal>
              <Btn to="#business-demos" arrow="down">
                Choose your industry
              </Btn>
              <Btn to="/contact?interest=walkthrough" variant="secondary">
                Request a free walkthrough
              </Btn>
            </div>
            <p className="fine mt-6" data-reveal>
              All public examples are fictional. No real orders, payments or bookings.
            </p>
            <p className="mt-3" data-reveal>
              <TextLink to="/business#starting-prices">View all prices</TextLink> · <TextLink to="/starter-shop">Proposed £29 starter shop</TextLink>
            </p>
          </div>
          <div className="lg:col-span-6">
            <CommandCentre />
          </div>
        </div>
      </section>

      <section id="business-demos" className="section scroll-mt-20">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Find your business
          </p>
          <SectionHead
            className="mt-4"
            title={["Choose your industry."]}
            lead="Eight industries. Pick yours, try the demo, see the price."
          />
          <div className="mt-12">
            <Stalls />
          </div>
          <p className="mt-8 rounded-2xl border border-iron bg-panel px-5 py-4 text-ink-2">
            <strong className="text-ink">Not listed?</strong> We build around your business, not a template.{" "}
            <TextLink to="/contact">Tell us about your idea.</TextLink>
          </p>
        </div>
      </section>

      <section className="section bg-panel/70">
        <div className="hall">
          <div>
            <p className="text-sm font-semibold text-ink-3">Why Boyd Digital Studios?</p>
            <h3 className="display-md mt-3">
              It&apos;s your business.
              <br />
              <span className="accent-ink">Make it work your way.</span>
            </h3>
            <Quad
              items={[
                ["01", "Your brand, your identity", "Your look and customer journey, not a template."],
                ["02", "You stay in control", "Manage your own content, with training and handover."],
                ["03", "Transparent quotations", "Setup, running costs and support known before you commit."],
                ["04", "Personal service", "Work directly with an independent NI developer."],
              ]}
            />
          </div>
        </div>
      </section>

      <section id="business-management" className="section scroll-mt-20">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Optional add-on
          </p>
          <SectionHead
            className="mt-4"
            title={["All your numbers.", "One simple place."]}
            lead="A private dashboard for sales, expenses, stock and trends, tailored to your business."
          />
          <Quad
            items={[
              ["Sales & expenses", "Know where you stand", "Sales, income and expenses in one organised view."],
              ["Tax records", "Less stress at tax time", "Organised records and exports for you or your accountant."],
              ["Stock & performance", "See what is selling", "See best and slower sellers, and track stock levels."],
              ["Trends & insight", "Make more informed decisions", "Compare over time to spot trends and plan ahead."],
            ]}
          />
          <div className="mt-10 grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="copy">Tick Business Management in your package below and we&apos;ll discuss the features and price.</p>
              <p className="mt-4">
                <TextLink to="#business-demos">Explore package options ↑</TextLink>
              </p>
            </div>
          </div>
          <p className="fine mt-8">
            Proposed add-on, quoted separately and not yet shown as a full demo. Tax tools help organise records and
            exports; they are not tax advice or guaranteed compliance.
          </p>
        </div>
      </section>

      <section id="business-assistant" className="section scroll-mt-20 bg-panel/70">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Planned add-on
          </p>
          <SectionHead className="mt-4" title={["Your business.", "Your own AI assistant."]} />
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <span className="chip font-semibold text-ink">BDS Business Assistant</span>
            <span className="chip">In development roadmap</span>
          </div>
          <p className="copy mt-6">
            We&apos;re planning an AI helper that knows your BDS system and walks you through everyday tasks in plain words.
          </p>
          <Quad
            items={[
              ["Made for your business", "Help that knows your system", "Guidance for the features you actually use."],
              ["Simple how-to guidance", "Get answers without the wait", "Ask in your own words, get simple steps."],
              ["Offline by design", "Help even without internet", "Runs on your device, with no per-question fees."],
              ["Support when you need it", "Stay in control", "Fix everyday issues yourself; know when to call us."],
            ]}
          />
          <p className="mt-8">
            <TextLink to="/contact">Register interest</TextLink>
          </p>
          <p className="fine mt-8">
            Planned, not yet available. It gives guidance only; it won&apos;t change your system or read customer records.
            Pricing and device support are confirmed after testing. Internet is still needed for online services.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Your journey with BDS
          </p>
          <SectionHead
            className="mt-4"
            title={["From first chat", "to launch."]}
            lead="Four steps. No commitment until you're happy with the proposal."
          />
          <div className="mt-6">

          </div>
          <ol className="grid gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-4">
            {[
              ["Choose your business style", "Try the demos, or tell us about a different industry."],
              ["Tell us what you need", "A free, no-obligation chat about goals and budget."],
              ["Make it your own", "Agree scope, design, price and plan before work starts."],
              ["Launch with confidence", "We test, train your team and hand over before going live."],
            ].map(([t, d], i) => (
              <li key={t} className="sign" data-hang>
                <div className="sign-board h-full p-6">
                  <span className="stall-no">{i + 1}</span>
                  <h3 className="display-sm mt-5">{t}</h3>
                  <p className="mt-3 text-ink-2">{d}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-10">
            <Btn to="/business#starting-prices" variant="secondary">
              Managed & ownership pricing
            </Btn>
          </div>
        </div>
      </section>

      <section className="section pt-0">
        <div className="hall">
          <div className="panel grid gap-8 p-7 sm:p-12 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-7">
              <Kinetic lines={["Make it your own."]} className="display-lg" />
              <p className="lede mt-6">
                We agree scope, timing and running costs before work starts. The first conversation is free.
              </p>
            </div>
            <div className="flex flex-col justify-end gap-3 lg:col-span-4 lg:col-start-9">
              <Btn to="/contact?sector=general">Build my quote</Btn>
              <Btn to="#business-demos" variant="secondary" arrow="up">
                Explore other industries
              </Btn>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
