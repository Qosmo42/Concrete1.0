import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import type { AppreciationCard } from '../lib/store';
import { audioEngine } from '../lib/audio';

interface AppreciationRoomProps {
  items: AppreciationCard[];
  openedIds: string[];
  onToggleOpen: (id: string) => void;
  onOpenPersonalize: () => void;
}

const ACCENT_DOT: Record<AppreciationCard['accent'], string> = {
  rose: 'text-rose-electric',
  gold: 'text-gold-champagne',
  plum: 'text-plum-deep',
  tangerine: 'text-tangerine',
};

export function AppreciationRoom({
  items,
  openedIds,
  onToggleOpen,
  onOpenPersonalize,
}: AppreciationRoomProps) {
  return (
    <section id="appreciation" className="bg-alabaster border-b border-parchment py-20 sm:py-28">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left editorial sticky index */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
            <div className="text-xs font-mono text-plum-muted tracking-wide">
              Destination 02 · The Appreciation Room
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 3.6vw, 3rem)' }}
            >
              Things that make you absolutely special
            </h2>
            <p className="text-base text-plum-muted leading-relaxed">
              Seven unfolding notes dedicated to the qualities and small moments that set you apart. Select any title to unfold its note.
            </p>
            <div className="pt-3 flex items-center justify-between border-t border-parchment text-xs font-mono text-plum-muted">
              <span className="tabular-nums">
                {openedIds.length} of {items.length} unfolded
              </span>
              <button
                type="button"
                onClick={onOpenPersonalize}
                className="font-sans font-medium text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors"
              >
                Edit notes
              </button>
            </div>
          </div>

          {/* Right unfolding accordion notes */}
          <div className="lg:col-span-8 divide-y divide-parchment border-y border-parchment">
            {items.map((item, idx) => {
              const isOpen = openedIds.includes(item.id);
              return (
                <div key={item.id} className="transition-colors duration-200">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => {
                      onToggleOpen(item.id);
                      audioEngine.playSfx(isOpen ? 'gentle' : 'chime');
                    }}
                    className="w-full text-left py-7 sm:py-8 flex items-start justify-between gap-6 group"
                  >
                    <div className="flex items-start gap-5 sm:gap-7 min-w-0">
                      <span
                        className={`font-mono text-xs tabular-nums pt-2 shrink-0 ${ACCENT_DOT[item.accent]}`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-serif text-2xl sm:text-3xl font-normal text-plum-ink group-hover:text-rose-electric transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-sm text-plum-muted mt-1">{item.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-2 shrink-0">
                      {isOpen && (
                        <Check
                          className="w-4 h-4 text-gold-champagne hidden sm:block"
                          aria-hidden="true"
                        />
                      )}
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-parchment text-plum-ink group-hover:border-rose-electric group-hover:text-rose-electric transition-colors">
                        {isOpen ? (
                          <ArrowUp className="w-4 h-4" />
                        ) : (
                          <ArrowDown className="w-4 h-4" />
                        )}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="pb-8 pl-10 sm:pl-14 pr-2 sm:pr-10 card-reveal space-y-3">
                      <p className="font-serif text-lg sm:text-xl leading-relaxed text-plum-ink/90 max-w-2xl">
                        &ldquo;{item.note}&rdquo;
                      </p>
                      <p className="text-xs font-mono text-plum-muted">{item.promptHint}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
