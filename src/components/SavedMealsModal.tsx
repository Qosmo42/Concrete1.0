import { useState } from "react";
import { Check, Plus, Trash2, UtensilsCrossed, X } from "lucide-react";
import type { FoodItem, FoodLogEntry, SavedMeal, SavedMealItem } from "../types";
import { makeId } from "../lib/date";
import { calcMacrosForGrams, parseNum, round1 } from "../lib/macros";

interface SavedMealsModalProps {
  savedMeals: SavedMeal[];
  savedFoods: FoodItem[];
  todayEntries: FoodLogEntry[];
  initialMode?: "list" | "from_today" | "create";
  onClose: () => void;
  onLogSavedMeal: (meal: SavedMeal) => void;
  onSaveMeal: (meal: SavedMeal) => void;
  onDeleteSavedMeal: (mealId: string) => void;
}

function mealSummary(items: SavedMealItem[]) {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const it of items) {
    const m = calcMacrosForGrams(it, it.grams);
    kcal += m.kcal;
    protein += m.protein;
    carbs += m.carbs;
    fat += m.fat;
  }
  return {
    kcal: Math.round(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
  };
}

function entryToMealItem(e: FoodLogEntry): SavedMealItem {
  const g = Math.max(1, e.grams || 100);
  const factor = 100 / g;
  return {
    id: makeId("smi"),
    name: e.name,
    grams: g,
    kcalPer100g: e.kcalPer100g ?? Math.round(e.kcal * factor),
    proteinPer100g: e.proteinPer100g ?? round1(e.protein * factor),
    carbsPer100g: e.carbsPer100g ?? round1(e.carbs * factor),
    fatPer100g: e.fatPer100g ?? round1(e.fat * factor),
  };
}

