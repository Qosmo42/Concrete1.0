import { Check, KeyRound } from 'lucide-react';
import type { TreasureClue } from '../lib/expansions';
import { audioEngine } from '../lib/audio';

interface TreasureClueBeaconProps {
  clue: TreasureClue;
  active: boolean;
  discovered: boolean;
  onDiscover: (clue: TreasureClue) => void;
}

/**
 * Interactive golden clue marker nestled inside designated website sections
 * once the Mystery Treasure Hunt has begun.
 */
export function TreasureClueBeacon({
  clue,
  active,
  discovered,
  onDiscover,
}: TreasureClueBeaconProps) {
  if (!active && !discovered) return null;

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-6 -mb-2 relative z-20 flex justify-end">
      <button
        type="button"
        disabled={discovered}
        onClick={() => {
          audioEngine.playSfx('sparkle');
          onDiscover(clue);
        }}
        className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-sm border text-xs font-mono transition-all ${
          discovered
            ? 'bg-gold-soft/85 border-gold-champagne/60 text-plum-ink cursor-default'
            : 'bg-plum-velvet text-gold-soft border-gold-champagne key-beacon hover:bg-gold-champagne hover:text-plum-velvet'
        }`}
      >
        {discovered ? (
          <>
            <Check className="w-3.5 h-3.5 text-gold-champagne shrink-0" />
            <span>
              Clue found · Key &ldquo;{clue.secretPiece}&rdquo;
            </span>
          </>
        ) : (
          <>
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>Golden key hidden here — tap to collect</span>
          </>
        )}
      </button>
    </div>
  );
}
