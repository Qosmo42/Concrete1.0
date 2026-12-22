import React from 'react';
import { Gift, MessageSquare, X } from 'lucide-react';
import type { NpcDefinition } from '../types/game';

interface NpcActionSheetProps {
  npc: NpcDefinition;
  /** short reason this person matters right now */
  hint: string | null;
  giveItem: { id: string; name: string } | null;
  far: boolean;
  onTalk: () => void;
  onGive: () => void;
  onClose: () => void;
}

/** Tap a character → choose what to do with them. */
export const NpcActionSheet: React.FC<NpcActionSheetProps> = ({ npc, hint, giveItem, far, onTalk, onGive, onClose }) => (
  <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 p-3 sm:items-center" onClick={onClose}>
    <div
      className="w-full max-w-sm rounded-2xl border-2 bg-[#090e1a]/97 p-3 shadow-2xl"
      style={{ borderColor: npc.accentColor }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-3 flex items-center gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold text-white"
          style={{ background: npc.primaryColor, boxShadow: `0 0 0 2px ${npc.accentColor}` }}
        >
          {npc.name.replace(/^(Dr\.|Capt\.)\s*/, '')[0]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-base font-bold text-white">{npc.name}</div>
          <div className="truncate text-xs text-slate-400">{hint ?? npc.role}</div>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-slate-300 hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className={`grid gap-2 ${giveItem ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          onClick={onTalk}
          className="flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-3 font-display text-sm font-bold text-slate-950 active:scale-95"
        >
          <MessageSquare className="h-4 w-4" /> Talk
        </button>
        {giveItem && (
          <button
            type="button"
            onClick={onGive}
            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-3 py-3 font-display text-sm font-bold text-slate-950 active:scale-95"
          >
            <Gift className="h-4 w-4" /> Give {giveItem.name}
          </button>
        )}
      </div>
      {far && <p className="mt-2 text-center text-[11px] text-slate-400">You’ll walk over first.</p>}
    </div>
  </div>
);
