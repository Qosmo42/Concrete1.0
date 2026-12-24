import type {
  BossEncounterSpec,
  CombatOracle,
  DiceRollOutcome,
  DiceRollRequest,
  ScaledEnemySpec
} from "../wasm/bridge.ts";

export function calculateDeterministicDamage(
  attack: number,
  targetArmor: number,
  armorPierce: number,
  guarding: boolean
): number {
  const effectiveArmor = Math.max(0, targetArmor - armorPierce);
  const base = Math.max(2, attack - Math.floor(effectiveArmor / 2));
  return guarding ? Math.max(1, Math.floor(base / 2)) : base;
}

export function expForNextLevel(level: number): number {
  return Math.max(1, level) * 100;
}

function nextSeeded(state: number): number {
  return (Math.imul(state ^ (state >>> 15), 2246822519) + 3266489917) >>> 0;
}

export const localCombatOracle: CombatOracle = {
  generateEnemy(
    seed: number,
    biomeId: string,
    difficulty: string,
    playerLevel: number,
    spawnIndex: number
  ): ScaledEnemySpec {
    const state = nextSeeded((seed ^ Math.imul(spawnIndex + 1, 2654435761)) >>> 0);
    const pickSecond = state % 100 < 42;

    let assetId = "enemy_ash_cultist";
    let label = "Ash Cultist";
    let baseHp = 48;
    let baseAtk = 12;
    let baseArm = 4;
    let speedTenths = 20;
    let aggroRangeTenths = 58;
    let isElite = false;

    if (biomeId === "biome_ashen_citadel" && pickSecond) {
      assetId = "enemy_hollow_sentinel";
      label = "Hollow Sentinel";
      baseHp = 64;
      baseAtk = 13;
      baseArm = 8;
      speedTenths = 17;
      aggroRangeTenths = 52;
    } else if (biomeId === "biome_whispering_glade") {
      if (pickSecond) {
        assetId = "enemy_dusk_archer";
        label = "Dusk Archer";
        baseHp = 46;
        baseAtk = 13;
        baseArm = 4;
        speedTenths = 21;
        aggroRangeTenths = 64;
      } else {
        assetId = "enemy_veil_stalker";
        label = "Veil Stalker";
        baseHp = 52;
        baseAtk = 14;
        baseArm = 5;
        speedTenths = 23;
        aggroRangeTenths = 56;
      }
    } else if (biomeId === "biome_sunken_forge") {
      if (pickSecond) {
        assetId = "enemy_forge_golem";
        label = "Forge Golem";
        baseHp = 88;
        baseAtk = 16;
        baseArm = 10;
        speedTenths = 15;
        aggroRangeTenths = 48;
        isElite = true;
      } else {
        assetId = "enemy_iron_husk";
        label = "Iron Husk";
        baseHp = 58;
        baseAtk = 13;
        baseArm = 7;
        speedTenths = 18;
        aggroRangeTenths = 50;
      }
    } else if (biomeId === "biome_fetid_mire") {
      if (pickSecond) {
        assetId = "enemy_hex_totem_bearer";
        label = "Hex Totem Bearer";
        baseHp = 54;
        baseAtk = 12;
        baseArm = 5;
        speedTenths = 19;
        aggroRangeTenths = 58;
      } else {
        assetId = "enemy_bog_raider";
        label = "Bog Raider";
        baseHp = 46;
        baseAtk = 13;
        baseArm = 4;
        speedTenths = 22;
        aggroRangeTenths = 54;
      }
    }

    const diffPct = difficulty === "wanderer" ? 85 : difficulty === "calamity" ? 125 : 100;
    const levelPct = 100 + Math.max(0, playerLevel - 1) * 18;
    const scale = (v: number): number => Math.max(1, Math.floor((Math.floor((v * diffPct) / 100) * levelPct) / 100));

    return {
      assetId,
      label,
      maxHp: scale(baseHp),
      attack: scale(baseAtk),
      armor: scale(baseArm),
      speedTenths,
      aggroRangeTenths,
      expReward: scale(isElite ? 65 : 35),
      isElite
    };
  },

  rollDiceTrigger(request: DiceRollRequest): DiceRollOutcome {
    const s1 = nextSeeded((request.seed ^ 0x51a7c0de) >>> 0);
    const s2 = nextSeeded(s1);
    const roll = (state: number, sides: number): number => (state % sides) + 1;

    switch (request.trigger) {
      case "true_crit": {
        const rawRoll = roll(s1, 12);
        const total = rawRoll + request.modifier;
        if (rawRoll === 12 || total >= 14) {
          return {
            trigger: request.trigger,
            dieAssetId: "dice_d12",
            dieSides: 12,
            rawRoll,
            bonusDieSides: null,
            bonusRoll: null,
            modifier: request.modifier,
            total,
            dc: request.dc,
            success: true,
            tier: "critical_success",
            multiplierPct: 240,
            effectCode: "sunder_stagger",
            summary: `True Crit d12(${rawRoll}) + ${request.modifier} = ${total}: 2.4x strike + Armor Sunder!`
          };
        }
        if (total >= 8) {
          return {
            trigger: request.trigger,
            dieAssetId: "dice_d12",
            dieSides: 12,
            rawRoll,
            bonusDieSides: null,
            bonusRoll: null,
            modifier: request.modifier,
            total,
            dc: request.dc,
            success: true,
            tier: "success",
            multiplierPct: 185,
            effectCode: "stamina_surge",
            summary: `True Crit d12(${rawRoll}) + ${request.modifier} = ${total}: 1.85x strike + 12 Stamina Surge.`
          };
        }
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d12",
          dieSides: 12,
          rawRoll,
          bonusDieSides: null,
          bonusRoll: null,
          modifier: request.modifier,
          total,
          dc: request.dc,
          success: true,
          tier: "partial",
          multiplierPct: 150,
          effectCode: "exposed_bleed",
          summary: `True Crit d12(${rawRoll}) + ${request.modifier} = ${total}: 1.5x flanking blow.`
        };
      }
      case "companion_contract": {
        const rawRoll = roll(s1, 20);
        const total = rawRoll + request.modifier;
        const dc = Math.max(1, request.dc);
        const success = rawRoll === 20 || (rawRoll !== 1 && total >= dc);
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d20",
          dieSides: 20,
          rawRoll,
          bonusDieSides: null,
          bonusRoll: null,
          modifier: request.modifier,
          total,
          dc,
          success,
          tier: rawRoll === 20 ? "critical_success" : success ? "success" : "failure",
          multiplierPct: rawRoll === 20 ? 125 : 100,
          effectCode:
            rawRoll === 20
              ? "contract_empowered"
              : success
                ? "contract_bound"
                : "contract_declined",
          summary: success
            ? `Companion Contract d20(${rawRoll}) + ${request.modifier} = ${total} vs DC ${dc}: Pact sealed!`
            : `Companion Contract d20(${rawRoll}) + ${request.modifier} = ${total} vs DC ${dc}: Pact declined.`
        };
      }
      case "fate_breach": {
        const rawRoll = roll(s1, 20);
        const bonusRoll = roll(s2, 6);
        const total = rawRoll + request.modifier;
        const dc = Math.max(1, request.dc);
        const success = rawRoll === 20 || (rawRoll !== 1 && total >= dc);
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d20",
          dieSides: 20,
          rawRoll,
          bonusDieSides: 6,
          bonusRoll,
          modifier: request.modifier,
          total,
          dc,
          success,
          tier: rawRoll === 20 ? "critical_success" : success ? "success" : "failure",
          multiplierPct: 100,
          effectCode: success ? "hazard_override_boon" : "fate_backlash",
          summary: success
            ? `Fate Breach d20(${rawRoll}) + ${request.modifier} = ${total} & d6(${bonusRoll}): Hazards dispelled (+${bonusRoll * 12} EXP).`
            : `Fate Breach d20(${rawRoll}) + ${request.modifier} = ${total} & d6(${bonusRoll}): Fate backlash (-${bonusRoll * 2} HP).`
        };
      }
      case "relic_awakening": {
        const rawRoll = roll(s1, 8);
        const effectCode =
          rawRoll >= 7 ? "relic_might" : rawRoll >= 4 ? "relic_ward" : "relic_focus";
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d8",
          dieSides: 8,
          rawRoll,
          bonusDieSides: null,
          bonusRoll: null,
          modifier: request.modifier,
          total: rawRoll + request.modifier,
          dc: request.dc,
          success: true,
          tier: rawRoll >= 7 ? "critical_success" : rawRoll >= 4 ? "success" : "partial",
          multiplierPct: 100,
          effectCode,
          summary: `Relic Awakening d8(${rawRoll}): Ancient relic power unlocked.`
        };
      }
      case "cursed_bargain": {
        const rawRoll = roll(s1, 8);
        const success = rawRoll >= 4;
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d8",
          dieSides: 8,
          rawRoll,
          bonusDieSides: null,
          bonusRoll: null,
          modifier: request.modifier,
          total: rawRoll + request.modifier,
          dc: request.dc,
          success,
          tier: success ? "success" : "failure",
          multiplierPct: 100,
          effectCode: success ? "bargain_power" : "bargain_tax",
          summary: success
            ? `Cursed Bargain d8(${rawRoll}): Blood pact granted (+5 Attack, -15 HP).`
            : `Cursed Bargain d8(${rawRoll}): Heavy toll demanded (+2 Attack, -22 HP).`
        };
      }
      case "last_stand": {
        const rawRoll = roll(s1, 20);
        const total = rawRoll + request.modifier;
        const dc = Math.max(1, request.dc);
        const success = rawRoll === 20 || (rawRoll !== 1 && total >= dc);
        return {
          trigger: request.trigger,
          dieAssetId: "dice_d20",
          dieSides: 20,
          rawRoll,
          bonusDieSides: null,
          bonusRoll: null,
          modifier: request.modifier,
          total,
          dc,
          success,
          tier: rawRoll === 20 ? "critical_success" : success ? "success" : "failure",
          multiplierPct: 100,
          effectCode:
            rawRoll === 20
              ? "defy_death_surge"
              : success
                ? "defy_death"
                : "deaths_door_fallen",
          summary: success
            ? `Last Stand d20(${rawRoll}) + ${request.modifier} = ${total} vs DC ${dc}: Defied Death's Door!`
            : `Last Stand d20(${rawRoll}) + ${request.modifier} = ${total} vs DC ${dc}: Succumbed at Death's Door.`
        };
      }
    }
  },

  getBossEncounter(biomeId: string, difficulty: string, playerLevel: number): BossEncounterSpec {
    const diffPct = difficulty === "wanderer" ? 85 : difficulty === "calamity" ? 130 : 100;
    const levelPct = 100 + Math.max(0, playerLevel - 1) * 16;
    const scale = (base: number): number =>
      Math.max(1, Math.floor((Math.floor((base * diffPct) / 100) * levelPct) / 100));

    switch (biomeId) {
      case "biome_whispering_glade":
        return {
          bossId: "boss_reverie",
          name: "Reverie the Illusive Dark Elf",
          raceLabel: "Elf",
          biomeId,
          roleSummary: "High-evasion skirmisher with shadow-steps, decoys, and flanking strikes",
          maxHp: scale(185),
          attack: scale(18),
          armor: scale(8),
          armorPhase2: scale(8),
          speedTenths: 28,
          phase2ThresholdPct: 65,
          expReward: scale(180),
          abilities: ["shadow_step", "decoy_split", "flank_strike"]
        };
      case "biome_sunken_forge":
        return {
          bossId: "boss_heathestium",
          name: "Heathestium the Corrupt Dwarven King",
          raceLabel: "Dwarf",
          biomeId,
          roleSummary: "Armored bruiser with seismic shockwaves, armor-break phase, and molten eruptions",
          maxHp: scale(240),
          attack: scale(21),
          armor: scale(16),
          armorPhase2: scale(7),
          speedTenths: 18,
          phase2ThresholdPct: 55,
          expReward: scale(200),
          abilities: ["shockwave_knockback", "armor_break", "molten_eruption"]
        };
      case "biome_fetid_mire":
        return {
          bossId: "boss_glukezy",
          name: "Glukezy the Ancient Goblin Shaman",
          raceLabel: "Goblin",
          biomeId,
          roleSummary: "Spirit ritualist deploying buff/debuff totems, hex zones, and frenzy chants",
          maxHp: scale(195),
          attack: scale(17),
          armor: scale(9),
          armorPhase2: scale(9),
          speedTenths: 23,
          phase2ThresholdPct: 60,
          expReward: scale(190),
          abilities: ["ritual_totem", "hex_zone", "frenzy_heal_chant"]
        };
      default:
        return {
          bossId: "boss_theodore",
          name: "Theodore the Dark Mage",
          raceLabel: "Human",
          biomeId: "biome_ashen_citadel",
          roleSummary: "Arcane controller conjuring AoE void zones, summons, and stamina-draining curses",
          maxHp: scale(210),
          attack: scale(19),
          armor: scale(10),
          armorPhase2: scale(10),
          speedTenths: 21,
          phase2ThresholdPct: 60,
          expReward: scale(185),
          abilities: ["void_aoe", "summon_cultist", "drain_curse"]
        };
    }
  }
};
