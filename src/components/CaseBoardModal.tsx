import React from 'react';
import { MapPin, X } from 'lucide-react';
import type { CaseOffer } from '../game/GameEngine';
import { DANGER_COLORS, dangerFor } from '../game/crimes';

interface CaseBoardModalProps {
  title: string;
  subtitle: string;
  offers: CaseOffer[];
  heroLevel: number;
  /** informant: costs money to take a case */
  price: number;
  money: number;
  onTake: (index: number) => void;
  onClose: () => void;
}

const DANGER_WORDS = { easy: 'Easy', fair: 'Fair', hard: 'Hard', deadly: 'Deadly' } as const;

/** Police case board / casino informant: pick a job in another part of the city. */
export const CaseBoardModal: React.FC<CaseBoardModalProps> = ({ title, subtitle, offers, heroLevel, price, money, onTake, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={onClose}>
    <div
      className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-2xl border-2 border-sky-400/70 bg-[#090e1a]/97 p-3 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-display text-base font-bold text-white">{title}</div>
          <div className="text-xs text-slate-400">{subtitle}</div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-slate-300 hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex flex-col gap-2 overflow-y-auto">
        {offers.length === 0 && <p className="py-4 text-center text-sm text-slate-400">No open cases right now. Try again later.</p>}
        {offers.map((o, i) => {
          const danger = dangerFor(o.level, heroLevel);
          const color = DANGER_COLORS[danger];
          const broke = price > money;
          return (
            <button
              key={i}
              type="button"
              disabled={broke}
              onClick={() => onTake(i)}
              className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2.5 text-left active:scale-[0.98] disabled:opacity-50"
            >
              <span
                className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg font-display text-[11px] font-bold leading-tight text-slate-950"
                style={{ background: color }}
              >
                <span>Lv</span>
                <span className="text-base">{o.level}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-sm font-bold text-white">{o.title}</span>
                <span className="flex items-center gap-1 truncate text-[11px] text-slate-400">
                  <MapPin className="h-3 w-3 shrink-0" /> {o.districtName} · <span style={{ color }}>{DANGER_WORDS[danger]}</span>
                </span>
              </span>
              <span className="shrink-0 text-right font-mono-num text-[11px] leading-tight">
                <span className="block text-sky-300">+{o.xp} XP</span>
                <span className="block text-amber-300">+${o.money}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[11px] text-slate-400">
        {price > 0 ? `Each tip costs $${price}. ` : ''}The case waits for you and shows on your phone map.
      </p>
    </div>
  </div>
);
