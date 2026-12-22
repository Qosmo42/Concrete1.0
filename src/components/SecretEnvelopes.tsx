import { useState } from 'react';
import { Mail, MailOpen, X } from 'lucide-react';
import type { SecretEnvelope } from '../lib/store';
import { audioEngine } from '../lib/audio';

interface SecretEnvelopesProps {
  envelopes: SecretEnvelope[];
  openedIds: string[];
  recipientName: string;
  onOpenEnvelope: (id: string) => void;
  onOpenPersonalize: () => void;
}

export function SecretEnvelopes({
  envelopes,
  openedIds,
  recipientName,
  onOpenEnvelope,
  onOpenPersonalize,
}: SecretEnvelopesProps) {
  const [readingId, setReadingId] = useState<string | null>(null);

  const activeEnvelope = envelopes.find((e) => e.id === readingId) ?? null;

  const handleOpen = (env: SecretEnvelope) => {
    setReadingId(env.id);
    onOpenEnvelope(env.id);
    audioEngine.playSfx('envelope');
  };

  return (
    <section id="secret-messages" className="bg-alabaster border-b border-parchment py-20 sm:py-28">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl space-y-4">
            <div className="text-xs font-mono text-plum-muted tracking-wide">
              Destination 04 · The Secret Messages
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
            >
              Open when you need a little something
            </h2>
            <p className="text-base sm:text-lg text-plum-muted leading-relaxed">
              Six sealed envelopes kept here for whenever the day asks for a laugh, a quiet reminder, or a little courage.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPersonalize}
            className="text-sm font-medium text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            Edit envelope letters
          </button>
        </div>

        {/* Envelope Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {envelopes.map((env, idx) => {
            const isOpened = openedIds.includes(env.id);
            const sealColor =
              env.tone === 'joy'
                ? 'bg-rose-electric'
                : env.tone === 'steady'
                ? 'bg-plum-deep'
                : 'bg-gold-champagne';

            return (
              <button
                key={env.id}
                type="button"
                onClick={() => handleOpen(env)}
                className="group relative text-left bg-[#f7f1ea] border border-parchment rounded-sm overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-lg flex flex-col justify-between min-h-[240px]"
              >
                {/* Envelope triangular flap SVG */}
                <div className="relative h-24 w-full overflow-hidden" aria-hidden="true">
                  <svg
                    viewBox="0 0 360 110"
                    preserveAspectRatio="none"
                    className="w-full h-full block transition-transform duration-300 origin-top group-hover:scale-y-95"
                  >
                    <polygon points="0,0 360,0 180,96" fill={isOpened ? '#e8ddd2' : '#efe6dc'} />
                    <polyline
                      points="0,0 180,96 360,0"
                      fill="none"
                      stroke="#d5c6b8"
                      strokeWidth="1.5"
                    />
                  </svg>
                  {/* Wax seal button */}
                  <div
                    className={`absolute left-1/2 top-[68px] -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full ${sealColor} text-alabaster shadow-md flex items-center justify-center transition-transform duration-200 group-hover:scale-110`}
                  >
                    {isOpened ? (
                      <MailOpen className="w-4 h-4" />
                    ) : (
                      <Mail className="w-4 h-4" />
                    )}
                  </div>
                </div>

                {/* Envelope front writing */}
                <div className="px-6 pt-5 pb-6 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5 text-center">
                    <span className="font-mono text-[11px] text-plum-muted tracking-wide block">
                      Envelope 0{idx + 1} · {env.sealTitle}
                    </span>
                    <h3 className="font-serif text-xl text-plum-ink leading-snug group-hover:text-rose-electric transition-colors">
                      {env.label}
                    </h3>
                  </div>

                  <div className="pt-4 mt-4 border-t border-parchment/80 flex items-center justify-between text-xs font-mono text-plum-muted">
                    <span>For {recipientName}</span>
                    <span className={isOpened ? 'text-gold-champagne' : 'text-plum-ink'}>
                      {isOpened ? 'Opened · Read again' : 'Break seal'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Unfolded letter modal */}
      {activeEnvelope && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeEnvelope.label}
          className="fixed inset-0 z-50 bg-plum-velvet/75 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          onClick={() => setReadingId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-xl w-full bg-[#fdfaf5] text-plum-ink border border-gold-champagne/40 shadow-2xl p-7 sm:p-11 rounded-sm card-reveal max-h-[88vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setReadingId(null)}
              aria-label="Close letter"
              className="absolute top-5 right-5 w-9 h-9 inline-flex items-center justify-center text-plum-muted hover:text-plum-ink transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-xs font-mono text-gold-champagne tracking-wide mb-3">
              {activeEnvelope.sealTitle}
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl font-normal text-plum-ink leading-tight mb-6 pr-8">
              {activeEnvelope.label}
            </h3>

            <div className="border-y border-parchment py-7 my-2">
              <p className="font-serif text-lg sm:text-xl leading-relaxed text-plum-ink/90 whitespace-pre-line">
                {activeEnvelope.message}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <span className="font-serif italic text-base text-plum-muted">
                — {activeEnvelope.signoff}
              </span>
              <button
                type="button"
                onClick={() => setReadingId(null)}
                className="px-4 py-2 text-xs font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors"
              >
                Fold back away
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
