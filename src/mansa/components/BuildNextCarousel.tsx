// @ts-nocheck
import React from "react";
import { ArrowRight, Send, BookOpen, PackageCheck } from "lucide-react";
import { CategoryCardItem } from "../types";

interface BuildNextCarouselProps {
  onSelectCategory: (cat: CategoryCardItem) => void;
  onOpenStudio: (category?: string) => void;
  lang: "fr" | "en";
}

const CATEGORIES_DATA: CategoryCardItem[] = [
  {
    id: "community",
    categoryKey: "community",
    title: "Communauté payante",
    subtitle: "Vendez des abonnements et automatisez l’invitation de vos membres après paiement.",
    samplePrompt: "Canal Telegram privé avec invitation après paiement",
    icon: Send,
    colorGradient: "",
  },
  {
    id: "courses",
    categoryKey: "courses",
    title: "Formations & ebooks",
    subtitle: "Partagez vos connaissances avec des accès directs et sécurisés pour vos acheteurs.",
    samplePrompt: "Formation vidéo et masterclass privée",
    icon: BookOpen,
    colorGradient: "",
  },
  {
    id: "digital",
    categoryKey: "digital",
    title: "Templates & fichiers",
    subtitle: "Mettez vos ressources numériques en vente et livrez-les automatiquement.",
    samplePrompt: "Templates Notion & Design",
    icon: PackageCheck,
    colorGradient: "",
  },
];

export const BuildNextCarousel: React.FC<BuildNextCarouselProps> = ({
  onSelectCategory,
  onOpenStudio,
}) => (
  <section id="solutions" className="w-full border-t border-border bg-background px-5 py-20 sm:px-10 sm:py-28">
    <div className="mx-auto max-w-[1240px]">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-4 text-xs font-semibold text-primary">Nos solutions</p>
          <h2 className="afhub-display max-w-xl text-5xl leading-[0.96] text-[#F5F7F8] sm:text-7xl">
            Vendez ce que vous savez faire.
          </h2>
        </div>
        <button
          onClick={() => onOpenStudio()}
          className="inline-flex items-center gap-2 self-start text-sm font-semibold text-primary sm:self-auto"
        >
          Créer sur mesure <ArrowRight className="size-4" />
        </button>
      </div>
      <div className="mt-12 grid gap-px overflow-hidden rounded-[24px] border border-border bg-border lg:grid-cols-3">
        {CATEGORIES_DATA.map((cat, index) => {
          const Icon = cat.icon;
          return (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat)}
              className="group flex min-h-[300px] flex-col justify-between bg-card p-6 text-left transition-colors hover:bg-muted sm:p-8"
            >
              <span className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Icon className="size-5" />
                </span>
                <span className="font-mono text-xs text-[#B8C0C8]">0{index + 1}</span>
              </span>
              <span className="mt-10 block">
                <span className="block text-2xl font-semibold tracking-tight text-[#E5E9EC]">{cat.title}</span>
                <span className="mt-3 block text-sm leading-relaxed text-[#D0D6DC]">
                  {cat.subtitle}
                </span>
              </span>
              <span className="mt-8 flex items-center gap-2 text-sm font-semibold text-primary">
                Explorer <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  </section>
);
