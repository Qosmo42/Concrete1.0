import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { AuthService } from "../auth/service.ts";
import { LocalStorageAccountStore } from "../auth/storage.ts";
import type { StorageLike } from "../auth/types.ts";
import { CampaignManager } from "../campaign/manager.ts";
import { localBuildCalculator } from "../campaign/roster.ts";
import type { CredentialHasher } from "../wasm/bridge.ts";
import { localCombatOracle } from "./combatOracle.ts";
import { localWorldGenerator, WorldSimulation } from "./engine.ts";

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

function setupCampaign(biome = "biome_sunken_forge", seed = 777_001) {
  const store = new LocalStorageAccountStore(new MemoryStorage());
  const auth = new AuthService(store, testHasher, () => "salt-boss-test");
  const manager = new CampaignManager(auth, localBuildCalculator);
  const reg = auth.register({
    username: "SovereignHunter",
    password: "four-calamities-99",
    confirmPassword: "four-calamities-99",
    acknowledgedUnrecoverable: true
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) {
    throw new Error("reg failed");
  }
  const created = manager.createCampaign(reg.account, {
    campaignName: "Boss Hunt",
    seed,
    biome,
    raceId: "race_dwarf",
    classId: "class_warden",
    customClass: null,
    difficulty: "oathsworn",
    nowMs: 1_000
  });
  assert.equal(created.ok, true);
  if (!created.ok) {
    throw new Error("campaign failed");
  }
  return { store, manager, account: created.account, slot: created.data };
}

describe("Boss Encounters, Phase Mechanics, Seeded RNG & Run Loop", () => {
  it("awakens all 4 bosses with distinct phase 2 behaviors including Heathestium armor break", () => {
    const biomes: [string, string][] = [
      ["biome_ashen_citadel", "boss_theodore"],
      ["biome_whispering_glade", "boss_reverie"],
      ["biome_sunken_forge", "boss_heathestium"],
      ["biome_fetid_mire", "boss_glukezy"]
    ];

    for (const [biomeId, expectedBossId] of biomes) {
      const { slot } = setupCampaign(biomeId, 9001);
      const sim = new WorldSimulation(slot, localWorldGenerator, localCombatOracle);
      const boss = sim.summonBossAtGate(`gate_${biomeId}`, biomeId, 7.5, 7.5);
      assert.ok(boss);
      assert.equal(boss.spec.bossId, expectedBossId);
      assert.equal(boss.phase, 1);

      const initialArmor = boss.armor;
      boss.hp = Math.floor((boss.maxHp * boss.spec.phase2ThresholdPct) / 100) + 1;
      sim.playerX = boss.x;
      sim.playerY = boss.y + 1.0;
      sim.performBasicStrike(12);

      assert.equal(boss.phase, 2);
      if (expectedBossId === "boss_heathestium") {
        assert.ok(boss.armor < initialArmor);
        assert.ok(boss.exposedTimer > 0);
      }
      if (expectedBossId === "boss_glukezy") {
        assert.ok(sim.enemies.some((e) => e.isTotem));
      }
    }
  });

  it("defeating a boss and archiving the run moves it to Run History, unlocks Custom Class, and frees slot", () => {
    const { store, manager, account, slot } = setupCampaign("biome_ashen_citadel", 4444);
    const sim = new WorldSimulation(slot, localWorldGenerator, localCombatOracle);

    const boss = sim.summonBossAtGate("gate_theodore", "biome_ashen_citadel", 7.5, 7.5)!;
    boss.hp = 1;
    sim.playerX = boss.x;
    sim.playerY = boss.y + 1.0;
    sim.performBasicStrike(5);

    assert.equal(sim.activeBoss, null);
    assert.deepEqual(sim.slot.bossesDefeated, ["boss_theodore"]);
    assert.equal(sim.concludeVictoryRun(), true);
    assert.equal(sim.runEnded?.outcome, "victory");

    const saved = manager.saveCampaignProgress(account, sim.snapshotSlot(), 5_000);
    assert.equal(saved.ok, true);
    if (!saved.ok) {
      return;
    }

    const archived = manager.archiveCampaign(saved.account, slot.slotId, "victory", 6_000);
    assert.equal(archived.ok, true);
    if (!archived.ok) {
      return;
    }

    const finalAccount = store.getAccount("SovereignHunter")!;
    assert.equal(finalAccount.activeCampaigns.length, 0);
    assert.equal(finalAccount.runHistory.length, 1);
    assert.equal(finalAccount.runHistory[0].outcome, "victory");
    assert.deepEqual(finalAccount.runHistory[0].bossesDefeated, ["boss_theodore"]);
    assert.equal(finalAccount.milestones.customClassUnlocked, true);
  });

  it("ends run in defeat after Last Stand fails and reproduces seeded RNG identically", () => {
    const { slot } = setupCampaign("biome_fetid_mire", 12345);
    const simA = new WorldSimulation(slot, localWorldGenerator, localCombatOracle);
    const simB = new WorldSimulation(slot, localWorldGenerator, localCombatOracle);

    assert.deepEqual(simA.getChunk(2, 0), simB.getChunk(2, 0));
    assert.deepEqual(
      localCombatOracle.rollDiceTrigger({ trigger: "fate_breach", seed: 12345, modifier: 2, dc: 11 }),
      localCombatOracle.rollDiceTrigger({ trigger: "fate_breach", seed: 12345, modifier: 2, dc: 11 })
    );

    simA.lastStandUsed = true;
    simA.slot.stats.hp = 5;
    const lethal = simA.applyPlayerDamage(30, "Glukezy's Hex");
    assert.equal(lethal.fell, true);
    assert.equal(simA.runEnded?.outcome, "defeat");
  });
});
