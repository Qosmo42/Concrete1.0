import { ArrowUpRight, CreditCard, LockKeyhole, MessageCircle, Package } from "lucide-react";
import { Button } from "@/components/ui/button";

interface UiArcShowcaseProps {
  onOpenStudio: () => void;
}

const BENEFITS = [
  {
    icon: MessageCircle,
    title: "Canaux VIP",
    text: "Automatisez l’accès à vos communautés Telegram et Discord.",
  },
  {
    icon: CreditCard,
    title: "Mobile Money",
    text: "Encaissez avec les moyens de paiement utilisés par votre audience.",
  },
  {
    icon: Package,
    title: "Produits numériques",
    text: "Vendez formations, ebooks, templates et fichiers au même endroit.",
  },
  {
    icon: LockKeyhole,
    title: "Accès sécurisé",
    text: "Livrez le bon contenu après chaque achat, simplement.",
  },
];

export function UiArcShowcase({ onOpenStudio }: UiArcShowcaseProps) {
  return (
    <section id="impact" className="w-full border-t border-border bg-background px-5 py-20 pb-[calc(8rem_+_env(safe-area-inset-bottom,0px))] sm:px-10 sm:py-28 sm:pb-28">
      <div className="mx-auto grid max-w-[1240px] items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <div>
          <p className="mb-4 text-xs font-semibold text-primary">Un espace, plusieurs revenus</p>
          <h2 className="afhub-display max-w-xl text-5xl leading-[0.96] text-[#F5F7F8] sm:text-7xl">
            Tout ce qu’il faut pour vendre sans friction.
          </h2>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-[#D0D6DC]">
            Une expérience claire pour présenter vos offres, encaisser vos clients et gérer vos
            accès depuis un seul endroit.
          </p>
          <Button variant="default" onClick={onOpenStudio} className="mt-8 h-11 rounded-full px-6">
            Commencer maintenant <ArrowUpRight className="size-4" />
          </Button>
        </div>

        <div className="afhub-product-window overflow-hidden rounded-[24px] border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6">
            <span className="text-sm font-semibold text-[#B8C0C8]">Votre espace</span>
            <span className="flex items-center gap-2 text-xs text-[#B8C0C8]">
              <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
              Vue d’ensemble
            </span>
          </div>
          <div className="px-5 py-6 sm:px-6">
            <p className="text-xs text-[#B8C0C8]">Votre activité</p>
            <svg
              className="mt-5 h-24 w-full text-primary"
              viewBox="0 0 600 120"
              preserveAspectRatio="none"
              role="img"
              aria-label="Aperçu graphique de l’activité"
            >
              <path
                d="M0 96 C70 90 80 52 145 67 S235 101 300 58 S410 20 460 45 S535 40 600 12 L600 120 L0 120 Z"
                fill="currentColor"
                opacity="0.08"
              />
              <path
                d="M0 96 C70 90 80 52 145 67 S235 101 300 58 S410 20 460 45 S535 40 600 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="border-t border-border">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <article key={title} className="flex items-start gap-4 border-b border-border px-5 py-4 last:border-b-0 sm:px-6">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#E5E9EC]">{title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#D0D6DC]">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
