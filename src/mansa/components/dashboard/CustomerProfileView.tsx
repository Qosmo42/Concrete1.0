// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MoreVertical,
  Pencil,
  Plus,
  UserRound,
} from "lucide-react";
import { ModalOverlay } from "../common/ModalOverlay";
import { MansaBackButton } from "../common/MansaBackButton";

export interface CustomerProfileData {
  id: string;
  memberId?: string;
  communityId?: string;
  name: string;
  email: string;
  avatar: string;
  discordUsername?: string;
  productTitle: string;
  plan: string;
  totalSpent: number;
  totalSpentFormatted?: string;
  countryFlag: string;
  countryName: string;
  joinedDate: string;
  status: "active" | "trial" | "cancelled" | "past_due";
  location?: string;
  discordId?: string;
}

interface CustomerProfileViewProps {
  customer: CustomerProfileData;
  companyName?: string;
  onBack: () => void;
}

type ProfileTab = "details" | "joined";

type Metadata = {
  country: string;
  status: string;
  joinedDate: string;
  product: string;
  plan: string;
};

const surface = "rounded-2xl border border-[#222429] bg-[#111214]";
const button =
  "rounded-2xl border border-[#222429] px-3 py-2 text-xs font-semibold transition-colors hover:border-[#00C805]/60 hover:text-white";

