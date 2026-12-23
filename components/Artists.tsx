"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { LEAD, TROUPES } from "@/lib/artists";
import { MOTION, STILL, prefersStill } from "@/lib/motion";
import { Smoke } from "./Atmosphere";
import Company from "./Company";
import Heading from "./Heading";
import Instruments, { INSTRUMENTS } from "./Instruments";
import ScrollCue from "./ScrollCue";
import SoundWaves from "./SoundWaves";

function Caption({ name, role }: { name?: string; role?: string }) {
  if (!name && !role) return <p className="caption" aria-hidden />;
  return (
    <p className="caption">
      {name && <b className="gold-text">{name}</b>}
      {role && <span>{role}</span>}
    </p>
  );
}

/**
 * One held stage. The instruments are found by the light first. The lead singer then appears alone; then the light travels from artist to artist
 * through each group, the view drawing back to show them side by side; finally, everyone.
 */
export default function Artists() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // The cue stays through the whole held scene, its line filling, and bows out when everyone is on stage.
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: root.current, start: "top 40%", end: "bottom bottom", scrub: true } })
        .fromTo(".cue-progress i", { scaleX: 0 }, { scaleX: 1, duration: 0.93 }, 0)
        .fromTo(".scroll-cue", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.03 }, 0.02)
        .to(".scroll-cue", { autoAlpha: 0, duration: 0.04 }, 0.93)
        .to({}, { duration: 0.03 }, 0.97);

      mm.add(MOTION, () => {
        const tl = gsap.timeline({
          defaults: { ease: "sine.inOut" },
          scrollTrigger: { trigger: root.current, start: "top 40%", end: "bottom bottom", scrub: 0.9, invalidateOnRefresh: true },
        });
        gsap.set(".solo-beam", { xPercent: -50 });
        const leave = (el: string, at: number) => tl.to(el, { autoAlpha: 0, duration: 0.6 }, at);
        const beam = (side: number, at: number) => {
          tl.to(".solo-beam", { rotate: side * -6, x: () => side * innerWidth * 0.04, duration: 0.9 }, at);
          tl.to(".wash", { xPercent: side * 9, duration: 0.9 }, at);
        };

        // The light finds each instrument in turn, then all of them.
        let t = 0;
        INSTRUMENTS.forEach((p, i) => {
          const side = i % 2 ? 1 : -1;
          beam(side, t);
          tl.fromTo(`.act-${p}`, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, t + 0.1);
          tl.fromTo(`.act-${p} .piece-move`, { y: 40, x: () => side * innerWidth * 0.06 }, { y: 0, x: 0, duration: 0.8, ease: "power2.out" }, t + 0.1);
          leave(`.act-${p}`, t + 1.05);
          t += 1.3;
        });
        beam(0, t);
        tl.fromTo(".act-ensemble", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.7 }, t + 0.1);
        tl.fromTo(".act-ensemble .ensemble", { y: 40 }, { y: 0, duration: 1, ease: "power2.out" }, t + 0.1);
        leave(".act-ensemble", t + 1.5);
        t += 1.8;

        // The lead singer steps out of the dark.
        tl.fromTo(".act-lead", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9 }, t + 0.1)
          .fromTo(".act-lead .lit", { opacity: 0 }, { opacity: 1, duration: 1.1 }, t + 0.5)
          .fromTo(".act-lead .body", { y: 50 }, { y: 0, duration: 1.5, ease: "power2.out" }, t + 0.1)
          .fromTo(".act-lead .caption", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5 }, t + 1.2);
        beam(-1, t);
        leave(".act-lead", t + 2.7);
        t += 3;

        TROUPES.forEach((g) => {
          const act = `.act-${g.id}`;
          const body = root.current!.querySelector<HTMLElement>(`${act} .body`)!;
          const caps = gsap.utils.toArray<HTMLElement>(`${act} .caption`);
          const to = (x: number) => () => (0.5 - x) * body.offsetWidth;
          const [first] = g.artists;

          tl.fromTo(act, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8 }, t);
          tl.fromTo(`${act} .lit`, { opacity: 0 }, { opacity: 1, duration: 0.8 }, t + 0.3);
          tl.set(`${act} .lit`, { "--x": `${first.at[0] * 100}%`, "--y": `${first.at[1] * 100}%`, "--r": 34 }, t);
          tl.fromTo(body, { x: to(first.at[0] + 0.08) }, { x: to(first.at[0]), duration: 0.9, ease: "power2.out" }, t);

          g.artists.forEach((a, i) => {
            const at = t + i * 1.25;
            beam(i % 2 ? -1 : 1, at);
            if (i) {
              tl.to(body, { x: to(a.at[0]), duration: 0.75 }, at);
              tl.to(`${act} .lit`, { "--x": `${a.at[0] * 100}%`, "--y": `${a.at[1] * 100}%`, duration: 0.75 }, at);
            }
            tl.fromTo(caps[i], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35 }, at + 0.6);
            tl.to(caps[i], { opacity: 0, duration: 0.2 }, at + 1.2);
          });

          // Draw back until the whole group stands in the light.
          t += g.artists.length * 1.25 + 0.1;
          beam(0, t);
          tl.to(body, { x: 0, scale: () => Math.min(1, (innerWidth * 0.98) / body.offsetWidth), duration: 1.1 }, t);
          tl.to(`${act} .lit`, { "--x": "50%", "--y": "45%", "--r": 130, duration: 1.1 }, t);
          t += 1.9;
          leave(act, t);
          t += 0.3;
        });

        tl.fromTo(".act-all", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.9 }, t)
          .fromTo(".act-all .co-lead", { y: 40 }, { y: 0, duration: 1.4, ease: "power2.out" }, t)
          .fromTo(".act-all .co-band", { x: -50 }, { x: 0, duration: 1.4, ease: "power2.out" }, t)
          .fromTo(".act-all .co-seniors", { x: 50 }, { x: 0, duration: 1.4, ease: "power2.out" }, t)
          .to(".solo-beam", { scaleX: 1.9, opacity: 0.8, duration: 1 }, t)
          .to({}, { duration: 0.9 });
      });

      // Reduced motion: the same pictures, fully lit, crossfading with the scroll.
      mm.add(STILL, () => {
        gsap.set(".solo-beam", { xPercent: -50 });
        gsap.utils.toArray<HTMLElement>(".act .body").forEach((b) => gsap.set(b, { scale: Math.min(1, (innerWidth * 0.98) / b.offsetWidth) }));
        gsap.set(".act .lit", { "--r": 130 });
        const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top 40%", end: "bottom bottom", scrub: true } });
        const acts = gsap.utils.toArray<HTMLElement>(".act:not(.act-piece)");
        acts.forEach((a, i) => {
          tl.fromTo(a, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, i);
          if (i < acts.length - 1) tl.to(a, { autoAlpha: 0, duration: 0.3 }, i + 0.85);
        });
        tl.to({}, { duration: 0.5 });
      });
    },
    { scope: root },
  );

  const next = () => scrollBy({ top: innerHeight * 0.9, behavior: prefersStill() ? "auto" : "smooth" });

  return (
    <section ref={root} className="artists">
      <div className="artists-pin">
        <div className="wash" aria-hidden />
        <img className="ghost" src="/stage/violin.webp" alt="" loading="lazy" />
        <div className="solo-beam" aria-hidden />
        <SoundWaves className="artists-waves" lines={4} />
        <div className="pool" aria-hidden />

        <Instruments />

        <div className="act act-lead">
          <div className="body" style={{ aspectRatio: "1141 / 1373" }}>
            <img className="dim" src={LEAD.src} alt={LEAD.alt} loading="lazy" draggable={false} />
            <img className="lit whole" src={LEAD.src} alt="" loading="lazy" draggable={false} />
          </div>
          <Caption name={LEAD.name} role={LEAD.role} />
        </div>

        {TROUPES.map((g) => (
          <div key={g.id} className={`act act-${g.id}`}>
            <div className="body" style={{ aspectRatio: `${g.width} / ${g.height}` }}>
              <img className="dim" src={g.src} alt={g.alt} loading="lazy" draggable={false} />
              <img className="lit" src={g.src} alt="" loading="lazy" draggable={false} />
            </div>
            {g.artists.map((a, i) => (
              <Caption key={i} name={a.name} role={a.role} />
            ))}
          </div>
        ))}

        <div className="act act-all">
          <Company lazy />
        </div>
        <Smoke className="low" />
        <Heading className="artists-heading">THE SOULS BEHIND THE MUSIC</Heading>
        <ScrollCue text="Keep Scrolling" onNext={next} progress />
      </div>
    </section>
  );
}
