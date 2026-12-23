import type { Metadata } from "next";
import Image from "next/image";
import PageMotion from "@/components/PageMotion";
import Preview from "@/components/Preview";
import { Btn, Kinetic, SectionHead } from "@/components/ui";

export const metadata: Metadata = { title: "Games" };

const SHOTS = [
  ["/shots/get-to-the-points-home.webp", "Get to the Points game category selection screen"],
  ["/shots/get-to-the-points-buzz.webp", "Get to the Points head-to-head buzzer gameplay"],
  ["/shots/get-to-the-points-answers.webp", "Get to the Points four-answer gameplay screen"],
];

export default function Games() {
  return (
    <PageMotion>
      <section className="pb-16 pt-12 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="hall grid gap-12 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-2 font-medium text-ink-2" data-reveal>
              <span className="node node-live" aria-hidden /> Interactive entertainment · Games
            </p>
            <Kinetic as="h1" lines={["Play. Compete.", "Have fun."]} accent={[1]} className="display-xl mt-6" />
            <p className="lede mt-7" data-reveal>
              Games made for quick competition, big moments and a little friendly rivalry.
            </p>
          </div>
          <div className="lg:col-span-5">
            <Preview
              label="Studio / Play"
              steps={["Discover", "Explore", "Connect"]}
              views={[
                { tab: "Choose", caption: "Existing game category screen.", image: SHOTS[0][0], alt: "Choose — existing BDS project screenshot" },
                { tab: "Buzz", caption: "Head-to-head buzzer gameplay.", image: SHOTS[1][0], alt: SHOTS[1][1] },
                { tab: "Answer", caption: "Four-answer gameplay screen.", image: SHOTS[2][0], alt: SHOTS[2][1] },
              ]}
              cta={{ label: "Explore games below", to: "#games" }}
            />
          </div>
        </div>
      </section>

      <section id="games" className="section scroll-mt-20">
        <div className="hall">
          <p className="text-sm font-semibold text-ink-3">Game 01 · Playable local prototype</p>
          <SectionHead
            className="mt-3"
            title={["Get to the Points!"]}
            lead="Buzz first. Answer fast. Steal the points."
          />
          <p className="copy mt-4">
A two-player quiz on one screen: buzz in, answer fast, win. Choose Movie Mania or general-knowledge Brainwave: ten questions, one winner.
          </p>
          <p className="fine mt-4">Prototype tested on Android. Not yet publicly listed on Google Play.</p>
          <div className="mt-6"><Btn to="/early-access" variant="secondary">Interested in testing?</Btn></div>
          <div className="mt-12 grid grid-cols-3 gap-3 sm:gap-6">
            {SHOTS.map(([src, alt], i) => (
              <div key={src} className={`device overflow-hidden ${i === 1 ? "sm:mt-12" : ""}`} data-reveal>
                <Image src={src} alt={alt} width={510} height={909} sizes="(min-width:1024px) 400px, 33vw" className="h-auto w-full" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section bg-panel/70">
        <div className="hall grid gap-10 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-7">
            <p className="text-sm font-semibold text-ink-3">Tactical gaming companion · Private alpha</p>
            <SectionHead className="mt-3" title={["SQUADLINE"]} />
            <p className="copy mt-4">
A Rainbow Six Siege companion concept for squads: callouts, operator suggestions and team planning.
            </p>
            <p className="fine mt-4">
              Early private alpha; not publicly downloadable and no affiliation with the game publisher is claimed.
            </p>
          </div>
          <div className="lg:col-span-4 lg:col-start-9">
            <p className="display-sm">Better callouts.<br />Better teamwork.<br /><span className="accent-ink">Better matches.</span></p>
          </div>
        </div>
      </section>
    </PageMotion>
  );
}
