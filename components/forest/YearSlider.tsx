"use client";

import { useEffect, useEffectEvent, useState, type CSSProperties, type ReactNode } from "react";
import type { YearRange } from "@/lib/forest";
import { PauseIcon, PlayIcon } from "../map-sidebar/icons";

type TrackProps = {
  bounds: YearRange;
  value: YearRange;
  /** Jarak antarlabel tahun. */
  tick: number;
  background: string;
  children: ReactNode;
};

function YearTrack({ bounds, value, tick, background, children }: TrackProps) {
  const span = bounds.to - bounds.from;
  const ticks = Array.from({ length: span / tick + 1 }, (_, index) => bounds.from + index * tick);
  const style = {
    "--from": `${((value.from - bounds.from) / span) * 100}%`,
    "--to": `${((bounds.to - value.to) / span) * 100}%`,
  } as CSSProperties;
  return (
    <div className="year-slider" style={style}>
      <div className="year-track"><div style={{ background }} /></div>
      {children}
      <div className="year-ticks" aria-hidden="true">
        {ticks.map((year) => <span key={year}>{year}</span>)}
      </div>
    </div>
  );
}

type YearSliderProps = {
  label: string;
  bounds: YearRange & { step: number };
  value: number;
  onChange: (year: number) => void;
  background: string;
};

/** Memilih tahun awal; tahun akhirnya tetap. */
export function YearSlider({ label, bounds, value, onChange, background }: YearSliderProps) {
  return (
    <YearTrack bounds={bounds} value={{ from: value, to: bounds.to }} tick={bounds.step} background={background}>
      <input
        type="range"
        aria-label={label}
        min={bounds.from}
        max={bounds.to}
        step={bounds.step}
        value={value}
        onChange={(e) => onChange(Math.min(Number(e.target.value), bounds.to - bounds.step))}
      />
    </YearTrack>
  );
}

const PLAY_INTERVAL = 700;

type YearRangeSliderProps = {
  bounds: YearRange;
  value: YearRange;
  tick: number;
  onChange: (range: YearRange) => void;
  background: string;
};

/** Memilih rentang tahun dengan dua pegangan, atau memutarnya tahun demi tahun. */
export function YearRangeSlider({ bounds, value, tick, onChange, background }: YearRangeSliderProps) {
  const { from, to } = value;
  const [playUntil, setPlayUntil] = useState<number | null>(null);
  const playing = playUntil !== null && to < playUntil;

  const advance = useEffectEvent(() => onChange({ from, to: to + 1 }));
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => advance(), PLAY_INTERVAL);
    return () => clearInterval(timer);
  }, [playing]);

  const play = () => {
    setPlayUntil(from === to ? bounds.to : to);
    onChange({ from, to: from });
  };

  const slide = (range: YearRange) => {
    setPlayUntil(null);
    onChange(range);
  };

  return (
    <div className="year-range">
      <button type="button" aria-label={playing ? "Pause" : "Play year by year"} onClick={playing ? () => setPlayUntil(null) : play}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <YearTrack bounds={bounds} value={value} tick={tick} background={background}>
        <input
          type="range"
          aria-label="From year"
          min={bounds.from}
          max={bounds.to}
          value={from}
          // Saat kedua pegangan bertumpuk di ujung kanan, hanya yang ini yang masih bisa digeser.
          style={{ zIndex: from === bounds.to ? 1 : undefined }}
          onChange={(e) => slide({ from: Math.min(Number(e.target.value), to), to })}
        />
        <input
          type="range"
          aria-label="To year"
          min={bounds.from}
          max={bounds.to}
          value={to}
          onChange={(e) => slide({ from, to: Math.max(Number(e.target.value), from) })}
        />
      </YearTrack>
    </div>
  );
}
