// @ts-nocheck
import React, { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
    MapPin,
  Search,
} from "lucide-react";
import {
  CurrencyCode,
  SUPPORTED_CURRENCIES,
  SupportedCountry,
  getStoredCountry,
  searchCountriesAndCurrencies,
  setStoredCountry,
  setStoredCurrency,
} from "../../utils/currency";
import { CountryFlag } from "../common/CountryFlag";
import { requestUserLocation } from "../../utils/geolocation";

interface CurrencySelectorProps {
  currentCurrency: CurrencyCode;
  onSelectCurrency: (code: CurrencyCode) => void;
  lang?: "fr" | "en";
  variant?: "header" | "pill" | "inline";
  showRatePreview?: boolean;
}

export const CurrencySelector: React.FC<CurrencySelectorProps> = ({
  currentCurrency,
  onSelectCurrency,
  lang = "fr",
  variant = "header",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");
  const [activeCountryCode, setActiveCountryCode] = useState<string>(() => getStoredCountry());
  const [isLocating, setIsLocating] = useState(false);

  const activeConfig = SUPPORTED_CURRENCIES[currentCurrency] || SUPPORTED_CURRENCIES.USD;
  const displayCountryCode = activeCountryCode || activeConfig.countryCode || "SN";
  const filteredCountryItems = searchCountriesAndCurrencies(searchFilter, lang === "en" ? "en" : "fr");

  const handleAutoDetectLocation = async () => {
    setIsLocating(true);
    try {
      const loc = await requestUserLocation();
      if (loc) {
        setActiveCountryCode(loc.countryCode);
        setStoredCountry(loc.countryCode);
        setStoredCurrency(loc.currencyCode);
        onSelectCurrency(loc.currencyCode);
      }
    } finally {
      setIsLocating(false);
    }
  };

  useEffect(() => {
    const handleCountryChange = (event: Event) => {
      const countryCode = (event as CustomEvent<{ countryCode: string }>).detail?.countryCode;
      if (countryCode) setActiveCountryCode(countryCode);
    };
    window.addEventListener("mansa_country_changed", handleCountryChange);
    return () => window.removeEventListener("mansa_country_changed", handleCountryChange);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handleSelectCountry = (country: SupportedCountry) => {
    setStoredCurrency(country.currencyCode);
    setStoredCountry(country.code);
    setActiveCountryCode(country.code);
    onSelectCurrency(country.currencyCode);
    setIsOpen(false);
    setSearchFilter("");
  };

  const triggerClass = (openClass: string, closedClass: string) =>
    `flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer shrink-0 min-h-[36px] ${isOpen ? openClass : closedClass}`;

  return (
    <div className="relative inline-block">
      {variant === "header" && (
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          className={triggerClass(
            "border-[#00C805] bg-[#00C805]/10 text-[#00C805]",
            "border-white/10 bg-[#121318] text-zinc-200 hover:border-white/20 hover:bg-[#181a22]",
          )}
          title="Changer votre pays ou devise d'affichage"
        >
          <CountryFlag countryCode={displayCountryCode} className="h-3 w-4 shrink-0 rounded-[2px] object-cover" />
          <span className="font-mono text-xs font-bold">{activeConfig.code}</span>
          <span className="hidden text-[10px] font-normal text-zinc-400 md:inline">({activeConfig.symbol})</span>
          <ChevronDown className={`size-3 text-zinc-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
      )}

      {variant === "pill" && (
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          className={triggerClass(
            "border-[#00C805] bg-[#00C805]/10 text-[#00C805]",
            "border-white/10 bg-[#121318] text-zinc-200 hover:border-white/20 hover:bg-[#181a22]",
          )}
        >
          <CountryFlag countryCode={displayCountryCode} className="h-3 w-4 shrink-0 rounded-[2px] object-cover" />
          <span className="font-mono text-xs font-bold text-white">{activeConfig.code}</span>
          <span className="hidden font-mono text-[11px] text-zinc-400 xs:inline">· {activeConfig.symbol}</span>
          <ChevronDown className={`ml-0.5 size-3 text-zinc-400 transition-transform sm:ml-1 ${isOpen ? "rotate-180" : ""}`} />
        </button>
      )}

      {variant === "inline" && (
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-400 transition-colors hover:text-white"
        >
          <CountryFlag countryCode={displayCountryCode} className="h-3 w-4 shrink-0 rounded-[2px] object-cover" />
          <span className="font-mono font-bold text-white">{activeConfig.code}</span>
          <ChevronDown className={`size-3 text-zinc-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
      )}

      {isOpen && (
        <>
          <button
            type="button"
            aria-label="Fermer le sélecteur de devise"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-black/65"
          />
          <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 max-h-[calc(100dvh-5rem)] rounded-t-2xl border border-white/10 bg-[#141619] p-4 shadow-2xl animate-in slide-in-from-bottom duration-200 sm:bottom-4 sm:left-1/2 sm:right-auto sm:w-[min(28rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:rounded-2xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />

            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchFilter}
                onChange={(event) => setSearchFilter(event.target.value)}
                placeholder="Rechercher un pays ou une devise"
                className="w-full rounded-xl border border-white/10 bg-[#0b0c0e] py-2.5 pl-9 pr-10 text-xs text-white outline-none transition-all placeholder:text-zinc-500 focus:border-[#00C805]"
                autoFocus
              />
              <button
                type="button"
                onClick={handleAutoDetectLocation}
                disabled={isLocating}
                aria-label="Détecter automatiquement le pays et la devise"
                className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-[#00C805]/10 hover:text-[#00C805] disabled:cursor-wait"
              >
                {isLocating ? null : <MapPin className="size-3.5" />}
              </button>
            </div>

            <div className="max-h-[min(52dvh,24rem)] overflow-y-auto pr-1">
              <div className="space-y-0.5">
                {filteredCountryItems.map((country) => {
                  const isSelected = country.currencyCode === currentCurrency && activeCountryCode === country.code;
                  return (
                    <button
                      key={`${country.code}-${country.currencyCode}`}
                      type="button"
                      onClick={() => handleSelectCountry(country)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CountryFlag countryCode={country.code} className="h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />
                        <span className="min-w-0 truncate text-xs text-zinc-200">
                          {country.nameFr} <span className="text-zinc-500">· {country.currencyNameFr}</span>
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-zinc-400">{country.currencyCode}</span>
                        {isSelected && <Check className="size-4 text-[#00C805]" />}
                      </div>
                    </button>
                  );
                })}

                {filteredCountryItems.length === 0 && (
                  <p className="py-8 text-center text-xs text-zinc-400">Aucun pays ou devise trouvé.</p>
                )}
              </div>
            </div>

            <div className="mt-3 border-t border-white/10 pt-3 text-[10px] text-zinc-500">
              Les montants sont affichés dans la devise sélectionnée.
            </div>
          </div>
        </>
      )}
    </div>
  );
};
