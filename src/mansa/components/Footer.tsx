import React from "react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AfhubLogo } from "./AfhubLogo";

interface FooterProps {
  onOpenStudio?: () => void;
  onOpenAiBuilder?: () => void;
  lang: "fr" | "en";
}

export const Footer: React.FC<FooterProps> = ({ onOpenStudio, onOpenAiBuilder }) => (
  <footer className="w-full border-t border-border bg-background pb-[calc(6rem_+_env(safe-area-inset-bottom,0px))] text-[#F5F7F8] sm:pb-0">
    <div className="mx-auto flex max-w-[1240px] flex-col items-start px-5 py-20 sm:px-10 sm:py-28">
      <p className="mb-5 text-xs font-semibold text-primary">Votre prochaine offre commence ici</p>
      <h2 className="afhub-display max-w-4xl text-5xl leading-[0.94] text-[#F5F7F8] sm:text-7xl md:text-8xl">
        Construisez une activité qui vous ressemble.
      </h2>
      <Button
        variant="default"
        size="lg"
        onClick={onOpenStudio || onOpenAiBuilder}
        className="mt-9 h-12 rounded-full px-7"
      >
        Créer ma boutique <ArrowUpRight className="size-4" />
      </Button>
    </div>
    <div className="border-t border-border">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-5 px-5 py-6 sm:px-10">
        <AfhubLogo size="sm" textColor="text-[#F5F7F8]" />
        <nav
          aria-label="Liens de pied de page"
          className="flex w-full flex-wrap gap-x-5 gap-y-2 text-xs text-[#B8C0C8] sm:w-auto"
        >
          <a href="#solutions" className="hover:text-[#F5F7F8]">Solutions</a>
          <a href="/mentions-legales" className="hover:text-[#F5F7F8]">Mentions légales</a>
          <a href="/privacy" className="hover:text-[#F5F7F8]">Confidentialité</a>
          <a href="/cgu" className="hover:text-[#F5F7F8]">CGU</a>
          <a href="/documentation" className="hover:text-[#F5F7F8]">Documentation</a>
          <a href="#faq" className="hover:text-[#F5F7F8]">FAQ</a>
        </nav>
        <span className="w-full text-xs text-[#B8C0C8] sm:w-auto">© 2026 afhub</span>
      </div>
    </div>
  </footer>
);
