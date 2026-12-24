import type { AuthService } from "../auth/service.ts";
import type {
  AccountRecord,
  CampaignSlotRecord,
  CustomClassSpec,
  DifficultyId,
  RunHistoryRecord
} from "../auth/types.ts";
import type { BuildCalculator } from "../wasm/bridge.ts";
import {
  BIOME_OPTIONS,
  getClassName,
  isCustomClassUnlocked,
  MAX_ACTIVE_CAMPAIGNS
} from "./roster.ts";

export interface CreateCampaignInput {
  campaignName: string;
  seed: number;
  biome: string;
  raceId: string;
  classId: string;
  customClass: CustomClassSpec | null;
  difficulty: DifficultyId;
  nowMs?: number;
}

export type CampaignActionResult<T> =
  | { ok: true; data: T; account: AccountRecord }
  | { ok: false; code: string; message: string };

function mapCampaignError(code: string): string {
  switch (code) {
    case "max_active_campaigns_reached":
      return "All 5 active campaign slots are full. Abandon or delete a slot to start a new run.";
    case "invalid_campaign_name":
      return "Campaign name must be between 2 and 32 characters.";
    case "invalid_biome":
      return "Select a valid starting biome.";
    case "custom_class_locked":
      return "Custom Class is locked until you defeat 1 Calamity Boss, complete a run, or enable the Dev Unlock toggle in Settings.";
    case "invalid_custom_class_name":
      return "Custom class name must be 3-24 letters, digits, spaces, '-' or '_'.";
    case "invalid_stat_budget":
      return "Allocate all 10 custom class stat points before forging the campaign.";
    case "stat_allocation_exceeded":
      return "No single custom class stat may exceed 5 points.";
    case "invalid_skill_selection":
      return "Choose one valid primary skill and one tactical skill.";
    case "slot_not_found":
      return "Campaign slot could not be found.";
    default:
      return "Unable to update campaign slot.";
  }
}

export function generateRandomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] % 899_999_999) + 100_000_000;
}

export class CampaignManager {
  private readonly authService: AuthService;
  private readonly calculator: BuildCalculator;

  constructor(authService: AuthService, calculator: BuildCalculator) {
    this.authService = authService;
    this.calculator = calculator;
  }

  createCampaign(
    account: AccountRecord,
    input: CreateCampaignInput
  ): CampaignActionResult<CampaignSlotRecord> {
    if (account.activeCampaigns.length >= MAX_ACTIVE_CAMPAIGNS) {
      return {
        ok: false,
        code: "max_active_campaigns_reached",
        message: mapCampaignError("max_active_campaigns_reached")
      };
    }

    const trimmedName = input.campaignName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 32) {
      return {
        ok: false,
        code: "invalid_campaign_name",
        message: mapCampaignError("invalid_campaign_name")
      };
    }

    if (!BIOME_OPTIONS.some((b) => b.id === input.biome)) {
      return {
        ok: false,
        code: "invalid_biome",
        message: mapCampaignError("invalid_biome")
      };
    }

    if (input.classId === "class_custom" && !isCustomClassUnlocked(account.milestones)) {
      return {
        ok: false,
        code: "custom_class_locked",
        message: mapCampaignError("custom_class_locked")
      };
    }

    const customSpec =
      input.classId === "class_custom" && input.customClass
        ? { ...input.customClass, name: input.customClass.name.trim() }
        : null;

    const statsResult = this.calculator.computeBuildStats(input.raceId, input.classId, customSpec);
    if (!statsResult.ok) {
      return {
        ok: false,
        code: statsResult.error,
        message: mapCampaignError(statsResult.error)
      };
    }

    const nowMs = input.nowMs ?? Date.now();
    const cleanSeed =
      Number.isFinite(input.seed) && input.seed > 0
        ? Math.floor(input.seed)
        : generateRandomSeed();

    const slot: CampaignSlotRecord = {
      slotId: `slot_${nowMs}_${Math.floor(Math.random() * 100_000)}`,
      campaignName: trimmedName,
      seed: cleanSeed,
      biome: input.biome,
      startingBiome: input.biome,
      position: { x: 7, y: 7 },
      raceId: input.raceId,
      classId: input.classId,
      customClass: customSpec,
      companions: [],
      stats: statsResult.stats,
      level: 1,
      exp: 0,
      difficulty: input.difficulty,
      bossesDefeated: [],
      visitedPois: [],
      exploredTiles: [],
      createdAtMs: nowMs,
      updatedAtMs: nowMs
    };

