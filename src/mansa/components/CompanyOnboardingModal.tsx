// @ts-nocheck
import React, { useState } from "react";
import { Building2, X, ArrowRight } from "lucide-react";
import { Company } from "../types";
import { useModalDismiss } from "../hooks/useModalDismiss";

interface CompanyOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompanyCreated: (company: Omit<Company, "id" | "createdAt">) => void | Promise<void>;
  lang?: "fr" | "en";
}

const ALL_PAYMENT_IDS = [
  "wave",
  "orange_money",
  "mtn_momo",
  "moov_money",
  "card_visa_mastercard",
  "bank_transfer",
  "crypto_usdt",
];

export const CompanyOnboardingModal: React.FC<CompanyOnboardingModalProps> = ({
  isOpen,
  onClose,
  onCompanyCreated,
  lang = "fr",
}) => {
  // Form State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const acceptedPayments = ALL_PAYMENT_IDS;
  const primaryCurrency = "XOF";
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const getInitials = (str: string) => {
    if (!str.trim()) return "";
    return str
      .trim()
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() || "")
      .slice(0, 2)
      .join("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Veuillez saisir le nom de votre entreprise.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    setTimeout(async () => {
      try {
        await onCompanyCreated({
          name: name.trim(),
          description: description.trim() || "Vitrine officielle et services digitaux",
          acceptedPayments,
          primaryCurrency,
          logoInitials: getInitials(name),
        });
        setIsSubmitting(false);
        onClose();
      } catch (creationError) {
        console.error("Company creation failed:", creationError);
        setError("L’entreprise n’a pas pu être enregistrée. Vérifiez votre connexion puis réessayez.");
        setIsSubmitting(false);
      }
    }, 250);
  };

  const { overlayProps, contentProps } = useModalDismiss({
    isOpen,
    onClose,
    closeOnEscape: true,
  });

  if (!isOpen) return null;

  return (
    <div
      {...overlayProps}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 overflow-y-auto bg-black/85 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
    >
      <div
        {...contentProps}
        className="relative w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0e1014] text-white shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col cursor-default"
      >
        {/* Modal Top Header Banner */}
        <div className="relative px-6 py-5 border-b border-white/10 bg-gradient-to-r from-[#14171f] via-[#101217] to-[#0e1014] flex items-center justify-between shrink-0">
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Fermer"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Form Body with Scroll */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <span className="size-2 rounded-full bg-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4 rounded-xl border border-white/10 bg-[#14161d] p-4.5">
            <div className="space-y-3.5">
              <div>
                <label className="block text-zinc-200 font-semibold mb-1.5">
                  {lang === "fr" ? "Nom de l'entreprise *" : "Enterprise Name *"}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-white placeholder-zinc-500 text-xs outline-none focus:border-[#00C805] transition-all font-medium"
                  required
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-zinc-200 font-semibold mb-1.5">
                  {lang === "fr" ? "Description de la vitrine" : "Showcase Description"}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0c0d10] px-3.5 py-2.5 text-white placeholder-zinc-500 text-xs outline-none focus:border-[#00C805] transition-all resize-none leading-relaxed"
                />
              </div>

            </div>
          </div>

          {/* Bottom Action Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-white/10 bg-transparent text-zinc-400 hover:text-white hover:bg-white/5 text-xs font-semibold cursor-pointer transition-colors"
            >
              {lang === "fr" ? "Annuler" : "Cancel"}
            </button>

            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className={`ui-btn-primary px-6 py-2.5 text-xs font-bold transition-all shadow-lg flex items-center gap-2 cursor-pointer ${
                !name.trim() ? "opacity-50 cursor-not-allowed" : ""
              }`}
            >
              <Building2 className="size-4" />
              <span>{isSubmitting ? "Création en cours..." : lang === "fr" ? "Créer l'entreprise" : "Create Enterprise"}</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
