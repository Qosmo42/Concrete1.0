import React from 'react';
import { Play, Sparkles } from 'lucide-react';
import { PlayerProgression } from '../types/game';

interface TitleOverlayProps {
  hasSavedHero: boolean;
  savedProgression: PlayerProgression;
  touchMode: boolean;
  onContinue: () => void;
  onNewGame: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  hasSavedHero,
  savedProgression,
  touchMode,
  onContinue,
  onNewGame,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-start overflow-y-auto bg-gradient-to-r from-[#070b13]/94 via-[#070b13]/76 to-[#070b13]/25 p-5 sm:p-8 md:p-14">
      <div className="my-auto max-w-xl">
        <div className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400 sm:text-xs">
          Open-World Meta-Human Action RPG
        </div>

        <h1 className="mt-1.5 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl md:text-6xl">
          APEX GENESIS
        </h1>

        <p className="mt-3 text-xs leading-relaxed text-slate-200 sm:mt-4 sm:text-sm md:text-base">
          Explore sunlit New Meridian across five living districts — from Old Brick Quarter to
          Harborfront Boardwalk and Midtown Core. Uncover the Vektor Syndicate conspiracy across
          6 story chapters, evolve through an 18-node power web, and confront 3 multi-phase bosses.
        </p>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-col gap-2.5 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          {hasSavedHero && (
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-400 px-5 py-3.5 font-display text-sm font-bold text-slate-950 active:scale-98 hover:bg-cyan-300 transition-transform"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                Continue as {savedProgression.heroProfile.name} (Lv.{savedProgression.level} · Ch.
                {Math.min(6, savedProgression.completedMainChapters + 1)})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewGame}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3.5 font-display text-sm font-bold active:scale-98 transition-transform ${
              hasSavedHero
                ? 'border border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>{hasSavedHero ? 'New Game' : 'Start'}</span>
          </button>
        </div>

        {/* Context-Aware Controls Overview (Touch on Phones vs Keyboard on Desktop) */}
        {touchMode ? (
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/15 pt-4 text-xs text-slate-300">
            <div>
              <strong className="text-white">Left Stick</strong> Move &amp; Sprint
            </div>
            <div>
              <strong className="text-white">Drag Screen</strong> Look &amp; Aim
            </div>
            <div>
              <strong className="text-white">Hold Strike</strong> 3-Hit Combo
            </div>
            <div>
              <strong className="text-white">Right Arc</strong> Powers · Jump · Fly
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-white/15 pt-5 text-xs text-slate-300 sm:grid-cols-3">
            <div>
              <strong className="font-mono-num text-white">WASD / Space</strong> Move &amp; Jump
            </div>
            <div>
              <strong className="font-mono-num text-white">LMB / E / Q</strong> Strike · Solar · Slam
            </div>
            <div>
              <strong className="font-mono-num text-white">C / R / F</strong> Blink · Mend · Fly
            </div>
            <div>
              <strong className="font-mono-num text-white">T</strong> Talk to Story NPCs
            </div>
            <div>
              <strong className="font-mono-num text-white">K / B / M</strong> Skills · Armory · Journal
            </div>
            <div>
              <strong className="font-mono-num text-white">Shift</strong> Sonic Dash Dodge
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
