import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { AuthService } from "../auth/service.ts";
import { LocalStorageAccountStore } from "../auth/storage.ts";
import type { StorageLike } from "../auth/types.ts";
import type { CredentialHasher } from "../wasm/bridge.ts";
import { CampaignManager } from "./manager.ts";
import {
  createDefaultCustomClass,
  isCustomClassUnlocked,
  localBuildCalculator,
  MAX_ACTIVE_CAMPAIGNS
} from "./roster.ts";

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const testHasher: CredentialHasher = {
  validateCredentials(username: string, password: string) {
    if (username.trim().length < 3 || password.length < 8) {
      return { ok: false, error: "invalid_credentials" };
    }
    return { ok: true, username: username.trim() };
  },
  hashPassword(username: string, password: string, salt: string) {
    const hash = createHash("sha256")
      .update(`${username.toLowerCase()}:${salt}:${password}`)
      .digest("hex");
    return { ok: true, hash };
  },
  verifyPassword(username: string, password: string, salt: string, expectedHash: string) {
    const res = this.hashPassword(username, password, salt);
    return res.ok && res.hash === expectedHash;
  }
};

function setupManager() {
  const store = new LocalStorageAccountStore(new MemoryStorage());
  const authService = new AuthService(store, testHasher, () => "salt-campaign-test");
  const manager = new CampaignManager(authService, localBuildCalculator);
  const reg = authService.register({
    username: "Dorian",
    password: "ashen-citadel-99",
    confirmPassword: "ashen-citadel-99",
    acknowledgedUnrecoverable: true,
    nowMs: 1_000
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) {
    throw new Error("Registration failed");
  }
  return { store, authService, manager, account: reg.account };
}

describe("CampaignManager and Roster", () => {
  it("enforces max 5 active campaigns and frees slots on abandon or delete", () => {
    const { manager, store } = setupManager();
    let account = store.getAccount("Dorian")!;

    for (let i = 1; i <= MAX_ACTIVE_CAMPAIGNS; i += 1) {
      const created = manager.createCampaign(account, {
        campaignName: `Run ${i}`,
        seed: 1000 + i,
        biome: "biome_ashen_citadel",
        raceId: "race_human",
        classId: "class_warden",
        customClass: null,
        difficulty: "oathsworn",
        nowMs: 2_000 + i
      });
      assert.equal(created.ok, true);
      if (created.ok) {
        account = created.account;
      }
    }

    assert.equal(account.activeCampaigns.length, 5);

    const overflow = manager.createCampaign(account, {
      campaignName: "Run 6",
      seed: 9999,
      biome: "biome_sunken_forge",
      raceId: "race_dwarf",
      classId: "class_warden",
      customClass: null,
      difficulty: "calamity"
    });
    assert.equal(overflow.ok, false);
    if (!overflow.ok) {
      assert.equal(overflow.code, "max_active_campaigns_reached");
    }

    const firstSlotId = account.activeCampaigns[0].slotId;
    const abandoned = manager.abandonCampaign(account, firstSlotId, 9_000);
    assert.equal(abandoned.ok, true);
    if (abandoned.ok) {
      account = abandoned.account;
      assert.equal(abandoned.data.outcome, "abandoned");
    }
    assert.equal(account.activeCampaigns.length, 4);
    assert.equal(account.runHistory.length, 1);

    const secondSlotId = account.activeCampaigns[0].slotId;
    const deleted = manager.deleteCampaign(account, secondSlotId);
    assert.equal(deleted.ok, true);
    if (deleted.ok) {
      account = deleted.account;
    }
    assert.equal(account.activeCampaigns.length, 3);
    assert.equal(account.runHistory.length, 1);

    const reclaimed = manager.createCampaign(account, {
      campaignName: "Reclaimed Slot",
      seed: 7777,
      biome: "biome_whispering_glade",
      raceId: "race_elf",
      classId: "class_ranger",
      customClass: null,
      difficulty: "wanderer",
      nowMs: 10_000
    });
    assert.equal(reclaimed.ok, true);
    if (reclaimed.ok) {
      assert.equal(reclaimed.account.activeCampaigns.length, 4);
    }
  });

  it("locks Custom Class until milestone or per-account dev toggle and validates budget", () => {
    const { manager, store } = setupManager();
    let account = store.getAccount("Dorian")!;
    assert.equal(isCustomClassUnlocked(account.milestones), false);

    const customSpec = createDefaultCustomClass();
    const blocked = manager.createCampaign(account, {
      campaignName: "Locked Attempt",
      seed: 555,
      biome: "biome_fetid_mire",
      raceId: "race_goblin",
      classId: "class_custom",
      customClass: customSpec,
      difficulty: "oathsworn"
    });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.code, "custom_class_locked");
    }

    account = manager.setDevCustomClassUnlock(account, true);
    assert.equal(isCustomClassUnlocked(account.milestones), true);

    const invalidBudget = manager.createCampaign(account, {
      campaignName: "Bad Budget",
      seed: 555,
      biome: "biome_fetid_mire",
      raceId: "race_goblin",
      classId: "class_custom",
      customClass: { ...customSpec, vitality: 5 },
      difficulty: "oathsworn"
    });
    assert.equal(invalidBudget.ok, false);
    if (!invalidBudget.ok) {
      assert.equal(invalidBudget.code, "invalid_stat_budget");
    }

    const validCustom = manager.createCampaign(account, {
      campaignName: "Custom Oath",
      seed: 555,
      biome: "biome_fetid_mire",
      raceId: "race_goblin",
      classId: "class_custom",
      customClass: customSpec,
      difficulty: "oathsworn",
      nowMs: 3_000
    });
    assert.equal(validCustom.ok, true);
    if (validCustom.ok) {
      assert.equal(validCustom.data.customClass?.name, "Oathbreaker");
      assert.equal(validCustom.data.stats.maxHp, 116);
    }
  });

  it("permanently unlocks Custom Class when archiving a victorious run", () => {
    const { manager, store } = setupManager();
    let account = store.getAccount("Dorian")!;

    const created = manager.createCampaign(account, {
      campaignName: "First Triumph",
      seed: 8080,
      biome: "biome_sunken_forge",
      raceId: "race_dwarf",
      classId: "class_warden",
      customClass: null,
      difficulty: "oathsworn",
      nowMs: 4_000
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }
    account = created.account;

    const archived = manager.archiveCampaign(account, created.data.slotId, "victory", 8_000);
    assert.equal(archived.ok, true);
    if (archived.ok) {
      assert.equal(archived.account.milestones.totalRunsCompleted, 1);
      assert.equal(archived.account.milestones.customClassUnlocked, true);
      assert.equal(archived.account.activeCampaigns.length, 0);
      assert.equal(archived.account.runHistory.length, 1);
    }
  });
});
