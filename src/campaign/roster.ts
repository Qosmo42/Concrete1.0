import type {
  AccountMilestones,
  CharacterStats,
  CustomClassSpec,
  DifficultyId
} from "../auth/types.ts";
import type { BuildCalculator } from "../wasm/bridge.ts";

export const MAX_ACTIVE_CAMPAIGNS = 5;
export const CUSTOM_CLASS_BUDGET = 10;
export const CUSTOM_CLASS_MAX_STAT = 5;

export interface StarterClassOption {
  id: string;
  name: string;
  role: string;
  summary: string;
  primarySkill: string;
  tacticalSkill: string;
}

export interface SkillOption {
  id: string;
  name: string;
  slot: "primary" | "tactical";
  description: string;
}

export interface BiomeOption {
  id: string;
  name: string;
  ruler: string;
  tone: string;
}

export interface DifficultyOption {
  id: DifficultyId;
  name: string;
  summary: string;
}

export const STARTER_CLASSES: StarterClassOption[] = [
  {
    id: "class_warden",
    name: "Warden",
    role: "Armored Vanguard",
    summary: "High vitality and iron guard built to anchor aggro and weather hazard zones.",
    primarySkill: "stagger_cleave",
    tacticalSkill: "shield_guard"
  },
  {
    id: "class_ranger",
    name: "Ranger",
    role: "Precision Skirmisher",
    summary: "Wide perception and disciplined stamina recovery for kiting and mid-range volleys.",
    primarySkill: "piercing_shot",
    tacticalSkill: "evasive_step"
  },
  {
    id: "class_arcanist",
    name: "Arcanist",
    role: "Zone Controller",
    summary: "Deliberate arcane strikes and protective wards that punish telegraphed boss windows.",
    primarySkill: "void_lance",
    tacticalSkill: "stasis_ward"
  },
  {
    id: "class_shadowblade",
    name: "Shadowblade",
    role: "Flank Assassin",
    summary: "Excels at repositioning behind exposed foes to trigger high-impact True Crits.",
    primarySkill: "expose_vein",
    tacticalSkill: "shadow_feint"
  }
];

export const SKILL_POOL: SkillOption[] = [
  {
    id: "stagger_cleave",
    name: "Stagger Cleave",
    slot: "primary",
    description: "Heavy frontal arc that disrupts enemy poise."
  },
  {
    id: "piercing_shot",
    name: "Piercing Shot",
    slot: "primary",
    description: "Long-range bolt ignoring partial armor."
  },
  {
    id: "void_lance",
    name: "Void Lance",
    slot: "primary",
    description: "Focused arcane beam punishing stationary targets."
  },
  {
    id: "expose_vein",
    name: "Expose Vein",
    slot: "primary",
    description: "Flanking strike that primes True Crit thresholds."
  },
  {
    id: "shield_guard",
    name: "Shield Guard",
    slot: "tactical",
    description: "Brace to halve incoming damage and resist knockback."
  },
  {
    id: "evasive_step",
    name: "Evasive Step",
    slot: "tactical",
    description: "Low-stamina sidestep out of AoE telegraphs."
  },
  {
    id: "stasis_ward",
    name: "Stasis Ward",
    slot: "tactical",
    description: "Brief runic barrier dampening hazard damage."
  },
  {
    id: "shadow_feint",
    name: "Shadow Feint",
    slot: "tactical",
    description: "Slip past aggro cones to claim a rear flank angle."
  }
];

export const BIOME_OPTIONS: BiomeOption[] = [
  {
    id: "biome_ashen_citadel",
    name: "Ashen Citadel",
    ruler: "Theodore the Dark Mage",
    tone: "Obsidian flagstones & arcane void sigils"
  },
  {
    id: "biome_whispering_glade",
    name: "Whispering Glade",
    ruler: "Reverie the Illusive Dark Elf",
    tone: "Moonlit canopy & shadow briar snares"
  },
  {
    id: "biome_sunken_forge",
    name: "Sunken Forge",
    ruler: "Heathestium the Corrupt Dwarven King",
    tone: "Scorched basalt halls & molten fissures"
  },
  {
    id: "biome_fetid_mire",
    name: "Fetid Mire",
    ruler: "Glukezy the Ancient Goblin Shaman",
    tone: "Rotten boardwalks & hex miasma pools"
  }
];

export const DIFFICULTY_OPTIONS: DifficultyOption[] = [
  {
    id: "wanderer",
    name: "Wanderer",
    summary: "Standard enemy scaling and forgiving shrine frequency."
  },
  {
    id: "oathsworn",
    name: "Oathsworn",
    summary: "Intended deliberate challenge with sharper aggro & enemy scaling."
  },
  {
    id: "calamity",
    name: "Calamity",
    summary: "Relentless elite spawns, harsher hazards, and peak boss pressure."
  }
];

