import { ArrowUpRight } from "lucide-react";

export default function About() {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="relative mx-auto max-w-6xl scroll-mt-20 px-5 sm:scroll-mt-24 text-white sm:px-10 lg:px-6"
    >
      <div className="grid gap-8 border-t border-white/15 py-12 md:grid-cols-[2fr_3fr] md:gap-14 md:py-28">
        <div>
          <h2 id="about-heading" className="text-5xl font-semibold tracking-tight lg:text-7xl">
            About me<span className="text-sky-400">.</span>
          </h2>
        </div>
        <div className="space-y-6 text-base leading-relaxed text-pretty text-zinc-300 sm:text-lg">
          <p className="font-heading text-2xl leading-snug font-medium tracking-tight text-white sm:text-3xl">
            I build tools I want to use myself.
          </p>
          <p>
            I&apos;m Hussein. I work across the frontend and backend, from designing
            a website for CYVEX to building Cybot, an AI desktop app with React
            and Electron.
          </p>
          <p>
            I made Nightfall Snow for the hours I spend in VS Code.
            You can switch from midnight indigo to pure black and turn on falling
            snow without leaving your editor.
          </p>
          <a
            href="https://marketplace.visualstudio.com/items?itemName=husseinabourida17-hue.nightfall-snow"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-sky-300 underline-offset-4 hover:underline focus-visible:outline-offset-4"
          >
            Explore Nightfall Snow <ArrowUpRight aria-hidden size={16} />
          </a>
        </div>
      </div>
    </section>
  );
}
