import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Check } from 'lucide-react';
import { CustomCursor } from './components/CustomCursor';
import { PreloaderCurtain } from './components/PreloaderCurtain';
import { AmbientChrome } from './components/AmbientChrome';
import { AdaptiveNavbar } from './components/AdaptiveNavbar';
import { HeroSection } from './components/HeroSection';
import { MarqueeBand } from './components/MarqueeBand';
import { CuratedChapters } from './components/CuratedChapters';
import { SignaturePieces } from './components/SignaturePieces';
import {
  Atelier3DStudio,
  type AtelierSpec,
  type GemChoice,
  type MetalChoice,
} from './components/Atelier3DStudio';
import { SavoirFaireSection } from './components/SavoirFaireSection';
import { ManifestoSection } from './components/ManifestoSection';
import { PatronsSection } from './components/PatronsSection';
import { CorrespondenceFooter } from './components/CorrespondenceFooter';
import {
  ChapterModal,
  CuratedTrayDrawer,
  PieceModal,
  PrivateSalonModal,
  SearchArchiveOverlay,
} from './components/Overlays';
import {
  SIGNATURE_PIECES,
  type Chapter,
  type SignaturePiece,
} from './data/collections';

gsap.registerPlugin(ScrollTrigger);

export type ColorMode = 'dark' | 'light';

export function App() {
  const [curtainReady, setCurtainReady] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem('selene-color-mode');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  const [selectedPiece, setSelectedPiece] = useState<SignaturePiece | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [salonOpen, setSalonOpen] = useState(false);

  const [trayIds, setTrayIds] = useState<string[]>(['etoile-collier']);
  const [atelierPreset, setAtelierPreset] = useState<{
    metal: MetalChoice;
    gem: GemChoice;
  } | null>(null);
  const [commissionedSpec, setCommissionedSpec] = useState<AtelierSpec | null>(
    null
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Apply unified constant theme attribute to document root & persist choice
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', colorMode);
    document.documentElement.classList.toggle('dark', colorMode === 'dark');
    window.localStorage.setItem('selene-color-mode', colorMode);
  }, [colorMode]);

  // Smooth Luxury Inertia Scroll (Lenis) synced with GSAP ScrollTrigger
  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.3,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  };

  const toggleTray = (piece: SignaturePiece) => {
    const exists = trayIds.includes(piece.id);
    setTrayIds((prev) =>
      exists ? prev.filter((id) => id !== piece.id) : [...prev, piece.id]
    );
    showToast(
      exists
        ? `Removed ${piece.name} from Curated Tray`
        : `${piece.name} placed in Curated Tray`
    );
  };

  const toggleColorMode = () => {
    setColorMode((m) => (m === 'dark' ? 'light' : 'dark'));
  };

  const trayPieces = SIGNATURE_PIECES.filter((p) => trayIds.includes(p.id));

  const scrollToAtelier = (preset?: { metal: MetalChoice; gem: GemChoice }) => {
    if (preset) setAtelierPreset(preset);
    document
      .getElementById('atelier-3d')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      data-theme={colorMode}
      className="relative min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] transition-colors duration-700"
    >
      <CustomCursor />
      <PreloaderCurtain onComplete={() => setCurtainReady(true)} />
      <AmbientChrome />

      <AdaptiveNavbar
        theme={colorMode}
        trayCount={trayPieces.length}
        onToggleTheme={toggleColorMode}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSalon={() => {
          setCommissionedSpec(null);
          setSalonOpen(true);
        }}
        onOpenTray={() => setTrayOpen(true)}
      />

      <main>
        <HeroSection
          ready={curtainReady}
          theme={colorMode}
          onExploreAtelier={() => scrollToAtelier()}
        />
        <MarqueeBand />
        <CuratedChapters onSelectChapter={setSelectedChapter} />
        <SignaturePieces
          trayIds={trayIds}
          onInspectPiece={setSelectedPiece}
          onToggleTray={toggleTray}
        />
        <Atelier3DStudio
          theme={colorMode}
          externalPreset={atelierPreset}
          onCommissionSpec={(spec) => {
            setCommissionedSpec(spec);
            setSalonOpen(true);
          }}
        />
        <SavoirFaireSection />
        <ManifestoSection theme={colorMode} />
        <PatronsSection />
      </main>

      <CorrespondenceFooter
        onOpenSalon={() => {
          setCommissionedSpec(null);
          setSalonOpen(true);
        }}
      />

      {/* Frosted Curated Tray Toast */}
      {toastMsg && (
        <div className="fixed top-28 right-6 z-[95] flex items-center gap-3 border border-[var(--border-gold)] bg-[var(--bg-glass)] px-4 py-3 text-[var(--text-primary)] shadow-2xl backdrop-blur-md">
          <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="font-sans-ui text-[10px] tracking-[0.2em] uppercase">
            {toastMsg}
          </span>
          <button
            type="button"
            onClick={() => setTrayOpen(true)}
            className="font-sans-ui border-l border-[var(--border-subtle)] pl-3 text-[10px] font-semibold tracking-[0.22em] text-[var(--accent)] uppercase hover:text-[var(--text-primary)]"
          >
            Open Tray
          </button>
        </div>
      )}

      {/* Interactive Luxury Overlays */}
      <ChapterModal
        chapter={selectedChapter}
        onClose={() => setSelectedChapter(null)}
        onSelectPiece={setSelectedPiece}
      />

      <PieceModal
        piece={selectedPiece}
        inTray={selectedPiece ? trayIds.includes(selectedPiece.id) : false}
        onClose={() => setSelectedPiece(null)}
        onToggleTray={toggleTray}
        onInspectIn3D={(preset) => scrollToAtelier(preset)}
      />

      <SearchArchiveOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectPiece={setSelectedPiece}
      />

      <CuratedTrayDrawer
        open={trayOpen}
        pieces={trayPieces}
        onClose={() => setTrayOpen(false)}
        onRemove={(id) => setTrayIds((prev) => prev.filter((x) => x !== id))}
        onRequestViewing={() => {
          setCommissionedSpec(null);
          setSalonOpen(true);
        }}
      />

      <PrivateSalonModal
        open={salonOpen}
        atelierSpec={commissionedSpec}
        trayCount={trayPieces.length}
        onClose={() => setSalonOpen(false)}
      />
    </div>
  );
}

export default App;
