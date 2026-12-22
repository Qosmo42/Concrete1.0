"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ageLabels, lookLabels } from "@/lib/theme";
import { useStore } from "./store";

const maker = { name: "@jassharchive", instagram: "https://www.instagram.com/jassharchive/", youtube: "https://www.youtube.com/@glowwidjass" };

/** The credit strip above the menu. Under-12s see the name without links to social media. */
function MadeBy() {
  const { draft } = useStore();
  return (
    <div className="madeby">
      <p>Made by <strong>{maker.name}</strong></p>
      {draft.age !== "a5" && <p>
        <a href={maker.instagram} target="_blank" rel="noopener noreferrer">Instagram<span className="sr"> (opens in a new tab)</span></a>
        <a href={maker.youtube} target="_blank" rel="noopener noreferrer">YouTube<span className="sr"> (opens in a new tab)</span></a>
      </p>}
    </div>
  );
}

export function Header() {
  const { result, ready, draft } = useStore();
  const path = usePathname();
  return (
    <>
    <MadeBy />
    <header className="top">
      <Link href="/" className="logo">My Glowup Guru</Link>
      <nav aria-label="Main">
        {<Link href="/explore" aria-current={path === "/explore" ? "page" : undefined}>Shelf</Link>}
        {ready && result
          ? <Link href="/results" aria-current={path === "/results" ? "page" : undefined}>My routine</Link>
          : path !== "/start" && <Link href="/start">Start</Link>}
        <LookMenu />
      </nav>
    </header>
    </>
  );
}

function LookMenu() {
  const { prefs, setPrefs, calm } = useStore();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="lookmenu" ref={box}>
      <button className="linkish" aria-expanded={open} aria-controls="look-panel" onClick={() => setOpen(!open)}>Change look</button>
      {open && (
        <div id="look-panel" className="panel">
          <fieldset><legend>Style</legend><div className="chips">{lookLabels.map((l) => <button key={l.id} aria-pressed={prefs.look === l.id} className="chip" onClick={() => setPrefs({ look: l.id })}>{l.label}</button>)}</div></fieldset>
          <fieldset><legend>Mood</legend><div className="chips">{ageLabels.map((l) => <button key={l.id} aria-pressed={prefs.themeAge === l.id || (l.id === "a16" && prefs.themeAge === "a12")} className="chip" onClick={() => setPrefs({ themeAge: l.id })}>{l.mood}</button>)}</div></fieldset>
          <label className="check"><input type="checkbox" checked={calm} onChange={(e) => setPrefs({ motion: e.target.checked ? "calm" : "full" })} /> Less movement</label>
          <label className="check"><input type="checkbox" checked={prefs.bigText} onChange={(e) => setPrefs({ bigText: e.target.checked })} /> Larger text</label>
          <p className="small">This changes the look only, never your products.</p>
        </div>
      )}
    </div>
  );
}