export function SavedMealsModal({
  savedMeals,
  savedFoods,
  todayEntries,
  initialMode = "list",
  onClose,
  onLogSavedMeal,
  onSaveMeal,
  onDeleteSavedMeal,
}: SavedMealsModalProps) {
  const [creating, setCreating] = useState(initialMode !== "list");
  const [mealName, setMealName] = useState("");
  const [draftItems, setDraftItems] = useState<SavedMealItem[]>(() =>
    initialMode === "from_today" ? todayEntries.map(entryToMealItem) : []
  );

  // Quick manual item row inside builder
  const [itemName, setItemName] = useState("");
  const [itemGrams, setItemGrams] = useState("100");
  const [itemKcal, setItemKcal] = useState("");
  const [itemP, setItemP] = useState("");
  const [itemC, setItemC] = useState("");
  const [itemF, setItemF] = useState("");

  function addManualItem() {
    const clean = itemName.trim();
    const g = Math.max(1, parseNum(itemGrams) || 0);
    if (!clean || g <= 0) return;
    setDraftItems((prev) => [
      ...prev,
      {
        id: makeId("smi"),
        name: clean,
        grams: g,
        kcalPer100g: Math.round(Math.max(0, parseNum(itemKcal) || 0)),
        proteinPer100g: round1(Math.max(0, parseNum(itemP) || 0)),
        carbsPer100g: round1(Math.max(0, parseNum(itemC) || 0)),
        fatPer100g: round1(Math.max(0, parseNum(itemF) || 0)),
      },
    ]);
    setItemName("");
    setItemGrams("100");
    setItemKcal("");
    setItemP("");
    setItemC("");
    setItemF("");
  }

  function addFromLibrary(f: FoodItem) {
    setDraftItems((prev) => [
      ...prev,
      {
        id: makeId("smi"),
        name: f.name,
        grams: f.defaultGrams || 100,
        kcalPer100g: f.kcalPer100g,
        proteinPer100g: f.proteinPer100g,
        carbsPer100g: f.carbsPer100g,
        fatPer100g: f.fatPer100g,
      },
    ]);
  }

  function handleSaveMeal(e: React.FormEvent) {
    e.preventDefault();
    if (!mealName.trim() || draftItems.length === 0) return;
    onSaveMeal({
      id: makeId("meal"),
      name: mealName.trim(),
      items: draftItems,
      updatedAt: new Date().toISOString(),
    });
    setMealName("");
    setDraftItems([]);
    setCreating(false);
  }

  const draftTotals = mealSummary(draftItems);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E5E0] pb-3">
          <h3 className="font-display text-lg font-bold tracking-tight text-[#0E1111]">
            {creating ? "Create Saved Meal" : "Saved Meals"}
          </h3>
          <button
            type="button"
            onClick={creating ? () => setCreating(false) : onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!creating ? (
          <div className="mt-4 space-y-3">
            {savedMeals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4D9D3] bg-[#F9FAF8] px-4 py-8 text-center">
                <UtensilsCrossed className="mx-auto h-6 w-6 text-[#7D8582]" />
                <div className="mt-2 text-sm font-semibold text-[#0E1111]">No saved meals yet</div>
                <p className="mt-1 text-xs text-[#5A6260]">
                  Save combos like "Morning Oats" or "Post-Gym Bowl" to log them in 1 tap.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-xl border border-[#E2E5E0]">
                {savedMeals.map((meal) => {
                  const sum = mealSummary(meal.items);
                  return (
                    <div key={meal.id} className="p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#0E1111]">
                            {meal.name}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-[#5A6260]">
                            {meal.items.map((i) => `${i.name} (${i.grams}g)`).join(" · ")}
                          </div>
                          <div className="mt-1.5 font-mono-num text-[11px] font-medium text-[#0E1111]">
                            {sum.kcal} kcal · P {sum.protein}g · C {sum.carbs}g · F {sum.fat}g
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onLogSavedMeal(meal);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#E64815] px-3 py-2 text-xs font-semibold text-white active:bg-[#CC3E10]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Log
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSavedMeal(meal.id)}
                            aria-label={`Delete ${meal.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7D8582] active:text-[#C81E1E]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setDraftItems([]);
                  setCreating(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111414] px-4 py-3 text-xs font-semibold text-white active:bg-[#262B2B]"
              >
                <Plus className="h-4 w-4" />
                Build New Meal
              </button>
              {todayEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftItems(todayEntries.map(entryToMealItem));
                    setCreating(true);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4D9D3] bg-[#F5F6F4] px-4 py-3 text-xs font-semibold text-[#0E1111]"
                >
                  Save Today's Log ({todayEntries.length})
                </button>
              )}
            </div>
          </div>
        ) : (
          <form noValidate onSubmit={handleSaveMeal} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A6260]">
                Meal Name
              </label>
              <input
                type="text"
                value={mealName}
                onChange={(e) => setMealName(e.target.value)}
                placeholder="e.g. Morning Oats, Post-Gym Bowl"
                className="w-full rounded-xl border border-[#D4D9D3] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0E1111] focus:border-[#E64815] focus:outline-none"
              />
            </div>

            {draftItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl bg-[#111414] px-3 py-2 text-white">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA3A0]">
                    Meal Total ({draftItems.length} items)
                  </span>
                  <span className="font-mono-num text-xs font-bold">
                    {draftTotals.kcal} kcal · P {draftTotals.protein}g
                  </span>
                </div>
                <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-xl border border-[#E2E5E0]">
                  {draftItems.map((it, idx) => (
                    <div key={it.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#0E1111]">
                          {it.name}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#5A6260]">
                          {it.grams}g · {calcMacrosForGrams(it, it.grams).kcal} kcal
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove ${it.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7D8582]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {savedFoods.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
                  Tap to Add from Saved Foods
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedFoods.slice(0, 8).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => addFromLibrary(f)}
                      className="rounded-lg border border-[#E2E5E0] bg-[#F5F6F4] px-2.5 py-1.5 text-xs font-medium text-[#0E1111] active:bg-[#111414] active:text-white"
                    >
                      + {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Add Custom Item */}
            <div className="space-y-2 rounded-xl border border-[#E2E5E0] bg-[#F9FAF8] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6260]">
                Add Custom Item (per 100g)
              </div>
              <div className="grid grid-cols-[1fr_76px] gap-2">
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Food name"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2.5 py-1.5 text-xs text-[#0E1111]"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={itemGrams}
                  onChange={(e) => setItemGrams(e.target.value)}
                  placeholder="Grams"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2 py-1.5 font-mono-num text-xs text-[#0E1111]"
                />
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                <input
                  type="text"
                  inputMode="decimal"
                  value={itemKcal}
                  onChange={(e) => setItemKcal(e.target.value)}
                  placeholder="kcal/100"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2 py-1.5 font-mono-num text-xs"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={itemP}
                  onChange={(e) => setItemP(e.target.value)}
                  placeholder="P/100"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2 py-1.5 font-mono-num text-xs"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={itemC}
                  onChange={(e) => setItemC(e.target.value)}
                  placeholder="C/100"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2 py-1.5 font-mono-num text-xs"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={itemF}
                  onChange={(e) => setItemF(e.target.value)}
                  placeholder="F/100"
                  className="rounded-lg border border-[#D4D9D3] bg-white px-2 py-1.5 font-mono-num text-xs"
                />
              </div>
              <button
                type="button"
                onClick={addManualItem}
                disabled={!itemName.trim()}
                className="w-full rounded-lg bg-[#111414] py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                + Add Item to Meal
              </button>
            </div>

            <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-2 pb-1">
              <button
                type="submit"
                disabled={!mealName.trim() || draftItems.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                Save Meal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
