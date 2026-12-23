import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Database,
  Loader2,
  Search,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import type { FoodItem } from "../types";
import { calcMacrosForGrams, round1, parseNum } from "../lib/macros";
import {
  defaultsToPieces,
  parseFoodQueryWithGrams,
  parseFoodQueryWithUnits,
  pluralizeUnit,
  searchWholeFoods,
  unitsToGrams,
  type WholeFoodEntry,
} from "../lib/wholeFoods";
import { searchOpenFoodFacts, type OffParsedProduct } from "../lib/openFoodFacts";
import { lookupFoodMacrosWithAI } from "../lib/gemini";
import { ConfirmFoodSheet, type ConfirmFoodDraft } from "./ConfirmFoodSheet";

interface FoodAddModalProps {
  savedFoods: FoodItem[];
  geminiApiKey?: string;
  caloriesOnly?: boolean;
  onOpenSettings?: () => void;
  onClose: () => void;
  onLogFood: (draft: ConfirmFoodDraft & { saveToLibrary: boolean }) => void;
}

export function FoodAddModal({
  savedFoods,
  geminiApiKey = "",
  caloriesOnly = false,
  onOpenSettings,
  onClose,
  onLogFood,
}: FoodAddModalProps) {
  const [mode, setMode] = useState<"manual" | "saved">("manual");
  const [search, setSearch] = useState("");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);

  // Manual & auto-fill state
  const [basis, setBasis] = useState<"100g" | "serving">("100g");
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [grams, setGrams] = useState("100");
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  // Unit / piece logging
  const [unitMode, setUnitMode] = useState<"g" | "pcs">("g");
  const [units, setUnits] = useState("1");
  const [gPerUnit, setGPerUnit] = useState("100");
  const [unitLabel, setUnitLabel] = useState<string | null>(null);
  const [builtInUnit, setBuiltInUnit] = useState(false);
  const [pendingUnits, setPendingUnits] = useState<number | null>(null);
  const [autoFillSource, setAutoFillSource] = useState<string | null>(null);

  // Open Food Facts database lookup state
  const [dbLoading, setDbLoading] = useState(false);
  const [dbResults, setDbResults] = useState<OffParsedProduct[]>([]);
  const [dbSearched, setDbSearched] = useState(false);

  // AI auto-fill state
  const [aiLoading, setAiLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const parsedName = useMemo(() => parseFoodQueryWithGrams(name), [name]);

  const wholeFoodMatches = useMemo(() => {
    if (!parsedName.query || autoFillSource) return [];
    return searchWholeFoods(name, 15);
  }, [name, parsedName.query, autoFillSource]);

  const filteredFoods = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...savedFoods].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (!q) return sorted;
    return sorted.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.brand && f.brand.toLowerCase().includes(q)) ||
        (f.barcode && f.barcode.includes(q))
    );
  }, [savedFoods, search]);

  function handleNameChange(val: string) {
    setName(val);
    setAutoFillSource(null);
    setLookupError(null);
    setDbSearched(false);
    const parsed = parseFoodQueryWithGrams(val);
    if (parsed.grams !== null) {
      setGrams(String(parsed.grams));
    }
    setPendingUnits(parseFoodQueryWithUnits(val).units);
    setUnitLabel(null);
    setBuiltInUnit(false);
  }

  const unitsNum = Math.max(0, parseNum(units) || 0);
  const effectiveGrams = unitMode === "pcs" ? unitsToGrams(units, gPerUnit) : Math.max(0, parseNum(grams) || 0);
  const unitWord = pluralizeUnit(unitLabel ?? "pc", unitsNum);
  const unitToggleLabel = unitLabel ? pluralizeUnit(unitLabel, 2) : "pcs";

  function switchUnitMode(next: "g" | "pcs") {
    if (next === unitMode) return;
    if (next === "pcs") {
      if (!builtInUnit) setGPerUnit(String(Math.max(1, parseNum(grams) || 100)));
      if (!(parseNum(units) > 0)) setUnits("1");
    } else {
      const g = unitsToGrams(units, gPerUnit);
      if (g > 0) setGrams(String(g));
    }
    setUnitMode(next);
  }

  function applyWholeFood(item: WholeFoodEntry) {
    const parsed = parseFoodQueryWithGrams(name);
    setName(item.name);
    setBasis("100g");
    setKcal(String(item.kcalPer100g));
    setProtein(String(item.proteinPer100g));
    setCarbs(String(item.carbsPer100g));
    setFat(String(item.fatPer100g));
    if (parsed.grams !== null) {
      setGrams(String(parsed.grams));
    } else {
      setGrams(String(item.defaultGrams));
    }
    if (item.unitLabel && item.gramsPerUnit) {
      setUnitLabel(item.unitLabel);
      setBuiltInUnit(true);
      setGPerUnit(String(item.gramsPerUnit));
      setUnits(String(pendingUnits ?? item.defaultUnits ?? 1));
      setUnitMode(parsed.grams === null && (pendingUnits !== null || defaultsToPieces(item)) ? "pcs" : "g");
    } else {
      setUnitLabel(null);
      setBuiltInUnit(false);
      setGPerUnit(String(item.defaultGrams || 100));
      setUnitMode("g");
    }
    setPendingUnits(null);
    setAutoFillSource("Built-in database");
    setDbResults([]);
    setDbSearched(false);
    setLookupError(null);
  }

  function applyOffProduct(prod: OffParsedProduct) {
    const parsed = parseFoodQueryWithGrams(name);
    setName(prod.brand ? `${prod.name} (${prod.brand})` : prod.name);
    setBasis("100g");
    setKcal(String(prod.kcalPer100g));
    setProtein(String(prod.proteinPer100g));
    setCarbs(String(prod.carbsPer100g));
    setFat(String(prod.fatPer100g));
    if (parsed.grams !== null) {
      setGrams(String(parsed.grams));
    }
    setAutoFillSource("Open Food Facts");
    setDbResults([]);
    setDbSearched(false);
    setLookupError(null);
  }

  async function handleSearchDatabase() {
    const q = parsedName.query.trim();
    if (!q) {
      setLookupError("Type a food name first (e.g. raw chicken breast).");
      return;
    }
    setLookupError(null);
    setDbLoading(true);
    setDbSearched(false);
    try {
      const results = await searchOpenFoodFacts(q);
      setDbResults(results.slice(0, 6));
      setDbSearched(true);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Database search failed.");
    } finally {
      setDbLoading(false);
    }
  }

  async function handleAutoFillAI() {
    const raw = name.trim();
    if (!raw) {
      setLookupError("Type a food name first (e.g. 100g raw chicken breast).");
      return;
    }
    setLookupError(null);
    if (!geminiApiKey.trim()) {
      setLookupError("NO_KEY");
      return;
    }
    setAiLoading(true);
    try {
      const curGrams = Math.max(1, parsedName.grams ?? (parseNum(grams) || 100));
      const res = await lookupFoodMacrosWithAI(geminiApiKey, raw, curGrams);
      setName(res.productName);
      setBasis("100g");
      setKcal(String(res.kcalPer100g));
      setProtein(String(res.proteinPer100g));
      setCarbs(String(res.carbsPer100g));
      setFat(String(res.fatPer100g));
      setGrams(String(parsedName.grams ?? res.servingGrams));
      setAutoFillSource("AI estimate (editable)");
      setDbResults([]);
      setDbSearched(false);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "AI auto-fill failed.");
    } finally {
      setAiLoading(false);
    }
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const portionGrams = unitMode === "pcs" ? Math.max(1, effectiveGrams || 1) : Math.max(1, parseNum(grams) || 100);
    const rawKcal = Math.max(0, parseNum(kcal) || 0);
    const rawP = Math.max(0, parseNum(protein) || 0);
    const rawC = Math.max(0, parseNum(carbs) || 0);
    const rawF = Math.max(0, parseNum(fat) || 0);

    const factor = basis === "serving" ? 100 / portionGrams : 1;
    const baseName = parseFoodQueryWithUnits(parsedName.query || name.trim()).query || name.trim();
    const cleanName = unitMode === "pcs" && unitsNum > 0 ? `${baseName} (${+unitsNum.toFixed(2)} ${unitWord})` : baseName;
    onLogFood({
      name: cleanName,
      kcalPer100g: Math.round(rawKcal * factor),
      proteinPer100g: round1(rawP * factor),
      carbsPer100g: round1(rawC * factor),
      fatPer100g: round1(rawF * factor),
      grams: portionGrams,
      source: "manual",
      saveToLibrary,
    });
    onClose();
  }

  const manualPreview = useMemo(() => {
    const g = effectiveGrams;
    if (basis === "serving") {
      return {
        kcal: Math.round(Math.max(0, parseNum(kcal) || 0)),
        protein: round1(Math.max(0, parseNum(protein) || 0)),
        carbs: round1(Math.max(0, parseNum(carbs) || 0)),
        fat: round1(Math.max(0, parseNum(fat) || 0)),
      };
    }
    return calcMacrosForGrams(
      {
        kcalPer100g: parseNum(kcal) || 0,
        proteinPer100g: parseNum(protein) || 0,
        carbsPer100g: parseNum(carbs) || 0,
        fatPer100g: parseNum(fat) || 0,
      },
      g
    );
  }, [basis, kcal, protein, carbs, fat, effectiveGrams]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-[#F5F3EE] p-4 pb-8 sm:rounded-2xl">
        {selectedFood ? (
          <div className="dz-card p-4">
            <ConfirmFoodSheet
              title="Log Saved Food"
              initial={{
                name: selectedFood.name,
                brand: selectedFood.brand,
                barcode: selectedFood.barcode,
                kcalPer100g: selectedFood.kcalPer100g,
                proteinPer100g: selectedFood.proteinPer100g,
                carbsPer100g: selectedFood.carbsPer100g,
                fatPer100g: selectedFood.fatPer100g,
                grams: selectedFood.defaultGrams,
                source: selectedFood.source,
                existingFoodId: selectedFood.id,
              }}
              onCancel={() => setSelectedFood(null)}
              onConfirm={(res) => {
                onLogFood(res);
                onClose();
              }}
            />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold tracking-tight text-[#111414]">
                Add Food
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.085)] bg-white text-[#555A58]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 rounded-[11px] bg-[#E9E6DF] p-[3px]">
              <button
                type="button"
                onClick={() => setMode("manual")}
                className={`rounded-[8px] py-2 text-xs transition-all ${
                  mode === "manual"
                    ? "bg-white font-semibold text-[#111414] shadow-[0_1px_2px_rgba(17,20,20,0.06)]"
                    : "font-medium text-[#555A58]"
                }`}
              >
                Quick Add &amp; Lookup
              </button>
              <button
                type="button"
                onClick={() => setMode("saved")}
                className={`rounded-[8px] py-2 text-xs transition-all ${
                  mode === "saved"
                    ? "bg-white font-semibold text-[#111414] shadow-[0_1px_2px_rgba(17,20,20,0.06)]"
                    : "font-medium text-[#555A58]"
                }`}
              >
                Saved Foods ({savedFoods.length})
              </button>
            </div>

            {mode === "saved" ? (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8A8F8D]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search saved foods..."
                    className="w-full rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white py-2.5 pr-3 pl-9 text-[#111414] placeholder:text-[#8A8F8D] focus:border-[#111414] focus:outline-none"
                  />
                </div>

                {filteredFoods.length === 0 ? (
                  <div className="dz-card px-4 py-8 text-center">
                    <div className="text-sm font-semibold text-[#111414]">No saved foods yet</div>
                    <p className="mt-1 text-xs text-[#8A8F8D]">
                      Use Quick Add &amp; Lookup, Barcode, or Label Photo to build your library.
                    </p>
                  </div>
                ) : (
                  <div className="dz-card divide-y divide-[rgba(17,20,20,0.085)] overflow-hidden">
                    {filteredFoods.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFood(f)}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left active:bg-[#F5F3EE]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#111414]">{f.name}</div>
                          <div className="mt-0.5 font-mono-num text-[11px] text-[#8A8F8D]">
                            {f.brand ? `${f.brand} · ` : ""}
                            {f.kcalPer100g} kcal/100g · P{f.proteinPer100g} C{f.carbsPer100g} F{f.fatPer100g}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-[#EFEDE7] px-2 py-1 font-mono-num text-[11px] font-semibold text-[#111414]">
                          {f.defaultGrams}g
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleManualSubmit} className="space-y-3">
                <div className="dz-card space-y-3 p-3.5">
                  {/* Food name + Grams */}
                  <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#555A58]">
                        Food name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => handleNameChange(e.target.value)}
                        placeholder="e.g. 100g raw chicken breast"
                        autoFocus
                        className="w-full rounded-[10px] border border-[rgba(17,20,20,0.14)] bg-[#F5F3EE] px-3 py-2 font-medium text-[#111414] placeholder:text-[#8A8F8D] focus:border-[#111414] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <div
                        data-testid="unit-toggle"
                        className="mb-1 grid grid-cols-2 rounded-[7px] bg-[#E9E6DF] p-[2px] text-[11px]"
                      >
                        {(["g", "pcs"] as const).map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => switchUnitMode(u)}
                            className={`truncate rounded-[5px] px-1 leading-[15px] ${
                              unitMode === u ? "bg-white font-semibold text-[#111414]" : "font-medium text-[#555A58]"
                            }`}
                          >
                            {u === "g" ? "g" : unitToggleLabel}
                          </button>
                        ))}
                      </div>
                      {unitMode === "g" ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          aria-label="Grams"
                          value={grams}
                          onChange={(e) => setGrams(e.target.value)}
                          className="w-full rounded-[10px] border border-[rgba(17,20,20,0.14)] bg-[#F5F3EE] px-2.5 py-2 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      ) : (
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          aria-label="Pieces"
                          data-testid="units-input"
                          value={units}
                          onChange={(e) => setUnits(e.target.value)}
                          className="w-full rounded-[10px] border border-[#E85D26] bg-white px-2.5 py-2 text-center font-mono-num font-semibold text-[#111414] focus:outline-none"
                        />
                      )}
                    </div>
                  </div>

                  {unitMode === "pcs" && (
                    <div data-testid="unit-row" className="flex flex-wrap items-center gap-1.5">
                      {[1, 2, 3, 4].map((n) => (
                        <button
                          key={n}
                          type="button"
                          data-testid={`unit-chip-${n}`}
                          onClick={() => setUnits(String(n))}
                          className={`h-9 w-10 rounded-[9px] border font-mono-num text-sm font-semibold ${
                            unitsNum === n
                              ? "border-[#111414] bg-[#111414] text-[#F5F3EE]"
                              : "border-[rgba(17,20,20,0.12)] bg-white text-[#111414]"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <label className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-[#555A58]">
                        g / {unitLabel ?? "pc"}
                        <input
                          type="text"
                          inputMode="decimal"
                          data-testid="g-per-unit"
                          value={gPerUnit}
                          onChange={(e) => setGPerUnit(e.target.value)}
                          className="w-16 rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2 py-1.5 text-center font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      </label>
                    </div>
                  )}

                  {/* Instant Built-In Whole-Food Matches */}
                  {wholeFoodMatches.length > 0 && (
                    <div
                      data-testid="wholefood-matches"
                      className="overflow-hidden rounded-[10px] border border-[rgba(17,20,20,0.10)] bg-[#FAF9F6]"
                    >
                      <div className="border-b border-[rgba(17,20,20,0.085)] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                        Tap to auto-fill per 100g · {wholeFoodMatches.length} match{wholeFoodMatches.length === 1 ? "" : "es"}
                      </div>
                      <div className="max-h-[264px] divide-y divide-[rgba(17,20,20,0.085)] overflow-y-auto overscroll-contain">
                        {wholeFoodMatches.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => applyWholeFood(item)}
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left active:bg-[#EFEDE7]"
                          >
                            <span className="truncate text-xs font-semibold text-[#111414]">
                              {item.name}
                            </span>
                            <span className="shrink-0 font-mono-num text-[11px] text-[#555A58]">
                              {item.kcalPer100g} kcal · P {item.proteinPer100g} · C {item.carbsPer100g} · F {item.fatPer100g}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Database & AI Auto-Fill Actions */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={dbLoading}
                      onClick={() => void handleSearchDatabase()}
                      className="flex items-center justify-center gap-1.5 rounded-[10px] border border-[rgba(17,20,20,0.14)] bg-white px-2.5 py-2 text-xs font-semibold text-[#111414] active:bg-[#EFEDE7] disabled:opacity-50"
                    >
                      {dbLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Database className="h-3.5 w-3.5 text-[#555A58]" />
                      )}
                      Search Database
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleAutoFillAI()}
                      className="flex items-center justify-center gap-1.5 rounded-[10px] bg-[#111414] px-2.5 py-2 text-xs font-semibold text-white active:bg-[#262B2B] disabled:opacity-50"
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#E85D26]" />
                      )}
                      Auto-fill with AI
                    </button>
                  </div>

                  {/* Auto-fill Source Pill */}
                  {autoFillSource && (
                    <div
                      data-testid="autofill-badge"
                      className="flex items-center justify-between rounded-lg bg-[rgba(136,171,98,0.14)] px-2.5 py-1.5 text-[11px] font-semibold text-[#46612B]"
                    >
                      <span>Auto-filled · {autoFillSource}</span>
                      <span className="font-mono-num">Per 100g</span>
                    </div>
                  )}

                  {/* Lookup Errors */}
                  {lookupError === "NO_KEY" && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[rgba(17,20,20,0.1)] bg-[#F5F3EE] p-2.5">
                      <span className="text-xs text-[#555A58]">
                        Add your Gemini API key in Settings for AI auto-fill.
                      </span>
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings();
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#111414] px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          <Settings className="h-3 w-3" />
                          Settings
                        </button>
                      )}
                    </div>
                  )}

                  {lookupError && lookupError !== "NO_KEY" && (
                    <div className="flex items-start gap-2 rounded-xl border border-[rgba(222,126,93,0.4)] bg-[rgba(222,126,93,0.12)] p-2.5 text-xs text-[#9A3412]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{lookupError}</span>
                    </div>
                  )}

                  {/* Open Food Facts Results */}
                  {dbResults.length > 0 && (
                    <div className="overflow-hidden rounded-[10px] border border-[rgba(17,20,20,0.10)] bg-[#FAF9F6]">
                      <div className="border-b border-[rgba(17,20,20,0.085)] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                        Open Food Facts results
                      </div>
                      <div className="max-h-44 divide-y divide-[rgba(17,20,20,0.085)] overflow-y-auto">
                        {dbResults.map((p, idx) => (
                          <button
                            key={`${p.barcode || p.name}-${idx}`}
                            type="button"
                            onClick={() => applyOffProduct(p)}
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left active:bg-[#EFEDE7]"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#111414]">
                                {p.name}
                              </div>
                              {p.brand && (
                                <div className="truncate text-[10px] text-[#8A8F8D]">{p.brand}</div>
                              )}
                            </div>
                            <span className="shrink-0 font-mono-num text-[11px] text-[#555A58]">
                              {p.kcalPer100g} kcal · P{p.proteinPer100g}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {dbSearched && dbResults.length === 0 && !dbLoading && (
                    <div className="text-xs text-[#8A8F8D]">
                      No database match found. Try &ldquo;Auto-fill with AI&rdquo; or enter values below.
                    </div>
                  )}

                  {/* Basis Switch + Editable Macro Inputs */}
                  <div className="border-t border-[rgba(17,20,20,0.085)] pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
                        Macros ({basis === "100g" ? "per 100g" : "this portion"})
                      </span>
                      <div className="inline-flex rounded-lg bg-[#E9E6DF] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setBasis("100g")}
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            basis === "100g" ? "bg-white text-[#111414]" : "text-[#555A58]"
                          }`}
                        >
                          Per 100g
                        </button>
                        <button
                          type="button"
                          onClick={() => setBasis("serving")}
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            basis === "serving" ? "bg-white text-[#111414]" : "text-[#555A58]"
                          }`}
                        >
                          This portion
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#555A58]">
                          Calories (kcal)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          value={kcal}
                          onChange={(e) => setKcal(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2.5 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#555A58]">
                          Protein (g)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={protein}
                          onChange={(e) => setProtein(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2.5 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#555A58]">
                          Carbs (g)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={carbs}
                          onChange={(e) => setCarbs(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2.5 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#555A58]">
                          Fat (g)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={fat}
                          onChange={(e) => setFat(e.target.value)}
                          placeholder="0"
                          className="w-full rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2.5 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Live Scaled Portion Preview */}
                  <div
                    data-testid="portion-preview"
                    className="flex items-center justify-between rounded-[10px] bg-[#111414] px-3 py-2.5 text-[#F5F3EE]"
                  >
                    <span className="font-mono-num text-xs text-[#8A8F8D]">
                      {unitMode === "pcs"
                        ? `${+unitsNum.toFixed(2)} ${unitWord} (${+effectiveGrams.toFixed(1)}g)`
                        : `${effectiveGrams}g portion`}
                    </span>
                    <span className="font-mono-num text-xs font-semibold">
                      {manualPreview.kcal} kcal
                      {!caloriesOnly &&
                        ` · P ${manualPreview.protein}g · C ${manualPreview.carbs}g · F ${manualPreview.fat}g`}
                    </span>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium text-[#555A58]">
                    <input
                      type="checkbox"
                      checked={saveToLibrary}
                      onChange={(e) => setSaveToLibrary(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#E85D26]"
                    />
                    Save to my food library for next time
                  </label>
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-[13px] bg-[#E85D26] py-3 text-sm font-semibold text-white active:bg-[#D14F1C]"
                >
                  <Check className="h-4 w-4" />
                  Log Food ({manualPreview.kcal} kcal)
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
