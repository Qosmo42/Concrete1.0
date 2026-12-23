import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import {
  EXERCISE_LIBRARY,
  getMuscleGroupForExercise,
  getMuscleGroupLabel,
  getTrackingTypeShortLabel,
  inferTrackingType,
  MUSCLE_GROUPS,
  TRACKING_TYPE_OPTIONS,
  type ExerciseTrackingType,
  type MuscleGroup,
} from "../lib/exercises";
import { normalizeExerciseName } from "../lib/gym";
import { MuscleIcon } from "./MuscleIcon";

interface ExercisePickerPanelProps {
  recentNames?: string[];
  customExerciseTypes?: Record<string, ExerciseTrackingType>;
  onPick: (
    exerciseName: string,
    category?: MuscleGroup,
    trackingType?: ExerciseTrackingType
  ) => void;
  autoFocus?: boolean;
  submitLabel?: string;
}

export function ExercisePickerPanel({
  recentNames = [],
  customExerciseTypes,
  onPick,
  autoFocus = false,
  submitLabel = "Add",
}: ExercisePickerPanelProps) {
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<MuscleGroup | "all">("all");
  const [customTypeOverride, setCustomTypeOverride] = useState<ExerciseTrackingType | null>(null);

  // Reset manual chip override whenever query is cleared
  useEffect(() => {
    if (!query.trim()) {
      setCustomTypeOverride(null);
    }
  }, [query]);

  const inferredCustomType = useMemo<ExerciseTrackingType>(() => {
    const clean = query.trim();
    if (!clean) return activeGroup === "cardio" ? "cardio" : "weighted";
    return inferTrackingType(
      clean,
      activeGroup === "cardio" ? "cardio" : undefined,
      customExerciseTypes
    );
  }, [query, activeGroup, customExerciseTypes]);

  const selectedCustomType = customTypeOverride ?? inferredCustomType;

  const combined = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      name: string;
      group: MuscleGroup;
      trackingType: ExerciseTrackingType;
      isRecent?: boolean;
    }> = [];

    for (const r of recentNames) {
      const k = normalizeExerciseName(r);
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push({
          name: r,
          group: getMuscleGroupForExercise(r),
          trackingType: inferTrackingType(r, undefined, customExerciseTypes),
          isRecent: true,
        });
      }
    }
    for (const item of EXERCISE_LIBRARY) {
      const k = normalizeExerciseName(item.name);
      if (!seen.has(k)) {
        seen.add(k);
        list.push({
          name: item.name,
          group: item.group,
          trackingType: customExerciseTypes?.[k] ?? item.trackingType,
        });
      }
    }
    return list;
  }, [recentNames, customExerciseTypes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combined.filter((item) => {
      if (activeGroup !== "all" && item.group !== activeGroup) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.group.includes(q)) return false;
      return true;
    });
  }, [combined, activeGroup, query]);

  const hasExactMatch = useMemo(() => {
    const q = normalizeExerciseName(query);
    if (!q) return false;
    return combined.some((item) => normalizeExerciseName(item.name) === q);
  }, [combined, query]);

  function handleCustomAdd(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    const category = selectedCustomType === "cardio" ? "cardio" : undefined;
    onPick(clean, category, selectedCustomType);
    setQuery("");
    setCustomTypeOverride(null);
  }

  return (
    <div className="w-full max-w-full space-y-3 overflow-x-hidden">
      {/* Search / Custom input + Add button (strict min-w-0 so Add never clips at 375px) */}
      <div className="flex w-full min-w-0 items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCustomTypeOverride(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleCustomAdd();
            }
          }}
          placeholder="Search 150+ exercises or type custom..."
          autoFocus={autoFocus}
          className="min-w-0 flex-1 rounded-xl border border-[rgba(17,20,20,0.14)] bg-white px-3 py-2.5 text-[16px] text-[#111414] focus:border-[#E85D26] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => handleCustomAdd()}
          disabled={!query.trim()}
          className="shrink-0 rounded-xl bg-[#E85D26] px-4 py-2.5 text-sm font-semibold text-white active:bg-[#D14F1C] disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>

      {/* Custom Exercise Tracking Type Chips (shown whenever typing a name) */}
      {query.trim().length > 0 && !hasExactMatch && (
        <div
          data-testid="custom-type-selector"
          className="rounded-xl border border-[rgba(17,20,20,0.085)] bg-[#F5F3EE] p-2.5"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#555A58]">
            <span>Custom type for “{query.trim()}”</span>
            <span className="font-mono-num text-[10px] uppercase tracking-[0.06em] text-[#8A8F8D]">
              {customTypeOverride ? "Selected" : "Auto"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TRACKING_TYPE_OPTIONS.map((opt) => {
              const active = selectedCustomType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`custom-type-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => setCustomTypeOverride(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                    active
                      ? "bg-[#111414] text-white"
                      : "border border-[rgba(17,20,20,0.10)] bg-white text-[#555A58]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Muscle Group Filter Pills (flex-wrap, zero horizontal page overflow) */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveGroup("all")}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            activeGroup === "all"
              ? "bg-[#111414] text-white"
              : "border border-[rgba(17,20,20,0.085)] bg-[#F5F3EE] text-[#111414]"
          }`}
        >
          All ({combined.length})
        </button>
        {MUSCLE_GROUPS.map((g) => {
          const active = activeGroup === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setActiveGroup(g.id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#111414] text-white"
                  : "border border-[rgba(17,20,20,0.085)] bg-[#F5F3EE] text-[#111414]"
              }`}
            >
              <MuscleIcon group={g.id} className="h-3.5 w-3.5 shrink-0" />
              {g.short}
            </button>
          );
        })}
      </div>

      {/* Exercise List with Muscle Icons */}
      <div className="max-h-64 divide-y divide-[rgba(17,20,20,0.07)] overflow-y-auto rounded-xl border border-[rgba(17,20,20,0.085)] bg-white">
        {filtered.length === 0 ? (
          <div className="px-3.5 py-5 text-center text-xs text-[#555A58]">
            No library match — tap <strong>{submitLabel}</strong> above to add "{query.trim()}" as{" "}
            <strong>{getTrackingTypeShortLabel(selectedCustomType)}</strong>.
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => {
                onPick(
                  item.name,
                  item.group === "cardio" ? "cardio" : undefined,
                  item.trackingType
                );
                setQuery("");
                setCustomTypeOverride(null);
              }}
              className="flex w-full min-w-0 items-center justify-between gap-2 px-3 py-2.5 text-left active:bg-[#F5F3EE]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F5F3EE] text-[#555A58]">
                  <MuscleIcon group={item.group} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-[#111414]">{item.name}</div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8A8F8D]">
                    <span>{getMuscleGroupLabel(item.group)}</span>
                    {item.trackingType !== "weighted" && item.trackingType !== "cardio" && (
                      <span className="rounded bg-[#EFEDE7] px-1.5 py-0.5 text-[10px] font-semibold text-[#555A58]">
                        {getTrackingTypeShortLabel(item.trackingType)}
                      </span>
                    )}
                    {item.isRecent && <span>· Recent</span>}
                  </div>
                </div>
              </div>
              <Plus className="h-4 w-4 shrink-0 text-[#E85D26]" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
