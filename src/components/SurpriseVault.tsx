import { useState } from 'react';
import { Eye, Gift, Lock, Sparkles } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { StoredPhoto } from '../lib/imageDb';
import { audioEngine } from '../lib/audio';

interface SurpriseVaultProps {
  vaultOpened: boolean;
  letterTitle: string;
  letterBody: string;
  blessing: string;
  hiddenMessage: string;
  photos: StoredPhoto[];
  onOpenVault: () => void;
  onTriggerConfetti: (intensity: 'grand') => void;
  onJumpToMemories: () => void;
}

export function SurpriseVault({
  vaultOpened,
  letterTitle,
  letterBody,
  blessing,
  hiddenMessage,
  photos,
  onOpenVault,
  onTriggerConfetti,
  onJumpToMemories,
}: SurpriseVaultProps) {
  const [openingAnim, setOpeningAnim] = useState(false);
  const [hiddenRevealed, setHiddenRevealed] = useState(false);

  const handleUnlock = () => {
    setOpeningAnim(true);
    audioEngine.playSfx('fanfare');
    window.setTimeout(() => {
      onOpenVault();
      onTriggerConfetti('grand');
      setOpeningAnim(false);
    }, 550);
  };

  return (
    <section
      id="surprise-vault"
      className="bg-plum-velvet text-alabaster py-24 sm:py-32 relative overflow-hidden"
    >
      {/* Subtle golden hairline top accent */}
      <div className="max-w-7xl mx-auto px-5 sm:px-8 relative z-10">
        <div className="text-center max-w-2xl mx-auto space-y-4 mb-14">
          <div className="text-xs font-mono text-gold-champagne tracking-wide">
            Destination 05 · The Surprise Vault
          </div>
          <h2
            className="font-serif font-light text-alabaster tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.5rem)' }}
          >
            You have unlocked something special
          </h2>
          <p className="text-base sm:text-lg text-alabaster/78 leading-relaxed">
            {vaultOpened
              ? 'Everything kept inside this velvet box is now open for you.'
              : 'Tap the velvet keepsake box below to untie the ribbon and reveal every surprise inside.'}
          </p>
        </div>

        {!vaultOpened ? (
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handleUnlock}
              className={`group relative max-w-xl w-full overflow-hidden rounded-sm border border-gold-champagne/40 shadow-2xl transition-all duration-500 ${
                openingAnim ? 'scale-105 opacity-70' : 'hover:scale-[1.02] hover:border-gold-champagne'
              }`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#1a0d24]">
                <img
                  src={EDITORIAL_ASSETS.vaultGiftBox}
                  alt="Deep plum velvet gift box tied with an electric pink and champagne gold satin ribbon"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-plum-velvet/90 via-plum-velvet/20 to-transparent"
                  aria-hidden="true"
                />
              </div>

              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 flex items-center justify-between gap-4 text-left">
                <div>
                  <span className="font-mono text-xs text-gold-soft block mb-1">
                    Sealed Keepsake Box
                  </span>
                  <span className="font-serif text-2xl sm:text-3xl text-alabaster">
                    Open Your Surprise
                  </span>
                </div>
                <span className="w-12 h-12 rounded-full bg-rose-electric text-alabaster inline-flex items-center justify-center shrink-0 shadow-lg group-hover:bg-gold-champagne group-hover:text-plum-velvet transition-colors">
                  <Gift className="w-5 h-5" />
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-10 card-reveal">
            {/* Top row: Letter + Blessing */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <article className="lg:col-span-7 bg-[#221230] border border-gold-champagne/25 p-7 sm:p-10 rounded-sm space-y-5">
                <div className="flex items-center gap-2 text-xs font-mono text-gold-champagne">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Surprise 01 · Birthday Letter</span>
                </div>
                <h3 className="font-serif text-2xl sm:text-3xl font-normal text-alabaster">
                  {letterTitle}
                </h3>
                <p className="text-base sm:text-lg leading-relaxed text-alabaster/85 whitespace-pre-line">
                  {letterBody}
                </p>
              </article>

              <article className="lg:col-span-5 bg-[#221230] border border-gold-champagne/25 p-7 sm:p-10 rounded-sm flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="text-xs font-mono text-gold-champagne">
                    Surprise 02 · Birthday Blessing
                  </div>
                  <p className="font-serif italic text-xl sm:text-2xl leading-relaxed text-gold-soft">
                    &ldquo;{blessing}&rdquo;
                  </p>
                </div>

                <div className="pt-5 border-t border-alabaster/15 text-xs text-alabaster/65">
                  Spoken over your new year with sincerity and joy.
                </div>
              </article>
            </div>

            {/* Middle strip: Friendship snapshot reel */}
            <div className="bg-[#221230] border border-alabaster/12 p-6 sm:p-8 rounded-sm">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <div className="text-xs font-mono text-gold-champagne">
                  Surprise 03 · Keepsake Photographs
                </div>
                <button
                  type="button"
                  onClick={onJumpToMemories}
                  className="text-xs font-medium text-alabaster underline underline-offset-4 hover:text-gold-soft transition-colors"
                >
                  Open full Memory Vault
                </button>
              </div>
              {photos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {photos.slice(0, 4).map((p, i) => (
                    <div key={p.id} className="bg-alabaster p-2 pb-4 rounded-sm">
                      <img
                        src={p.dataUrl}
                        alt={p.caption || `Keepsake photograph ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full aspect-square object-cover object-top"
                      />
                      <p className="text-[11px] text-plum-ink font-serif mt-2 truncate">
                        {p.caption || `Frame 0${i + 1}`}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-alabaster/70 leading-relaxed">
                  Upload your favourite real photographs in the Memory Vault and they will appear here automatically as part of this keepsake box.
                </p>
              )}
            </div>

            {/* Hidden final secret message reveal */}
            <div className="border border-rose-electric/45 bg-rose-electric/10 p-6 sm:p-8 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-mono text-rose-soft">
                  {hiddenRevealed ? <Eye className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>Surprise 04 · Final Hidden Note</span>
                </div>
                {hiddenRevealed ? (
                  <p className="font-serif text-lg sm:text-xl text-alabaster leading-relaxed card-reveal">
                    {hiddenMessage}
                  </p>
                ) : (
                  <p className="text-sm text-alabaster/75">
                    One last note tucked right beneath the velvet lining.
                  </p>
                )}
              </div>

              {!hiddenRevealed && (
                <button
                  type="button"
                  onClick={() => {
                    setHiddenRevealed(true);
                    audioEngine.playSfx('sparkle');
                  }}
                  className="px-5 py-3 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-[#b8195b] transition-colors whitespace-nowrap shrink-0"
                >
                  Reveal hidden message
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
