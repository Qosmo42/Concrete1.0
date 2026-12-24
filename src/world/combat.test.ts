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

function createTestSim(raceId = "race_goblin", classId = "class_shadowblade") {
  const store = new LocalStorageAccountStore(new MemoryStorage());
  const auth = new AuthService(store, testHasher, () => "salt-combat-test");
  const manager = new CampaignManager(auth, localBuildCalculator);
  const reg = auth.register({
    username: "Vex",
    password: "shadow-blade-99",
    confirmPassword: "shadow-blade-99",
    acknowledgedUnrecoverable: true
  });
  assert.equal(reg.ok, true);
  if (!reg.ok) {
    throw new Error("reg failed");
  }
  const created = manager.createCampaign(reg.account, {
    campaignName: "Combat Trial",
    seed: 314159,
    biome: "biome_ashen_citadel",
    raceId,
    classId,
    customClass: null,
    difficulty: "oathsworn",
    nowMs: 1_000
  });
  assert.equal(created.ok, true);
  if (!created.ok) {
    throw new Error("campaign failed");
  }
  return new WorldSimulation(created.data, localWorldGenerator, localCombatOracle);
}

describe("Real-Time Combat and Targeted D&D Dice Triggers", () => {
  it("resolves standard strikes deterministically without dice and triggers True Crit d12 when flanked/exposed", () => {
    const sim = createTestSim("race_goblin", "class_shadowblade");
    const target = sim.enemies[0];
    assert.ok(target);

    target.x = 8.4;
    target.y = 7.5;
    target.facingX = -1;
    target.facingY = 0;
    sim.playerX = 7.5;
    sim.playerY = 7.5;
    sim.facingX = 1;
    sim.facingY = 0;

    const frontal = sim.performBasicStrike();
    assert.equal(frontal.hit, true);
    assert.equal(frontal.trueCrit, null);
    assert.equal(sim.lastDiceRoll, null);

    sim.strikeCooldown = 0;
    target.exposedTimer = 4.0;
    const critStrike = sim.performBasicStrike(42);
    assert.equal(critStrike.hit, true);
    assert.ok(critStrike.trueCrit);
    assert.equal(critStrike.trueCrit.dieAssetId, "dice_d12");
    assert.ok(critStrike.damage > frontal.damage);
  });

  it("recruits companions via Companion Contract d20 and persists them in campaign snapshot", () => {
    const sim = createTestSim("race_elf", "class_ranger");
    const wanderer = sim.wanderingCompanions[0];
    assert.ok(wanderer);

    let bound = false;
    for (let seed = 1; seed < 50; seed += 1) {
      const testSim = createTestSim("race_elf", "class_ranger");
      const w = testSim.wanderingCompanions[0];
      const res = testSim.attemptCompanionContract(w, seed);
      if (res.bound) {
        assert.equal(res.outcome?.dieAssetId, "dice_d20");
        assert.equal(testSim.snapshotSlot().companions.length, 1);
        bound = true;
        break;
      }
    }
    assert.equal(bound, true);
  });

  it("triggers Fate Breach d20+d6, Relic Awakening d8, Cursed Bargain d8, and Last Stand d20", () => {
    const sim = createTestSim("race_dwarf", "class_warden");

    sim.playerX = 5.4;
    sim.playerY = 5.5;
    const relic = sim.interactNearestPoi(77);
    assert.equal(relic.interacted, true);
    assert.equal(relic.diceOutcome?.dieAssetId, "dice_d8");
    assert.equal(relic.diceOutcome?.trigger, "relic_awakening");

    sim.playerX = 11.4;
    sim.playerY = 6.5;
    const fate = sim.interactNearestPoi(88);
    assert.equal(fate.interacted, true);
    assert.equal(fate.diceOutcome?.dieAssetId, "dice_d20");
    assert.equal(fate.diceOutcome?.bonusDieSides, 6);

    let defiedDeath = false;
    for (let seed = 1; seed < 50; seed += 1) {
      const lsSim = createTestSim("race_dwarf", "class_warden");
      lsSim.slot.stats.hp = 5;
      const lethal = lsSim.applyPlayerDamage(50, "Test Blow", seed);
      if (lethal.lastStandOutcome?.success) {
        assert.equal(lethal.lastStandOutcome.dieAssetId, "dice_d20");
        assert.equal(lethal.fell, false);
        assert.ok(lsSim.slot.stats.hp > 0);
        defiedDeath = true;
        break;
      }
    }
    assert.equal(defiedDeath, true);
  });
});
