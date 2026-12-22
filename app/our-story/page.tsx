import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Leaf, MapPin, Scissors } from "lucide-react";
import { showroomMapUrl, site } from "@/data/site";
import Reveal from "@/components/Reveal";
import { asset } from "@/lib/base";

export const metadata: Metadata = {
  title: "Our Story",
  description:
    "How Lakshmi Kurti Collection began in Surat — pure cotton kurtis, small-batch stitching and hand-finished details.",
};

export default function StoryPage() {
  return (
    <>
      <section className="page-hero container">
        <span className="eyebrow center">Our Story</span>
        <h1>Elegance in every thread,<br />since our first stitch</h1>
        <p>
          {site.name} began at a single showroom counter in Surat with one belief —
          a kurti should feel as good at the end of the day as it looks at the start.
        </p>
        <Reveal className="story-hero-img">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset("/images/story.webp")} alt="Inside the Lakshmi Kurti Collection atelier in Surat" decoding="async" />
        </Reveal>
      </section>

      <section className="container section-pad" style={{ paddingTop: "clamp(32px,5vw,56px)" }}>
        <div className="split">
          <Reveal className="split-copy">
            <span className="eyebrow">The workshop</span>
            <h2>Small batches.<br />Long-lasting cotton.</h2>
            <p>
              We buy pure cotton in rolls, cut each style by hand, and sew in small
              batches at our Surat atelier. Prints are blocked and screen-printed in
              limited runs; embroidery is guided by hand, piece by piece.
            </p>
            <p>
              That is why a sold-out favourite coming back — our customers call it{" "}
              <em>Restocked</em> — feels like a small festival. And why every review on
              our Instagram, from “Happy Customer” to “Client Love”, goes up on the
              workshop wall.
            </p>
            <Link href="/shop/" className="btn btn-primary">
              Shop the collection <ArrowRight size={16} />
            </Link>
          </Reveal>
          <Reveal className="split-copy" delay={0.1}>
            <ul className="value-list" style={{ marginTop: 0 }}>
              <li>
                <span className="v-icon"><Leaf size={18} /></span>
                <div>
                  <strong>Pure cotton first</strong>
                  <p>120 GSM everyday cotton, featherlight mulmul for summer, chanderi for festivals.</p>
                </div>
              </li>
              <li>
                <span className="v-icon"><Scissors size={18} /></span>
                <div>
                  <strong>Finished by hand</strong>
                  <p>Pintucks, scalloped hems, wooden buttons — the details you only notice when they’re missing.</p>
                </div>
              </li>
              <li>
                <span className="v-icon"><MapPin size={18} /></span>
                <div>
                  <strong>One showroom, open to all</strong>
                  <p>Walk in opposite Surat Civil Court, Athwa — try on, ask questions, stay for styling help.</p>
                </div>
              </li>
            </ul>
          </Reveal>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: "clamp(64px,9vw,120px)" }} aria-labelledby="craft-heading">
        <Reveal className="section-head">
          <div>
            <span className="eyebrow">How we work</span>
            <h2 id="craft-heading">From roll to wardrobe</h2>
          </div>
        </Reveal>
        <div className="timeline">
          {[
            {
              yr: "01",
              title: "Choose the cotton",
              text: "We feel every roll before we buy it — weight, weave and wash behaviour decide whether it earns the Lakshmi label.",
            },
            {
              yr: "02",
              title: "Cut & stitch in Surat",
              text: "Patterns are cut by hand and sewn in small batches, so a style never sits in a godown losing its freshness.",
            },
            {
              yr: "03",
              title: "Check, pack, dispatch",
              text: "Each kurti is checked thread by thread, folded with care and dispatched within 48 hours — or kept ready for you at the showroom.",
            },
          ].map((item, i) => (
            <Reveal key={item.yr} delay={i * 0.1}>
              <div className="timeline-item">
                <span className="yr">{item.yr}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal>
          <div
            className="lookbook-banner"
            style={{ marginTop: "clamp(48px,7vw,84px)" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset("/images/lookbook.webp")} alt="" aria-hidden="true" loading="lazy" decoding="async" />
            <div className="lookbook-inner">
              <span className="eyebrow light">Visit the showroom</span>
              <h2>Come, try it on in person</h2>
              <p>
                {site.showroom.lines.join(", ")}. {site.showroom.hours}.
              </p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <a href={showroomMapUrl} target="_blank" rel="noreferrer" className="btn btn-cream">
                  Get directions <ArrowRight size={16} />
                </a>
                <Link href="/shop/" className="btn btn-light">
                  Shop online first
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
