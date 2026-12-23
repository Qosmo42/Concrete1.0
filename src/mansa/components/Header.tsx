import React from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AfhubLogo } from "./AfhubLogo";

interface HeaderProps {
  onOpenMarketplace: () => void;
  onOpenDocs: () => void;
  onOpenLogin: () => void;
  onOpenSignup: () => void;
  minimal?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMarketplace,
  onOpenDocs,
  onOpenLogin,
  onOpenSignup,
  minimal = false,
}) => (
  <>
    <header className="afhub-site-header sticky top-0 z-40 w-full border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-8">
        <a href="#home" aria-label="afhub Accueil" className="shrink-0 rounded-full">
          <AfhubLogo size="md" textColor="text-[#F5F7F8]" />
        </a>

        <nav aria-label="Navigation principale" className="hidden items-center gap-1 md:flex">
          {!minimal && (
            <Button variant="ghost" onClick={onOpenMarketplace} className="px-4 text-sm">
              Solutions
            </Button>
          )}
          {!minimal && (
            <Button
              variant="ghost"
              onClick={() => document.getElementById("avis")?.scrollIntoView({ behavior: "smooth" })}
              className="px-4 text-sm"
            >
              Avis
            </Button>
          )}
          {!minimal && (
            <Button variant="ghost" onClick={onOpenDocs} className="px-4 text-sm">
              Documentation
            </Button>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={onOpenLogin}
            className="h-10 rounded-full border-primary px-3 text-xs text-primary hover:bg-primary/10 sm:px-5 sm:text-sm"
          >
            Se connecter
          </Button>
          <Button
            variant="default"
            onClick={onOpenSignup}
            className="h-10 gap-1.5 rounded-full px-3 text-xs sm:px-5 sm:text-sm"
          >
            <span className="sm:hidden">S’inscrire</span>
            <span className="hidden sm:inline">Créer un compte</span>
            <ArrowRight className="hidden size-3.5 sm:block" />
          </Button>
        </div>
      </div>
    </header>
  </>
);
