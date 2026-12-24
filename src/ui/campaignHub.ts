import { getAsset, getAssetsByCategory, renderPlaceholderSvg } from "../assets/manifest.ts";
import type { AccountRecord, CampaignSlotRecord } from "../auth/types.ts";
import type { CampaignManager } from "../campaign/manager.ts";
import {
  getBiomeName,
  getClassName,
  isCustomClassUnlocked,
  MAX_ACTIVE_CAMPAIGNS
} from "../campaign/roster.ts";
import type { BuildCalculator } from "../wasm/bridge.ts";
import { mountCampaignCreator } from "./campaignCreator.ts";

export interface CampaignHubProps {
  account: AccountRecord;
  wasmStatus: string;
  manager: CampaignManager;
  calculator: BuildCalculator;
  onAccountChanged: (nextAccount: AccountRecord) => void;
  onLaunchCampaign: (slot: CampaignSlotRecord) => void;
  onSignOut: () => void;
}

type HubTab = "campaigns" | "create" | "history" | "settings";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function mountCampaignHub(container: HTMLElement, props: CampaignHubProps): void {
  let account = props.account;
  let activeTab: HubTab = "campaigns";
  let noticeMessage = "";

  const updateAccount = (next: AccountRecord): void => {
    account = next;
    props.onAccountChanged(next);
  };

  const renderCampaignsTab = (): string => {
    const slotsUsed = account.activeCampaigns.length;
    const isFull = slotsUsed >= MAX_ACTIVE_CAMPAIGNS;
    const emptySlotsCount = Math.max(0, MAX_ACTIVE_CAMPAIGNS - slotsUsed);

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-serif text-xl font-bold text-zinc-100">Active Campaign Slots (${slotsUsed} / ${MAX_ACTIVE_CAMPAIGNS})</h2>
            <p class="text-xs text-zinc-400">
              ${
                isFull
                  ? "All 5 campaign slots are occupied. Abandon or delete a slot to forge a new expedition."
                  : "Keep multiple seeded runs active simultaneously or create a fresh expedition."
              }
            </p>
          </div>
          <button
            id="hub-create-btn"
            type="button"
            ${isFull ? "disabled" : ""}
            class="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            ${isFull ? "Slots Full (5/5)" : "+ Create New Campaign"}
          </button>
        </div>

        ${
          noticeMessage
            ? `<div class="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">${escapeHtml(noticeMessage)}</div>`
            : ""
        }

        <div class="grid grid-cols-1 gap-4">
          ${account.activeCampaigns
            .map((slot) => {
              const raceAsset = getAsset(slot.raceId);
              const classAsset = getAsset(slot.classId);
              return `
                <article class="flex flex-col gap-4 rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div class="flex items-start gap-3.5">
                    <div class="flex shrink-0 items-center gap-1.5">
                      ${raceAsset ? renderPlaceholderSvg(raceAsset, 42) : ""}
                      ${classAsset ? renderPlaceholderSvg(classAsset, 32) : ""}
                    </div>
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <h3 class="text-base font-bold text-zinc-100">${escapeHtml(slot.campaignName)}</h3>
                        <span class="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">${escapeHtml(slot.difficulty)}</span>
                        <span class="font-mono text-[11px] text-zinc-500">Seed #${slot.seed}</span>
                      </div>
                      <div class="text-xs text-zinc-300">
                        ${escapeHtml(raceAsset?.label ?? slot.raceId)} &middot; ${escapeHtml(getClassName(slot.classId, slot.customClass))} &middot; Lv ${slot.level} (${slot.exp} EXP)
                      </div>
                      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                        <span>Biome: <strong class="text-zinc-200">${escapeHtml(getBiomeName(slot.biome))}</strong> (${slot.position.x}, ${slot.position.y})</span>
                        <span>HP ${slot.stats.hp}/${slot.stats.maxHp}</span>
                        <span>ST ${slot.stats.stamina}/${slot.stats.maxStamina}</span>
                        <span>Companions: ${slot.companions.length}</span>
                        <span>Bosses: ${slot.bossesDefeated.length}/4</span>
                        <span>Saved ${escapeHtml(formatTimestamp(slot.updatedAtMs))}</span>
                      </div>
                    </div>
                  </div>

                  <div class="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-resume-slot="${slot.slotId}"
                      class="rounded-lg bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      data-abandon-slot="${slot.slotId}"
                      class="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-950/60"
                    >
                      Abandon
                    </button>
                    <button
                      type="button"
                      data-delete-slot="${slot.slotId}"
                      class="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-950/60"
                    >
                      Delete
                    </button>
                  </div>
                </article>`;
            })
            .join("")}

          ${Array.from({ length: emptySlotsCount })
            .map(
              (_, i) => `
              <div class="flex items-center justify-between rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 px-4 py-3.5 text-xs text-zinc-500">
                <span>Empty Campaign Slot ${slotsUsed + i + 1} of ${MAX_ACTIVE_CAMPAIGNS}</span>
                <button
                  type="button"
                  data-open-create="true"
                  class="font-semibold text-amber-400/90 hover:text-amber-300"
                >
                  + Forge Expedition
                </button>
              </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  };

  const renderHistoryTab = (): string => {
    if (account.runHistory.length === 0) {
      return `
        <div class="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
          <h2 class="font-serif text-xl font-bold text-zinc-200">No Archived Runs Yet</h2>
          <p class="mt-2 text-xs text-zinc-400">
            Completed, fallen, or abandoned campaigns move here as read-only chronicles and free up your active campaign slots.
          </p>
        </div>
      `;
    }

    return `
      <div class="space-y-4">
        <div>
          <h2 class="font-serif text-xl font-bold text-zinc-100">Read-Only Run History (${account.runHistory.length})</h2>
          <p class="text-xs text-zinc-400">Permanent local chronicle of past campaigns for ${escapeHtml(account.username)}.</p>
        </div>
        <div class="grid grid-cols-1 gap-3">
          ${account.runHistory
            .map((run) => {
              const raceAsset = getAsset(run.raceId);
              const badgeColor =
                run.outcome === "victory"
                  ? "bg-emerald-950 text-emerald-300 ring-emerald-500/40"
                  : run.outcome === "defeat"
                    ? "bg-rose-950 text-rose-300 ring-rose-500/40"
                    : "bg-zinc-900 text-zinc-300 ring-zinc-700";
              return `
                <article class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/55 p-4">
                  <div class="flex items-center gap-3">
                    ${raceAsset ? renderPlaceholderSvg(raceAsset, 36) : ""}
                    <div>
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-sm font-bold text-zinc-100">${escapeHtml(run.campaignName)}</span>
                        <span class="rounded px-2 py-0.5 text-[10px] font-bold uppercase ring-1 ${badgeColor}">${escapeHtml(run.outcome)}</span>
                        <span class="font-mono text-[11px] text-zinc-500">Seed #${run.seed}</span>
                      </div>
                      <div class="mt-1 text-xs text-zinc-400">
                        ${escapeHtml(raceAsset?.label ?? run.raceId)} &middot; ${escapeHtml(run.classLabel)} &middot; ${escapeHtml(run.difficulty)} &middot; Final Lv ${run.finalLevel} &middot; Bosses: ${run.bossesDefeated.length}/4
                      </div>
                    </div>
                  </div>
                  <div class="text-[11px] text-zinc-500">Archived ${escapeHtml(formatTimestamp(run.endedAtMs))}</div>
                </article>`;
            })
            .join("")}
        </div>
      </div>
    `;
  };

  const renderSettingsTab = (): string => {
    const unlocked = isCustomClassUnlocked(account.milestones);
    const bosses = getAssetsByCategory("boss");
    const crownAsset = getAsset("ui_crown_milestone");

    return `
      <div class="space-y-6">
        <section class="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div class="flex items-start gap-3">
            ${crownAsset ? renderPlaceholderSvg(crownAsset, 40) : ""}
            <div class="flex-1">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-serif text-xl font-bold text-zinc-100">Custom Class Milestone</h2>
                <span class="rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  unlocked
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "bg-zinc-800 text-zinc-400"
                }">
                  ${unlocked ? "Unlocked" : "Locked"}
                </span>
              </div>
              <p class="mt-1.5 text-xs leading-relaxed text-zinc-400">
                <strong>Concrete Unlock Milestone:</strong> Defeat at least <strong>1 Calamity Boss</strong> or complete <strong>1 Campaign Run</strong> on this account to permanently unlock the Custom Class Builder.
              </p>
              <div class="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div class="text-zinc-500">Bosses Defeated</div>
                  <div class="mt-0.5 font-mono text-base font-bold text-zinc-100">${account.milestones.bossesDefeated.length} / 4</div>
                </div>
                <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div class="text-zinc-500">Runs Completed</div>
                  <div class="mt-0.5 font-mono text-base font-bold text-zinc-100">${account.milestones.totalRunsCompleted}</div>
                </div>
                <div class="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div class="text-zinc-500">Runs Attempted</div>
                  <div class="mt-0.5 font-mono text-base font-bold text-zinc-100">${account.milestones.totalRunsAttempted}</div>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            ${bosses
              .map((boss) => {
                const defeated = account.milestones.bossesDefeated.includes(boss.id);
                return `
                  <div class="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                    <div class="flex items-center gap-2.5">
                      ${renderPlaceholderSvg(boss, 32)}
                      <span class="text-xs font-semibold text-zinc-200">${escapeHtml(boss.label)}</span>
                    </div>
                    <span class="text-[11px] font-semibold ${defeated ? "text-emerald-400" : "text-zinc-500"}">
                      ${defeated ? "Slain" : "Undefeated"}
                    </span>
                  </div>`;
              })
              .join("")}
          </div>
        </section>

        <section class="rounded-xl border border-amber-500/35 bg-amber-950/15 p-5">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 class="text-sm font-bold text-amber-200">Developer / Debug Toggle</h3>
              <p class="mt-1 text-xs text-zinc-400">
                Override the Custom Class milestone lock for this account so you can inspect and test the Custom Class Builder immediately.
              </p>
            </div>
            <label class="inline-flex cursor-pointer items-center gap-2.5">
              <input
                id="dev-custom-class-toggle"
                type="checkbox"
                ${account.milestones.devUnlockCustomClass ? "checked" : ""}
                class="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-amber-500"
              />
              <span class="text-xs font-semibold text-zinc-200">
                ${account.milestones.devUnlockCustomClass ? "Enabled" : "Disabled"}
              </span>
            </label>
          </div>
        </section>
      </div>
    `;
  };

  const render = (): void => {
    const slotsFull = account.activeCampaigns.length >= MAX_ACTIVE_CAMPAIGNS;

    container.innerHTML = `
      <div class="min-h-screen bg-zinc-950 text-zinc-100">
        <header class="border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
          <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div class="flex items-center gap-3">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-950/40 font-serif text-lg font-bold text-amber-300">E</div>
              <div>
                <div class="text-sm font-bold tracking-wider uppercase text-zinc-100">Eunioa Campaign Hub</div>
                <div class="text-xs text-zinc-400">
                  Account: <span class="font-semibold text-amber-300">${escapeHtml(account.username)}</span>
                  &middot; Slots: <span class="font-mono text-zinc-200">${account.activeCampaigns.length}/${MAX_ACTIVE_CAMPAIGNS}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <span class="hidden text-xs text-zinc-500 sm:inline">${escapeHtml(props.wasmStatus)}</span>
              <button
                id="hub-sign-out-btn"
                type="button"
                class="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-rose-500/60 hover:text-rose-200"
              >
                Sign Out
              </button>
            </div>
          </div>

          <nav class="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
            <button
              type="button"
              data-hub-tab="campaigns"
              class="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "campaigns"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }"
            >
              Campaigns (${account.activeCampaigns.length}/${MAX_ACTIVE_CAMPAIGNS})
            </button>
            <button
              type="button"
              data-hub-tab="create"
              ${slotsFull ? "disabled" : ""}
              class="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                activeTab === "create"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }"
            >
              Create New
            </button>
            <button
              type="button"
              data-hub-tab="history"
              class="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "history"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }"
            >
              Run History (${account.runHistory.length})
            </button>
            <button
              type="button"
              data-hub-tab="settings"
              class="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "settings"
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40"
                  : "text-zinc-400 hover:text-zinc-200"
              }"
            >
              Milestones &amp; Settings
            </button>
          </nav>
        </header>

        <main id="hub-main" class="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          ${
            activeTab === "campaigns"
              ? renderCampaignsTab()
              : activeTab === "history"
                ? renderHistoryTab()
                : activeTab === "settings"
                  ? renderSettingsTab()
                  : ""
          }
        </main>
      </div>
    `;

    container.querySelector("#hub-sign-out-btn")?.addEventListener("click", props.onSignOut);

    container.querySelectorAll<HTMLButtonElement>("[data-hub-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextTab = btn.dataset.hubTab as HubTab | undefined;
        if (!nextTab || (nextTab === "create" && slotsFull)) {
          return;
        }
        activeTab = nextTab;
        noticeMessage = "";
        render();
      });
    });

    if (activeTab === "create") {
      const mainEl = container.querySelector<HTMLElement>("#hub-main");
      if (mainEl) {
        mountCampaignCreator(mainEl, {
          account,
          manager: props.manager,
          calculator: props.calculator,
          onCreated: (nextAccount) => {
            updateAccount(nextAccount);
            noticeMessage = "New campaign slot forged and saved to your account.";
            activeTab = "campaigns";
            render();
          },
          onCancel: () => {
            activeTab = "campaigns";
            render();
          },
          onOpenSettings: () => {
            activeTab = "settings";
            render();
          }
        });
      }
      return;
    }

    container.querySelector("#hub-create-btn")?.addEventListener("click", () => {
      if (!slotsFull) {
        activeTab = "create";
        noticeMessage = "";
        render();
      }
    });

    container.querySelectorAll<HTMLButtonElement>("[data-open-create]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!slotsFull) {
          activeTab = "create";
          noticeMessage = "";
          render();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-resume-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slotId = btn.dataset.resumeSlot;
        const found = account.activeCampaigns.find((s) => s.slotId === slotId);
        if (found) {
          props.onLaunchCampaign(found);
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-abandon-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slotId = btn.dataset.abandonSlot;
        if (!slotId) {
          return;
        }
        const res = props.manager.abandonCampaign(account, slotId);
        if (res.ok) {
          updateAccount(res.account);
          noticeMessage = "Campaign abandoned, archived in Run History, and slot freed.";
          render();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-delete-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slotId = btn.dataset.deleteSlot;
        if (!slotId) {
          return;
        }
        const res = props.manager.deleteCampaign(account, slotId);
        if (res.ok) {
          updateAccount(res.account);
          noticeMessage = "Campaign slot deleted and freed.";
          render();
        }
      });
    });

    container
      .querySelector<HTMLInputElement>("#dev-custom-class-toggle")
      ?.addEventListener("change", (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        const nextAccount = props.manager.setDevCustomClassUnlock(account, checked);
        updateAccount(nextAccount);
        render();
      });
  };

  render();
}
