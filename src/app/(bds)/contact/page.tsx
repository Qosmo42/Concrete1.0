import type { Metadata } from "next";
import { Suspense } from "react";
import PageMotion from "@/components/PageMotion";
import Preview from "@/components/Preview";
import ContactForm from "@/components/ContactForm";
import { Btn, Kinetic } from "@/components/ui";
import { EMAIL } from "@/lib/links";

export const metadata: Metadata = { title: "Request a Free Business Website Walkthrough" };

function Card({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="blueprint flex h-full flex-col justify-end p-6">
      <p className="text-xs font-semibold text-ink-3">Illustrative concept / sample data</p>
      <p className="mt-2 font-display text-3xl font-bold leading-[1] tracking-tight">{title}</p>
      <ul className="mt-4 space-y-1.5 text-ink-2">
        {items.map((i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="node" aria-hidden /> {i}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Contact() {
  const subject = encodeURIComponent("Free 15-minute walkthrough request");
  const body = encodeURIComponent("Business name:\nBusiness type:\nWhat would you like to improve?\nPreferred time:\n");
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Business enquiries · No obligation
            </p>
            <Kinetic as="h1" lines={["Let's build", "something useful."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
Tell us about your business. We&apos;ll talk through what you need and send a written quote.
            </p>
          </div>
          <div className="lg:col-span-5">
            <Preview
              label="Studio / Enquiry"
              steps={["Your business", "Your goals", "Your budget"]}
              views={[
                { tab: "Discover", caption: "No obligation; the enquiry form below prepares your request.", body: <Card title="Tell us what you need" items={["Your business", "Your goals", "Your budget"]} /> },
                { tab: "Discuss", caption: "No obligation; the enquiry form below prepares your request.", body: <Card title="Your free 15-minute walkthrough" items={["Speak directly with Gary Boyd", "No sales pressure", "No obligation"]} /> },
                { tab: "Plan", caption: "No obligation; the enquiry form below prepares your request.", body: <Card title="Written quote" items={["Scope", "Running costs", "Options"]} /> },
              ]}
              cta={{ label: "Continue to enquiry form below", to: "#enquiry" }}
            />
          </div>
        </div>
      </section>

      <section id="enquiry" className="section scroll-mt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <Kinetic lines={["Start a conversation."]} className="display-lg" />
            <p className="lede mt-5 mb-10">
Not sure yet? Choose the free walkthrough and we&apos;ll explore it together.
            </p>
            <Suspense fallback={<div className="panel h-[48rem]" aria-hidden />}>
              <ContactForm />
            </Suspense>
          </div>

          <aside className="lg:col-span-4 lg:col-start-9">
            <div className="lg:sticky lg:top-28">
              <div className="sign" data-hang>
                <div className="sign-board p-6">
                  <h2 className="display-sm">Your free 15-minute walkthrough</h2>
                  <p className="mt-3 text-ink-2">
                    Speak directly with Gary. We&apos;ll look at a relevant demo, your current process and a likely starting
                    scope. Any industry welcome.
                  </p>
                  <a href={`mailto:${EMAIL}`} className="textlink mt-5 break-all">
                    {EMAIL}
                  </a>
                  <div className="mt-5 flex flex-col gap-3">
                    <a href={`mailto:${EMAIL}?subject=${subject}&body=${body}`} className="btn btn-secondary">
                      Request by email instead
                    </a>
                    <Btn to="/business-showcase" variant="secondary">
                      Explore live demos
                    </Btn>
                  </div>
                  <p className="fine mt-5">
                    No appointment is booked automatically; Gary confirms a time by email or your chosen method.
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </PageMotion>
  );
}