    const nextAccount: AccountRecord = {
      ...account,
      milestones: {
        ...account.milestones,
        totalRunsAttempted: account.milestones.totalRunsAttempted + 1
      },
      activeCampaigns: [slot, ...account.activeCampaigns]
    };

    this.authService.saveAccount(nextAccount);
    return { ok: true, data: slot, account: nextAccount };
  }

  deleteCampaign(account: AccountRecord, slotId: string): CampaignActionResult<null> {
    const exists = account.activeCampaigns.some((slot) => slot.slotId === slotId);
    if (!exists) {
      return {
        ok: false,
        code: "slot_not_found",
        message: mapCampaignError("slot_not_found")
      };
    }

    const nextAccount: AccountRecord = {
      ...account,
      activeCampaigns: account.activeCampaigns.filter((slot) => slot.slotId !== slotId)
    };
    this.authService.saveAccount(nextAccount);
    return { ok: true, data: null, account: nextAccount };
  }

  abandonCampaign(
    account: AccountRecord,
    slotId: string,
    endedAtMs = Date.now()
  ): CampaignActionResult<RunHistoryRecord> {
    return this.archiveCampaign(account, slotId, "abandoned", endedAtMs);
  }

  archiveCampaign(
    account: AccountRecord,
    slotId: string,
    outcome: "victory" | "defeat" | "abandoned",
    endedAtMs = Date.now()
  ): CampaignActionResult<RunHistoryRecord> {
    const slot = account.activeCampaigns.find((s) => s.slotId === slotId);
    if (!slot) {
      return {
        ok: false,
        code: "slot_not_found",
        message: mapCampaignError("slot_not_found")
      };
    }

    const bossesDefeated = Array.from(
      new Set([...account.milestones.bossesDefeated, ...slot.bossesDefeated])
    );
    const totalRunsCompleted =
      account.milestones.totalRunsCompleted + (outcome === "victory" ? 1 : 0);
    const milestoneReached = bossesDefeated.length >= 1 || totalRunsCompleted >= 1;

    const historyEntry: RunHistoryRecord = {
      runId: `run_${slot.slotId}_${endedAtMs}`,
      campaignName: slot.campaignName,
      seed: slot.seed,
      raceId: slot.raceId,
      classId: slot.classId,
      classLabel: getClassName(slot.classId, slot.customClass),
      difficulty: slot.difficulty,
      outcome,
      bossesDefeated: [...slot.bossesDefeated],
      finalLevel: slot.level,
      endedAtMs
    };

    const nextAccount: AccountRecord = {
      ...account,
      milestones: {
        ...account.milestones,
        bossesDefeated,
        totalRunsCompleted,
        customClassUnlocked: account.milestones.customClassUnlocked || milestoneReached
      },
      activeCampaigns: account.activeCampaigns.filter((s) => s.slotId !== slotId),
      runHistory: [historyEntry, ...account.runHistory]
    };

    this.authService.saveAccount(nextAccount);
    return { ok: true, data: historyEntry, account: nextAccount };
  }

  setDevCustomClassUnlock(account: AccountRecord, enabled: boolean): AccountRecord {
    const nextAccount: AccountRecord = {
      ...account,
      milestones: {
        ...account.milestones,
        devUnlockCustomClass: enabled
      }
    };
    this.authService.saveAccount(nextAccount);
    return nextAccount;
  }

  saveCampaignProgress(
    account: AccountRecord,
    updatedSlot: CampaignSlotRecord,
    nowMs = Date.now()
  ): CampaignActionResult<CampaignSlotRecord> {
    const exists = account.activeCampaigns.some((slot) => slot.slotId === updatedSlot.slotId);
    if (!exists) {
      return {
        ok: false,
        code: "slot_not_found",
        message: mapCampaignError("slot_not_found")
      };
    }

    const savedSlot: CampaignSlotRecord = {
      ...updatedSlot,
      updatedAtMs: nowMs
    };

    const nextAccount: AccountRecord = {
      ...account,
      activeCampaigns: account.activeCampaigns.map((slot) =>
        slot.slotId === savedSlot.slotId ? savedSlot : slot
      )
    };
    this.authService.saveAccount(nextAccount);
    return { ok: true, data: savedSlot, account: nextAccount };
  }
}
