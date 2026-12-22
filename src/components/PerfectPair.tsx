import { Car, Gift, Heart, RotateCcw, Sparkles } from 'lucide-react';
import {
  CAR_COLLECTION,
  TEDDY_COLLECTION,
  buildPerfectPairMessage,
} from '../lib/specialInterests';
import { audioEngine } from '../lib/audio';

interface PerfectPairProps {
  recipientName: string;
  selectedCarId: string | null;
  selectedTeddyId: string | null;
  onSelectCar: (id: string | null) => void;
  onSelectTeddy: (id: string | null) => void;
  onTriggerConfetti: (intensity: 'grand') => void;
}

export function PerfectPair({
  recipientName,
  selectedCarId,
  selectedTeddyId,
  onSelectCar,
  onSelectTeddy,
  onTriggerConfetti,
}: PerfectPairProps) {
  const selectedCar = CAR_COLLECTION.find((c) => c.id === selectedCarId) ?? null;
  const selectedTeddy =
    TEDDY_COLLECTION.find((t) => t.id === selectedTeddyId) ?? null;
  const combo =
    selectedCar && selectedTeddy
      ? buildPerfectPairMessage(selectedCar, selectedTeddy, recipientName)
      : null;

  const handleCelebrate = () => {
    audioEngine.playSfx('fanfare');
    onTriggerConfetti('grand');
  };

  return (
    <section
      id="perfect-pair"
      aria-label="If You Could Have Both gift pairing experience"
      className="bg-alabaster py-20 sm:py-28 border-b border-parchment"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        {/* Heading */}
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-12">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-gold-champagne tracking-wider">
            <Gift className="w-3.5 h-3.5" aria-hidden="true" />
            <span>The Perfect Pair · Birthday Gift Edition</span>
          </div>
          <h2
            className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
            style={{ fontSize: 'clamp(2rem, 4vw, 3.2rem)' }}
          >
            IF YOU COULD HAVE BOTH...
          </h2>
          <p className="text-sm sm:text-base text-plum-muted leading-relaxed">
            Because nobody should ever have to pick between horsepower and soft cuddles. Choose your dream car and your favourite teddy bear — or use the ones you already picked above!
          </p>
        </div>

        {/* Two-Side Digital Gift Box */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Slot 1: Dream Car */}
          <div className="bg-[#120d18] text-alabaster border border-gold-champagne/30 rounded-sm p-5 sm:p-7 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 font-mono text-xs text-gold-champagne">
                <Car className="w-4 h-4" />
                <span>Gift 01 · Dream Car</span>
              </div>
              {selectedCar && (
                <button
                  type="button"
                  onClick={() => onSelectCar(null)}
                  className="text-[11px] font-mono text-alabaster/60 hover:text-gold-soft underline underline-offset-4"
                >
                  Change
                </button>
              )}
            </div>

            {selectedCar ? (
              <div className="space-y-3 card-reveal">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-sm border border-gold-champagne/35 bg-[#0a070f]">
                  <img
                    src={selectedCar.imageUrl}
                    alt={`${selectedCar.make} ${selectedCar.model}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="font-mono text-[11px] text-gold-champagne uppercase">
                    {selectedCar.make} · {selectedCar.finish}
                  </div>
                  <h3 className="font-serif text-2xl text-alabaster">
                    {selectedCar.model}
                  </h3>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-alabaster/70">
                  Pick a quick favourite right here:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {CAR_COLLECTION.slice(0, 9).map((car) => (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => {
                        onSelectCar(car.id);
                        audioEngine.playSfx('pop');
                      }}
                      className="group text-left bg-[#1d1526] border border-alabaster/12 hover:border-gold-champagne rounded-sm overflow-hidden transition-colors"
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-[#0a070f]">
                        <img
                          src={car.imageUrl}
                          alt={`${car.make} ${car.model}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="p-2">
                        <div className="font-mono text-[9px] text-gold-soft truncate">
                          {car.make}
                        </div>
                        <div className="text-[11px] font-medium text-alabaster truncate">
                          {car.model}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Slot 2: Favourite Teddy Bear */}
          <div className="bg-gradient-to-br from-[#fff5f7] to-[#fae8ef] text-plum-ink border border-[#e7cbd5] rounded-2xl p-5 sm:p-7 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 font-mono text-xs text-rose-electric">
                <Heart className="w-4 h-4 fill-rose-electric/25" />
                <span>Gift 02 · Favourite Teddy Bear</span>
              </div>
              {selectedTeddy && (
                <button
                  type="button"
                  onClick={() => onSelectTeddy(null)}
                  className="text-[11px] font-mono text-plum-muted hover:text-rose-electric underline underline-offset-4"
                >
                  Change
                </button>
              )}
            </div>

            {selectedTeddy ? (
              <div className="space-y-3 card-reveal">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-rose-soft bg-[#fceef2]">
                  <img
                    src={selectedTeddy.imageUrl}
                    alt={selectedTeddy.name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="font-mono text-[11px] text-rose-electric">
                    {selectedTeddy.category}
                  </div>
                  <h3 className="font-serif text-2xl text-plum-ink">
                    {selectedTeddy.name}
                  </h3>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-plum-muted">
                  Choose a plush companion right here:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[290px] overflow-y-auto pr-1">
                  {TEDDY_COLLECTION.slice(0, 9).map((teddy) => (
                    <button
                      key={teddy.id}
                      type="button"
                      onClick={() => {
                        onSelectTeddy(teddy.id);
                        audioEngine.playSfx('pop');
                      }}
                      className="group text-left bg-alabaster border border-[#edd8df] hover:border-rose-electric rounded-xl overflow-hidden transition-colors"
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-[#f9ebf0]">
                        <img
                          src={teddy.imageUrl}
                          alt={teddy.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="p-2">
                        <div className="text-[11px] font-medium text-plum-ink truncate">
                          {teddy.name}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Celebratory Reveal when BOTH are chosen */}
        {combo && (
          <div className="mt-8 bg-plum-velvet text-alabaster border border-gold-champagne/45 rounded-sm p-7 sm:p-10 text-center space-y-5 shadow-2xl card-reveal">
            <div className="inline-flex items-center gap-2 font-mono text-xs text-gold-champagne tracking-wider">
              <Sparkles className="w-4 h-4" />
              <span>Your Official Birthday Combo · {combo.tag}</span>
            </div>
            <h3 className="font-serif text-2xl sm:text-4xl font-light text-alabaster">
              {combo.headline}
            </h3>
            <p className="font-serif italic text-base sm:text-xl text-alabaster/86 max-w-2xl mx-auto leading-relaxed">
              &ldquo;{combo.body}&rdquo;
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleCelebrate}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Celebrate This Combo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectCar(null);
                  onSelectTeddy(null);
                  audioEngine.playSfx('pop');
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 text-xs font-mono text-alabaster/80 border border-alabaster/20 rounded-sm hover:border-gold-champagne hover:text-gold-soft transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Pick a new pair</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
