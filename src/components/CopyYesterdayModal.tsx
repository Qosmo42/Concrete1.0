import { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { FoodLogEntry } from "../types";
import { formatShortDate } from "../lib/date";
import { sumDailyMacros } from "../lib/macros";

interface CopyYesterdayModalProps {
  yesterdayDate: string;
  entries: FoodLogEntry[];
  onClose: () => void;
  onCopyEntries: (selected: FoodLogEntry[]) => void;
}

export function CopyYesterdayModal({
  yesterdayDate,
  entries,
  onClose,
  onCopyEntries,
}: CopyYesterdayModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(entries.map((e) => e.id))
  );

  function toggle(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const chosen = entries.filter((e) => selectedIds.has(e.id));
  const totals = sumDailyMacros(chosen);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[90dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E5E0] pb-3">
          <div>
            <h3 className="font-display text-lg font-bold tracking-tight text-[#0E1111]">
              Copy Yesterday
            </h3>
            <div className="text-xs text-[#5A6260]">{formatShortDate(yesterdayDate)}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {entries.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#D4D9D3] bg-[#F9FAF8] px-4 py-8 text-center">
            <Copy className="mx-auto h-6 w-6 text-[#7D8582]" />
            <div className="mt-2 text-sm font-semibold text-[#0E1111]">
              Nothing logged on {formatShortDate(yesterdayDate)}
            </div>
            <p className="mt-1 text-xs text-[#5A6260]">
              Once you have entries from the previous day, you can copy all or selected items here in 1 tap.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#5A6260]">
                {chosen.length} of {entries.length} selected · {totals.kcal} kcal
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.size === entries.length
                      ? new Set()
                      : new Set(entries.map((e) => e.id))
                  )
                }
                className="font-semibold text-[#E64815]"
              >
                {selectedIds.size === entries.length ? "Uncheck all" : "Select all"}
              </button>
            </div>

            <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-xl border border-[#E2E5E0]">
              {entries.map((e) => {
                const checked = selectedIds.has(e.id);
                return (
                  <label
                    key={e.id}
                    className="flex cursor-pointer items-center gap-3 px-3.5 py-3 active:bg-[#F5F6F4]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(e.id)}
                      className="h-4 w-4 rounded border-[#D4D9D3] accent-[#E64815]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-[#0E1111]">{e.name}</div>
                      <div className="font-mono-num text-[11px] text-[#5A6260]">
                        {e.grams}g · P {e.protein}g · C {e.carbs}g · F {e.fat}g
                      </div>
                    </div>
                    <span className="shrink-0 font-mono-num text-sm font-bold text-[#0E1111]">
                      {e.kcal}
                      <span className="ml-0.5 text-[11px] font-normal text-[#5A6260]">kcal</span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-2 pb-1">
              <button
                type="button"
                disabled={chosen.length === 0}
                onClick={() => {
                  onCopyEntries(chosen);
                  onClose();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                Copy Selected ({chosen.length}) · {totals.kcal} kcal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
