import { useState } from "react";
import { Check, X } from "lucide-react";
import type { FoodSource } from "../types";
import { calcMacrosForGrams, parseNum } from "../lib/macros";

export interface ConfirmFoodDraft {
  name: string;
  brand?: string;
  barcode?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  grams: number;
  source: FoodSource;
  existingFoodId?: string;
}

interface ConfirmFoodSheetProps {
  title: string;
  initial: ConfirmFoodDraft;
  onCancel: () => void;
  onConfirm: (result: ConfirmFoodDraft & { saveToLibrary: boolean }) => void;
}

export function ConfirmFoodSheet({ title, initial, onCancel, onConfirm }: ConfirmFoodSheetProps) {
  const [name, setName] = useState(initial.name);
  const [kcal100, setKcal100] = useState(String(initial.kcalPer100g));
  const [p100, setP100] = useState(String(initial.proteinPer100g));
  const [c100, setC100] = useState(String(initial.carbsPer100g));
  const [f100, setF100] = useState(String(initial.fatPer100g));
  const [grams, setGrams] = useState(String(initial.grams || 100));
  const [saveToLibrary, setSaveToLibrary] = useState(true);

  const per100 = {
    kcalPer100g: Math.max(0, parseNum(kcal100) || 0),
    proteinPer100g: Math.max(0, parseNum(p100) || 0),
    carbsPer100g: Math.max(0, parseNum(c100) || 0),
    fatPer100g: Math.max(0, parseNum(f100) || 0),
  };
  const portionGrams = Math.max(0, parseNum(grams) || 0);
  const totals = calcMacrosForGrams(per100, portionGrams);

  const canSubmit = name.trim().length > 0 && portionGrams > 0;

  function submit() {
    if (!canSubmit) return;
    onConfirm({ ...initial, name: name.trim(), ...per100, grams: portionGrams, saveToLibrary });
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#E2E5E0] pb-3">
        <h3 className="font-display text-lg font-bold tracking-tight text-[#0E1111]">{title}</h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260] active:bg-[#F5F6F4]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A6260]">
          Food Name
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Tine Skyr Vanilla"
          className="w-full rounded-xl border border-[#D4D9D3] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0E1111] focus:border-[#E64815] focus:outline-none"
        />
      </div>

      <div className="rounded-xl border border-[#E2E5E0] bg-[#F5F6F4] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#5A6260]">
            Portion Size
          </span>
          <div className="flex gap-1.5">
            {[50, 100, 150, 200].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setGrams(String(preset))}
                className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-medium ${
                  parseNum(grams) === preset
                    ? "bg-[#111414] text-white"
                    : "border border-[#D4D9D3] bg-white text-[#5A6260]"
                }`}
              >
                {preset}g
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="decimal"
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            className="w-28 rounded-lg border border-[#D4D9D3] bg-white px-3 py-2 font-mono-num text-base font-semibold text-[#0E1111] focus:border-[#E64815] focus:outline-none"
          />
          <span className="text-sm font-medium text-[#5A6260]">grams</span>
          <div className="ml-auto text-right">
            <div className="font-mono-num text-lg font-bold text-[#0E1111]">{totals.kcal} kcal</div>
            <div className="font-mono-num text-[11px] text-[#5A6260]">
              P {totals.protein}g · C {totals.carbs}g · F {totals.fat}g
            </div>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#5A6260]">
          Per 100g (Editable)
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: "kcal", val: kcal100, set: setKcal100 },
            { label: "Prot g", val: p100, set: setP100 },
            { label: "Carb g", val: c100, set: setC100 },
            { label: "Fat g", val: f100, set: setF100 },
          ].map((field) => (
            <div key={field.label}>
              <label className="mb-1 block text-[11px] font-medium text-[#5A6260]">
                {field.label}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={field.val}
                onChange={(e) => field.set(e.target.value)}
                className="w-full rounded-lg border border-[#D4D9D3] bg-white px-2.5 py-2 font-mono-num text-sm font-semibold text-[#0E1111] focus:border-[#E64815] focus:outline-none"
              />
            </div>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2.5 text-sm text-[#0E1111]">
        <input
          type="checkbox"
          checked={saveToLibrary}
          onChange={(e) => setSaveToLibrary(e.target.checked)}
          className="h-4 w-4 rounded border-[#D4D9D3] accent-[#E64815]"
        />
        Save to my food library for 1-tap reuse
      </label>

      <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-2 pb-1">
      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40"
      >
        <Check className="h-4 w-4" />
        Log {totals.kcal} kcal
      </button>
      </div>
    </form>
  );
}
