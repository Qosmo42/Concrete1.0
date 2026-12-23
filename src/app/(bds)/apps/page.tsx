import type { Metadata } from "next";
import Image from "next/image";
import PageMotion from "@/components/PageMotion";
import Preview from "@/components/Preview";
import { Btn, Kinetic, SectionHead, TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "Apps and utilities" };

export default function Apps() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Studio portfolio · Android · Web · Research
            </p>
            <Kinetic as="h1" lines={["Apps built with", "curiosity."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
From research and writing to movie nights and specialist tools. See what we&apos;re making and testing.
            </p>
          </div>
          <div className="lg:col-span-5">
            <Preview
              label="Studio / Apps"
              steps={["Discover", "Explore", "Connect"]}
              views={[
                { tab: "Research", caption: "Earlier UAPDisclosureDesk Android screenshot; studio-owned project.", image: "/shots/disclosure-desk-android.webp", alt: "Research — existing BDS project screenshot" },
                { tab: "Writing", caption: "W.NE Research Edition desktop web editor preview.", image: "/shots/wne-research-desktop.webp", alt: "W.NE Research Edition desktop web editor preview" },
                { tab: "Utilities", caption: "Radio Desk NI frequency directory.", image: "/shots/radio-desk-directory.webp", alt: "Radio Desk NI frequency directory showing CB and amateur bands" },
              ]}
              cta={{ label: "Explore the app portfolio below", to: "#portfolio" }}
            />
          </div>
        </div>
      </section>

      <section id="portfolio" className="section scroll-mt-20">
        <div className="hall grid items-center gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-6">
            <p className="text-sm font-semibold text-ink-3">Live platform · Android in testing</p>
            <SectionHead className="mt-3" size="display-md" title={["UAPDisclosureDesk"]} />
            <p className="copy mt-4">
              Source-linked news, historical records, profiles, research tools and community discussion. The website is
              live; the Android release is in testing.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Btn to="https://uapdisclosuredesk.com/">Explore live platform</Btn>
              <Btn to="/projects/disclosure-desk" variant="secondary">Explore features</Btn>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:col-span-5 lg:col-start-8">
            <div className="device overflow-hidden" data-parallax>
              <Image src="/shots/disclosure-desk-android.webp" alt="UAPDisclosureDesk Android research home screen" width={510} height={1055} sizes="240px" className="h-auto w-full" />
            </div>
            <div className="device mt-12 overflow-hidden">
              <Image src="/shots/disclosure-desk-archive.webp" alt="UAPDisclosureDesk historical archive screen" width={510} height={909} sizes="240px" className="h-auto w-full" />
            </div>
          </div>
        </div>
      </section>

      <section className="section bg-panel/70">
        <div className="hall grid items-center gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-ink-3">Author software · Active development</p>
            <SectionHead className="mt-3" size="display-md" title={["W.NE"]} />
            <p className="copy mt-4">
Write with AUTHORity. An offline-first writing app with manuscript tools, structured research and a Research Edition linked to UAPDisclosureDesk.
            </p>
            <p className="mt-6"><TextLink to="/projects/wne">Explore W.NE →</TextLink></p>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <div className="device overflow-hidden">
              <Image src="/shots/wne-research-desktop.webp" alt="W.NE Research Edition desktop web editor preview" width={1440} height={900} sizes="(min-width:1024px) 640px, 100vw" className="h-auto w-full" />
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="hall grid gap-12 md:grid-cols-2 md:gap-6">
          <div className="border-t-2 border-ink pt-6">
            <p className="text-sm font-semibold text-ink-3">Cinema · Couples · Testing</p>
            <h2 className="display-md mt-3">Our Cinema</h2>
            <p className="copy mt-4">
A cinema companion for couples: movie memories, ratings, roulette and trailers in one place.
            </p>
            <p className="display-sm mt-6 text-ink-3">Your films. Your memories. Your night at the movies.</p>
            <p className="mt-6"><TextLink to="/projects/our-cinema">Explore Our Cinema →</TextLink></p>
          </div>
          <div className="border-t-2 border-ink pt-6">
            <p className="text-sm font-semibold text-ink-3">Atelier Élan · Official Android downloads</p>
            <h2 className="display-md mt-3">Two salon apps. One beautiful experience.</h2>
            <p className="copy mt-4">
Try the offline Customer and Studio demos as signed Android v0.1.7 APKs: booking, undo, calendars and client notes.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Btn to="/downloads/atelier-elan/">Download Customer & Studio APKs</Btn>
              <Btn to="https://bds-atelier-elan.pages.dev/demo.html" variant="secondary">Try live-site owner showroom</Btn>
            </div>
            <p className="fine mt-4">Android 8.0+ · Fictional offline demonstrations · No Play Store listing or actual salon bookings.</p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3">iPhone & Android</p>
          <SectionHead
            className="mt-3"
            size="display-md"
            title={["BDS on your Home Screen."]}
            lead="Add our website to your iPhone or Android Home Screen with the BDS icon."
          />
          <p className="mt-6"><TextLink to="/install">iPhone / Android install guide →</TextLink></p>

          <div className="mt-24">
            <p className="text-sm font-semibold text-ink-3">Developer Lab</p>
            <SectionHead
              className="mt-3"
              title={["Useful tools.", "Unusual ideas."]}
              lead="Smaller experiments and specialist utilities have a home here, too."
            />
            <div className="mt-12 grid gap-8 md:grid-cols-2 md:gap-6">
              {[
                ["Radio reference · Prototype", "Radio Desk NI", "Development", "/shots/radio-desk-directory.webp", "Radio Desk NI frequency directory showing CB and amateur bands", "An offline NI directory for radio fans: CB, PMR446, airband and amateur references, a scan list and a field guide."],
                ["File transfer · Developer utility", "Torrent Desk", "Experimental", "/shots/torrent-desk-transfers.webp", "Torrent Desk Android file transfer interface", "A simple Android torrent and magnet-link downloader for files you have permission to access. A specialist tool."],
              ].map(([k, t, s, img, alt, d]) => (
                <article key={t} className="panel-flat grid grid-cols-[7rem_1fr] gap-5 p-5" data-reveal>
                  <div className="overflow-hidden rounded-xl border border-iron">
                    <Image src={img} alt={alt} width={510} height={1055} sizes="112px" className="h-auto w-full" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink-3">{k}</p>
                    <h3 className="display-sm mt-1">{t}</h3>
                    <span className="chip mt-2">{s}</span>
                    <p className="mt-3 text-ink-2">{d}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section pt-0">
        <div className="hall">
          <div className="panel grid gap-6 p-7 sm:p-12 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <p className="text-sm font-semibold text-ink-3">Have an Android phone?</p>
              <Kinetic lines={["Help shape what comes next."]} className="display-lg mt-3" />
              <p className="lede mt-5">Want to test an upcoming release? Join our Play testing interest list.</p>
            </div>
            <div className="flex items-end lg:col-span-3 lg:col-start-10">
              <Btn to="/early-access">Request early access</Btn>
            </div>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
