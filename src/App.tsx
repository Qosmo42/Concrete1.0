/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Music2 } from 'lucide-react';
import Lenis from 'lenis';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { InvitationSection } from './components/InvitationSection';
import { CountdownSection } from './components/CountdownSection';
import { GallerySection } from './components/GallerySection';
import { EventsSection } from './components/EventsSection';
import { VenueSection } from './components/VenueSection';
import { FamilySection } from './components/FamilySection';
import { ClosingSection } from './components/ClosingSection';
import { FullPageFlowerShower } from './components/FullPageFlowerShower';

const BACKGROUND_AUDIO_SRC = '/assets/aistudio/jaymangal-atthagatha-preview.mp3';
const TARGET_VOLUME = 0.55;

export default function App() {
  const lenisRef = useRef<Lenis | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const stoppedAtEndRef = useRef(false);
  const isReturningTopRef = useRef(false);
  const [replayKey, setReplayKey] = useState(0);
  const [curtainOpening, setCurtainOpening] = useState(false);
  const [introFinished, setIntroFinished] = useState(false);
  const [musicPlaybackError, setMusicPlaybackError] = useState(false);

  const clearFade = useCallback(() => {
    if (fadeTimerRef.current !== null) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const fadeToVolume = useCallback(
    (target: number, durationMs: number, onComplete?: () => void) => {
      const audio = audioRef.current;
      if (!audio) return;
      clearFade();
      const steps = 16;
      const stepTime = Math.max(16, durationMs / steps);
      const startVol = audio.volume;
      const delta = (target - startVol) / steps;
      let count = 0;

      fadeTimerRef.current = window.setInterval(() => {
        count += 1;
        const nextVol = Math.max(0, Math.min(1, startVol + delta * count));
        audio.volume = nextVol;
        if (count >= steps) {
          audio.volume = target;
          clearFade();
          onComplete?.();
        }
      }, stepTime);
    },
    [clearFade]
  );

  const startMusic = useCallback(
    (restartFromBeginning = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (restartFromBeginning) {
        audio.currentTime = 0;
      }
      audio.volume = TARGET_VOLUME;
      audio.play().catch(() => {
        setMusicPlaybackError(true);
      });
    },
    []
  );

  const stopMusic = useCallback(
    (fadeMs = 800) => {
      const audio = audioRef.current;
      if (!audio || audio.paused) {
        return;
      }
      fadeToVolume(0, fadeMs, () => {
        audio.pause();
      });
    },
    [fadeToVolume]
  );

  // Lenis smooth scrolling setup
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => clearFade();
  }, [clearFade]);

  useEffect(() => {
    if (!curtainOpening || introFinished) return;
    const timer = window.setTimeout(() => setIntroFinished(true), 1100);
    return () => window.clearTimeout(timer);
  }, [curtainOpening, introFinished]);

  // Automatically stop music when reaching the final closing section
  useEffect(() => {
    const closingEl = document.getElementById('closing');
    if (!closingEl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && !isReturningTopRef.current) {
          stoppedAtEndRef.current = true;
          stopMusic(850);
        } else if (!entry.isIntersecting && isReturningTopRef.current) {
          isReturningTopRef.current = false;
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(closingEl);
    return () => observer.disconnect();
  }, [stopMusic]);

  const scrollToSection = useCallback((sectionId: string) => {
    const target = document.getElementById(sectionId);
    if (!target) return;

    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -64 });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleBackToTop = useCallback(() => {
    isReturningTopRef.current = true;
    stoppedAtEndRef.current = false;
    clearFade();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = TARGET_VOLUME;
    }
    setMusicPlaybackError(false);
    setReplayKey((k) => k + 1);
    setCurtainOpening(false);
    setIntroFinished(false);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { duration: 1.05 });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.setTimeout(() => {
      isReturningTopRef.current = false;
    }, 1500);
  }, [clearFade]);

  const handleOpenInvitation = useCallback(() => {
    if (curtainOpening) return;
    stoppedAtEndRef.current = false;
    startMusic(true);
    setCurtainOpening(true);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIntroFinished(true);
    }
  }, [curtainOpening, startMusic]);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#071B3A] text-[#FFF9ED]">
      <audio
        ref={audioRef}
        preload="auto"
        loop
        playsInline
        onError={() => setMusicPlaybackError(true)}
        onPlaying={() => setMusicPlaybackError(false)}
      >
        <source src={BACKGROUND_AUDIO_SRC} type="audio/mpeg" />
        <source
          src="/assets/aistudio/jaymangal-atthagatha-preview.m4a"
          type="audio/mp4"
        />
      </audio>

      <div inert={!introFinished} aria-hidden={!introFinished}>
        <FullPageFlowerShower />
        <Navbar onNavigate={scrollToSection} />

        <main>
          <HeroSection key={replayKey} />
          <InvitationSection />
          <GallerySection />
          <CountdownSection />
          <EventsSection />
          <VenueSection />
          <FamilySection />
        </main>

        <ClosingSection onBackToTop={handleBackToTop} />
      </div>

      {!introFinished && (
        <div
          role="dialog"
          aria-modal={!curtainOpening}
          aria-hidden={curtainOpening}
          aria-labelledby="invitation-curtain-title"
          aria-describedby="invitation-curtain-description"
          className={`fixed inset-0 z-[100] overflow-hidden transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${
            curtainOpening ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          <div
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 w-1/2 border-r border-[#D4AF65]/20 bg-gradient-to-br from-[#123D75] via-[#071B3A] to-[#06162F] shadow-[0_0_70px_rgba(212,175,101,0.08)] transition-transform duration-1000 ease-in-out motion-reduce:transition-none ${
              curtainOpening ? '-translate-x-full' : 'translate-x-0'
            }`}
          >
            <div className="absolute inset-y-0 left-4 w-px bg-gradient-to-b from-transparent via-[#D4AF65]/35 to-transparent sm:left-6" />
          </div>
          <div
            aria-hidden="true"
            className={`absolute inset-y-0 right-0 w-1/2 bg-gradient-to-bl from-[#123D75] via-[#071B3A] to-[#06162F] shadow-[0_0_70px_rgba(212,175,101,0.08)] transition-transform duration-1000 ease-in-out motion-reduce:transition-none ${
              curtainOpening ? 'translate-x-full' : 'translate-x-0'
            }`}
          >
            <div className="absolute inset-y-0 right-4 w-px bg-gradient-to-b from-transparent via-[#D4AF65]/35 to-transparent sm:right-6" />
          </div>

          <div
            className="absolute inset-0 z-10 flex items-center justify-center px-6 text-center"
          >
            <div
              className={`w-full max-w-xl rounded-[2rem] border border-[#D4AF65]/25 bg-[#071B3A]/85 px-6 py-9 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-lg transition-all duration-500 ease-out sm:px-12 sm:py-12 ${
                curtainOpening ? 'translate-y-2 scale-95 opacity-0' : 'opacity-100'
              }`}
            >
              <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-[#D4AF65]/60 bg-[#071B3A]/70 text-[#E8C984] shadow-[0_0_50px_rgba(212,175,101,0.14)]">
                <Music2 aria-hidden="true" className="h-8 w-8" strokeWidth={1.4} />
              </div>
              <p className="mb-3 text-xs font-medium uppercase tracking-[0.32em] text-[#E8C984] sm:text-sm">
                ॥ नमो बुद्धाय ॥
              </p>
              <h1
                id="invitation-curtain-title"
                className="font-serif text-4xl font-semibold tracking-wide text-[#FFF9ED] drop-shadow sm:text-6xl"
              >
                Tushar <span className="text-[#D4AF65]">&amp;</span> Sakshi
              </h1>
              <p
                id="invitation-curtain-description"
                className="mt-4 text-sm leading-7 text-[#FFF9ED]/75 sm:text-base"
              >
                A sacred celebration of love, blessings, and new beginnings.
              </p>
              <button
                type="button"
                onClick={handleOpenInvitation}
                className="group mt-8 inline-flex min-h-14 items-center justify-center gap-3 rounded-full border border-[#E8C984] bg-gradient-to-r from-[#E8C984] to-[#D4AF65] px-8 py-3 text-sm font-semibold tracking-wide text-[#071B3A] shadow-[0_10px_35px_rgba(212,175,101,0.22)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_42px_rgba(212,175,101,0.32)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFF9ED] sm:text-base"
              >
                Open the invitation
                <ArrowRight
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform group-hover:translate-x-1"
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {introFinished && musicPlaybackError && (
        <button
          type="button"
          onClick={() => startMusic(false)}
          aria-label="Music could not start. Tap to retry."
          className="fixed bottom-5 right-5 z-[110] inline-flex min-h-11 items-center gap-2 rounded-full border border-[#D4AF65]/50 bg-[#071B3A]/95 px-4 py-2 text-sm text-[#FFF9ED] shadow-lg backdrop-blur transition-colors hover:bg-[#123D75]"
        >
          <Music2 aria-hidden="true" className="h-4 w-4 text-[#E8C984]" />
          Tap to retry music
        </button>
      )}
    </div>
  );
}
