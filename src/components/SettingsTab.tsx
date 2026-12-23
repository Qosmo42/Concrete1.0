import { parseNum } from "../lib/macros";
import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  Upload,
} from "lucide-react";
import type { AppData, AppSettings, MacroTargets } from "../types";
import { exportBackupJson, parseBackupJson } from "../lib/storage";
import { toDateKey } from "../lib/date";
import {
  GOAL_LABELS,
  calcTdee,
  settingsCalculate,
  settingsGoalChange,
  settingsKcalChange,
  settingsMacroEdit,
  splitLabel,
} from "../lib/nutrition";
import type { BodyProfile, NutritionGoal } from "../types";

interface SettingsTabProps {
  data: AppData;
  onUpdateSettings: (next: AppSettings) => void;
  onImportData: (next: AppData) => void;
  onClearData: () => void;
}

export function SettingsTab({
  data,
  onUpdateSettings,
  onImportData,
  onClearData,
}: SettingsTabProps) {
  const [showKey, setShowKey] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const { targets, geminiApiKey } = data.settings;
  const caloriesOnly = data.settings.trackingMode === "calories_only";
  const macroKcalSum = Math.round(targets.protein * 4 + targets.carbs * 4 + targets.fat * 9);

  function updateTarget(key: keyof MacroTargets, raw: string) {
    const val = Math.max(0, parseNum(raw) || 0);
    onUpdateSettings(
      key === "kcal"
        ? settingsKcalChange(data.settings, "targets", val)
        : settingsMacroEdit(data.settings, "targets", key, val),
    );
  }

  const goal: NutritionGoal = data.settings.nutritionGoal ?? "custom";
  const body = data.settings.body ?? {};
  const tdee = calcTdee(body);
  const [bodyDraft, setBodyDraft] = useState<Record<string, string>>({});
  function updateBody(key: "weightKg" | "heightCm" | "age", raw: string) {
    setBodyDraft((d) => ({ ...d, [key]: raw }));
    const v = parseNum(raw) || 0;
    const nextBody: BodyProfile = { ...body, [key]: v > 0 ? v : undefined };
    onUpdateSettings({ ...data.settings, body: nextBody });
  }
  function setBodyChoice(patch: Partial<BodyProfile>) {
    onUpdateSettings({ ...data.settings, body: { ...body, ...patch } });
  }
  const pillCls = (active: boolean) =>
    "rounded-[8px] px-1 py-2 text-xs transition-all " +
    (active
      ? "bg-white font-semibold text-[#111414] shadow-[0_1px_2px_rgba(17,20,20,0.06)]"
      : "font-medium text-[#555A58]");
  const inputCls =
    "w-full rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none";

  function handleExport() {
    const json = exportBackupJson(data);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dayzero-backup-${toDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus({ kind: "ok", text: "Backup JSON downloaded." });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);
    try {
      const text = await file.text();
      const restored = parseBackupJson(text);
      onImportData(restored);
      setStatus({
        kind: "ok",
        text: `Restored ${restored.foodLogs.length} food entries, ${restored.foods.length} saved foods, and ${restored.workouts.length} workouts.`,
      });
    } catch (err) {
      setStatus({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not import backup file.",
      });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-[11px]">
      <header className="pb-1">
        <div className="flex items-center gap-1.5">
          <img src="./icons/icon.svg" alt="" className="h-6 w-6 rounded-[6px]" />
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[#555A58]">
            DAYZERO
          </span>
        </div>
        <h1 className="mt-1 font-display text-[23px] leading-tight font-bold tracking-[-0.02em] text-[#111414]">
          Settings
        </h1>
      </header>

      {/* Body Profile */}
      <section className="dz-card space-y-3 p-[15px]" data-testid="body-profile">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Body Profile
          </h2>
          {tdee != null && (
            <span className="font-mono-num text-[11px] text-[#8A8F8D]" data-testid="tdee">
              TDEE {tdee} kcal
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: "weightKg" as const, label: "Weight kg" },
              { key: "heightCm" as const, label: "Height cm" },
              { key: "age" as const, label: "Age" },
            ] as const
          ).map((f) => (
            <div key={f.key} className="min-w-0">
              <label className="mb-1 block text-[11px] font-medium text-[#555A58]">{f.label}</label>
              <input
                type="text"
                inputMode="decimal"
                aria-label={f.label}
                placeholder={f.key === "age" ? "30" : ""}
                value={bodyDraft[f.key] ?? (body[f.key] ? String(body[f.key]).replace(".", ",") : "")}
                onChange={(e) => updateBody(f.key, e.target.value)}
                className={inputCls}
              />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 rounded-[11px] bg-[#E9E6DF] p-[3px]" role="radiogroup" aria-label="Sex">
          {(["male", "female"] as const).map((sx) => (
            <button key={sx} type="button" role="radio" aria-checked={(body.sex ?? "male") === sx}
              onClick={() => setBodyChoice({ sex: sx })} className={pillCls((body.sex ?? "male") === sx)}>
              {sx === "male" ? "Male" : "Female"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 rounded-[11px] bg-[#E9E6DF] p-[3px]" role="radiogroup" aria-label="Activity">
          {(
            [
              { id: "light" as const, label: "Light" },
              { id: "moderate" as const, label: "Moderate" },
              { id: "active" as const, label: "Active" },
              { id: "very_active" as const, label: "Very act." },
            ] as const
          ).map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={(body.activity ?? "moderate") === a.id}
              onClick={() => setBodyChoice({ activity: a.id })} className={pillCls((body.activity ?? "moderate") === a.id)}>
              {a.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={tdee == null}
          onClick={() => onUpdateSettings(settingsCalculate(data.settings))}
          className="w-full rounded-[10px] bg-[#E85D26] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          Calculate targets
        </button>
        {tdee == null && (
          <p className="text-[11px] text-[#8A8F8D]">Add weight and height to calculate.</p>
        )}
      </section>

      {/* Daily Targets */}
      <section className="dz-card space-y-3 p-[15px]">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Daily Nutrition Targets
          </h2>
          {!caloriesOnly && (
            <span className="font-mono-num text-[11px] text-[#8A8F8D]">
              Macros = {macroKcalSum} kcal
            </span>
          )}
        </div>

        <div
          className="grid grid-cols-2 rounded-[11px] bg-[#E9E6DF] p-[3px]"
          role="radiogroup"
          aria-label="Tracking mode"
        >
          {(
            [
              { id: "macros" as const, label: "Calories + Macros" },
              { id: "calories_only" as const, label: "Calories Only" },
            ] as const
          ).map((m) => {
            const active = (data.settings.trackingMode ?? "macros") === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  onUpdateSettings({
                    ...data.settings,
                    trackingMode: m.id === "calories_only" ? "calories_only" : undefined,
                  })
                }
                className={
                  "rounded-[8px] px-2 py-2 text-xs transition-all " +
                  (active
                    ? "bg-white font-semibold text-[#111414] shadow-[0_1px_2px_rgba(17,20,20,0.06)]"
                    : "font-medium text-[#555A58]")
                }
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <div>
          <div className="grid grid-cols-4 rounded-[11px] bg-[#E9E6DF] p-[3px]" role="radiogroup" aria-label="Goal">
            {(["cut", "maintain", "bulk", "custom"] as const).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={goal === g}
                onClick={() => onUpdateSettings(settingsGoalChange(data.settings, g))}
                className={pillCls(goal === g)}>
                {GOAL_LABELS[g]}
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono-num text-[11px] text-[#8A8F8D]" data-testid="goal-split">
            {splitLabel(data.settings.trainingTargets && data.settings.splitTrainingTargets ? data.settings.trainingTargets : targets)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {[
            { key: "kcal" as const, label: "Calories (kcal)" },
            { key: "protein" as const, label: "Protein (g)" },
            { key: "carbs" as const, label: "Carbs (g)" },
            { key: "fat" as const, label: "Fat (g)" },
          ]
            .filter((item) => !caloriesOnly || item.key === "kcal")
            .map((item) => (
              <div key={item.key}>
                <label className="mb-1 block text-xs font-medium text-[#555A58]">{item.label}</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={targets[item.key] || ""}
                  onChange={(e) => updateTarget(item.key, e.target.value)}
                  className="w-full rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-3 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                />
              </div>
            ))}
        </div>
      </section>

      {/* Training Day vs Off Day Targets */}
      <section className="dz-card space-y-3 p-[15px]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
              Training vs. Off-Day Targets
            </h2>
            <p className="mt-0.5 text-xs text-[#555A58]">
              Auto-switches from your weekly calendar &amp; logged sessions.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(data.settings.splitTrainingTargets)}
            onClick={() => {
              const nextEnabled = !data.settings.splitTrainingTargets;
              onUpdateSettings({
                ...data.settings,
                splitTrainingTargets: nextEnabled,
                trainingTargets: data.settings.trainingTargets ?? { ...targets },
                offDayTargets: data.settings.offDayTargets ?? {
                  kcal: Math.max(1200, targets.kcal - 300),
                  protein: targets.protein,
                  carbs: Math.max(60, targets.carbs - 65),
                  fat: targets.fat,
                },
              });
            }}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
              data.settings.splitTrainingTargets ? "bg-[#E85D26]" : "bg-[#D4D2CB]"
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white transition-transform ${
                data.settings.splitTrainingTargets ? "translate-x-5.5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {data.settings.splitTrainingTargets && (
          <div className="space-y-3 border-t border-[rgba(17,20,20,0.085)] pt-3">
            {(
              [
                { group: "trainingTargets" as const, title: "Training Day" },
                { group: "offDayTargets" as const, title: "Off Day" },
              ] as const
            ).map(({ group, title }) => {
              const grp = data.settings[group] ?? targets;
              return (
                <div key={group} className="space-y-2">
                  <div className="text-xs font-semibold text-[#111414]">{title}</div>
                  <div className={caloriesOnly ? "grid grid-cols-2 gap-2" : "grid grid-cols-4 gap-2"}>
                    {(
                      [
                        { key: "kcal" as const, label: "kcal" },
                        { key: "protein" as const, label: "Prot g" },
                        { key: "carbs" as const, label: "Carb g" },
                        { key: "fat" as const, label: "Fat g" },
                      ] as const
                    )
                      .filter((f) => !caloriesOnly || f.key === "kcal")
                      .map((f) => (
                        <div key={f.key}>
                          <label className="mb-1 block text-[11px] font-medium text-[#555A58]">
                            {f.label}
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={grp[f.key] || ""}
                            onChange={(e) => {
                              const val = Math.max(0, parseNum(e.target.value) || 0);
                              onUpdateSettings(
                                f.key === "kcal"
                                  ? settingsKcalChange({ ...data.settings, [group]: grp }, group, val)
                                  : settingsMacroEdit({ ...data.settings, [group]: grp }, group, f.key, val),
                              );
                            }}
                            className="w-full rounded-[8px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-2 py-2 font-mono-num font-semibold text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Gemini API Key */}
      <section className="dz-card space-y-3 p-[15px]">
        <div className="flex items-center gap-2">
          <KeyRound className="h-3.5 w-3.5 text-[#E85D26]" />
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
            Gemini API Key
          </h2>
        </div>

        <div className="flex gap-2">
          <input
            type={showKey ? "text" : "password"}
            value={geminiApiKey}
            onChange={(e) =>
              onUpdateSettings({
                ...data.settings,
                geminiApiKey: e.target.value,
              })
            }
            placeholder="AIza..."
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-[#F5F3EE] px-3 py-2 font-mono-num text-[#111414] focus:border-[#111414] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowKey((s) => !s)}
            aria-label={showKey ? "Hide API key" : "Show API key"}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(17,20,20,0.12)] bg-white text-[#555A58]"
          >
            {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#555A58]">
          Used for nutrition-label photo scans, meal photo estimates, and the &ldquo;What should I eat?&rdquo; coach via Gemini Flash. Saved locally on this phone only.
        </p>
      </section>

      {/* Backup & Restore */}
      <section className="dz-card space-y-3 p-[15px]">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8A8F8D]">
          On-Device Backup
        </h2>
        <p className="text-xs leading-relaxed text-[#555A58]">
          All logs live locally on this device ({data.foodLogs.length} food entries ·{" "}
          {data.foods.length} saved foods · {data.workouts.length} workouts ·{" "}
          {data.fightSessions.length} fight/cond. · {data.savedMeals.length} saved meals).
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center justify-center gap-2 rounded-[10px] bg-[#111414] px-3 py-2.5 text-xs font-semibold text-white active:bg-[#262B2B]"
          >
            <Download className="h-4 w-4" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-[10px] border border-[rgba(17,20,20,0.14)] bg-white px-3 py-2.5 text-xs font-semibold text-[#111414] active:bg-[#EFEDE7]"
          >
            <Upload className="h-4 w-4" />
            Import JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImport(e)}
            className="hidden"
          />
        </div>

        {status && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              status.kind === "ok"
                ? "border-[rgba(136,171,98,0.4)] bg-[rgba(136,171,98,0.12)] text-[#46612B]"
                : "border-[rgba(222,126,93,0.4)] bg-[rgba(222,126,93,0.12)] text-[#9A3412]"
            }`}
          >
            {status.kind === "ok" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <section className="dz-card p-[15px]">
        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="flex w-full items-center justify-center gap-2 rounded-[10px] border border-[rgba(222,126,93,0.4)] bg-[rgba(222,126,93,0.1)] py-2.5 text-xs font-semibold text-[#9A3412]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Local Data
          </button>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[#9A3412]">
              Delete all food logs, saved foods, workouts, and API key from this phone? Export a backup first if needed.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-[10px] border border-[rgba(17,20,20,0.14)] bg-white py-2.5 text-xs font-semibold text-[#111414]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearData();
                  setConfirmClear(false);
                  setStatus({ kind: "ok", text: "All local data cleared." });
                }}
                className="rounded-[10px] bg-[#C2410C] py-2.5 text-xs font-semibold text-white"
              >
                Confirm Clear
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
