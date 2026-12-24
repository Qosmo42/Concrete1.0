export interface RaceProfile {
  assetId: string;
  name: string;
  epithet: string;
  summary: string;
  traits: string[];
  accentClass: string;
}

export const PLAYABLE_RACES: RaceProfile[] = [
  {
    assetId: "race_human",
    name: "Human",
    epithet: "Balanced & Adaptable",
    summary:
      "Disciplined wanderers who balance stamina economy, defense, and tactical flexibility across any biome.",
    traits: ["Balanced Stats", "Steady Stamina", "Versatile Builds"],
    accentClass: "border-slate-600/70 hover:border-slate-400/80"
  },
  {
    assetId: "race_elf",
    name: "Elf",
    epithet: "Agility & Perception",
    summary:
      "Keen-eyed scouts who read enemy aggro arcs early, weave past telegraphed blows, and strike from range.",
    traits: ["High Agility", "Wide Vision", "Evasive Footwork"],
    accentClass: "border-emerald-700/70 hover:border-emerald-400/80"
  },
  {
    assetId: "race_dwarf",
    name: "Dwarf",
    epithet: "Vitality & Hazard Ward",
    summary:
      "Iron-willed delvers forged to endure molten fissures, hex pools, and crushing boss shockwaves.",
    traits: ["High Vitality", "Reinforced Armor", "Hazard Resistance"],
    accentClass: "border-amber-700/70 hover:border-amber-400/80"
  },
  {
    assetId: "race_goblin",
    name: "Goblin",
    epithet: "Speed & Crit Setup",
    summary:
      "Cunning opportunists who disarm ruin traps, flank exposed foes for True Crits, and uncover hidden relics.",
    traits: ["Swift Reposition", "True Crit Affinity", "Trap & Loot Craft"],
    accentClass: "border-lime-700/70 hover:border-lime-400/80"
  }
];
