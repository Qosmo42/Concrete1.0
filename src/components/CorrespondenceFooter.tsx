import { useState, type FormEvent } from 'react';
import { ArrowUp, Check, Send } from 'lucide-react';

interface CorrespondenceFooterProps {
  onOpenSalon: () => void;
}

export function CorrespondenceFooter({
  onOpenSalon,
}: CorrespondenceFooterProps) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {/* 07 / Private Correspondence on Constant Surface */}
      <section className="relative overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-page)] py-24 text-[var(--text-primary)] transition-colors duration-700 sm:py-28">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 70% at 50% 50%, rgba(201,167,109,0.08) 0%, transparent 70%)',
          }}
        />
        <div className="relative mx-auto max-w-[1000px] px-6 text-center sm:px-10">
          <p className="font-sans-ui mb-3 text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
            07 / Private Correspondence
          </p>
          <h2 className="font-serif-editorial text-4xl leading-[1.06] font-light sm:text-5xl">
            Receive Seasonal{' '}
            <span className="text-metallic-shimmer italic">Vault Dispatches</span>
          </h2>
          <p className="mx-auto mt-4 max-w-lg font-sans-ui text-sm font-light text-[var(--text-secondary)]">
            Invitations to private Parisian previews, numbered gemstone parcel
            acquisitions, and monograph editions.
          </p>

          {subscribed ? (
            <div className="mx-auto mt-9 inline-flex items-center gap-3 border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-7 py-4 text-[var(--text-primary)]">
              <Check className="h-4 w-4 text-[var(--accent-bright)]" />
              <span className="font-sans-ui text-xs tracking-[0.2em] uppercase">
                Your invitation has been registered with Place Vendôme.
              </span>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="mx-auto mt-9 flex max-w-md flex-col gap-3 sm:flex-row"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Your private email address"
                className="flex-1 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 font-sans-ui text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="submit"
                data-cursor="JOIN"
                className="btn-luxury btn-luxury-adaptive inline-flex items-center justify-center gap-2 border border-[var(--accent)] bg-transparent px-7 py-3.5 font-sans-ui text-[10px] font-semibold tracking-[0.26em] text-[var(--text-primary)] uppercase"
              >
                <span>Join</span>
                <Send className="h-3 w-3" />
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Architectural Footer + Giant Stroked Wordmark */}
      <footer className="relative overflow-hidden border-t border-[var(--border-gold)] bg-[var(--bg-page)] pt-20 pb-24 text-[var(--text-primary)] transition-colors duration-700">
        <div className="mx-auto max-w-[1440px] px-6 sm:px-10">
          <div className="grid grid-cols-1 gap-12 border-b border-[var(--border-subtle)] pb-16 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-serif-editorial text-2xl tracking-[0.18em] uppercase">
                Sélène<span className="text-[var(--rose-gold)]">.</span>
              </p>
              <p className="font-sans-ui mt-3 text-xs leading-relaxed font-light text-[var(--text-muted)]">
                Nocturnal Haute Joaillerie crafting numbered architectural pieces
                in 18K champagne gold, natural diamonds, and sovereign gemstones.
              </p>
            </div>

            <div>
              <p className="font-sans-ui mb-4 text-[10px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
                Navigation
              </p>
              <ul className="space-y-2.5 font-sans-ui text-xs font-light text-[var(--text-secondary)]">
                <li>
                  <a href="#collections" className="luxury-underline hover:text-[var(--accent-bright)]">
                    Curated Chapters
                  </a>
                </li>
                <li>
                  <a href="#creations" className="luxury-underline hover:text-[var(--accent-bright)]">
                    Signature Creations
                  </a>
                </li>
                <li>
                  <a href="#atelier-3d" className="luxury-underline hover:text-[var(--accent-bright)]">
                    3D Ring Studio
                  </a>
                </li>
                <li>
                  <a href="#savoir-faire" className="luxury-underline hover:text-[var(--accent-bright)]">
                    Savoir-Faire
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-sans-ui mb-4 text-[10px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
                Salons
              </p>
              <ul className="space-y-2.5 font-sans-ui text-xs font-light text-[var(--text-secondary)]">
                <li>14 Place Vendôme, Paris</li>
                <li>Rue du Rhône 42, Geneva</li>
                <li>Johari Bazaar Atelier, Jaipur</li>
                <li>Minami-Aoyama, Tokyo</li>
              </ul>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <p className="font-sans-ui mb-4 text-[10px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
                  Concierge
                </p>
                <a
                  href="mailto:mehulswami2006@gmail.com"
                  className="luxury-underline block w-fit font-sans-ui text-xs font-light text-[var(--text-secondary)] hover:text-[var(--accent-bright)]"
                >
                  mehulswami2006@gmail.com
                </a>
                <p className="font-sans-ui mt-2 text-[11px] font-light tracking-wide text-[var(--text-muted)]">
                  Creator:{' '}
                  <span className="text-[var(--accent-bright)]">Mehul Chinna Swami</span>
                </p>
                <button
                  type="button"
                  onClick={onOpenSalon}
                  className="luxury-underline mt-4 font-sans-ui text-[10px] font-semibold tracking-[0.24em] text-[var(--accent-bright)] uppercase"
                >
                  Request Private Viewing →
                </button>
              </div>

              <button
                type="button"
                onClick={scrollToTop}
                data-cursor="TOP"
                className="mt-5 mb-2 inline-flex w-fit items-center gap-2 rounded-full border border-[var(--border-subtle)] px-4 py-2 font-sans-ui text-[10px] tracking-[0.24em] text-[var(--text-secondary)] uppercase transition-colors hover:border-[var(--accent-bright)] hover:text-[var(--accent-bright)]"
              >
                <span>Back to Top</span>
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Giant Stroked Display Wordmark (Homage to Over the Moon) */}
          <div className="my-10 overflow-hidden text-center select-none">
            <p
              data-cursor="SÉLÈNE"
              className="stroked-wordmark font-serif-editorial text-[clamp(3.6rem,14.5vw,13.5rem)] leading-[0.88] font-light tracking-[0.08em] italic uppercase"
            >
              Maison Sélène
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 border-t border-[var(--border-subtle)] pt-6 text-center font-sans-ui text-[10px] tracking-[0.22em] text-[var(--text-muted)] uppercase sm:flex-row sm:gap-8">
            <span>© MMXXVI Maison Sélène · Haute Joaillerie</span>
            <span>All Hallmarks Certified · Place Vendôme</span>
          </div>
        </div>
      </footer>
    </>
  );
}