export function isCustomClassUnlocked(milestones: AccountMilestones): boolean {
  return (
    milestones.customClassUnlocked ||
    milestones.devUnlockCustomClass ||
    milestones.bossesDefeated.length >= 1 ||
    milestones.totalRunsCompleted >= 1
  );
}

export function getBiomeName(biomeId: string): string {
  return BIOME_OPTIONS.find((b) => b.id === biomeId)?.name ?? biomeId;
}

export function getClassName(classId: string, customClass: CustomClassSpec | null): string {
  if (classId === "class_custom" && customClass) {
    return customClass.name;
  }
  return STARTER_CLASSES.find((c) => c.id === classId)?.name ?? classId;
}

export function createDefaultCustomClass(): CustomClassSpec {
  return {
    name: "Oathbreaker",
    vitality: 2,
    endurance: 2,
    guard: 1,
    might: 2,
    agility: 2,
    critSetup: 1,
    primarySkill: "expose_vein",
    tacticalSkill: "evasive_step"
  };
}

export const localBuildCalculator: BuildCalculator = {
  validateCustomClass(spec: CustomClassSpec) {
    const trimmed = spec.name.trim();
    if (trimmed.length < 3 || trimmed.length > 24 || !/^[A-Za-z0-9 _-]+$/.test(trimmed)) {
      return { ok: false, error: "invalid_custom_class_name" };
    }
    const allocations = [
      spec.vitality,
      spec.endurance,
      spec.guard,
      spec.might,
      spec.agility,
      spec.critSetup
    ];
    if (allocations.some((v) => !Number.isInteger(v) || v < 0 || v > CUSTOM_CLASS_MAX_STAT)) {
      return { ok: false, error: "stat_allocation_exceeded" };
    }
    const sum = allocations.reduce((acc, v) => acc + v, 0);
    if (sum !== CUSTOM_CLASS_BUDGET) {
      return { ok: false, error: "invalid_stat_budget" };
    }
    const validPrimary = SKILL_POOL.some((s) => s.slot === "primary" && s.id === spec.primarySkill);
    const validTactical = SKILL_POOL.some(
      (s) => s.slot === "tactical" && s.id === spec.tacticalSkill
    );
    if (!validPrimary || !validTactical) {
      return { ok: false, error: "invalid_skill_selection" };
    }
    return { ok: true };
  },
  computeBuildStats(raceId: string, classId: string, customClass: CustomClassSpec | null) {
    const stats: CharacterStats = {
      maxHp: 100,
      hp: 100,
      maxStamina: 80,
      stamina: 80,
      armor: 6,
      attack: 12,
      agility: 8,
      perception: 8,
      critSetup: 6,
      hazardResist: 10
    };

    switch (raceId) {
      case "race_human":
        stats.maxHp += 10;
        stats.maxStamina += 10;
        stats.armor += 2;
        stats.attack += 2;
        stats.agility += 2;
        stats.perception += 2;
        stats.hazardResist += 5;
        break;
      case "race_elf":
        stats.maxStamina += 10;
        stats.agility += 6;
        stats.perception += 6;
        stats.critSetup += 3;
        break;
      case "race_dwarf":
        stats.maxHp += 25;
        stats.armor += 6;
        stats.attack += 2;
        stats.hazardResist += 25;
        break;
      case "race_goblin":
        stats.maxStamina += 15;
        stats.agility += 5;
        stats.perception += 4;
        stats.critSetup += 6;
        break;
      default:
        return { ok: false, error: "unknown_race" };
    }

    switch (classId) {
      case "class_warden":
        stats.maxHp += 20;
        stats.armor += 6;
        stats.attack += 4;
        stats.hazardResist += 10;
        break;
      case "class_ranger":
        stats.maxStamina += 15;
        stats.attack += 4;
        stats.agility += 4;
        stats.perception += 5;
        break;
      case "class_arcanist":
        stats.maxStamina += 20;
        stats.attack += 6;
        stats.perception += 4;
        stats.critSetup += 3;
        break;
      case "class_shadowblade":
        stats.maxStamina += 10;
        stats.attack += 5;
        stats.agility += 5;
        stats.critSetup += 6;
        break;
      case "class_custom": {
        if (!customClass) {
          return { ok: false, error: "missing_custom_class_spec" };
        }
        const check = this.validateCustomClass(customClass);
        if (!check.ok) {
          return check;
        }
        stats.maxHp += customClass.vitality * 8;
        stats.maxStamina += customClass.endurance * 6;
        stats.armor += customClass.guard * 2;
        stats.attack += customClass.might * 2;
        stats.agility += customClass.agility * 2;
        stats.critSetup += customClass.critSetup * 2;
        break;
      }
      default:
        return { ok: false, error: "unknown_class" };
    }

    stats.hp = stats.maxHp;
    stats.stamina = stats.maxStamina;
    return { ok: true, stats };
  }
};
