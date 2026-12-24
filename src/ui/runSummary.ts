import { getAsset, getAssetsByCategory, renderPlaceholderSvg } from "../assets/manifest.ts";
import type { AccountRecord, CampaignSlotRecord, RunHistoryRecord } from "../auth/types.ts";
import { getBiomeName, getClassName, MAX_ACTIVE_CAMPAIGNS } from "../campaign/roster.ts";

export interface RunSummaryProps {
  account: AccountRecord;
  finalSlot: CampaignSlotRecord;
  archivedRun: RunHistoryRecord;
  reason: string;
  newlyUnlockedCustomClass: boolean;
  onReturnToHub: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function mountRunSummary(container: HTMLElement, props: RunSummaryProps): void {
  const { account, finalSlot, archivedRun, reason, newlyUnlockedCustomClass } = props;
  const isVictory = archivedRun.outcome === "victory";
  const raceAsset = getAsset(finalSlot.raceId);
  const classAsset = getAsset(finalSlot.classId);
  const crownAsset = getAsset("ui_crown_milestone");
  const allBosses = getAssetsByCategory("boss");

  container.innerHTML = `
    <div class="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,_rgba(217,164,65,0.14),_transparent_55%)] bg-zinc-950 px-4 py-8 text-zinc-100">
      <main class="w-full max-w-2xl space-y-6 rounded-2xl border ${
        isVictory ? "border-amber-500/50" : "border-rose-500/45"
      } bg-zinc-900/90 p-6 shadow-2xl shadow-black/70 sm:p-8">
        <header class="flex flex-col gap-3 border-b border-zinc-800 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.22em] ${
              isVictory ? "text-amber-400" : "text-rose-400"
            }">
              ${isVictory ? "Expedition Concluded · Victory" : "Death's Door · Fallen"}
            </p>
            <h1 class="mt-1 font-serif text-3xl font-bold text-zinc-50">
              ${escapeHtml(finalSlot.campaignName)}
            </h1>
            <p class="mt-1 text-xs text-zinc-400">${escapeHtml(reason)}</p>
          </div>
          <div class="flex items-center gap-2">
            ${raceAsset ? renderPlaceholderSvg(raceAsset, 44) : ""}
            ${classAsset ? renderPlaceholderSvg(classAsset, 36) : ""}
          </div>
        </header>

        ${
          newlyUnlockedCustomClass
            ? `
          <div class="flex items-center gap-3 rounded-xl border border-amber-400/60 bg-amber-950/40 p-4 text-xs text-amber-100">
            ${crownAsset ? renderPlaceholderSvg(crownAsset, 34) : ""}
            <div>
              <div class="font-bold uppercase tracking-wider text-amber-300">Milestone Reached!</div>
              <p class="mt-0.5 text-amber-200/90">
                The <strong>Custom Class Builder</strong> is now permanently unlocked for <strong>${escapeHtml(account.username)}</strong>.
              </p>
            </div>
          </div>`
            : ""
        }

        <section class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
            <div class="text-[11px] text-zinc-500">Build</div>
            <div class="mt-0.5 text-xs font-bold text-zinc-100">${escapeHtml(getClassName(finalSlot.classId, finalSlot.customClass))}</div>
            <div class="text-[11px] text-amber-300">Level ${finalSlot.level}</div>
          </div>
          <div class="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
            <div class="text-[11px] text-zinc-500">Difficulty &amp; Seed</div>
            <div class="mt-0.5 text-xs font-bold uppercase text-zinc-100">${escapeHtml(finalSlot.difficulty)}</div>
            <div class="font-mono text-[11px] text-zinc-400">#${finalSlot.seed}</div>
          </div>
          <div class="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
            <div class="text-[11px] text-zinc-500">Final Biome</div>
            <div class="mt-0.5 text-xs font-bold text-zinc-100">${escapeHtml(getBiomeName(finalSlot.biome))}</div>
            <div class="text-[11px] text-zinc-400">${finalSlot.exploredTiles?.length ?? 0} tiles charted</div>
          </div>
          <div class="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
            <div class="text-[11px] text-zinc-500">Companions</div>
            <div class="mt-0.5 text-lg font-bold text-emerald-300">${finalSlot.companions.length}</div>
            <div class="text-[11px] text-zinc-400">Active slots: ${account.activeCampaigns.length}/${MAX_ACTIVE_CAMPAIGNS}</div>
          </div>
        </section>

        <section class="space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Calamities Vanquished (${archivedRun.bossesDefeated.length} / 4)
            </h2>
            <span class="text-[11px] text-emerald-300">Archived to Run History &middot; Campaign Slot Freed</span>
          </div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            ${allBosses
              .map((boss) => {
                const slain = archivedRun.bossesDefeated.includes(boss.id);
                return `
                  <div class="flex items-center justify-between rounded-lg border ${
                    slain
                      ? "border-emerald-500/40 bg-emerald-950/25"
                      : "border-zinc-800 bg-zinc-950/60 opacity-65"
                  } px-3 py-2">
                    <div class="flex items-center gap-2.5">
                      ${renderPlaceholderSvg(boss, 30)}
                      <span class="text-xs font-semibold text-zinc-100">${escapeHtml(boss.label)}</span>
                    </div>
                    <span class="text-[10px] font-bold uppercase ${
                      slain ? "text-emerald-300" : "text-zinc-500"
                    }">
                      ${slain ? "Slain" : "Stood"}
                    </span>
                  </div>`;
              })
              .join("")}
          </div>
        </section>

        <footer class="pt-2">
          <button
            id="summary-return-hub-btn"
            type="button"
            class="w-full rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-zinc-950 transition hover:bg-amber-400"
          >
            Return to Campaign Hub (${account.activeCampaigns.length}/${MAX_ACTIVE_CAMPAIGNS} Slots Active)
          </button>
        </footer>
      </main>
    </div>
  `;

  container
    .querySelector<HTMLButtonElement>("#summary-return-hub-btn")
    ?.addEventListener("click", props.onReturnToHub);
}
