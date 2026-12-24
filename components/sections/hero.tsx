"use client";
import Image from "next/image";
import { ArrowRight, BookOpen, Compass, Lightbulb, Map, Shuffle, Sparkle, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { ChristmasToggleTree } from "@/components/ui/christmas-toggle-tree";
import { Switch } from "@/components/ui/switch";
import { ExplorerSettings } from "@/components/experience/explorer-settings";
import { useExplorer } from "@/hooks/use-explorer";
import { countries } from "@/lib/countries";

const nav = [["explore","Explore",Compass],["world-map","World Map",Map],["passport","My Passport",BookOpen]] as const;
export function Wordmark({ href = "/#top" }: { href?: string }) {
  return <a href={href} className="wordmark"><Image src="/branding/mark.svg" width={35} height={35} alt="" /><span>Noël <i>Atlas</i></span></a>;
}
export function Navbar({ home = true }: { home?: boolean }) {
  const { playing, toggleSound } = useExplorer();
  const [active, setActive] = useState("explore");
  useEffect(() => {
    if (!home) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.find(entry => entry.isIntersecting);
      if (visible) setActive(visible.target.id === "hero" ? "explore" : visible.target.id);
    }, { rootMargin: "-18% 0px -57% 0px" });
    for (const id of ["hero", ...nav.map(([id]) => id)]) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [home]);
  return <header className="site-header"><div className="nav-inner">
    <Wordmark href={home ? "#top" : "/"} />
    <nav aria-label="Main navigation">{nav.map(([id, name, Icon]) => <a key={id} href={`${home ? "" : "/"}#${id}`} aria-current={home && active === id ? "location" : undefined}><Icon size={15} />{name}</a>)}</nav>
    <div className="nav-actions">
      <button className="sound" aria-pressed={playing} aria-label={playing ? "Mute sound" : "Enable sound"} onClick={() => void toggleSound()}>{playing ? <Volume2 size={17}/> : <VolumeX size={17}/>}<span>Sound {playing ? "on" : "off"}</span></button>
      <ExplorerSettings navbar />
    </div>
  </div></header>;
}

export function Hero() {
  const [lit, light] = useState(false);
  const { surprise, visited, festive } = useExplorer();
  return <section id="hero" className="hero" aria-labelledby="hero-title">
    <div className="hero-scene">
      <div className="hero-frame" aria-hidden="true"><i/><i/><i/><i/></div>
      <div className="hero-copy content-width"><div className="hero-text">
        <p className="eyebrow"><Sparkle size={15} fill="currentColor"/> The Christmas travel atlas</p>
        <h1 id="hero-title">Christmas looks<br/> <em>different</em><br className="desktop-break"/> <em>everywhere.</em></h1>
        <p className="hero-description">From glowing streets to family traditions, discover the magic of Christmas across cultures.</p>
        <div className="hero-actions"><a href="#explore" className="button red">Begin exploring <ArrowRight size={17}/></a><button className="button outline" onClick={surprise}><Shuffle size={16}/> Surprise me</button></div>
      </div></div>
      <ChristmasToggleTree lit={lit} />
      {festive && <div className="snow" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ "--x": `${i * 37.7 % 100}%`, "--delay": `${-(i % 8) * 2.7}s`, "--duration": `${12 + i % 10}s`, "--size": `${1 + i % 3}px` } as CSSProperties}/>)}</div>}
    </div>
    <div className="progress-strip"><div className="progress-inner content-width">
      <a className="journey" href="#passport"><BookOpen size={17}/> Your journey</a>
      <div className="progress-info">
        <progress className="journey-progress" aria-label="Destination progress" max={countries.length} value={visited.length} />
        <span><strong>{visited.length} / {countries.length}</strong> discovered</span>
      </div>
      <label className="light-switch"><Lightbulb size={16}/> Light the tree <Switch checked={lit} onCheckedChange={light}/></label>
    </div></div>
  </section>;
}
