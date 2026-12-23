// @ts-nocheck
import React, { useEffect, useState } from "react";
import {
  X,
  ShieldCheck,
  AlertCircle,
  Calendar,
  CreditCard,
  LogOut,
  CheckCircle2,
  Lock,
  ChevronRight,
  Info,
} from "lucide-react";
import { EnterpriseSubscription } from "../../types";
import { useModalDismiss } from "../../hooks/useModalDismiss";
import {
  fetchSubscriptionPaymentHistory,
  type SubscriptionPaymentHistoryItem,
} from "../../services/supabaseSubscriptionBillingService";

interface ManageMembershipModalProps {
  isOpen: boolean;
  onClose: () => void;
  subscription: EnterpriseSubscription;
  isCompanyOwner?: boolean;
  onCancelSubscription: () => void;
  onLeaveCompany: () => void;
  onViewOffers?: () => void;
  onRenew?: () => void;
  userId?: string;
  lang?: "fr" | "en";
}

export const ManageMembershipModal: React.FC<ManageMembershipModalProps> = ({
  isOpen,
  onClose,
  subscription,
  isCompanyOwner = false,
  onCancelSubscription,
  onLeaveCompany,
  onViewOffers,
  onRenew,
  userId,
  lang = "fr",
}) => {
  const { overlayProps, contentProps } = useModalDismiss({ isOpen, onClose });

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<SubscriptionPaymentHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isOpen || !userId || !subscription.productId) {
      setPaymentHistory([]);
      return () => { active = false; };
    }
    void fetchSubscriptionPaymentHistory(userId, subscription.productId)
      .then((rows) => {
        if (active) {
          setPaymentHistory(rows);
          setHistoryError(null);
        }
      })
      .catch(() => {
        if (active) setHistoryError("L’historique des paiements est momentanément indisponible.");
      });
    return () => { active = false; };
  }, [isOpen, userId, subscription.productId]);

  if (!isOpen) return null;

  const hasActivePaidSub = Boolean(subscription.hasPaidOffer) && subscription.status !== "canceled";

  const handleConfirmCancel = () => {
    setIsProcessing(true);
    setTimeout(() => {
      onCancelSubscription();
      setIsProcessing(false);
      setConfirmCancelOpen(false);
      setFeedbackNotice("Votre abonnement a été résilié avec succès. Vous restez membre de l'entreprise.");
      setTimeout(() => setFeedbackNotice(null), 4000);
    }, 500);
  };

  const handleConfirmLeave = () => {
    if (isCompanyOwner) return;

    setIsProcessing(true);
    setTimeout(() => {
      onLeaveCompany();
      setIsProcessing(false);
      setConfirmLeaveOpen(false);
      onClose();
    }, 400);
  };

  return (
    <div
      {...overlayProps}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        {...contentProps}
        className="relative w-full max-w-lg rounded-2xl bg-[#111319] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#151822]">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-white/10 flex items-center justify-center text-indigo-400">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Gérer l’adhésion</h2>
              <p className="text-xs text-zinc-400">{subscription.companyName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Fermer"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Feedback message banner */}
        {feedbackNotice && (
          <div className="px-6 py-3 bg-[#00C805]/10 border-b border-[#00C805]/20 text-[#00C805] text-xs flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{feedbackNotice}</span>
          </div>
        )}

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm text-zinc-300">
          {/* Section: Abonnements Actifs auprès de cette entreprise */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Abonnements actifs auprès de l'entreprise
              </h3>
            </div>

            {hasActivePaidSub ? (
              /* Fiche d'abonnement actif détaillée */
              <div className="p-4 rounded-xl bg-[#161822] border border-white/10 space-y-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono text-indigo-400 uppercase tracking-wider">
                      Offre en cours
                    </span>
                    <h4 className="text-base font-bold text-white mt-0.5">
                      {subscription.productName || "Abonnement VIP"}
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {subscription.priceDisplay || "Tarif mensuel"}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-[#00C805]/10 text-[#00C805] text-[11px] font-bold font-mono">
                    Statut : Actif
                  </span>
                </div>

                {/* Métadonnées précises */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/5 text-xs">
                  <div className="flex items-center gap-2 text-zinc-300">
                    <Calendar className="size-3.5 text-zinc-400 shrink-0" />
                    <span>
                      Début : <strong className="text-white font-medium">{subscription.subscribedAt ? new Date(subscription.subscribedAt).toLocaleDateString("fr-FR") : "—"}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-300">
                    <CreditCard className="size-3.5 text-zinc-400 shrink-0" />
                    <span>
                      Formule : <strong className="text-white font-medium">{subscription.billingCycle === "yearly" ? "Annuelle" : subscription.billingCycle === "one_time" ? "Paiement unique" : "Mensuelle"}</strong>
                    </span>
                  </div>
                  <div className="sm:col-span-2 flex items-center gap-2 text-zinc-400 text-[11px]">
                    <Info className="size-3.5 text-indigo-400 shrink-0" />
                    <span>
                      {subscription.currentPeriodEnd
                        ? <>Date de fin : <span className="text-zinc-200 font-medium">{new Date(subscription.currentPeriodEnd).toLocaleDateString("fr-FR")}</span></>
                        : subscription.billingCycle === "one_time"
                          ? <span className="text-zinc-200 font-medium">Accès permanent — achat unique</span>
                          : "Date de fin indisponible"}
                    </span>
                  </div>
                </div>

                {/* Informations importantes liées à l'abonnement */}
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/5 text-xs text-zinc-400 space-y-1.5">
                  <div className="font-semibold text-zinc-300">Informations importantes :</div>
                  <p className="text-[11px] leading-relaxed">Paiement manuel, renouvelle avant la date de fin.</p>
                </div>

                {subscription.billingCycle !== "one_time" && onRenew && (
                  <button
                    type="button"
                    onClick={() => { onClose(); onRenew(); }}
                    className="w-full rounded-xl bg-[#00C805] px-4 py-2.5 text-xs font-bold text-black transition-colors hover:bg-[#00C805]"
                  >
                    Renouveler
                  </button>
                )}
              </div>
            ) : (
              /* Aucun abonnement actif */
              <div className="p-5 rounded-xl bg-[#161822] border border-white/5 space-y-3 text-center">
                <div className="size-10 rounded-full bg-white/5 mx-auto flex items-center justify-center text-zinc-400">
                  <Info className="size-5 text-indigo-400" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">
                    Vous n’avez aucun abonnement actif auprès de cette entreprise.
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed max-w-sm mx-auto">
                    Le membre peut néanmoins continuer à accéder à son espace membre et aux fonctionnalités gratuites auxquelles il a droit.
                  </p>
                </div>

                {onViewOffers && (
                  <button
                    onClick={() => {
                      onClose();
                      onViewOffers();
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer shadow-sm"
                  >
                    <span>Découvrir les offres disponibles</span>
                    <ChevronRight className="size-3.5" />
                  </button>
                )}
              </div>
            )}

            <section className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Historique des paiements</h3>
              {historyError && <p className="text-xs text-amber-300">{historyError}</p>}
              {!historyError && paymentHistory.length === 0 && (
                <p className="text-xs text-zinc-500">Aucun paiement enregistré pour cette offre.</p>
              )}
              {paymentHistory.map((payment) => (
                <div key={payment.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-3 py-2 text-xs">
                  <span className="text-zinc-300">{new Date(payment.createdAt).toLocaleDateString("fr-FR")}</span>
                  <span className="font-medium text-white">{payment.amount.toLocaleString("fr-FR")} {payment.currency}</span>
                  <span className={payment.status === "success" ? "text-[#00C805]" : payment.status === "failed" ? "text-rose-300" : "text-amber-300"}>
                    {payment.status === "success" ? "Confirmé" : payment.status === "failed" ? "Échoué" : "En attente"}
                  </span>
                </div>
              ))}
            </section>
          </div>

          {!isCompanyOwner && (
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="space-y-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400/80">
                  Quitter l’entreprise
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Résilier un abonnement et quitter l’entreprise sont deux actions distinctes. Un membre peut résilier un abonnement tout en restant membre, ou quitter l’entreprise même sans abonnement actif.
                </p>
              </div>

              <button
                onClick={() => setConfirmLeaveOpen(true)}
                className="w-full py-2.5 px-4 rounded-xl border border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/15 text-rose-300 hover:text-rose-200 text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <LogOut className="size-4" />
                <span>Quitter l’entreprise</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-[#151822] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>

      {/* Confirmation Résiliation d'abonnement */}
      {confirmCancelOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#141620] border border-white/15 p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertCircle className="size-5" />
              <h4 className="text-sm font-bold text-white">Résilier l'abonnement ?</h4>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Êtes-vous sûr de vouloir résilier votre abonnement à{" "}
              <strong className="text-white">{subscription.productName}</strong> ? Vous conserverez vos accès jusqu’à la fin de la période en cours et resterez membre de l'entreprise.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmCancelOpen(false)}
                disabled={isProcessing}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmCancel}
                disabled={isProcessing}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? "Résiliation..." : "Confirmer la résiliation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Quitter l'entreprise */}
      {confirmLeaveOpen && !isCompanyOwner && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#141620] border border-rose-500/30 p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 text-rose-400">
              <LogOut className="size-5 text-rose-400" />
              <h4 className="text-sm font-bold text-white">Quitter cette entreprise ?</h4>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Vous n’aurez plus accès à votre espace membre auprès de cette entreprise. Vos abonnements actifs éventuels doivent être traités selon leurs propres conditions.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmLeaveOpen(false)}
                disabled={isProcessing}
                className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmLeave}
                disabled={isProcessing}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? "Sortie en cours..." : "Quitter l’entreprise"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
