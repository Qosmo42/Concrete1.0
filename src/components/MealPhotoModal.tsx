import { useRef, useState } from "react";
import { AlertCircle, Camera, Check, Loader2, Settings, X } from "lucide-react";
import { resizeImageFileToJpegBase64 } from "../lib/imageResize";
import { scanMealPhoto, type MealItem } from "../lib/gemini";
import { calcMacrosForGrams, parseNum } from "../lib/macros";
import { BASIS_LABEL, mealTotals, withItemKcal, withTotalKcal } from "../lib/meal";

interface EditableItem extends MealItem {
  key: string;
  gramsText: string;
  /** Non-empty when the user typed this item's kcal directly. */
  kcalText: string;
}

interface MealPhotoModalProps {
  geminiApiKey: string;
  onClose: () => void;
  onOpenSettings: () => void;
  onLogMeal: (items: MealItem[], saveAsMealName?: string) => void;
}

export function MealPhotoModal({ geminiApiKey, onClose, onOpenSettings, onLogMeal }: MealPhotoModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [saveAsMeal, setSaveAsMeal] = useState(false);
  const [items, setItems] = useState<EditableItem[] | null>(null);
  const [totalText, setTotalText] = useState("");
  const hasKey = geminiApiKey.trim().length > 0;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      const b64 = await resizeImageFileToJpegBase64(file, 1000, 0.82);
      const res = await scanMealPhoto(geminiApiKey, b64, note);
      setTitle(res.mealTitle);
      setItems(res.items.map((it, i) => ({ ...it, key: `${i}-${it.name}`, gramsText: String(it.grams), kcalText: "" })));
      setTotalText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the meal photo.");
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const perItem = (items ?? []).map((it) => {
    const withGrams = { ...it, grams: Math.max(0, parseNum(it.gramsText) || 0) };
    const k = parseNum(it.kcalText);
    return it.kcalText.trim() !== "" && Number.isFinite(k) ? withItemKcal(withGrams, k) : withGrams;
  });
  const totalOverride = parseNum(totalText);
  const live = totalText.trim() !== "" && Number.isFinite(totalOverride) ? withTotalKcal(perItem, totalOverride) : perItem;
  const totals = mealTotals(live);

  const totalActive = totalText.trim() !== "";

  /** Bakes the current on-screen kcal (typed item kcal or total override) into each item's density. */
  function baked(p: EditableItem, i: number): EditableItem {
    const cur = live[i];
    if (!cur) return p;
    if (totalActive || p.kcalText.trim() !== "") return { ...p, kcalPer100g: cur.kcalPer100g, kcalText: "" };
    return p;
  }

  function editGrams(idx: number, v: string) {
    setTotalText("");
    // Scale proportionally from the item's current kcal density (keeps any typed kcal or total override).
    setItems((prev) => prev && prev.map((p, i) => (i === idx ? { ...baked(p, i), gramsText: v } : totalActive ? baked(p, i) : p)));
  }

  function editKcal(idx: number, v: string) {
    setTotalText("");
    setItems((prev) => prev && prev.map((p, i) => (i === idx ? { ...p, kcalText: v } : totalActive ? baked(p, i) : p)));
  }
  const canLog = live.some((it) => it.grams > 0);

  function submit() {
    if (!canLog) return;
    onLogMeal(live.filter((it) => it.grams > 0).map(({ key: _k, gramsText: _g, kcalText: _c, ...rest }) => rest), saveAsMeal ? (title.trim() || "Saved Meal") : undefined);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white px-4 pt-4 pb-6 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E5E0] pb-3">
          <h3 className="font-display text-lg font-bold tracking-tight text-[#0E1111]">
            {items ? "Confirm Meal" : "Meal Photo"}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!items ? (
          <div className="mt-4 space-y-3">
            {!hasKey ? (
              <div className="space-y-3 rounded-xl border border-[#E2E5E0] bg-[#F5F6F4] p-4">
                <div className="text-sm font-semibold text-[#0E1111]">Gemini API key required</div>
                <p className="text-xs leading-relaxed text-[#5A6260]">Add your Google AI Studio key in Settings to break a meal photo into items and macros.</p>
                <button type="button" onClick={() => { onClose(); onOpenSettings(); }} className="inline-flex items-center gap-2 rounded-lg bg-[#111414] px-3.5 py-2.5 text-xs font-semibold text-white">
                  <Settings className="h-3.5 w-3.5" /> Open Settings
                </button>
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#5A6260]">Weights (optional)</label>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={2}
                    placeholder="e.g. 200g raw chicken, 80g dry rice, 1 tbsp oil. Leave blank if eating out"
                    className="w-full resize-none rounded-xl border border-[#D4D9D3] bg-white px-3.5 py-2.5 text-sm text-[#0E1111] placeholder:text-[#7D8582] focus:border-[#E64815] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#5A6260]">Raw or dry weights you type are used as-is. Anything else is estimated from the photo.</p>
                </div>
                <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={(e) => void handleFile(e)} className="hidden" />
                <button type="button" disabled={loading} onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-4 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-60">
                  {loading ? (<><Loader2 className="h-4 w-4 animate-spin" /> Reading meal...</>) : (<><Camera className="h-4 w-4" /> Take or Choose Meal Photo</>)}
                </button>
              </>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F2C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span>
              </div>
            )}
          </div>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="mt-3 space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Meal title"
              className="w-full rounded-xl border border-[#D4D9D3] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0E1111] focus:border-[#E64815] focus:outline-none"
            />
            <div className="flex items-center justify-between rounded-xl bg-[#111414] px-3.5 py-3 text-white">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9BA3A0]">Meal total</span>
                {totalText.trim() !== "" && (
                  <button type="button" onClick={() => setTotalText("")} className="mt-1 text-[11px] font-semibold text-[#E85D26]">Reset total</button>
                )}
              </div>
              <div className="text-right">
                <div className="flex items-baseline justify-end gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Total kcal"
                    data-testid="meal-total-kcal"
                    value={totalText !== "" ? totalText : String(totals.kcal)}
                    onChange={(e) => setTotalText(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="w-24 rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-right font-display text-2xl leading-none font-extrabold tabular-nums text-white focus:border-[#E85D26] focus:outline-none"
                    style={{ fontSize: 24 }}
                  />
                  <span className="font-mono-num text-xs font-medium text-[#9BA3A0]">kcal</span>
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-[#9BA3A0]">P {totals.protein}g · C {totals.carbs}g · F {totals.fat}g</div>
              </div>
            </div>

            <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-xl border border-[#E2E5E0]">
              {live.map((it, idx) => {
                const m = calcMacrosForGrams(it, it.grams);
                return (
                  <div key={it.key} className="px-3 py-2.5">
                    <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[#0E1111]">{it.name}</span>
                        <span className={`shrink-0 rounded px-1.5 py-px font-mono-num text-[10px] font-semibold ${it.basis === "est" ? "bg-[#ECEFF2] text-[#5A6260]" : "bg-[#FFF1EC] text-[#C23B0E]"}`}>{BASIS_LABEL[it.basis]}</span>
                      </div>
                      <div className="mt-0.5 truncate font-mono-num text-[11px] whitespace-nowrap text-[#5A6260]">P {m.protein} · C {m.carbs} · F {m.fat}</div>
                    </div>
                      <button type="button" aria-label={`Remove ${it.name}`} onClick={() => { setTotalText(""); setItems((prev) => prev && prev.filter((_, i) => i !== idx)); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7D8582] active:text-[#C81E1E]">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="flex min-w-0 items-center gap-1.5 rounded-lg border border-[#D4D9D3] bg-[#F9FAF8] px-2 focus-within:border-[#E64815] focus-within:bg-white">
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`${it.name} grams`}
                          value={items[idx].gramsText}
                          onChange={(e) => editGrams(idx, e.target.value)}
                          className="min-w-0 flex-1 bg-transparent py-1.5 text-right font-mono-num font-semibold text-[#0E1111] focus:outline-none"
                          style={{ fontSize: 16 }}
                        />
                        <span className="shrink-0 text-xs text-[#5A6260]">g</span>
                      </label>
                      <label className={`flex min-w-0 items-center gap-1.5 rounded-lg border px-2 focus-within:border-[#E64815] focus-within:bg-white ${!totalActive && items[idx].kcalText.trim() !== "" ? "border-[#E85D26] bg-[#FFF5F0]" : "border-[#D4D9D3] bg-[#F9FAF8]"}`}>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`${it.name} kcal`}
                          value={!totalActive && items[idx].kcalText !== "" ? items[idx].kcalText : String(m.kcal)}
                          onChange={(e) => editKcal(idx, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="min-w-0 flex-1 bg-transparent py-1.5 text-right font-mono-num font-semibold text-[#0E1111] focus:outline-none"
                          style={{ fontSize: 16 }}
                        />
                        <span className="shrink-0 text-xs text-[#5A6260]">kcal</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-[#0E1111]">
              <input
                type="checkbox"
                checked={saveAsMeal}
                onChange={(e) => setSaveAsMeal(e.target.checked)}
                className="h-4 w-4 rounded border-[#D4D9D3] accent-[#E64815]"
              />
              Also save as a reusable Saved Meal
            </label>

            <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-2 pb-1">
              <button type="submit" disabled={!canLog} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40">
                <Check className="h-4 w-4" /> Log Meal · {totals.kcal} kcal
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
