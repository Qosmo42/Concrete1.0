export type DifficultyId = "wanderer" | "oathsworn" | "calamity";

export interface AccountMilestones {
  customClassUnlocked: boolean;
  devUnlockCustomClass: boolean;
  bossesDefeated: string[];
  totalRunsCompleted: number;
  totalRunsAttempted: number;
}

export interface WorldPosition {
  x: number;
  y: number;
}

export interface CharacterStats {
  maxHp: number;
  hp: number;
  maxStamina: number;
  stamina: number;
  armor: number;
  attack: number;
  agility: number;
  perception: number;
  critSetup: number;
  hazardResist: number;
}

export interface CustomClassSpec {
  name: string;
  vitality: number;
  endurance: number;
  guard: number;
  might: number;
  agility: number;
  critSetup: number;
  primarySkill: string;
  tacticalSkill: string;
}

export interface CompanionRecord {
  companionId: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
}

export interface CampaignSlotRecord {
  slotId: string;
  campaignName: string;
  seed: number;
  biome: string;
  startingBiome?: string;
  position: WorldPosition;
  raceId: string;
  classId: string;
  customClass: CustomClassSpec | null;
  companions: CompanionRecord[];
  stats: CharacterStats;
  level: number;
  exp: number;
  difficulty: DifficultyId;
  bossesDefeated: string[];
  visitedPois?: string[];
  exploredTiles?: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RunHistoryRecord {
  runId: string;
  campaignName: string;
  seed: number;
  raceId: string;
  classId: string;
  classLabel: string;
  difficulty: DifficultyId;
  outcome: string;
  bossesDefeated: string[];
  finalLevel: number;
  endedAtMs: number;
}

export interface AccountRecord {
  username: string;
  normalizedUsername: string;
  passwordSalt: string;
  passwordHash: string;
  createdAtMs: number;
  milestones: AccountMilestones;
  activeCampaigns: CampaignSlotRecord[];
  runHistory: RunHistoryRecord[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AccountStore {
  getAccount(username: string): AccountRecord | null;
  saveAccount(record: AccountRecord): void;
  hasAccount(username: string): boolean;
  listUsernames(): string[];
  getActiveSessionUsername(): string | null;
  setActiveSessionUsername(username: string): void;
  clearSession(): void;
}

export type AuthActionResult =
  | { ok: true; account: AccountRecord }
  | { ok: false; code: string; message: string };
