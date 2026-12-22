import React, { useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';
import { COSMETIC_CATALOG } from '../data/cosmetics';
import { CosmeticItem, CosmeticSlot, PlayerProgression } from '../types/game';

interface CosmeticShopModalProps {
  progression: PlayerProgression;
  onBuyOrEquip: (item: CosmeticItem) => void;
  onClose: () => void;
}

const SLOTS: { key: CosmeticSlot; label: string }[] = [
  { key: 'suit', label: 'Hero Suits' },
  { key: 'headgear', label: 'Masks & Helms' },
  { key: 'backgear', label: 'Capes & Gear' },
  { key: 'aura', label: 'Energy Auras' },
];

export const CosmeticShopModal: React.FC<CosmeticShopModalProps> = ({
  progression,
  onBuyOrEquip,
  onClose,
}) => {
  const [activeSlot, setActiveSlot] = useState<CosmeticSlot>('suit');
  const items = COSMETIC_CATALOG.filter((c) => c.slot === activeSlot);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:justify-end sm:p-4">
      <div className="flex h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b111e] shadow-2xl sm:h-[88dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold text-white sm:text-xl">
              New Meridian Armory
            </h2>
            <p className="mt-0.5 hidden text-xs text-slate-400 sm:block">
              Purchase and equip cosmetics with earned cash — updates live on your 3D hero.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <div className="text-right">
              <div className="text-[10px] text-slate-400 sm:text-xs">Balance</div>
              <div className="font-mono-num text-base font-bold text-amber-400 sm:text-lg">
                ${progression.money.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 bg-[#080d17] px-4 py-2.5 sm:px-6 sm:py-3">
          {SLOTS.map((slot) => (
            <button
              key={slot.key}
              type="button"
              onClick={() => setActiveSlot(slot.key)}
              className={`shrink-0 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeSlot === slot.key
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {slot.label}
            </button>
          ))}
        </div>

        {/* Item List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-6">
          {items.map((item) => {
            const owned = progression.ownedCosmetics.includes(item.id);
            const equipped = progression.equippedCosmetics[item.slot] === item.id;
            const canAfford = progression.money >= item.price;

            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-4 rounded-lg border p-4 transition-colors ${
                  equipped
                    ? 'border-amber-400/50 bg-amber-950/20'
                    : 'border-white/10 bg-[#101829]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  {/* Color Swatch Preview */}
                  <div className="flex h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/20">
                    <div className="h-full w-1/2" style={{ backgroundColor: item.primaryColor }} />
                    <div className="flex h-full w-1/2 flex-col">
                      <div className="h-1/2 w-full" style={{ backgroundColor: item.secondaryColor }} />
                      <div className="h-1/2 w-full" style={{ backgroundColor: item.accentColor }} />
                    </div>
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold text-white">{item.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-400">{item.description}</p>
                  </div>
                </div>

                <div className="shrink-0">
                  {equipped ? (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 px-3 py-1.5 text-xs font-bold text-amber-300">
                      <Check className="h-3.5 w-3.5" />
                      Equipped
                    </span>
                  ) : owned ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquip(item)}
                      className="rounded-lg border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
                    >
                      Equip
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyOrEquip(item)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 font-mono-num text-xs font-bold transition-colors ${
                        canAfford
                          ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'cursor-not-allowed bg-slate-800 text-slate-500'
                      }`}
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>${item.price}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
