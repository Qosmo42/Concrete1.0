import React from "react";
import { Button } from "@/components/ui/button";
import wallet from "@/assets/hero-wallet.webp";
import storefront from "@/assets/hero-storefront.webp";
import megaphone from "@/assets/hero-megaphone.webp";

interface HeroSectionProps {
  onOpenLogin: () => void;
  lang: "fr" | "en";
}

const slides = [
  { name: "Portefeuille", image: wallet },
  { name: "Boutique", image: storefront },
  { name: "Mégaphone", image: megaphone },
];

export const HeroSection: React.FC<HeroSectionProps> = ({ onOpenLogin }) => (
  <section className="afhub-home-hero relative flex min-h-[calc(100svh-108px)] flex-col items-center overflow-hidden bg-background px-5 pb-[calc(4rem_+_env(safe-area-inset-bottom,0px))] pt-16 text-center text-[#F5F7F8] sm:px-10 sm:pb-0 sm:pt-24">
    <div className="afhub-home-hero-content relative z-10 mx-auto flex w-full max-w-[980px] flex-col items-center">
      <h1 className="afhub-home-title afhub-display max-w-4xl text-[3.65rem] leading-[0.9] text-[#F5F7F8] sm:text-7xl md:text-[6.8rem]">
        Transformez votre audience en revenus récurrents.
      </h1>
      <p className="mt-6 max-w-[620px] text-base leading-relaxed text-[#D0D6DC] sm:text-lg">
        Cours, ebooks, communautés VIP Telegram et Discord, paiements Mobile Money.
      </p>
      <div className="afhub-home-actions mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="default"
          size="lg"
          onClick={onOpenLogin}
          className="afhub-home-cta h-12 rounded-full px-7 text-base"
        >
          Se connecter
        </Button>
      </div>
      <div
        className="afhub-home-carousel afhub-hero-carousel mt-10 aspect-[3/2] w-full max-w-[560px] sm:mt-12"
        role="region"
        aria-label="Les outils afhub"
        aria-roledescription="carrousel"
      >
        <div className="afhub-hero-carousel-track" aria-live="off">
          {[...slides, ...slides].map(({ name, image }, index) => (
            <div
              className="afhub-hero-carousel-slide"
              key={`${name}-${index}`}
              aria-hidden={index > 2}
              style={{ "--focus-delay": `${index * 6}s` } as React.CSSProperties}
            >
              <img
                src={image}
                alt={index < 3 ? name : ""}
                aria-hidden={index > 2}
                draggable={false}
                fetchPriority={index === 0 ? "high" : "auto"}
                className="afhub-hero-carousel-object"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  </section>
);
