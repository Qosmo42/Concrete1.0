// @ts-nocheck
import React, { useState, useEffect, useId, useMemo } from "react";
import { ChevronDown, Check } from "lucide-react";
import {
  DIAL_CODE_CONFIGS,
  validatePhoneNumber,
  PhoneValidationResult,
  formatPhoneNumber,
  normalizePhoneNumber,
} from "../../utils/phoneValidationRules";
import { BrandLogo } from "../common/BrandLogo";

// Ordre des indicatifs conformes aux spécifications du cahier des charges
const ORDERED_DIAL_CODES = ["+221", "+242", "+243", "+225", "+237", "+229", "+250"];

interface MobileMoneyPaymentFormProps {
  currency?: string;
  onValidationChange: (result: PhoneValidationResult) => void;
  defaultDialCode?: string;
  defaultOperatorId?: string;
  defaultPhoneNumber?: string;
  className?: string;
}

export const MobileMoneyPaymentForm: React.FC<MobileMoneyPaymentFormProps> = ({
  currency,
  onValidationChange,
  defaultDialCode = "+242",
  defaultOperatorId,
  defaultPhoneNumber = "",
  className = "",
}) => {
  const dialCodeSelectId = useId();
  const phoneNumberInputId = useId();

  // Liste des indicatifs disponibles (uniquement les codes internationaux)
  const dialCodesList = useMemo(() => {
    const definedCodes = Object.keys(DIAL_CODE_CONFIGS);
    const sorted = [...ORDERED_DIAL_CODES.filter((code) => definedCodes.includes(code))];
    definedCodes.forEach((c) => {
      if (!sorted.includes(c)) sorted.push(c);
    });
    return sorted;
  }, []);

  // Indicatif international sélectionné (ex: "+242")
  const [selectedDialCode, setSelectedDialCode] = useState<string>(() => {
    return DIAL_CODE_CONFIGS[defaultDialCode] ? defaultDialCode : "+242";
  });

  // Configuration du pays déduite automatiquement de l'indicatif
  const currentCountryConfig = useMemo(() => {
    return DIAL_CODE_CONFIGS[selectedDialCode] || DIAL_CODE_CONFIGS["+242"];
  }, [selectedDialCode]);

  // Opérateur sélectionné parmi ceux disponibles pour cet indicatif
  const [selectedOperatorId, setSelectedOperatorId] = useState<string>(() => {
    if (defaultOperatorId) {
      const match = currentCountryConfig.operators.find(
        (op) => op.id.toLowerCase() === defaultOperatorId.toLowerCase(),
      );
      if (match) return match.id;
    }
    return currentCountryConfig.operators[0]?.id || "mtn";
  });

  // Quand l'indicatif change, filtrer et réajuster l'opérateur
  const handleDialCodeChange = (newCode: string) => {
    setSelectedDialCode(newCode);
    const targetConfig = DIAL_CODE_CONFIGS[newCode];
    if (targetConfig && targetConfig.operators.length > 0) {
      const stillValid = targetConfig.operators.some(
        (op) => op.id.toLowerCase() === selectedOperatorId.toLowerCase(),
      );
      if (!stillValid) {
        setSelectedOperatorId(targetConfig.operators[0].id);
      }
    }
  };

  // Numéro de téléphone brut sans indicatif
  const [rawPhoneNumber, setRawPhoneNumber] = useState<string>(() => {
    return normalizePhoneNumber(defaultPhoneNumber, defaultDialCode);
  });

  // Opérateur actuellement sélectionné
  const currentOperator = useMemo(() => {
    return (
      currentCountryConfig.operators.find(
        (op) => op.id.toLowerCase() === selectedOperatorId.toLowerCase(),
      ) || currentCountryConfig.operators[0]
    );
  }, [currentCountryConfig, selectedOperatorId]);

  // Validation en temps réel
  const validationResult = useMemo(() => {
    if (!currentOperator) {
      return {
        isValid: false,
        status: "operator_unavailable" as const,
        dialCode: selectedDialCode,
        operatorId: selectedOperatorId,
        normalizedNumber: "",
        formattedNumber: "",
        fullInternationalNumber: "",
        errorMessage: "Opérateur non sélectionné",
      };
    }
    return validatePhoneNumber(selectedDialCode, currentOperator.id, rawPhoneNumber, currency);
  }, [selectedDialCode, currentOperator, rawPhoneNumber, currency]);

  // Notifier le composant parent à chaque changement de validation
  useEffect(() => {
    onValidationChange(validationResult);
  }, [validationResult, onValidationChange]);

  // Gestionnaire de saisie avec normalisation automatique
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const cleanDigits = normalizePhoneNumber(val, selectedDialCode);
    if (currentOperator && cleanDigits.length > currentOperator.nationalLength + 2) {
      return;
    }
    setRawPhoneNumber(cleanDigits);
  };

  // Formatage visuel avec espaces pour l'utilisateur
  const displayFormattedValue = useMemo(() => {
    if (!currentOperator || !rawPhoneNumber) return rawPhoneNumber;
    return formatPhoneNumber(rawPhoneNumber, currentOperator.formatGroups);
  }, [rawPhoneNumber, currentOperator]);

  return (
    <div id="mobile-money-payment-form" className={`space-y-3.5 ${className}`}>
      {/* ============================================================ */}
      {/* 1. SÉLECTION DE L'OPÉRATEUR DISPONIBLE POUR CET INDICATIF   */}
      {/* ============================================================ */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
          Opérateur
        </label>

        {/* Boutons d'opérateurs disponibles uniquement */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {currentCountryConfig.operators.map((op) => {
            const isSelected = selectedOperatorId.toLowerCase() === op.id.toLowerCase();
            return (
              <button
                key={op.id}
                type="button"
                id={`operator-btn-${op.id}`}
                onClick={() => setSelectedOperatorId(op.id)}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-between ${
                  isSelected
                    ? "bg-[#00C805]/15 border-[#00C805] text-white shadow-sm shadow-[#00C805]/20"
                    : "bg-[#1b1e2a] border-white/10 text-zinc-300 hover:bg-white/5 hover:border-white/20"
                }`}
              >
                <div className="flex items-center gap-2">
                  <BrandLogo name={op.id} className="size-8" />
                  <span>{op.name}</span>
                </div>
                {isSelected && <Check className="size-3.5 text-[#00C805] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. CHAMP DE TÉLÉPHONE AVEC SÉLECTEUR D'INDICATIF INTÉGRÉ    */}
      {/*    [ +242 ▾ ] [ 06 XXX XX XX ]                              */}
      {/* ============================================================ */}
      <div className="space-y-1.5">
        <label
          htmlFor={phoneNumberInputId}
          className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider"
        >
          Numéro de téléphone
        </label>

        {/* Conteneur unifié : Sélecteur d'indicatif à gauche + Champ numéro à droite */}
        <div
          className="flex items-stretch rounded-xl border border-white/15 bg-[#12141c] focus-within:border-amber-400 focus-within:ring-1 focus-within:ring-amber-400/30 transition-all overflow-hidden"
        >
          {/* Partie gauche : Sélecteur d'indicatif avec UNIQUEMENT les codes internationaux (+221, +242, etc.) */}
          <div className="relative flex items-center bg-[#1b1e2a] hover:bg-[#222634] border-r border-white/10 transition-colors shrink-0">
            <select
              id={dialCodeSelectId}
              aria-label="Indicatif international"
              value={selectedDialCode}
              onChange={(e) => handleDialCodeChange(e.target.value)}
              className="appearance-none bg-transparent pl-3 pr-7 py-2.5 text-xs sm:text-sm font-mono font-bold text-white outline-none cursor-pointer"
            >
              {dialCodesList.map((code) => (
                <option
                  key={code}
                  value={code}
                  className="bg-[#161822] text-white py-1.5 font-mono"
                >
                  {code}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400">
              <ChevronDown className="size-3.5" />
            </div>
          </div>

          {/* Partie droite : Champ de saisie avec placeholder adapté */}
          <div className="relative flex-1 flex items-center">
            <input
              id={phoneNumberInputId}
              type="tel"
              inputMode="numeric"
              value={displayFormattedValue}
              onChange={handlePhoneChange}
              placeholder={currentOperator?.format || "06 XXX XX XX"}
              className="w-full bg-transparent py-2.5 pl-3 pr-9 text-xs sm:text-sm font-mono text-white placeholder-zinc-600 outline-none"
            />
          </div>
        </div>

      </div>

    </div>
  );
};
