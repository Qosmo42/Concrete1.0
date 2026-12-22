import Image from "next/image";
import { images } from "@/data/images";
import { site } from "@/data/site";

/**
 * Full-screen loading splash shown on every full page load (not on in-app navigation).
 * Pure CSS: it fades itself out (see `.splash` in globals.css), so it can never get stuck.
 */
export function SplashScreen() {
  return (
    <div className="splash" aria-hidden>
      <div className="flex flex-col items-center gap-8 px-6">
        <Image
          src={images.logoLight}
          alt={site.name}
          width={436}
          height={153}
          priority
          sizes="320px"
          className="splash-logo h-auto w-64 sm:w-80"
        />
        <div className="h-1 w-48 overflow-hidden rounded-full bg-white/15 sm:w-64">
          <div className="splash-bar h-full w-full origin-left rounded-full bg-accent" />
        </div>
        <p className="splash-tag text-xs font-medium uppercase tracking-[0.25em] text-white/70">
          Civil Engineering &amp; Building Consultancy
        </p>
      </div>
    </div>
  );
}