export const CustomerProfileView: React.FC<CustomerProfileViewProps> = ({
  customer,
  companyName,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>("details");
  const [contextView, setContextView] = useState("Vue générale");
  const [isJourneyOpen, setIsJourneyOpen] = useState(true);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [copiedField, setCopiedField] = useState("");
  const [isMetadataOpen, setIsMetadataOpen] = useState(false);
  const [metadata, setMetadata] = useState<Metadata>({
    country: customer.countryName || "Non renseigné",
    status: customer.status === "active" ? "Actif" : customer.status,
    joinedDate: customer.joinedDate || "Non renseigné",
    product: customer.productTitle || "Non renseigné",
    plan: customer.plan || "Non renseigné",
  });
  const [metadataDraft, setMetadataDraft] = useState(metadata);

  const handleCopy = async (value: string, field: string) => {
    if (!value || value === "Non renseigné") return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(""), 1600);
    } catch {
      setCopiedField("");
    }
  };

  const openMetadata = () => {
    setMetadataDraft(metadata);
    setIsMetadataOpen(true);
    setIsActionsOpen(false);
  };

  const saveMetadata = (event: React.FormEvent) => {
    event.preventDefault();
    setMetadata(metadataDraft);
    setIsMetadataOpen(false);
  };

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsActionsOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  const identityHandle = customer.discordUsername || customer.email.split("@")[0] || "membre";
  const userId = customer.memberId || customer.id;
  const telegram = customer.discordUsername || "Non renseigné";
  const initials = customer.avatar || customer.name.slice(0, 2).toUpperCase();

  const journey = useMemo(
    () => [
      { label: "Accès rejoint", value: metadata.joinedDate },
      { label: "Offre associée", value: metadata.product },
      { label: "Statut actuel", value: metadata.status },
    ],
    [metadata],
  );

  return (
    <div className="min-h-full bg-[#050505] text-white">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#222429] bg-[#050505] px-3 sm:px-6">
        <MansaBackButton onBack={onBack} ariaLabel="Retour à la liste clients" />
        <h1 className="min-w-0 truncate px-3 text-center text-sm font-bold sm:text-base">
          {customer.name}
        </h1>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsActionsOpen((open) => !open)}
            className="flex size-9 items-center justify-center rounded-2xl text-zinc-300 transition-colors hover:bg-[#111214] hover:text-white"
            aria-label="Actions secondaires"
            aria-expanded={isActionsOpen}
          >
            <MoreVertical className="size-5" />
          </button>
          {isActionsOpen && (
            <div className="absolute right-0 top-11 z-30 w-52 rounded-2xl border border-[#222429] bg-[#111214] p-1 shadow-2xl">
              <button type="button" onClick={openMetadata} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs text-zinc-200 hover:bg-[#050505]">
                <Pencil className="size-3.5 text-[#00C805]" /> Modifier les métadonnées
              </button>
              <button type="button" onClick={() => void handleCopy(userId, "user-id")} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs text-zinc-200 hover:bg-[#050505]">
                <Copy className="size-3.5 text-[#00C805]" /> Copier l’identifiant
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="w-full space-y-4 bg-[#050505] pb-10 sm:space-y-5">
        <section className="rounded-2xl border border-[#222429] bg-[#050505]">
          <div className="relative h-20 rounded-t-2xl bg-[#111214] sm:h-28">
            <button type="button" className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full border border-[#222429] bg-[#050505] text-zinc-300" aria-label="Actions du profil">
              <MoreVertical className="size-4" />
            </button>
            <div className="absolute -bottom-7 left-4 flex size-16 items-center justify-center rounded-full border-4 border-[#050505] bg-[#111214] text-lg font-bold text-white sm:left-6 sm:size-20">
              {initials}
              <span className="absolute bottom-0 right-0 size-3.5 rounded-full border-2 border-[#050505] bg-[#00C805]" />
            </div>
          </div>
          <div className="p-4 pt-10 sm:p-6 sm:pt-12">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-xl font-bold text-white sm:text-2xl">{customer.name}</h2>
                <p className="truncate text-sm text-zinc-400">@{identityHandle}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-xs text-zinc-400">
              <span>◉ {metadata.country}</span>
              <span>•</span>
              <span>Inscrit le {metadata.joinedDate}</span>
            </div>
            <div className="mt-3 flex gap-4 text-sm text-zinc-400">
              <span><strong className="text-white">4</strong> Abonnés</span>
              <span><strong className="text-white">0</strong> Abonnements</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsFollowing((following) => !following)}
                className={`rounded-2xl px-4 py-3 text-sm font-bold transition-colors ${isFollowing ? "bg-[#00C805] text-[#050505]" : "bg-[#00C805] text-[#050505] hover:bg-[#00C805]/85"}`}
              >
                {isFollowing ? "Suivi" : "Suivre"}
              </button>
              <button type="button" className="rounded-2xl border border-[#222429] bg-[#111214] px-4 py-3 text-sm font-bold text-white hover:border-[#00C805]">
                Message
              </button>
            </div>
          </div>
        </section>

        <nav className="grid grid-cols-2 rounded-2xl border border-[#222429] bg-[#111214] p-1" aria-label="Sections du profil">
          {([
            ["details", "Détails"],
            ["joined", "Rejoints"],
          ] as const).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              aria-pressed={activeTab === tab}
              className={`rounded-2xl px-3 py-2.5 text-xs font-bold transition-colors ${activeTab === tab ? "bg-[#00C805] text-[#050505]" : "text-zinc-400 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {activeTab === "details" ? (
          <div className="space-y-4">
            <section className={`${surface} p-4`}>
              <label htmlFor="customer-context-view" className="mb-2 block text-xs font-semibold text-zinc-300">
                Sélecteur de vue
              </label>
              <select
                id="customer-context-view"
                value={contextView}
                onChange={(event) => setContextView(event.target.value)}
                className="w-full rounded-2xl border border-[#222429] bg-[#050505] px-3 py-2.5 text-sm text-white outline-none focus:border-[#00C805]"
              >
                <option>Vue générale</option>
                <option>Accès actifs</option>
                <option>Activité récente</option>
              </select>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Paiements</h2>
              <div className={`${surface} flex items-center gap-3 p-4`}>
                <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#050505] text-sm font-bold text-white">H</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{metadata.product || "Accès membre"}</p>
                  <p className="mt-1 text-xs text-zinc-500">{metadata.joinedDate}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-white">{customer.totalSpentFormatted || "0,00 $US"}</p>
                  <p className="mt-1 text-xs text-[#00C805]">Validé</p>
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">Adhésions</h2>
              <div className={`${surface} flex items-center gap-3 p-4`}>
                <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#050505] text-xs font-bold text-white">HF</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{companyName || metadata.product || "Accès membre"}</p>
                  <p className="mt-1 inline-flex rounded-xl border border-[#222429] px-2 py-1 text-[11px] text-zinc-400">Adhésion gratuite · Terminée</p>
                </div>
                <span className="text-sm font-bold text-zinc-300">Free</span>
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-3">
              {[
                ["E-mail", customer.email, "email"],
                ["ID utilisateur", userId, "user-id"],
                ["Telegram", telegram, "telegram"],
              ].map(([label, value, field]) => (
                <div key={field} className={`${surface} min-w-0 p-4`}>
                  <div className="mb-2 text-xs text-zinc-400">{label}</div>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 max-w-full flex-1 break-all text-sm leading-5 text-white [overflow-wrap:anywhere]">{value}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(value, field)}
                      className="flex size-8 shrink-0 items-center justify-center rounded-2xl text-zinc-400 hover:bg-[#050505] hover:text-[#00C805]"
                      aria-label={`Copier ${label}`}
                    >
                      {copiedField === field ? <Check className="size-4 text-[#00C805]" /> : <Copy className="size-4" />}
                    </button>
                  </div>
                  {copiedField === field && <p className="mt-2 text-[11px] text-[#00C805]">Copié</p>}
                </div>
              ))}
            </section>

            <section className={`${surface} overflow-hidden`}>
              <button type="button" onClick={() => setIsJourneyOpen((open) => !open)} className="flex w-full items-center justify-between p-4 text-left">
                <span className="text-sm font-bold">Parcours client</span>
                {isJourneyOpen ? <ChevronUp className="size-4 text-zinc-400" /> : <ChevronDown className="size-4 text-zinc-400" />}
              </button>
              {isJourneyOpen && (
                <div className="space-y-3 border-t border-[#222429] p-4">
                  {journey.map((step, index) => (
                    <div key={step.label} className="flex gap-3">
                      <div className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#00C805] text-[10px] font-black text-[#050505]">{index + 1}</div>
                      <div>
                        <p className="text-xs text-zinc-400">{step.label}</p>
                        <p className="mt-0.5 text-sm text-white">{step.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={`${surface} p-4`}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold">Métadonnées</h2>
                <button type="button" onClick={openMetadata} className={`${button} inline-flex items-center gap-1.5 text-[#00C805]`}>
                  <Pencil className="size-3.5" /> Modifier
                </button>
              </div>
              <dl className="divide-y divide-[#222429]">
                {Object.entries(metadata).map(([key, value]) => (
                  <div key={key} className="flex items-start justify-between gap-4 py-3 text-sm">
                    <dt className="text-zinc-400">{key === "joinedDate" ? "Date d’arrivée" : key === "product" ? "Offre" : key === "plan" ? "Formule" : key === "country" ? "Pays" : "Statut"}</dt>
                    <dd className="max-w-[60%] text-right text-white">{value || "Non renseigné"}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        ) : (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold">Éléments rejoints</h2>
              <span className="text-xs text-zinc-500">{companyName || "Espace client"}</span>
            </div>
            <div className={`${surface} p-4`}>
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-2xl bg-[#050505] text-[#00C805]"><UserRound className="size-4" /></div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{customer.productTitle || "Accès membre"}</p>
                  <p className="mt-1 text-xs text-zinc-400">{customer.plan || "Accès actif"} · rejoint le {metadata.joinedDate}</p>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <ModalOverlay isOpen={isMetadataOpen} onClose={() => setIsMetadataOpen(false)} contentClassName="mx-auto max-w-lg">
        <form onSubmit={saveMetadata} className="rounded-2xl border border-[#222429] bg-[#111214] p-5 shadow-2xl">
          <h2 className="text-lg font-bold text-white">Métadonnées</h2>
          <p className="mt-1 text-xs text-zinc-400">Modifiez les informations affichées sur la fiche.</p>
          <div className="mt-4 space-y-3">
            {Object.entries(metadataDraft).map(([key, value]) => (
              <label key={key} className="block text-xs font-semibold text-zinc-300">
                {key === "joinedDate" ? "Date d’arrivée" : key === "product" ? "Offre" : key === "plan" ? "Formule" : key === "country" ? "Pays" : "Statut"}
                <input
                  value={value}
                  onChange={(event) => setMetadataDraft((current) => ({ ...current, [key]: event.target.value }))}
                  className="mt-1.5 w-full rounded-2xl border border-[#222429] bg-[#050505] px-3 py-2.5 text-sm font-normal text-white outline-none focus:border-[#00C805]"
                />
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setIsMetadataOpen(false)} className={button}>Annuler</button>
            <button type="submit" className="inline-flex items-center gap-2 rounded-2xl bg-[#00C805] px-4 py-2 text-sm font-bold text-[#050505]">
              <Check className="size-4" /> Enregistrer
            </button>
          </div>
        </form>
      </ModalOverlay>
    </div>
  );
};
