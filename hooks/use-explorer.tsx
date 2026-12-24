"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { countries, countryBySlug } from "@/lib/countries";
import type { Country } from "@/lib/types";

export const avatars = ["🦊", "🐻", "🦌", "🐧"];
export const avatarNames = ["Fox", "Bear", "Reindeer", "Penguin"];
const initial = { visited: [] as string[], name: "", avatar: 0, festive: true, cursor: true, sound: false, volume: .45 };
type Saved = typeof initial;
type Explorer = Saved & {
  selected: Country | null; open: (country: Country) => void; close: () => void;
  update: (patch: Partial<Saved>) => void; mark: (slug: string) => void;
  surprise: () => void; playing: boolean; toggleSound: () => Promise<void>;
};
const Context = createContext<Explorer | null>(null);
const key = "noel-atlas-v1";
const melody = [64, 67, 72, 71, 67, 64, 62, 65, 69, 72, 69, 65, 64, 67, 72, 76, 74, 71, 67, 62, 64, 67, 72, 60];

function bell(ctx: AudioContext, level: number, midi: number, delay = 0) {
  if (!level) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.exponentialRampToValueAtTime(level, start + .025);
  gain.gain.exponentialRampToValueAtTime(.0001, start + .8);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + .82);
}

export function ExplorerProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState(initial);
  const [ready, setReady] = useState(false);
  const [selected, select] = useState<Country | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const audio = useRef<AudioContext>(null);
  const playing = unlocked && saved.sound;

  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "null");
      if (data && Array.isArray(data.visited)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSaved({
          visited: [...new Set<string>(data.visited.filter((slug: string) => countryBySlug.has(slug)))],
          name: typeof data.name === "string" ? data.name.slice(0, 36) : "",
          avatar: Number.isInteger(data.avatar) && avatars[data.avatar] ? data.avatar : 0,
          festive: data.festive !== false, cursor: data.cursor !== false, sound: data.sound === true,
          volume: typeof data.volume === "number" ? Math.min(1, Math.max(0, data.volume)) : initial.volume,
        });
      }
    } catch { /* Local storage can be disabled. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* State remains available for this visit. */ }
  }, [ready, saved]);

  useEffect(() => {
    if (!playing) return;
    let note = 0;
    const timer = window.setInterval(() => {
      if (audio.current?.state === "running") bell(audio.current, saved.volume * .065, melody[note++ % melody.length]);
    }, 560);
    return () => window.clearInterval(timer);
  }, [playing, saved.volume]);

  useEffect(() => () => { if (audio.current) void audio.current.close(); audio.current = null; }, []);

  const mark = useCallback((slug: string) => {
    if (!ready || saved.visited.includes(slug)) return;
    const ctx = audio.current;
    if (playing && ctx) [72, 76, 79].forEach((note, index) => bell(ctx, saved.volume * .12, note, index * .1));
    setSaved((value) => value.visited.includes(slug) ? value : { ...value, visited: [...value.visited, slug] });
  }, [ready, playing, saved.visited, saved.volume]);

  function update(patch: Partial<Saved>) { setSaved((value) => ({ ...value, ...patch })); }
  function open(country: Country) { mark(country.slug); select(country); }
  function surprise() {
    const fresh = countries.filter(({ slug }) => !saved.visited.includes(slug));
    const options = fresh.length ? fresh : countries;
    open(options[Math.floor(Math.random() * options.length)]);
  }
  async function toggleSound() {
    if (playing) {
      update({ sound: false });
      await audio.current?.suspend();
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setUnlocked(true);
      update({ sound: true });
    } catch { /* Audio can be unavailable in older browsers. */ }
  }
  return <Context.Provider value={{ ...saved, selected, open, close: () => select(null), update, mark, surprise, playing, toggleSound }}>{children}</Context.Provider>;
}

export function useExplorer() {
  const context = useContext(Context);
  if (!context) throw new Error("Missing explorer provider");
  return context;
}
