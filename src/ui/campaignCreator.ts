import { getAsset, renderPlaceholderSvg } from "../assets/manifest.ts";
import type { AccountRecord, CustomClassSpec, DifficultyId } from "../auth/types.ts";
import { generateRandomSeed, type CampaignManager } from "../campaign/manager.ts";
import {
  BIOME_OPTIONS,
  createDefaultCustomClass,
  CUSTOM_CLASS_BUDGET,
  CUSTOM_CLASS_MAX_STAT,
  DIFFICULTY_OPTIONS,
  isCustomClassUnlocked,
  SKILL_POOL,
  STARTER_CLASSES
} from "../campaign/roster.ts";
import type { BuildCalculator } from "../wasm/bridge.ts";
import { PLAYABLE_RACES } from "./races.ts";

export interface CampaignCreatorProps {
  account: AccountRecord;
  manager: CampaignManager;
  calculator: BuildCalculator;
  onCreated: (nextAccount: AccountRecord) => void;
  onCancel: () => void;
  onOpenSettings: () => void;
}

type CustomStatKey = "vitality" | "endurance" | "guard" | "might" | "agility" | "critSetup";

const CUSTOM_STAT_ROWS: { key: CustomStatKey; label: string; effect: string }[] = [
  { key: "vitality", label: "Vitality", effect: "+8 Max HP / pt" },
  { key: "endurance", label: "Endurance", effect: "+6 Stamina / pt" },
  { key: "guard", label: "Guard", effect: "+2 Armor / pt" },
  { key: "might", label: "Might", effect: "+2 Attack / pt" },
  { key: "agility", label: "Agility", effect: "+2 Agility / pt" },
  { key: "critSetup", label: "Crit Setup", effect: "+2 Crit Setup / pt" }
];

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function mountCampaignCreator(container: HTMLElement, props: CampaignCreatorProps): void {
  const unlocked = isCustomClassUnlocked(props.account.milestones);
  let campaignName = `Expedition ${props.account.milestones.totalRunsAttempted + 1}`;
  let seed = generateRandomSeed();
  let biome = BIOME_OPTIONS[0].id;
  let difficulty: DifficultyId = "oathsworn";
  let raceId = PLAYABLE_RACES[0].assetId;
  let classId = STARTER_CLASSES[0].id;
  let customSpec: CustomClassSpec = createDefaultCustomClass();
  let errorMessage = "";

  const allocatedPoints = (): number =>
    customSpec.vitality +
    customSpec.endurance +
    customSpec.guard +
    customSpec.might +
    customSpec.agility +
    customSpec.critSetup;

  const render = (): void => {
    const usedPoints = allocatedPoints();
    const remainingPoints = CUSTOM_CLASS_BUDGET - usedPoints;
    const statsPreview = props.calculator.computeBuildStats(
      raceId,
      classId,
      classId === "class_custom" ? customSpec : null
    );
    const primarySkills = SKILL_POOL.filter((s) => s.slot === "primary");
    const tacticalSkills = SKILL_POOL.filter((s) => s.slot === "tactical");
    const customAsset = getAsset("class_custom");

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">New Campaign Forge</p>
            <h2 class="font-serif text-2xl font-bold text-zinc-100">Assemble Your Expedition</h2>
          </div>
          <button
            id="creator-cancel-btn"
            type="button"
            class="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
          >
            Back to Hub
          </button>
        </div>

        <form id="campaign-create-form" class="grid grid-cols-1 gap-6 lg:grid-cols-12" novalidate>
          <div class="space-y-6 lg:col-span-8">
            <section class="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">1. World &amp; Seed</h3>
              <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label for="camp-name" class="block text-xs font-medium text-zinc-400">Campaign Name</label>
                  <input
                    id="camp-name"
                    type="text"
                    maxlength="32"
                    value="${escapeHtml(campaignName)}"
                    class="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label for="camp-seed" class="block text-xs font-medium text-zinc-400">World Seed</label>
                  <div class="mt-1.5 flex gap-2">
                    <input
                      id="camp-seed"
                      type="number"
                      min="1"
                      max="999999999"
                      value="${seed}"
                      class="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100 outline-none focus:border-amber-400"
                    />
                    <button
                      id="reroll-seed-btn"
                      type="button"
                      class="shrink-0 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:border-amber-500/60"
                    >
                      Roll
                    </button>
                  </div>
                </div>
              </div>

              <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span class="block text-xs font-medium text-zinc-400">Starting Biome</span>
                  <div class="mt-1.5 grid grid-cols-1 gap-2">
                    ${BIOME_OPTIONS.map(
                      (b) => `
                      <button
                        type="button"
                        data-biome-id="${b.id}"
                        class="flex flex-col rounded-lg border px-3 py-2 text-left transition ${
                          biome === b.id
                            ? "border-amber-500/70 bg-amber-500/15 text-zinc-100"
                            : "border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700"
                        }"
                      >
                        <span class="text-xs font-semibold">${escapeHtml(b.name)}</span>
                        <span class="text-[11px] text-zinc-500">${escapeHtml(b.ruler)}</span>
                      </button>`
                    ).join("")}
                  </div>
                </div>
                <div>
                  <span class="block text-xs font-medium text-zinc-400">Difficulty Tier</span>
                  <div class="mt-1.5 grid grid-cols-1 gap-2">
                    ${DIFFICULTY_OPTIONS.map(
                      (d) => `
                      <button
                        type="button"
                        data-difficulty-id="${d.id}"
                        class="flex flex-col rounded-lg border px-3 py-2 text-left transition ${
                          difficulty === d.id
                            ? "border-amber-500/70 bg-amber-500/15 text-zinc-100"
                            : "border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700"
                        }"
                      >
                        <span class="text-xs font-semibold">${escapeHtml(d.name)}</span>
                        <span class="text-[11px] text-zinc-500">${escapeHtml(d.summary)}</span>
                      </button>`
                    ).join("")}
                  </div>
                </div>
              </div>
            </section>

            <section class="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">2. Lineage (4 Races)</h3>
              <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                ${PLAYABLE_RACES.map((race) => {
                  const asset = getAsset(race.assetId);
                  return `
                    <button
                      type="button"
                      data-race-id="${race.assetId}"
                      class="flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                        raceId === race.assetId
                          ? "border-amber-500/80 bg-amber-500/15"
                          : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                      }"
                    >
                      ${asset ? renderPlaceholderSvg(asset, 40) : ""}
                      <div class="min-w-0">
                        <div class="text-sm font-bold text-zinc-100">${escapeHtml(race.name)}</div>
                        <div class="text-[11px] text-amber-300/90">${escapeHtml(race.epithet)}</div>
                        <div class="mt-1 text-[11px] text-zinc-400">${escapeHtml(race.traits.join(" · "))}</div>
                      </div>
                    </button>`;
                }).join("")}
              </div>
            </section>

            <section class="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">3. Class &amp; Custom Builder</h3>
                ${
                  unlocked
                    ? `<span class="rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">Custom Class Unlocked</span>`
                    : `<button type="button" id="goto-milestone-settings" class="text-[11px] font-medium text-amber-300 underline hover:text-amber-200">How to unlock Custom Class?</button>`
                }
              </div>

              <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                ${STARTER_CLASSES.map((cls) => {
                  const asset = getAsset(cls.id);
                  return `
                    <button
                      type="button"
                      data-class-id="${cls.id}"
                      class="flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                        classId === cls.id
                          ? "border-amber-500/80 bg-amber-500/15"
                          : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                      }"
                    >
                      ${asset ? renderPlaceholderSvg(asset, 38) : ""}
                      <div class="min-w-0">
                        <div class="text-sm font-bold text-zinc-100">${escapeHtml(cls.name)}</div>
                        <div class="text-[11px] text-sky-300">${escapeHtml(cls.role)}</div>
                        <div class="mt-1 text-[11px] text-zinc-400">${escapeHtml(cls.summary)}</div>
                      </div>
                    </button>`;
                }).join("")}

                <button
                  type="button"
                  data-class-id="class_custom"
                  ${unlocked ? "" : "disabled"}
                  class="flex items-start gap-3 rounded-xl border p-3 text-left transition sm:col-span-2 ${
                    !unlocked
                      ? "cursor-not-allowed border-zinc-800/80 bg-zinc-950/40 opacity-60"
                      : classId === "class_custom"
                        ? "border-amber-400 bg-amber-500/15"
                        : "border-amber-500/40 bg-zinc-950/70 hover:border-amber-400/80"
                  }"
                >
                  ${customAsset ? renderPlaceholderSvg(customAsset, 40) : ""}
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-amber-200">Custom Class Builder</span>
                      <span class="rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        unlocked
                          ? "bg-emerald-950 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700"
                      }">
                        ${unlocked ? "Unlocked" : "Milestone Locked"}
                      </span>
                    </div>
                    <p class="mt-1 text-[11px] text-zinc-400">
                      ${
                        unlocked
                          ? "Allocate 10 deterministic stat points and pair any Primary + Tactical skill."
                          : "Locked until you defeat 1 Calamity Boss, complete 1 run, or enable the Dev Toggle in Settings."
                      }
                    </p>
                  </div>
                </button>
              </div>

              ${
                unlocked && classId === "class_custom"
                  ? `
                <div class="mt-4 space-y-4 rounded-xl border border-amber-500/40 bg-zinc-950/80 p-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-amber-300">Custom Class Configuration</span>
                    <span class="font-mono text-xs ${
                      remainingPoints === 0 ? "text-emerald-300" : "text-amber-300"
                    }">
                      Budget: ${usedPoints} / ${CUSTOM_CLASS_BUDGET} (${remainingPoints} left)
                    </span>
                  </div>

                  <div>
                    <label for="custom-class-name" class="block text-xs font-medium text-zinc-400">Custom Class Name</label>
                    <input
                      id="custom-class-name"
                      type="text"
                      maxlength="24"
                      value="${escapeHtml(customSpec.name)}"
                      class="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400"
                    />
                  </div>

                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    ${CUSTOM_STAT_ROWS.map((row) => {
                      const val = customSpec[row.key];
                      return `
                        <div class="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2">
                          <div>
                            <div class="text-xs font-semibold text-zinc-200">${row.label}</div>
                            <div class="text-[10px] text-zinc-500">${row.effect}</div>
                          </div>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              data-stat-dec="${row.key}"
                              ${val <= 0 ? "disabled" : ""}
                              class="h-6 w-6 rounded border border-zinc-700 bg-zinc-950 text-xs font-bold text-zinc-200 disabled:opacity-35"
                            >-</button>
                            <span class="w-4 text-center font-mono text-xs font-bold text-amber-300">${val}</span>
                            <button
                              type="button"
                              data-stat-inc="${row.key}"
                              ${val >= CUSTOM_CLASS_MAX_STAT || remainingPoints <= 0 ? "disabled" : ""}
                              class="h-6 w-6 rounded border border-zinc-700 bg-zinc-950 text-xs font-bold text-zinc-200 disabled:opacity-35"
                            >+</button>
                          </div>
                        </div>`;
                    }).join("")}
                  </div>

                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label for="custom-primary-skill" class="block text-xs font-medium text-zinc-400">Primary Skill</label>
                      <select
                        id="custom-primary-skill"
                        class="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-400"
                      >
                        ${primarySkills
                          .map(
                            (s) =>
                              `<option value="${s.id}" ${customSpec.primarySkill === s.id ? "selected" : ""}>${escapeHtml(s.name)} — ${escapeHtml(s.description)}</option>`
                          )
                          .join("")}
                      </select>
                    </div>
                    <div>
                      <label for="custom-tactical-skill" class="block text-xs font-medium text-zinc-400">Tactical Skill</label>
                      <select
                        id="custom-tactical-skill"
                        class="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-400"
                      >
                        ${tacticalSkills
                          .map(
                            (s) =>
                              `<option value="${s.id}" ${customSpec.tacticalSkill === s.id ? "selected" : ""}>${escapeHtml(s.name)} — ${escapeHtml(s.description)}</option>`
                          )
                          .join("")}
                      </select>
                    </div>
                  </div>
                </div>`
                  : ""
              }
            </section>
          </div>

          <aside class="space-y-4 lg:col-span-4">
            <div class="sticky top-6 rounded-xl border border-zinc-800 bg-zinc-900/85 p-5">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-amber-400">Deterministic Stat Preview</h3>
              ${
                statsPreview.ok
                  ? `
                <div class="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Max HP</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-rose-300">${statsPreview.stats.maxHp}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Stamina</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-amber-300">${statsPreview.stats.maxStamina}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Armor</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-sky-300">${statsPreview.stats.armor}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Attack</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-zinc-100">${statsPreview.stats.attack}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Agility</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-emerald-300">${statsPreview.stats.agility}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Perception</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-indigo-300">${statsPreview.stats.perception}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Crit Setup</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-orange-300">${statsPreview.stats.critSetup}</div>
                  </div>
                  <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5">
                    <div class="text-zinc-500">Hazard Resist</div>
                    <div class="mt-0.5 font-mono text-base font-bold text-lime-300">${statsPreview.stats.hazardResist}%</div>
                  </div>
                </div>`
                  : `<p class="mt-3 text-xs text-amber-300">Complete custom class allocation (${usedPoints}/${CUSTOM_CLASS_BUDGET} pts) to preview stats.</p>`
              }

              ${
                errorMessage
                  ? `<div role="alert" class="mt-4 rounded-lg border border-rose-500/50 bg-rose-950/60 p-3 text-xs text-rose-200">${escapeHtml(errorMessage)}</div>`
                  : ""
              }

              <button
                type="submit"
                class="mt-5 w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400"
              >
                Create Campaign Slot
              </button>
            </div>
          </aside>
        </form>
      </div>
    `;

    container.querySelector("#creator-cancel-btn")?.addEventListener("click", props.onCancel);
    container
      .querySelector("#goto-milestone-settings")
      ?.addEventListener("click", props.onOpenSettings);

    container.querySelector<HTMLInputElement>("#camp-name")?.addEventListener("input", (e) => {
      campaignName = (e.target as HTMLInputElement).value;
    });
    container.querySelector<HTMLInputElement>("#camp-seed")?.addEventListener("input", (e) => {
      seed = Number((e.target as HTMLInputElement).value);
    });
    container.querySelector("#reroll-seed-btn")?.addEventListener("click", () => {
      seed = generateRandomSeed();
      render();
    });

    container.querySelectorAll<HTMLButtonElement>("[data-biome-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        biome = btn.dataset.biomeId ?? biome;
        render();
      });
    });
    container.querySelectorAll<HTMLButtonElement>("[data-difficulty-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        difficulty = (btn.dataset.difficultyId as DifficultyId) ?? difficulty;
        render();
      });
    });
    container.querySelectorAll<HTMLButtonElement>("[data-race-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        raceId = btn.dataset.raceId ?? raceId;
        render();
      });
    });
    container.querySelectorAll<HTMLButtonElement>("[data-class-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextId = btn.dataset.classId;
        if (!nextId || (nextId === "class_custom" && !unlocked)) {
          return;
        }
        classId = nextId;
        errorMessage = "";
        render();
      });
    });

    container
      .querySelector<HTMLInputElement>("#custom-class-name")
      ?.addEventListener("input", (e) => {
        customSpec = { ...customSpec, name: (e.target as HTMLInputElement).value };
      });
    container
      .querySelector<HTMLSelectElement>("#custom-primary-skill")
      ?.addEventListener("change", (e) => {
        customSpec = { ...customSpec, primarySkill: (e.target as HTMLSelectElement).value };
      });
    container
      .querySelector<HTMLSelectElement>("#custom-tactical-skill")
      ?.addEventListener("change", (e) => {
        customSpec = { ...customSpec, tacticalSkill: (e.target as HTMLSelectElement).value };
      });

    container.querySelectorAll<HTMLButtonElement>("[data-stat-inc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.statInc as CustomStatKey;
        if (customSpec[key] < CUSTOM_CLASS_MAX_STAT && allocatedPoints() < CUSTOM_CLASS_BUDGET) {
          customSpec = { ...customSpec, [key]: customSpec[key] + 1 };
          render();
        }
      });
    });
    container.querySelectorAll<HTMLButtonElement>("[data-stat-dec]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.statDec as CustomStatKey;
        if (customSpec[key] > 0) {
          customSpec = { ...customSpec, [key]: customSpec[key] - 1 };
          render();
        }
      });
    });

    container
      .querySelector<HTMLFormElement>("#campaign-create-form")
      ?.addEventListener("submit", (e) => {
        e.preventDefault();
        const result = props.manager.createCampaign(props.account, {
          campaignName,
          seed,
          biome,
          raceId,
          classId,
          customClass: classId === "class_custom" ? customSpec : null,
          difficulty
        });
        if (!result.ok) {
          errorMessage = result.message;
          render();
          return;
        }
        props.onCreated(result.account);
      });
  };

  render();
}
