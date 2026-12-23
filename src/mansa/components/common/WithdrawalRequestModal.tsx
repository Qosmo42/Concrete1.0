import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import {
  createWithdrawalRequest,
  MIN_WITHDRAWAL_AMOUNT_EUR,
  MIN_WITHDRAWAL_AMOUNT_XOF,
} from "../../utils/creatorFinancialEngine";
import { CurrencyCode, formatCurrency } from "../../utils/currency";
import {
  CreatorFinancialBalance,
  PayoutMethodConfig,
  PayoutMethodType,
  WithdrawalRequest,
} from "../../types";
import { ModalOverlay } from "./ModalOverlay";
import { MansaBackButton } from "./MansaBackButton";

interface WithdrawalRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorId: string;
  accountHolder: string;
  currency: CurrencyCode;
  balance: CreatorFinancialBalance;
  payoutMethods: PayoutMethodConfig[];
  preferredPayoutMethodId?: string;
  onPayoutMethodsChange: (methods: PayoutMethodConfig[]) => void;
  onConfigureMethod?: (method: { type: PayoutMethodType; label: string; country: string }) => void;
  onRequestCreated: (request: WithdrawalRequest) => void;
  onSuccessContinue?: () => void;
  successActionLabel?: string;
}

const MOBILE_MONEY_OPERATORS = [
  { id: "wave", label: "Wave", color: "#1DC3FD" },
  { id: "orange_money", label: "Orange Money", color: "#FF7900" },
  { id: "mtn_momo", label: "MTN Mobile Money", color: "#FFCC00" },
  { id: "moov_money", label: "Moov Money", color: "#005BAA" },
] as const;

type MobileMoneyOperator = (typeof MOBILE_MONEY_OPERATORS)[number]["id"];

const MOBILE_MONEY_LABELS: Record<MobileMoneyOperator, string> = {
  wave: "Wave",
  orange_money: "Orange Money",
  mtn_momo: "MTN Mobile Money",
  moov_money: "Moov Money",
};

const getDefaultOperator = (
  payoutMethods: PayoutMethodConfig[],
  preferredPayoutMethodId?: string,
): MobileMoneyOperator => {
  const preferred = payoutMethods.find((method) => method.id === preferredPayoutMethodId);
  const saved = preferred ?? payoutMethods.find((method) =>
    MOBILE_MONEY_OPERATORS.some((operator) => operator.id === method.type),
  );
  return MOBILE_MONEY_OPERATORS.some((operator) => operator.id === saved?.type)
    ? (saved?.type as MobileMoneyOperator)
    : "wave";
};

const normalizePhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("225") && digits.length > 10) return `+${digits}`;
  return `+225 ${digits}`;
};

