import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  SIGNATURE_PIECES,
  handleImageFallback,
  type Chapter,
  type SignaturePiece,
} from '../data/collections';
import type { AtelierSpec, GemChoice, MetalChoice } from './Atelier3DStudio';

/* 1. 50/50 Split Chapter Modal */
export function ChapterModal({
  chapter,
  onClose,
  onSelectPiece,
}: {
  chapter: Chapter | null;
  onClose: () => void;
  onSelectPiece: (piece: SignaturePiece) => void;
}) {
  useEffect(() => {
    if (!chapter) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chapter, onClose]);

  if (!chapter) return null;

  const relatedPieces = SIGNATURE_PIECES.filter(
    (p) => p.chapter === chapter.title
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={chapter.title}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md sm:p-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative grid max-h-[90vh] w-full max-w-5xl grid-cols-1 overflow-y-auto border border-[var(--border-gold)] bg-[var(--bg-page)] text-[var(--text-primary)] shadow-2xl transition-colors duration-500 md:grid-cols-2"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chapter modal"
          className="absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-glass)] text-[var(--text-primary)] transition-colors hover:border-[var(--accent-bright)] hover:text-[var(--accent-bright)]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left Photography */}
        <div className="relative min-h-[300px] bg-[#141216] md:min-h-[540px]">
          <img
            src={chapter.image}
            onError={(e) => handleImageFallback(e, chapter.image)}
            alt={chapter.title}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0a0c]/80 via-transparent to-transparent" />
          <div className="absolute bottom-6 left-6">
            <span className="font-sans-ui text-[9px] tracking-[0.3em] text-[#e6cfa2] uppercase">
              Chapter {chapter.roman} · {chapter.mood}
            </span>
          </div>
        </div>

        {/* Right Narrative & Pieces */}
        <div className="flex flex-col justify-between p-7 sm:p-10">
          <div>
            <p className="font-sans-ui text-[10px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
              {chapter.pieceCount}
            </p>
            <h3 className="font-serif-editorial mt-2 text-3xl font-light sm:text-4xl">
              {chapter.title}
            </h3>
            <p className="font-serif-editorial mt-3 text-lg text-[var(--accent-bright)] italic">
              &ldquo;{chapter.quote}&rdquo;
            </p>
            <p className="font-sans-ui mt-5 text-xs leading-relaxed font-light text-[var(--text-secondary)] sm:text-sm">
              {chapter.description}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-4 border-y border-[var(--border-subtle)] py-4 font-sans-ui text-xs">
              <div>
                <p className="text-[9px] tracking-[0.24em] text-[var(--text-muted)] uppercase">
                  Precious Alloy
                </p>
                <p className="mt-1 font-light text-[var(--text-primary)]">{chapter.metal}</p>
              </div>
              <div>
                <p className="text-[9px] tracking-[0.24em] text-[var(--text-muted)] uppercase">
                  Atelier Effort
                </p>
                <p className="mt-1 font-light text-[var(--text-primary)]">
                  {chapter.atelierHours}
                </p>
              </div>
            </div>

            {relatedPieces.length > 0 && (
              <div className="mt-6">
                <p className="font-sans-ui mb-3 text-[9px] tracking-[0.26em] text-[var(--accent)] uppercase">
                  Featured Pieces in Chapter
                </p>
                <div className="space-y-2">
                  {relatedPieces.map((piece) => (
                    <button
                      key={piece.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectPiece(piece);
                      }}
                      className="flex w-full items-center justify-between border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-left transition-colors hover:border-[var(--accent)]"
                    >
                      <span className="font-serif-editorial text-lg text-[var(--text-primary)]">
                        {piece.name}
                      </span>
                      <span className="font-sans-ui text-[10px] tracking-[0.2em] text-[var(--accent-bright)]">
                        {piece.priceFormatted} →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 2. 50/50 Split Piece Provenance Modal */
export function PieceModal({
  piece,
  inTray,
  onClose,
  onToggleTray,
  onInspectIn3D,
}: {
  piece: SignaturePiece | null;
  inTray: boolean;
  onClose: () => void;
  onToggleTray: (piece: SignaturePiece) => void;
  onInspectIn3D: (preset: { metal: MetalChoice; gem: GemChoice }) => void;
}) {
  useEffect(() => {
    if (!piece) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [piece, onClose]);

  if (!piece) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={piece.name}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md sm:p-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative grid max-h-[92vh] w-full max-w-5xl grid-cols-1 overflow-y-auto border border-[var(--border-gold)] bg-[var(--bg-page)] text-[var(--text-primary)] shadow-2xl transition-colors duration-500 md:grid-cols-2"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close piece modal"
          className="absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-glass)] text-[var(--text-primary)] transition-colors hover:border-[var(--accent-bright)] hover:text-[var(--accent-bright)]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left Photography */}
        <div className="relative min-h-[320px] bg-[#141216] md:min-h-[560px]">
          <img
            src={piece.image}
            onError={(e) => handleImageFallback(e, piece.image)}
            alt={piece.name}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Right Dossier */}
        <div className="flex flex-col justify-between p-7 sm:p-10">
          <div>
            <div className="flex items-center justify-between pr-10">
              <span className="font-sans-ui text-[10px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
                No. {piece.index} · {piece.chapter}
              </span>
              <span className="font-serif-editorial text-xl text-[var(--accent-bright)]">
                {piece.priceFormatted}
              </span>
            </div>

            <h3 className="font-serif-editorial mt-3 text-3xl font-light text-[var(--text-primary)] sm:text-4xl">
              {piece.name}
            </h3>
            <p className="font-sans-ui mt-4 text-xs leading-relaxed font-light text-[var(--text-secondary)] sm:text-sm">
              {piece.description}
            </p>

            <dl className="mt-6 space-y-3 border-y border-[var(--border-subtle)] py-5 font-sans-ui text-xs">
              <div className="flex justify-between gap-4">
                <dt className="tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  Precious Metal
                </dt>
                <dd className="text-right font-medium text-[var(--text-primary)]">{piece.metal}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  Gemstones
                </dt>
                <dd className="text-right font-medium text-[var(--text-primary)]">{piece.gemstones}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  Atelier Hours
                </dt>
                <dd className="text-right font-medium text-[var(--text-primary)]">{piece.atelierHours}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="tracking-[0.2em] text-[var(--text-muted)] uppercase">
                  Provenance
                </dt>
                <dd className="text-right font-light text-[var(--text-secondary)]">
                  {piece.provenance}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-8 space-y-3">
            <button
              type="button"
              onClick={() => onToggleTray(piece)}
              className={`btn-luxury btn-luxury-adaptive flex w-full items-center justify-center gap-2 border py-4 font-sans-ui text-[11px] font-semibold tracking-[0.26em] uppercase ${
                inTray
                  ? 'border-[var(--accent-bright)] bg-[var(--accent)] text-[var(--bg-page)]'
                  : 'border-[var(--accent)] bg-transparent text-[var(--text-primary)]'
              }`}
            >
              {inTray ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved in Curated Tray</span>
                </>
              ) : (
                <>
                  <span>Save to Private Selection</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            {piece.ring3DPreset && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInspectIn3D(piece.ring3DPreset!);
                }}
                className="flex w-full items-center justify-center gap-2 border border-[var(--border-subtle)] py-3.5 font-sans-ui text-[10px] font-medium tracking-[0.24em] text-[var(--accent-bright)] uppercase transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Preview Material in 3D Atelier</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 3. Full-Screen Archive Search Overlay (Escape key supported!) */
export function SearchArchiveOverlay({
  open,
  onClose,
  onSelectPiece,
}: {
  open: boolean;
  onClose: () => void;
  onSelectPiece: (piece: SignaturePiece) => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matches = SIGNATURE_PIECES.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.chapter.toLowerCase().includes(q) ||
      p.metal.toLowerCase().includes(q) ||
      p.gemstones.toLowerCase().includes(q)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Archive Search"
      className="fixed inset-0 z-[105] overflow-y-auto bg-[var(--bg-glass)] px-6 py-12 text-[var(--text-primary)] backdrop-blur-xl transition-colors duration-500 sm:px-12"
    >
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-6">
          <span className="font-sans-ui text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
            Maison Sélène · Archive Index
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-2 font-sans-ui text-[10px] tracking-[0.24em] text-[var(--text-secondary)] uppercase hover:text-[var(--accent-bright)]"
          >
            <span>Close (Esc)</span>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mt-8">
          <Search className="absolute top-1/2 left-0 h-5 w-5 -translate-y-1/2 text-[var(--accent)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search diamonds, emerald, champagne gold, rhodium..."
            className="w-full border-b border-[var(--border-subtle)] bg-transparent py-4 pl-9 font-serif-editorial text-2xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:border-[var(--accent)] focus:outline-none sm:text-4xl"
          />
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((piece) => (
            <button
              key={piece.id}
              type="button"
              onClick={() => {
                onClose();
                onSelectPiece(piece);
              }}
              className="group flex items-center gap-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left transition-all hover:border-[var(--accent)]"
            >
              <img
                src={piece.image}
                onError={(e) => handleImageFallback(e, piece.image)}
                alt={piece.name}
                className="h-20 w-16 object-cover"
              />
              <div>
                <p className="font-sans-ui text-[9px] tracking-[0.24em] text-[var(--accent)] uppercase">
                  {piece.chapter}
                </p>
                <p className="font-serif-editorial text-xl text-[var(--text-primary)] group-hover:text-[var(--accent-bright)]">
                  {piece.name}
                </p>
                <p className="font-sans-ui mt-1 text-[11px] text-[var(--text-muted)]">
                  {piece.priceFormatted}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 4. Curated Tray Slide-Over Drawer */
export function CuratedTrayDrawer({
  open,
  pieces,
  onClose,
  onRemove,
  onRequestViewing,
}: {
  open: boolean;
  pieces: SignaturePiece[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onRequestViewing: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalValuation = pieces.reduce((sum, p) => sum + p.priceValue, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Curated Tray"
      className="fixed inset-0 z-[105] flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col justify-between border-l border-[var(--border-gold)] bg-[var(--bg-page)] p-7 text-[var(--text-primary)] shadow-2xl transition-colors duration-500"
      >
        <div>
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-5">
            <div>
              <p className="font-sans-ui text-[9px] font-semibold tracking-[0.3em] text-[var(--accent)] uppercase">
                Private Selection
              </p>
              <h3 className="font-serif-editorial text-2xl font-light text-[var(--text-primary)]">
                Curated Tray ({pieces.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tray"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-bright)] hover:text-[var(--accent-bright)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {pieces.length === 0 ? (
            <div className="py-20 text-center">
              <p className="font-serif-editorial text-2xl text-[var(--text-secondary)] italic">
                Your velvet tray awaits.
              </p>
              <p className="font-sans-ui mt-2 text-xs font-light text-[var(--text-muted)]">
                Select any signature creation to reserve a private viewing.
              </p>
            </div>
          ) : (
            <div className="mt-6 max-h-[55vh] space-y-4 overflow-y-auto pr-1">
              {pieces.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex items-center gap-3.5">
                    <img
                      src={p.image}
                      onError={(e) => handleImageFallback(e, p.image)}
                      alt={p.name}
                      className="h-16 w-14 object-cover"
                    />
                    <div>
                      <p className="font-serif-editorial text-lg text-[var(--text-primary)]">
                        {p.name}
                      </p>
                      <p className="font-sans-ui text-[10px] tracking-wider text-[var(--accent-bright)]">
                        {p.priceFormatted}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(p.id)}
                    aria-label={`Remove ${p.name}`}
                    className="p-2 text-[var(--text-muted)] transition-colors hover:text-[var(--rose-gold)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-5">
          <div className="mb-5 flex items-baseline justify-between">
            <span className="font-sans-ui text-[10px] tracking-[0.26em] text-[var(--text-muted)] uppercase">
              Estimated Valuation
            </span>
            <span className="font-serif-editorial text-2xl text-[var(--accent-bright)]">
              ${totalValuation.toLocaleString()}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRequestViewing();
            }}
            className="btn-luxury btn-luxury-adaptive w-full border border-[var(--accent)] bg-transparent py-4 font-sans-ui text-[10px] font-semibold tracking-[0.26em] text-[var(--text-primary)] uppercase"
          >
            Request Private Salon Viewing →
          </button>
        </div>
      </aside>
    </div>
  );
}

/* 5. Private Client Salon Booking Modal */
export function PrivateSalonModal({
  open,
  atelierSpec,
  trayCount,
  onClose,
}: {
  open: boolean;
  atelierSpec: AtelierSpec | null;
  trayCount: number;
  onClose: () => void;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [salonCity, setSalonCity] = useState('Paris · 14 Place Vendôme');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!open) {
      setSubmitted(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reserve Private Salon"
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl border border-[var(--border-gold)] bg-[var(--bg-page)] p-8 text-[var(--text-primary)] shadow-2xl transition-colors duration-500 sm:p-10"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close salon modal"
          className="absolute top-5 right-5 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-bright)] hover:text-[var(--accent-bright)]"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="font-sans-ui text-[10px] font-semibold tracking-[0.34em] text-[var(--accent)] uppercase">
          Private Client Concierge
        </p>
        <h3 className="font-serif-editorial mt-2 text-3xl font-light sm:text-4xl">
          Reserve Your <span className="italic text-[var(--accent-bright)]">Salon</span>
        </h3>

        {submitted ? (
          <div className="mt-8 border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 text-center">
            <Sparkles className="mx-auto mb-3 h-6 w-6 text-[var(--accent-bright)]" />
            <p className="font-serif-editorial text-2xl text-[var(--text-primary)]">
              Dossier Received, {name || 'Patron'}
            </p>
            <p className="font-sans-ui mt-2 text-xs leading-relaxed font-light text-[var(--text-secondary)]">
              Our Head Concierge at {salonCity} will write privately to{' '}
              <span className="text-[var(--accent-bright)]">{email}</span> within two hours
              to prepare champagne and your requested creations.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {atelierSpec && (
              <div className="border border-[var(--border-gold)] bg-[var(--bg-surface)] p-3.5 text-xs">
                <p className="font-sans-ui text-[9px] tracking-[0.26em] text-[var(--accent-bright)] uppercase">
                  Attached 3D Bespoke Configuration
                </p>
                <p className="font-serif-editorial mt-1 text-base text-[var(--text-primary)] italic">
                  {atelierSpec.metal.toUpperCase()} ·{' '}
                  {atelierSpec.gem.toUpperCase()} · {atelierSpec.setting} ·
                  &ldquo;{atelierSpec.engraving}&rdquo;
                </p>
              </div>
            )}

            {trayCount > 0 && (
              <p className="font-sans-ui text-[10px] tracking-[0.2em] text-[var(--accent)] uppercase">
                + {trayCount} piece(s) included from your Curated Tray
              </p>
            )}

            <div>
              <label className="font-sans-ui mb-1.5 block text-[10px] tracking-[0.24em] text-[var(--text-muted)] uppercase">
                Preferred Salon
              </label>
              <select
                value={salonCity}
                onChange={(e) => setSalonCity(e.target.value)}
                className="w-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 font-sans-ui text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option>Paris · 14 Place Vendôme</option>
                <option>Geneva · Rue du Rhône 42</option>
                <option>Jaipur · Sovereign Heritage Suite</option>
                <option>Private Virtual Video Salon</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Your Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 font-sans-ui text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <input
                type="email"
                required
                placeholder="Private Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 font-sans-ui text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="btn-luxury btn-luxury-adaptive mt-2 w-full border border-[var(--accent)] py-4 font-sans-ui text-[11px] font-semibold tracking-[0.26em] text-[var(--text-primary)] uppercase"
            >
              Confirm Private Appointment →
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
