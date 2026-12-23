import type { Metadata } from "next";
import PageMotion from "@/components/PageMotion";
import { Btn, Kinetic, SectionHead } from "@/components/ui";

export const metadata: Metadata = { title: "The Unknown" };

export default function TheUnknown() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Original fiction · Speculative thriller
            </p>
            <Kinetic as="h1" lines={["The", "Unknown."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
              An archaeology-led speculative thriller about humanity, our origins and the truths waiting beneath history.
            </p>
            <div className="mt-8"><Btn to="#story" arrow="down">Read about the project below</Btn></div>
          </div>
          <div className="lg:col-span-4 lg:col-start-9">
            <div className="sign" data-hang>
              <div className="sign-board blueprint grid aspect-[3/4] place-items-center p-8 text-center">
                <div>
                  <p className="font-display text-5xl font-extrabold leading-[0.9] tracking-[-0.04em]">THE<br />UNKNOWN</p>
                  <p className="mt-4 text-xs font-semibold tracking-wide text-ink-3">AN ORIGINAL SPECULATIVE THRILLER</p>
                </div>
              </div>
            </div>
            <p className="fine mt-4 text-center">Illustrative thematic presentation, not a published book cover.</p>
          </div>
        </div>
      </section>

      <section id="story" className="section scroll-mt-20">
        <div className="hall"><div className="max-w-3xl lg:ml-[33.33%]">
          <p className="text-sm font-semibold text-ink-3">The story</p>
          <SectionHead
            className="mt-3"
            title={["Some discoveries", "change everything."]}
            lead="When an archaeological anomaly leads to a discovery beyond accepted human history, researchers find themselves confronting questions about our past, our future and what it means to be human."
          />
          <p className="copy mt-6">
            The Unknown is an original novel by Gary Boyd. Literary-agent submissions and publishing plans are ongoing;
            there is no confirmed publication date.
          </p>
          <div className="mt-8"><Btn to="/contact">Ask about the novel</Btn></div></div>
        </div>
      </section>
    </PageMotion>
  );
}
