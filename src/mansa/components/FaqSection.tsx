// @ts-nocheck
import React, { useState } from "react";
import { ChevronDown, ArrowRight } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

const FAQ_ITEMS = [
  {
    id: "faq-1",
    question: "Comment fonctionne l'automatisation Telegram et Discord ?",
    answer:
      "Dès qu'un client paie, votre système peut générer un lien d'invitation sécurisé ou lui attribuer automatiquement le rôle VIP. En cas d'annulation, l'accès peut être révoqué.",
  },
  {
    id: "faq-2",
    question: "Quels sont les moyens de paiement acceptés ?",
    answer:
      "Vos clients peuvent régler via Wave, Orange Money, MTN MoMo, Moov Money, Airtel Money ainsi que par carte bancaire selon votre configuration.",
  },
  {
    id: "faq-3",
    question: "Puis-je vendre des formations ou des fichiers ?",
    answer:
      "Oui. Vous pouvez proposer des vidéos de formation, ebooks PDF, modèles Notion ou autres ressources numériques avec une livraison sécurisée.",
  },
  {
    id: "faq-4",
    question: "Puis-je gérer plusieurs types d’offres ?",
    answer:
      "Oui. Votre boutique peut réunir des abonnements communautaires et des produits numériques dans une même expérience.",
  },
];

export const FaqSection: React.FC<{ lang?: "fr" | "en"; onOpenStudio?: () => void }> = ({
  onOpenStudio,
}) => {
  const [openIds, setOpenIds] = useState<string[]>(["faq-1"]);
  return (
    <section id="faq" className="w-full border-t border-border bg-background px-5 py-20 sm:px-10 sm:py-28">
      <div className="mx-auto grid max-w-[1120px] gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
        <div>
          <p className="mb-4 text-xs font-semibold text-primary">Questions fréquentes</p>
          <h2 className="afhub-display text-5xl leading-[0.96] text-[#F5F7F8] sm:text-6xl">
            Vos questions, nos réponses.
          </h2>
          <button
            onClick={() => onOpenStudio?.()}
            className="mt-8 flex items-center gap-2 text-sm font-semibold text-primary"
          >
            Créer votre première boutique <ArrowRight className="size-4" />
          </button>
        </div>
        <div className="border-t border-border">
          {FAQ_ITEMS.map((faq) => {
            const isOpen = openIds.includes(faq.id);
            return (
              <div key={faq.id} className="border-b border-border">
                <button
                  onClick={() =>
                    setOpenIds((prev) =>
                      isOpen ? prev.filter((id) => id !== faq.id) : [...prev, faq.id],
                    )
                  }
                  className="flex w-full items-center justify-between gap-4 py-5 text-left"
                  aria-expanded={isOpen}
                >
                  <span className="text-sm font-semibold text-[#E5E9EC] sm:text-base">{faq.question}</span>
                  <ChevronDown
                    className={`size-4 shrink-0 text-primary transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <p className="pb-5 pr-8 text-sm leading-relaxed text-[#D0D6DC]">
                        {faq.answer}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
