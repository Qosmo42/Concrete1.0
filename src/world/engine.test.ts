import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { AuthService } from "../auth/service.ts";
import { LocalStorageAccountStore } from "../auth/storage.ts";
import type { StorageLike } from "../auth/types.ts";
import { CampaignManager } from "../campaign/manager.ts";
import { localBuildCalculator } from "../campaign/roster.ts";
import type { CredentialHasher } from "../wasm/bridge.ts";
import {
  computeVisibilityRadius,
  DASH_STAMINA_COST,
  localWorldGenerator,
  WorldSimulation
} from "./engine.ts";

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

describe("WorldSimulation and Per-Campaign Auto-Save", () => {
  it("moves deterministically, reveals fog-of-war by perception, and spends stamina on dash", () => {
    const store = new LocalStorageAccountStore(new MemoryStorage());
    const auth = new AuthService(store, testHasher, () => "salt-world-1");
    const manager = new CampaignManager(auth, localBuildCalculator);

    const reg = auth.register({
      username: "Elowen",
      password: "whispering-glade-42",
      confirmPassword: "whispering-glade-42",
      acknowledgedUnrecoverable: true
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) {
      return;
    }

    const created = manager.createCampaign(reg.account, {
      campaignName: "Glade Watch",
      seed: 551122,
      biome: "biome_whispering_glade",
      raceId: "race_elf",
      classId: "class_ranger",
      customClass: null,
      difficulty: "oathsworn",
      nowMs: 1_000
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    const sim = new WorldSimulation(created.data, localWorldGenerator);
    const startX = sim.playerX;
    const initialExplored = sim.exploredTiles.size;
    assert.ok(computeVisibilityRadius(sim.slot.stats.perception) >= 7);

    sim.step(1, 0, 0.1);
    assert.ok(sim.playerX > startX);
    assert.ok(sim.exploredTiles.size >= initialExplored);

    const staminaBefore = sim.slot.stats.stamina;
    assert.equal(sim.triggerDashGuard(), true);
    assert.equal(sim.slot.stats.stamina, staminaBefore - DASH_STAMINA_COST);
    assert.equal(sim.triggerDashGuard(), false);
  });

  it("interacts with campfire/shrines and auto-saves only the active campaign slot", () => {
    const store = new LocalStorageAccountStore(new MemoryStorage());
    const auth = new AuthService(store, testHasher, () => "salt-world-2");
    const manager = new CampaignManager(auth, localBuildCalculator);

    const reg = auth.register({
      username: "Bram",
      password: "sunken-forge-99",
      confirmPassword: "sunken-forge-99",
      acknowledgedUnrecoverable: true
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) {
      return;
    }

    const first = manager.createCampaign(reg.account, {
      campaignName: "Forge One",
      seed: 1111,
      biome: "biome_sunken_forge",
      raceId: "race_dwarf",
      classId: "class_warden",
      customClass: null,
      difficulty: "oathsworn",
      nowMs: 1_000
    });
    assert.equal(first.ok, true);
    if (!first.ok) {
      return;
    }

    const second = manager.createCampaign(first.account, {
      campaignName: "Mire Two",
      seed: 2222,
      biome: "biome_fetid_mire",
      raceId: "race_goblin",
      classId: "class_shadowblade",
      customClass: null,
      difficulty: "wanderer",
      nowMs: 2_000
    });
    assert.equal(second.ok, true);
    if (!second.ok) {
      return;
    }

    const sim = new WorldSimulation(first.data, localWorldGenerator);
    sim.slot.stats.hp = 60;
    sim.playerX = 8.4;
    sim.playerY = 6.5;
    const campfireRes = sim.interactNearestPoi();
    assert.equal(campfireRes.interacted, true);
    assert.equal(campfireRes.shouldSave, true);
    assert.equal(sim.slot.stats.hp, sim.slot.stats.maxHp);

    const saved = manager.saveCampaignProgress(second.account, sim.snapshotSlot(), 9_000);
    assert.equal(saved.ok, true);
    if (!saved.ok) {
      return;
    }

    const persisted = store.getAccount("Bram")!;
    const savedForge = persisted.activeCampaigns.find((s) => s.slotId === first.data.slotId)!;
    const untouchedMire = persisted.activeCampaigns.find((s) => s.slotId === second.data.slotId)!;

    assert.equal(savedForge.position.x, 8);
    assert.equal(savedForge.position.y, 6);
    assert.equal(savedForge.updatedAtMs, 9_000);
    assert.equal(untouchedMire.position.x, 7);
    assert.equal(untouchedMire.position.y, 7);
    assert.equal(untouchedMire.updatedAtMs, 2_000);
  });
});
