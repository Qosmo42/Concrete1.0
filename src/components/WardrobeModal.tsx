import React from 'react';
import { X } from 'lucide-react';
import { HeroProfile } from '../types/game';
import { HeroLookEditor } from './HeroLookEditor';

interface Props {
  profile: HeroProfile;
  suitDefault: string;
  trimDefault: string;
  onChange: (p: HeroProfile) => void;
  onClose: () => void;
}

/** Apartment wardrobe: change your look for free, see it live on your hero. */
export const WardrobeModal: React.FC<Props> = ({ profile, suitDefault, trimDefault, onChange, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-end justify-center p-2 sm:items-center sm:justify-start sm:p-6">
    <div className="flex max-h-[62dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b111e]/95 shadow-2xl sm:max-h-[90dvh] [@media(max-height:480px)]:max-h-[94dvh] [@media(max-height:480px)]:w-[380px] [@media(max-height:480px)]:self-start">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">Wardrobe</div>
          <h2 className="font-display text-lg font-bold text-white">Your hero look</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close wardrobe"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <HeroLookEditor profile={profile} onChange={onChange} suitDefault={suitDefault} trimDefault={trimDefault} />
      </div>
      <div className="border-t border-white/10 bg-[#080d17] p-3">
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-cyan-400 py-3 font-display text-base font-bold text-slate-950">
          Done
        </button>
      </div>
    </div>
  </div>
);
