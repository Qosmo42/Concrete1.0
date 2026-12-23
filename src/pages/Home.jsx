import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { Footer } from '../components/layout/Footer';
import { Navbar } from '../components/layout/Navbar';
import { ScrollToTop } from '../components/layout/ScrollToTop';
import { ThreeBackground } from '../components/common/ThreeBackground';
import { About } from '../components/sections/About/About';
import { Contact } from '../components/sections/Contact/Contact';
import { Events } from '../components/sections/Events/Events';
import { Gallery } from '../components/sections/Gallery/Gallery';
import { Hero } from '../components/sections/Hero/Hero';
import { Schedule } from '../components/sections/Schedule/Schedule';
import { Speakers } from '../components/sections/Speakers/Speakers';
import { Stats } from '../components/sections/Stats/Stats';
import { Testimonials } from '../components/sections/Testimonials/Testimonials';

gsap.registerPlugin(ScrollTrigger);

export function Home() {
  const mainRef = useRef(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    // Initialize Lenis smooth scroller synced with GSAP ScrollTrigger
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const updateLenis = (time) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(updateLenis);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      const panels = gsap.utils.toArray('.slide-panel');
      panels.forEach((panel) => {
        ScrollTrigger.create({
          trigger: panel,
          start: () => (panel.offsetHeight < window.innerHeight ? 'top top' : 'bottom bottom'),
          pin: true,
          pinSpacing: false,
          anticipatePin: 1,
        });
      });
    }, mainRef);

    return () => {
      ctx.revert();
      gsap.ticker.remove(updateLenis);
      lenis.destroy();
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-bg text-text">
      <ThreeBackground />
      <Navbar />
      <main ref={mainRef}>
        <div className="slide-panel relative z-[1] bg-bg">
          <Hero />
        </div>
        <div className="slide-panel relative z-[2] bg-bg">
          <About />
          <Stats />
        </div>
        <div className="slide-panel relative z-[3] bg-bg">
          <Events />
        </div>
        <div className="slide-panel relative z-[4] bg-bg">
          <Schedule />
        </div>
        <div className="slide-panel relative z-[5] bg-bg">
          <Speakers />
        </div>
        <div className="slide-panel relative z-[6] bg-bg">
          <Gallery />
        </div>
        <div className="slide-panel relative z-[7] bg-bg">
          <Testimonials />
        </div>
        <div className="relative z-[8] bg-bg">
          <Contact />
          <Footer />
        </div>
      </main>
      <ScrollToTop />
    </div>
  );
}
