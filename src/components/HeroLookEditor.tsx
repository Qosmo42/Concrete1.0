import React from 'react';
import { HeroProfile, HeroUniform } from '../types/game';

/** Uniform, mask, cloak and colours. Used in the origin screen and the apartment wardrobe. */
const UNIFORMS: { id: HeroUniform; label: string; desc: string }[] = [
  { id: 'classic', label: 'Classic', desc: 'Sleek suit' },
  { id: 'armored', label: 'Armored', desc: 'Chest and shoulder plates' },
  { id: 'stealth', label: 'Stealth', desc: 'Dark, belt and straps' },
];
const SUIT_COLORS = ['#1d4ed8', '#b91c1c', '#111827', '#f8fafc', '#047857', '#7c3aed'];
const TRIM_COLORS = ['#0f172a', '#1e293b', '#78350f', '#e2e8f0', '#fbbf24', '#9f1239'];
export const GLOW_COLORS = ['#38bdf8', '#f59e0b', '#ef4444', '#10b981', '#a855f7', '#facc15'];

interface Props {
  profile: HeroProfile;
  onChange: (p: HeroProfile) => void;
  /** default colours when the player hasn't picked any */
  suitDefault: string;
  trimDefault: string;
}

export const HeroLookEditor: React.FC<Props> = ({ profile, onChange, suitDefault, trimDefault }) => {
  const uniform = profile.uniform ?? 'classic';
  const set = (patch: Partial<HeroProfile>) => onChange({ ...profile, ...patch });

  const swatches = (values: string[], current: string, key: 'suitColor' | 'trimColor' | 'starterAccent') => (
    <div className="flex flex-wrap gap-2">
      {values.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`${key} ${c}`}
          onClick={() => set({ [key]: c })}
          className={`h-9 w-9 rounded-lg border-2 ${current === c ? 'border-white ring-2 ring-cyan-300/60' : 'border-white/20'}`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );

  const toggle = (label: string, on: boolean, key: 'mask' | 'cloak') => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-400">{label}</span>
      <div className="flex overflow-hidden rounded-lg border border-white/15">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => set({ [key]: v })}
            className={`px-4 py-2 text-sm font-semibold ${on === v ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900/70 text-slate-300'}`}
          >
            {v ? 'On' : 'Off'}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold text-slate-400">Uniform</div>
      <div className="grid grid-cols-3 gap-2">
        {UNIFORMS.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => set({ uniform: u.id })}
            className={`rounded-xl border px-2 py-2 text-left ${
              uniform === u.id ? 'border-amber-400 bg-amber-400/20' : 'border-white/10 bg-slate-900/70'
            }`}
          >
            <div className={`text-sm font-bold ${uniform === u.id ? 'text-amber-200' : 'text-white'}`}>{u.label}</div>
            <div className="text-[10px] leading-tight text-slate-400">{u.desc}</div>
          </button>
        ))}
      </div>
      {toggle('Mask', !!profile.mask, 'mask')}
      {toggle('Cloak', !!profile.cloak, 'cloak')}
      <div className="text-xs font-semibold text-slate-400">Suit colour</div>
      {swatches(SUIT_COLORS, profile.suitColor ?? suitDefault, 'suitColor')}
      <div className="text-xs font-semibold text-slate-400">Trim and cloak colour</div>
      {swatches(TRIM_COLORS, profile.trimColor ?? trimDefault, 'trimColor')}
      <div className="text-xs font-semibold text-slate-400">Glow colour (chest, mask lenses, powers)</div>
      {swatches(GLOW_COLORS, profile.starterAccent, 'starterAccent')}
    </div>
  );
};
