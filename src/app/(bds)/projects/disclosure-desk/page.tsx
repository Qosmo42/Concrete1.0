import type { Metadata } from "next";
import Image from "next/image";
import PageMotion from "@/components/PageMotion";
import Preview from "@/components/Preview";
import { Btn, Kinetic, SectionHead, TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "UAPDisclosureDesk Case Study" };

export default function DisclosureDesk() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Real-world project · BDS studio-owned platform
            </p>
            <Kinetic as="h1" lines={["UAPDisclosureDesk."]} className="display-xl mt-6 [overflow-wrap:anywhere]" />
            <p className="lede mt-7" data-reveal>
              Explore the unexplained. Follow the evidence. An independent research platform covering source-linked
              reporting, archived case material, people and analysis.
            </p>
            <div className="mt-9 flex flex-wrap gap-3" data-reveal>
              <Btn to="https://uapdisclosuredesk.com">Explore the live website</Btn>
              <Btn to="/early-access" variant="secondary">
                Android testing interest
              </Btn>
            </div>
          </div>
          <div className="lg:col-span-5">
            <Preview
              label="Project / Research"
              steps={["Discover", "Explore", "Connect"]}
              views={[
                { tab: "Archive", caption: "Earlier archive screenshot.", image: "/shots/disclosure-desk-archive.webp", alt: "Archive — existing BDS project screenshot" },
                { tab: "Live", caption: "Earlier screenshot of the live website.", image: "/shots/disclosure-desk-live.webp", alt: "Live website — existing BDS project screenshot" },
                { tab: "Research", caption: "Earlier W.NE Research editor screenshot.", image: "/shots/disclosure-desk-editor.webp", alt: "Research editor — existing BDS project screenshot" },
              ]}
              cta={{ label: "Visit live project", to: "https://uapdisclosuredesk.com/" }}
            />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="text-sm font-semibold text-ink-3" data-reveal>
              Live website · Android build in testing
            </p>
            <SectionHead
              className="mt-4"
              title={["Building a research platform", "that people can use."]}
              lead="News, historical records, Who’s Who profiles, official video, hearings and community discussion in one place, with source links to check it all."
            />
          </div>
          <aside className="lg:col-span-4 lg:col-start-9 lg:pt-12">
            <div className="panel-flat p-6" data-reveal>
              <p className="font-display text-lg font-semibold">Explore the current website.</p>
              <p className="mt-2 text-ink-2">
                Updated regularly. Visit the{" "}
                <TextLink to="https://uapdisclosuredesk.com">live website</TextLink> for the current version.
              </p>
            </div>
            <p className="fine mt-5">
              Archived cases and original sources are presented for investigation; inclusion does not establish
              extraordinary explanations.
            </p>
          </aside>
        </div>
      </section>

      <section className="section bg-panel/70">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3" data-reveal>
            Project case study · December 2026
          </p>
          <SectionHead
            className="mt-4"
            title={["From complex information", "to usable workflows."]}
            lead="The challenge: bring scattered news, records and research tools into one public platform. Built and run by BDS, not a paid commission."
          />
          <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
            {[
              ["Find information", "Search and filter a large public archive, follow source links and compare records."],
              ["Work with information", "Writing tools, citations and investigation boards for organising research."],
              ["Keep improving", "Responsive web, an Android build in testing, ongoing maintenance and staged offline features."],
            ].map(([t, d]) => (
              <div key={t} className="border-t border-iron-strong pt-5" data-reveal>
                <h3 className="display-sm">{t}</h3>
                <p className="mt-3 text-ink-2">{d}</p>
              </div>
            ))}
          </div>

          <div className="mt-16 grid items-center gap-12 lg:grid-cols-12 lg:gap-6">
            <figure className="lg:col-span-5">
              <div className="device mx-auto max-w-sm overflow-hidden" data-parallax>
                <Image
                  src="/shots/disclosure-desk-archive.webp"
                  alt="Earlier UAPDisclosureDesk archive interface"
                  width={510}
                  height={909}
                  sizes="(min-width:1024px) 384px, 90vw"
                  className="h-auto w-full"
                />
              </div>
              <figcaption className="mt-3 text-center text-sm text-ink-3">Archive interface · November 2026</figcaption>
            </figure>
            <div className="lg:col-span-6 lg:col-start-7">
              <h3 className="display-md">What this means for businesses</h3>
              <p className="copy mt-4">
                The same approach suits catalogues, enquiries, bookings and dashboards: structure information, make it easy
                to find, keep everyday tasks simple.
              </p>
              <p className="copy mt-4">
                The case study shows the work; it doesn&apos;t promise a particular result.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Btn to="https://uapdisclosuredesk.com/">Explore UAPDisclosureDesk live</Btn>
                <Btn to="/contact?interest=walkthrough" variant="secondary">
                  Discuss your own project
                </Btn>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
