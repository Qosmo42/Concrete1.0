import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";
import { HeroSlider } from "./HeroSlider";

export function Hero() {
  return (
    <HeroSlider>
      {/* Navy overlays keep the text readable over every slide (text sits on the left, so the gradient fades to the right) */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-linear-to-r from-navy/95 via-navy/70 to-navy/5 sm:via-navy/55"
      />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-56 bg-linear-to-t from-navy/85 to-transparent" />

      <div className="container-x flex min-h-175 flex-col justify-center pb-44 pt-16 sm:min-h-175 sm:pb-44 sm:pt-24 lg:min-h-195">
        <div className="max-w-2xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-semibold backdrop-blur">
            <GraduationCap className="h-4 w-4 text-accent" aria-hidden />
            Qualified Civil Engineer <span className="text-white/50">|</span> BSc Civil Engineering
          </p>

          <h1 id="hero-title" className="text-4xl font-extrabold leading-[1.08] text-white! sm:text-5xl lg:text-6xl">
            Engineering Excellence.
            <span className="block text-accent">Building Confidence.</span>
          </h1>
          <p className="mt-5 text-lg font-semibold text-white sm:text-xl">
            Professional Civil Engineering &amp; Building Consultancy Services in Sri Lanka.
          </p>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85">
            With approximately 40 years of construction industry experience, we provide reliable civil
            engineering consultancy, construction supervision, project estimation, water supply and drainage consultancy, and
            professional design services.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/services" className="btn-accent">
              Explore Our Services <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/inquiry" className="btn-outline-light">
              Make an Inquiry
            </Link>
          </div>
        </div>
      </div>
    </HeroSlider>
  );
}
