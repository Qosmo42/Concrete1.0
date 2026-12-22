import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export function AmbientChrome() {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / docHeight)));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleAmbientSound = () => {
    if (!soundOn) {
      try {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!audioCtxRef.current) {
          const ctx = new AudioContextCtor();
          const master = ctx.createGain();
          master.gain.setValueAtTime(0.0001, ctx.currentTime);

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(640, ctx.currentTime);

          master.connect(filter);
          filter.connect(ctx.destination);

          // Ethereal A-major/9th celestial shimmer chord
          const freqs = [220, 329.63, 440, 493.88, 554.37];
          freqs.forEach((f, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(f, ctx.currentTime);
            osc.detune.setValueAtTime((idx - 2) * 3.5, ctx.currentTime);
            g.gain.setValueAtTime(0.06 / (idx + 1), ctx.currentTime);
            osc.connect(g);
            g.connect(master);
            osc.start();
          });

          audioCtxRef.current = ctx;
          masterGainRef.current = master;
        }

        if (audioCtxRef.current.state === 'suspended') {
          void audioCtxRef.current.resume();
        }
        if (masterGainRef.current && audioCtxRef.current) {
          masterGainRef.current.gain.exponentialRampToValueAtTime(
            0.09,
            audioCtxRef.current.currentTime + 1.2
          );
        }
        setSoundOn(true);
      } catch {
        setSoundOn(false);
      }
    } else {
      if (masterGainRef.current && audioCtxRef.current) {
        masterGainRef.current.gain.exponentialRampToValueAtTime(
          0.0001,
          audioCtxRef.current.currentTime + 0.6
        );
      }
      setSoundOn(false);
    }
  };

  return (
    <>
      {/* Top 2px Champagne-to-Rose Scroll Progress Bar */}
      <div className="pointer-events-none fixed top-0 right-0 left-0 z-[100] h-[2px] bg-transparent">
        <div
          className="h-full origin-left bg-gradient-to-r from-[#c9a76d] via-[#e6cfa2] to-[#cfa093] transition-transform duration-75"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      {/* Subtle SVG Film Grain Overlay */}
      <div className="grain-overlay fixed inset-0 z-[90]" />

      {/* Nocturnal Soundscape Toggle Pill */}
      <button
        type="button"
        onClick={toggleAmbientSound}
        data-cursor="SOUND"
        aria-label={soundOn ? 'Mute ambient salon soundscape' : 'Play ambient salon soundscape'}
        className="fixed bottom-5 left-5 z-[85] flex items-center gap-2.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-glass)] px-4 py-2 text-[var(--text-primary)] shadow-2xl backdrop-blur-md transition-all duration-500 hover:border-[var(--accent)]"
      >
        <span className="relative flex h-2 w-2">
          {soundOn && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent-bright)] opacity-75" />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${
              soundOn ? 'bg-[var(--accent-bright)]' : 'bg-[var(--text-muted)]'
            }`}
          />
        </span>
        {soundOn ? (
          <Volume2 className="h-3.5 w-3.5 text-[var(--accent)]" />
        ) : (
          <VolumeX className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        )}
        <span className="font-sans-ui text-[10px] font-medium tracking-[0.22em] uppercase">
          {soundOn ? 'Nocturne · On' : 'Soundscape'}
        </span>
      </button>
    </>
  );
}
