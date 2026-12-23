"use client";

import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { EventAssets } from "@/lib/assets";
import { prefersStill } from "@/lib/motion";
import { Beams, Smoke } from "./Atmosphere";
import EventLogo from "./EventLogo";
import SoundWaves from "./SoundWaves";
import Stage from "./Stage";

type Props = { assets: EventAssets; onBegin: () => void; onFinish: () => void };

export default function Opening({ assets, onBegin, onFinish }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);

  const { contextSafe } = useGSAP(
    () => {
      gsap.set(".waves", { "--amp": 0 });
      if (prefersStill()) return;
      gsap.from(".stage", { opacity: 0, duration: 2.6, ease: "power2.out" });
      gsap.from(".invite .ch", { opacity: 0, y: 14, duration: 1.4, stagger: 0.06, delay: 0.7, ease: "power3.out" });
      gsap.from(".enter", { opacity: 0, y: 16, duration: 1.4, delay: 1.6, ease: "power3.out" });
    },
    { scope: root },
  );

  const open = contextSafe(() => {
    if (started) return;
    setStarted(true);
    onBegin();
    const q = gsap.utils.selector(root);
    const light = (n: string) => q(`[data-light="${n}"]`);

    if (prefersStill()) {
      gsap.to(root.current, { opacity: 0, duration: 0.6, onComplete: onFinish });
      return;
    }
    gsap.killTweensOf(q(".enter, .invite .ch, .stage"));
    const waves = q(".waves");

    const tl = gsap.timeline({ onComplete: onFinish });
    tl.to(q(".stage"), { opacity: 1, duration: 0.4 }, 0)
      .to(q(".enter"), { opacity: 0, y: 10, duration: 0.8, ease: "power2.in" }, 0)
      .to(q(".invite .ch"), { opacity: 0, y: -10, duration: 0.9, stagger: 0.02, ease: "power2.in" }, 0.1);

    // Lanterns catch one at a time: the wick takes, dips, then settles into its glow.
    ["l0", "l1", "l2", "l3"].forEach((l, i) => {
      tl.to(
        light(l),
        {
          keyframes: [
            { opacity: 0.65, duration: 0.35 },
            { opacity: 0.5, duration: 0.2 },
            { opacity: 1, duration: 0.9 },
          ],
          ease: "sine.out",
        },
        0.7 + i * 0.55,
      );
    });

    tl.to(light("mic"), { opacity: 1, duration: 2, ease: "power2.inOut" }, 2.9)
      .to(q(".beams"), { opacity: 1, duration: 2.2, ease: "power2.inOut" }, 2.9)
      .to(light("inst"), { opacity: 1, duration: 2.4, ease: "power2.inOut" }, 4)
      .to(waves, { "--amp": 1, duration: 2.6, ease: "power2.out" }, 4.2)
      .to(q(".stage-move"), { scale: 1.045, duration: 8.5, ease: "sine.inOut" }, 0.4)
      .fromTo(q(".logo"), { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 1.8, ease: "power3.out" }, 5.1)
      .fromTo(
        q(".logo-shine"),
        { backgroundPosition: "130% 0" },
        { backgroundPosition: "-60% 0", duration: 2.2, ease: "power2.inOut" },
        5.7,
      )
      .to(waves, { "--amp": 0, duration: 1.4, ease: "power2.in" }, 7.5)
      .to(root.current, { opacity: 0, duration: 1.6, ease: "power2.inOut" }, 7.9);
  });

  return (
    <div ref={root} className="opening">
      <div className="stage-move">
        <Stage />
      </div>
      <Beams />
      <Smoke />
      <SoundWaves className="opening-waves" />
      <EventLogo src={assets.logo} className="opening-logo" />
      <h1 className="invite" aria-label="You are invited">
        {"YOU ARE INVITED".split(" ").map((w, i) => (
          <span key={i} className="wd" aria-hidden>
            {[...w].map((ch, j) => (
              <span key={j} className="ch">
                {ch}
              </span>
            ))}
          </span>
        ))}
      </h1>
      <button type="button" className="gold-btn enter" onClick={open} disabled={started}>
        View Invitation
      </button>
    </div>
  );
}
