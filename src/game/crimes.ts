import { CrimeDanger, DistrictId, EnemyKind } from '../types/game';

export interface CrimeTemplate {
  id: string;
  title: string;
  /** Comms line when the hero arrives */
  alert: string;
  districts: DistrictId[];
  /** Enemy pack: kinds picked at random, count range */
  pack: EnemyKind[];
  count: [number, number];
  /** Seconds to stop it once started (null = no timer) */
  timer: number | null;
  crates?: number;
}

export const CRIME_TEMPLATES: CrimeTemplate[] = [
  // Residential
  { id: 'mugging', title: 'Mugging', alert: 'Someone’s being mugged!', districts: ['brick_quarter', 'meridian_green'], pack: ['brawler'], count: [2, 3], timer: null },
  { id: 'assault', title: 'Street Assault', alert: 'A gang is beating up a local!', districts: ['brick_quarter', 'meridian_green', 'harborfront'], pack: ['brawler'], count: [3, 4], timer: null },
  { id: 'car_theft', title: 'Car Theft', alert: 'Thieves are breaking into cars!', districts: ['brick_quarter', 'harborfront'], pack: ['brawler'], count: [2, 3], timer: 60, crates: 1 },
  { id: 'burglary', title: 'Burglary', alert: 'Burglars are hauling loot out of a house!', districts: ['brick_quarter'], pack: ['brawler'], count: [2, 4], timer: 75, crates: 2 },
  { id: 'vandals', title: 'Vandal Gang', alert: 'Vandals are trashing the park!', districts: ['meridian_green'], pack: ['brawler', 'drone'], count: [3, 4], timer: null, crates: 2 },
  // Commercial / docks
  { id: 'store_robbery', title: 'Store Robbery', alert: 'Armed robbery at a corner store!', districts: ['brick_quarter', 'harborfront', 'midtown'], pack: ['brawler', 'enforcer'], count: [3, 4], timer: 70 },
  { id: 'smuggling', title: 'Smuggling Run', alert: 'Smugglers are unloading contraband!', districts: ['harborfront'], pack: ['brawler', 'enforcer', 'medic'], count: [3, 5], timer: null, crates: 3 },
  // Industrial
  { id: 'copper_theft', title: 'Copper Theft', alert: 'Crews are stripping power lines!', districts: ['rail_yard'], pack: ['brawler', 'enforcer', 'drone', 'medic'], count: [3, 5], timer: 80 },
  { id: 'outpost', title: 'Syndicate Outpost', alert: 'Vektor set up a checkpoint!', districts: ['rail_yard', 'harborfront'], pack: ['enforcer', 'sniper', 'drone'], count: [4, 5], timer: null, crates: 2 },
  // Financial
  { id: 'bank_robbery', title: 'Bank Robbery', alert: 'Bank robbery in progress!', districts: ['midtown'], pack: ['enforcer', 'sniper', 'brawler', 'medic'], count: [4, 6], timer: 90 },
  { id: 'armored_heist', title: 'Armoured Truck Heist', alert: 'They’re cracking an armoured truck!', districts: ['midtown', 'rail_yard'], pack: ['enforcer', 'drone', 'mech'], count: [3, 5], timer: 75 },
  // Mafia
  { id: 'rogue_spark', title: 'Rogue Spark', alert: 'Someone with powers is tearing up the street!', districts: ['harborfront', 'rail_yard', 'midtown', 'velvet_row'], pack: ['spark', 'brawler'], count: [2, 3], timer: null },
  { id: 'racket', title: 'Protection Racket', alert: 'Mob enforcers are squeezing a shop owner!', districts: ['velvet_row'], pack: ['enforcer', 'brawler', 'sniper'], count: [4, 6], timer: null },
  { id: 'casino_heist', title: 'Casino Heist', alert: 'A crew is robbing the casino vault!', districts: ['velvet_row'], pack: ['enforcer', 'sniper', 'mech'], count: [4, 6], timer: 90 },
  { id: 'hostages', title: 'Hostage Situation', alert: 'Gunmen are holding hostages!', districts: ['midtown'], pack: ['sniper', 'enforcer', 'drone'], count: [4, 6], timer: null },
];

export function pickTemplate(district: DistrictId, rand: () => number = Math.random): CrimeTemplate {
  const options = CRIME_TEMPLATES.filter((t) => t.districts.includes(district));
  return options[Math.floor(rand() * options.length)] ?? CRIME_TEMPLATES[0];
}

export function dangerFor(crimeLevel: number, heroLevel: number): CrimeDanger {
  const diff = crimeLevel - heroLevel;
  if (diff <= -2) return 'easy';
  if (diff <= 1) return 'fair';
  if (diff <= 4) return 'hard';
  return 'deadly';
}

export const DANGER_COLORS: Record<CrimeDanger, string> = {
  easy: '#94a3b8',
  fair: '#facc15',
  hard: '#fb923c',
  deadly: '#ef4444',
};

export function crimeRewards(level: number): { xp: number; money: number } {
  return { xp: 30 + level * 15, money: 25 + level * 12 };
}

/** Enemy stat multipliers for a given level. */
export function enemyLevelScale(level: number): { hp: number; damage: number; xp: number } {
  const l = Math.max(1, level) - 1;
  return { hp: 1 + l * 0.18, damage: 1 + l * 0.12, xp: 0.4 * (1 + l * 0.12) };
}
