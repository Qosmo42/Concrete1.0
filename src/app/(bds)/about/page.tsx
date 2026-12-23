import type { Metadata } from "next";
import PageMotion from "@/components/PageMotion";
import Preview from "@/components/Preview";
import { Btn, Kinetic, SectionHead, TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "Meet Gary Boyd" };

function Statement({ line }: { line: string }) {
  return (
    <div className="blueprint flex h-full flex-col justify-end p-6">
      <p className="text-xs font-semibold text-ink-3">Illustrative concept / sample data</p>
      <p className="mt-2 font-display text-3xl font-bold leading-[1] tracking-tight">{line}</p>
    </div>
  );
}

export default function About() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Independent studio · Northern Ireland
            </p>
            <Kinetic as="h1" lines={["Meet the person", "behind BDS."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
One founder, one studio, in Northern Ireland. Straight answers about what your business actually needs.
            </p>
          </div>
          <div className="lg:col-span-5">
            <Preview
              label="Studio / Approach"
              steps={["Listen", "Design", "Refine"]}
              views={[
                { tab: "Design", caption: "Independent studio approach.", body: <Statement line="Not ordinary. By design." /> },
                { tab: "Discuss", caption: "Independent studio approach.", body: <Statement line="My approach starts with listening." /> },
                { tab: "Plan", caption: "Independent studio approach.", body: <Statement line="Written scope and costs" /> },
              ]}
              cta={{ label: "Talk to Gary", to: "/contact" }}
            />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="hall grid gap-10 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-3">
            <div className="sign w-40" data-hang>
              <div className="sign-board grid aspect-square place-items-center">
                <span className="font-display text-5xl font-extrabold tracking-[-0.04em]" aria-hidden>
                  GB
                </span>
              </div>
            </div>
          </div>
          <div className="lg:col-span-8 lg:col-start-5">
            <p className="text-sm font-semibold text-ink-3" data-reveal>
              Founder · Northern Ireland
            </p>
            <Kinetic lines={["Gary Boyd"]} className="display-lg mt-3" />
            <p className="lede mt-6" data-reveal>
              I have a degree in Computing and Interactive Multimedia Design and a background in customer-facing
              technical support. I started BDS because technology should fit the way people work, not the other way
              round.
            </p>
            <p className="copy mt-5" data-reveal>
              I start by listening: we map the tasks that eat your time, show you a working idea, agree scope and cost in
              writing, then test before launch.
            </p>
            <p className="display-sm mt-8" data-reveal>
              We make the tools that work your way, not ours.
            </p>
            <div className="mt-8 flex flex-wrap gap-3" data-reveal>
              <Btn to="/contact?interest=walkthrough">Request a free walkthrough with Gary</Btn>
              <Btn to="/projects/disclosure-desk" variant="secondary">
                See a real studio project
              </Btn>
            </div>
          </div>
        </div>
      </section>

      <section className="section bg-panel/70">
        <div className="hall grid gap-14 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <SectionHead size="display-md" title={["What is Boyd", "Digital Studios?"]} />
          </div>
          <div className="space-y-5 lg:col-span-6 lg:col-start-7">
            <p className="lede" data-reveal>
An independent NI studio making business software, apps, research tools, games and fiction.
            </p>
            <p className="copy" data-reveal>
Our principles: respect the people using the product, design for real needs and give ownership back to the user.
            </p>
          </div>

          <div className="lg:col-span-5">
            <SectionHead size="display-md" title={["Our approach"]} />
          </div>
          <div className="space-y-5 lg:col-span-6 lg:col-start-7">
            <p className="copy" data-reveal>
              We look for the small frustrations that add up: re-entering the same address, adding materials one at a
              time, losing a note, or switching apps to finish a simple task.
            </p>
            <p className="copy" data-reveal>
              Many projects are still in development. We always label what&apos;s live, what&apos;s a prototype and what&apos;s
              planned, and business demos use fictional data.
            </p>
          </div>

          <div className="lg:col-span-5">
            <SectionHead size="display-md" title={["Original stories"]} />
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <p className="copy" data-reveal>
              <strong className="text-ink">The Unknown</strong> — our original speculative thriller about archaeology and
              hidden history.{" "}
              <TextLink to="/projects/the-unknown">Explore the novel</TextLink>
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Btn to="/apps">Explore our apps</Btn>
              <Btn to="/contact" variant="secondary">
                Get in touch
              </Btn>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