export const WithdrawalRequestModal: React.FC<WithdrawalRequestModalProps> = ({
  isOpen,
  onClose,
  creatorId,
  currency,
  balance,
  payoutMethods,
  preferredPayoutMethodId,
  onRequestCreated,
  onSuccessContinue,
  successActionLabel = "Consulter mes virements",
}) => {
  const activeCurrency = currency || "XOF";
  const defaultOperator = useMemo(
    () => getDefaultOperator(payoutMethods, preferredPayoutMethodId),
    [payoutMethods, preferredPayoutMethodId],
  );
  const minAmount =
    activeCurrency === "EUR" ? MIN_WITHDRAWAL_AMOUNT_EUR : MIN_WITHDRAWAL_AMOUNT_XOF;
  const [operator, setOperator] = useState<MobileMoneyOperator>(defaultOperator);
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<WithdrawalRequest | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOperator(defaultOperator);
    setAmount("");
    setPhoneNumber("");
    setError(
      balance.availableBalance < minAmount
        ? `Votre solde disponible est insuffisant pour effectuer un retrait. Minimum requis : ${formatCurrency(minAmount, activeCurrency)}.`
        : null,
    );
    setSuccess(null);
  }, [activeCurrency, balance.availableBalance, defaultOperator, isOpen, minAmount]);

  const resetForm = () => {
    setOperator(defaultOperator);
    setAmount("");
    setPhoneNumber("");
    setError(null);
    setSuccess(null);
  };

  const closeDialog = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const numericAmount = Number.parseFloat(amount);
    const normalizedPhone = normalizePhoneNumber(phoneNumber);
    const phoneDigits = phoneNumber.replace(/\D/g, "");

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Veuillez saisir un montant valide.");
      return;
    }
    if (numericAmount < minAmount) {
      setError(`Le montant minimum de retrait est de ${formatCurrency(minAmount, activeCurrency)}.`);
      return;
    }
    if (numericAmount > balance.availableBalance) {
      setError("Le montant demandé dépasse votre solde disponible.");
      return;
    }
    if (phoneDigits.length < 8) {
      setError("Veuillez saisir un numéro Mobile Money valide.");
      return;
    }

    const selectedOperator = MOBILE_MONEY_OPERATORS.find((item) => item.id === operator)!;
    const payoutMethod: PayoutMethodConfig = {
      id: `mobile-money-${Date.now()}`,
      type: operator,
      label: selectedOperator.label,
      accountHolder: "Compte Mobile Money",
      accountIdentifier: normalizedPhone,
      country: "Côte d'Ivoire",
      isVerified: false,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };

    const result = createWithdrawalRequest({
      creatorId,
      amount: numericAmount,
      currency: activeCurrency,
      payoutMethodId: payoutMethod.id,
      payoutMethod,
    });

    if (result.success && result.request) {
      setSuccess(result.request);
      onRequestCreated(result.request);
    } else {
      setError(result.error || "Impossible d'enregistrer la demande de retrait.");
    }
  };

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={closeDialog}
      contentClassName="mx-auto w-full max-w-md"
      zIndex="z-[90]"
    >
      <div className="w-full rounded-2xl border border-[#222429] bg-[#111214] p-5 text-white shadow-2xl sm:p-6">
        <div className="mb-6 flex items-center justify-between">
          <MansaBackButton ariaLabel="Retour" onBack={closeDialog} />
          <button
            type="button"
            aria-label="Fermer"
            onClick={closeDialog}
            className="flex size-9 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-[#222429] hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {success ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <CheckCircle2 className="size-12 text-[#00C805]" aria-hidden="true" />
            <h2 className="text-xl font-bold">Demande confirmée</h2>
            <p className="text-sm text-zinc-400">
              Votre demande de retrait Mobile Money a bien été enregistrée.
            </p>
            <div className="w-full">
              <button
                type="button"
                onClick={() => {
                  if (onSuccessContinue) onSuccessContinue();
                  else closeDialog();
                }}
                className="w-full rounded-xl bg-[#00C805] px-4 py-3 text-sm font-bold text-black transition-colors hover:bg-[#00C805]"
              >
                {successActionLabel}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <h2 className="text-xl font-bold">Informations de paiement mobile</h2>

            {error && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-[#222429] bg-[#111214] p-3 text-sm text-red-300"
              >
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <label className="block text-sm font-semibold text-zinc-200">
              Opérateur Mobile Money
              <select
                aria-label="Opérateur Mobile Money"
                value={operator}
                onChange={(event) => setOperator(event.target.value as MobileMoneyOperator)}
                className="mt-2 w-full rounded-xl border border-[#222429] bg-[#111214] px-4 py-3 text-sm font-normal text-white outline-none transition-colors focus:border-[#00C805]"
              >
                {MOBILE_MONEY_OPERATORS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-semibold text-zinc-200">
              Montant
              <input
                aria-label="Montant"
                type="number"
                min={minAmount}
                max={balance.availableBalance}
                step="any"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="Saisissez le montant"
                className="mt-2 w-full rounded-xl border border-[#222429] bg-[#111214] px-4 py-3 text-sm font-normal text-white outline-none transition-colors placeholder:text-zinc-600 focus:border-[#00C805]"
                required
              />
            </label>

            <label className="block text-sm font-semibold text-zinc-200">
              Numéro Mobile Money
              <input
                aria-label="Numéro Mobile Money"
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                placeholder="05 00 00 00 00"
                className="mt-2 w-full rounded-xl border border-[#222429] bg-[#111214] px-4 py-3 font-mono text-sm font-normal text-white outline-none transition-colors placeholder:text-zinc-600 focus:border-[#00C805]"
                required
              />
            </label>

            <div className="pt-2">
              <button
                type="submit"
                className="w-full rounded-xl bg-[#00C805] px-4 py-3 text-sm font-bold text-black transition-colors hover:bg-[#00C805]"
              >
                Confirmer
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalOverlay>
  );
};
