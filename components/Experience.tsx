"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import type { EventAssets } from "@/lib/assets";
import { Score, type SoundState } from "@/lib/score";
import Atmosphere from "./Atmosphere";
import Opening from "./Opening";
import Hero from "./Hero";
import Countdown from "./Countdown";
import Artists from "./Artists";
import Venue from "./Venue";
import Finale from "./Finale";
import SoundControl from "./SoundControl";

gsap.registerPlugin(ScrollTrigger, useGSAP);
gsap.config({ nullTargetWarn: false });
ScrollTrigger.config({ ignoreMobileResize: true });

export default function Experience({ assets }: { assets: EventAssets }) {
  const [opened, setOpened] = useState(false);
  const [sound, setSound] = useState<SoundState>("idle");
  const score = useRef<Score | null>(null);

  useEffect(() => {
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    const s = new Score("/audio/song.m4a", setSound);
    score.current = s;
    const vis = () => s.setHidden(document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      s.dispose();
    };
  }, []);

  // The invitation stays closed, and unscrollable, until the guest opens it.
  useEffect(() => {
    document.documentElement.classList.toggle("sealed", !opened);
    if (opened) ScrollTrigger.refresh();
  }, [opened]);

  const begin = useCallback(() => void score.current?.start(), []);
  const finish = useCallback(() => setOpened(true), []);

  return (
    <>
      <Atmosphere />
      <main inert={!opened}>
        <Hero assets={assets} opened={opened} />
        <Countdown />
        <Artists />
        <Venue assets={assets} />
        <Finale assets={assets} />
      </main>
      {!opened && <Opening assets={assets} onBegin={begin} onFinish={finish} />}
      {sound !== "idle" && <SoundControl state={sound} onToggle={() => score.current?.toggle()} />}
    </>
  );
}
