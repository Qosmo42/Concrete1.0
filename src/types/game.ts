import type { StrainId, TomeId } from '../data/tomes';

export type SkillArchetype = 'core' | 'juggernaut' | 'stratos' | 'solaris' | 'synergy';

export type SkillId =
  | 'genesis_core'
  // Juggernaut (Kinetic & Endurance)
  | 'jug_strength'
  | 'jug_resilience'
  | 'jug_slam'
  | 'jug_recovery'
  | 'jug_colossus'
  // Stratos (Velocity & Phase)
  | 'str_velocity'
  | 'str_capacitor'
  | 'str_flight'
  | 'str_teleport'
  | 'str_quantum'
  // Solaris (Primal Fire & Restoration)
  | 'sol_conduit'
  | 'sol_flare'
  | 'sol_inferno'
  | 'sol_mending'
  | 'sol_phoenix'
  // Cross-Archetype Synergies
  | 'syn_meteor_drop'
  | 'syn_searing_blink';

export interface SkillNode {
  id: SkillId;
  archetype: SkillArchetype;
  name: string;
  hotkey?: string;
  maxRank: number;
  costPerRank: number;
  requires: { id: SkillId; minRank: number }[];
  gameplaySummary: string;
  rankScaleSummary: string;
  appearanceSummary: string;
  accentHex: string;
  /** Position in 1000x620 SVG node-web coordinate space */
  x: number;
  y: number;
  isCapstone?: boolean;
  isSynergy?: boolean;
  /** Power tier 1-4; higher tiers open with story chapters + hero level */
  tier: 1 | 2 | 3 | 4;
}

export type CosmeticSlot = 'suit' | 'headgear' | 'backgear' | 'aura';

export interface CosmeticItem {
  id: string;
  slot: CosmeticSlot;
  name: string;
  price: number;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  variant: string;
}

export type HeroOrigin = 'street' | 'lab' | 'vanguard';
export type HeroBuild = 'slim' | 'athletic' | 'heavy';

export interface HeroProfile {
  name: string;
  origin: HeroOrigin;
  build: HeroBuild;
  skinTone: string;
  hairColor: string;
  starterAccent: string;
  /** Genesis strain chosen after the accident: the only branch that can reach tiers III-IV */
  strain?: string;
  /** Hero look, set in the origin screen and the apartment wardrobe */
  uniform?: HeroUniform;
  mask?: boolean;
  cloak?: boolean;
  /** suit and trim colours; when unset the equipped shop suit's colours are used */
  suitColor?: string;
  trimColor?: string;
}

export type HeroUniform = 'classic' | 'armored' | 'stealth';

export type DistrictId =
  | 'brick_quarter'
  | 'harborfront'
  | 'midtown'
  | 'meridian_green'
  | 'rail_yard'
  | 'velvet_row';

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  tagline: string;
  accentHex: string;
  /** Crime/enemy level range in this district */
  minLevel: number;
  maxLevel: number;
  kindLabel: string;
}

export type MissionCategory = 'main' | 'secondary';

export type EnemyKind =
  | 'drone'
  | 'brawler'
  | 'sniper'
  | 'enforcer'
  | 'mech'
  /** heals nearby crooks, weak shots */
  | 'medic'
  /** a rogue meta-human: fast, hard-hitting energy bolts */
  | 'spark'
  | 'boss_sledge'
  | 'boss_krell'
  | 'boss_voss';

export type QuestTargetKind =
  | EnemyKind
  | 'crate'
  | 'barrier'
  | 'relay'
  | 'vehicle'
  | 'pylon'
  | 'talk_npc'
  | 'reach'
  | 'jump'
  | 'open_phone'
  | 'phone_reply'
  | 'enter_place'
  | 'leave_place'
  | 'give_npc'
  /** scripted fight you are meant to lose: ends when the hero is beaten down */
  | 'scripted_loss';

export interface QuestObjectiveDef {
  id: string;
  label: string;
  targetKind: QuestTargetKind;
  required: number;
  targetNpcId?: string;
  /** enter_place / leave_place */
  targetPlaceId?: string;
  /** give_npc: the quest item handed over */
  item?: string;
  /** talk_npc: item the NPC hands you */
  grantItem?: { id: string; name: string };
  /** phone_reply: which contact you must answer */
  contactId?: string;
  /** talk_npc: what they say when you complete this */
  talkLines?: string[];
}

export interface QuestObjectiveState extends QuestObjectiveDef {
  current: number;
}

export interface QuestSpawnPlan {
  drones?: number;
  brawlers?: number;
  snipers?: number;
  enforcers?: number;
  mechs?: number;
  boss?: 'boss_sledge' | 'boss_krell' | 'boss_voss';
  /** boss level override (scripted fights against someone far stronger) */
  bossLevel?: number;
  crates?: number;
  barriers?: number;
  relays?: number;
  pylons?: number;
  /** a bag thief who runs toward this point; catch him (no fight) */
  thief?: { x: number; z: number };
}

export interface QuestStepDef {
  id: string;
  title: string;
  instruction: string;
  district: DistrictId;
  waypoint: { x: number; z: number };
  commsOnStart?: { speaker: string; role: string; text: string; accent: string };
  /** text messages that arrive on the phone when this step starts */
  phoneOnStart?: { contactId: string; texts: string[]; reply?: string };
  objectives: QuestObjectiveDef[];
  spawnPlan?: QuestSpawnPlan;
  /** a fight you lose on purpose: what the winner says, and where you wake up */
  scriptedLoss?: { lines: string[]; speaker: string; wakePlaceId: string };
}

export interface QuestDialogueChoice {
  label: string;
  tone: string;
  npcReply: string;
  /** reputation change when you pick this answer */
  trust?: number;
  fear?: number;
}

export interface QuestDefinition {
  id: string;
  category: MissionCategory;
  chapterNumber?: number;
  title: string;
  district: DistrictId;
  giverNpcId: string;
  /** Which main chapter must be completed before this quest unlocks (0 = available immediately) */
  unlockAfterMainChapter: number;
  summary: string;
  npcDialogue: string[];
  heroChoices?: [QuestDialogueChoice, QuestDialogueChoice];
  requiresAntiAirTip?: boolean;
  npcCompleteDialogue: string;
  isRepeatable: boolean;
  /** Enemies in this quest spawn at this level; below it the hero will likely lose */
  recommendedLevel: number;
  rewardMoney: number;
  rewardXp: number;
  rewardSkillPoints: number;
  steps: QuestStepDef[];
}

export interface ActiveQuestState {
  questId: string;
  category: MissionCategory;
  title: string;
  stepIndex: number;
  totalSteps: number;
  stepTitle: string;
  instruction: string;
  districtName: string;
  waypoint: { x: number; z: number };
  objectives: QuestObjectiveState[];
  completed: boolean;
  recommendedLevel: number;
}

export interface NpcDefinition {
  id: string;
  name: string;
  role: string;
  district: DistrictId;
  position: { x: number; z: number };
  yaw: number;
  outfitStyle: 'bodega' | 'officer' | 'scientist' | 'harbor' | 'engineer';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  skinTone: string;
  hairColor: string;
  idleLines: string[];
  /** only appears once this many main chapters are done */
  appearsAfterChapter?: number;
}

export interface NearbyNpcPrompt {
  npcId: string;
  name: string;
  role: string;
  hasStoryBeat: boolean;
  hasSideQuest: boolean;
  isObjectiveTarget: boolean;
}

export interface EquippedCosmetics {
  suit: string;
  headgear: string;
  backgear: string;
  aura: string;
}

export type SkillRanks = Partial<Record<SkillId, number>>;

/** Tome power state (see src/game/powerSystem.ts for the rules) */
export interface PowerState {
  origin: StrainId | null;
  /** Learned tomes, never more than 3 */
  tomes: TomeId[];
  /** Unlocked node ids (foundations included) */
  nodes: string[];
  hybrids: string[];
  discovered: TomeId[];
  /** 4 equipped active power ids */
  loadout: (string | null)[];
  /** Highest tome slot already announced to the player */
  slotsAnnounced: number;
}

export interface PhoneMessage {
  from: 'them' | 'me';
  text: string;
  /** in-game minute stamp label, e.g. "7:42" */
  time?: string;
}

export interface PhoneThread {
  contactId: string;
  messages: PhoneMessage[];
  unread: number;
  /** id of a scripted reply prompt waiting for the player */
  pendingReply?: string | null;
}

export interface PhoneState {
  threads: PhoneThread[];
}

export interface PlayerProgression {
  powers: PowerState;
  phone: PhoneState;
  heroProfile: HeroProfile;
  level: number;
  xp: number;
  xpToNext: number;
  skillPoints: number;
  money: number;
  skillRanks: SkillRanks;
  ownedCosmetics: string[];
  equippedCosmetics: EquippedCosmetics;
  /** Scene 0 (pre-powers tutorial + Genesis accident) finished */
  prologueDone: boolean;
  /** Save format version */
  saveVersion: number;
  crimesStopped: number;
  /** public trust in you, 0–100 (start 50) */
  trust: number;
  /** how much criminals fear you, 0–100 (start 10) */
  fear: number;
  /** Number of main story chapters completed (0..6) */
  completedMainChapters: number;
  completedQuestIds: string[];
  visitedDistricts: DistrictId[];
  totalDestroyedProps: number;
  totalEnemiesDefeated: number;
}

export interface AbilityCooldownInfo {
  readyIn: number;
  maxCooldown: number;
  unlocked: boolean;
  rank: number;
  /** Button label for loadout slots */
  label?: string;
  color?: string;
  abilityId?: string | null;
  cost?: number;
  charges?: number;
}

export interface RadarBlip {
  dx: number;
  dz: number;
  kind: 'enemy' | 'boss' | 'objective' | 'npc_main' | 'npc_side' | 'crime';
  danger?: CrimeDanger;
}

export interface BossHudState {
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: number;
  maxPhases: number;
  shieldActive: boolean;
  activePylons: number;
  telegraphLabel: string | null;
}

export interface ProjectedDamageNumber {
  id: number;
  x: number;
  y: number;
  text: string;
  tone: 'hit' | 'crit' | 'burn' | 'heal' | 'shield';
}

export interface CommsMessage {
  id: number;
  speaker: string;
  role: string;
  text: string;
  accent: string;
}

export interface FloatingEventNotice {
  id: number;
  text: string;
  tone: 'cash' | 'xp' | 'skill' | 'mission' | 'alert';
}

export type CrimeDanger = 'easy' | 'fair' | 'hard' | 'deadly';

export interface CrimeHudInfo {
  id: number;
  title: string;
  level: number;
  danger: CrimeDanger;
  distance: number;
  active: boolean;
  enemiesLeft: number;
  timeLeft: number | null;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  speed: number;
  isFlying: boolean;
  isAirborne: boolean;
  comboCount: number;
  phoenixReady: boolean;
  currentDistrict: DistrictInfo;
  playerPos: { x: number; y: number; z: number };
  playerYaw: number;
  cameraYaw: number;
  activeQuest: ActiveQuestState | null;
  nearbyNpc: NearbyNpcPrompt | null;
  boss: BossHudState | null;
  radarBlips: RadarBlip[];
  damageNumbers: ProjectedDamageNumber[];
  cooldowns: {
    melee: AbilityCooldownInfo;
    flare: AbilityCooldownInfo;
    slam: AbilityCooldownInfo;
    teleport: AbilityCooldownInfo;
    mending: AbilityCooldownInfo;
    dash: AbilityCooldownInfo;
  };
  pointerLocked: boolean;
  gameOver: boolean;
  crimes: CrimeHudInfo[];
  heroLevel: number;
  shield: number;
  shieldMax: number;
  charge: number;
  buffName: string | null;
  buffLeft: number;
  canFly: boolean;
  /** indoor place the hero is in */
  place: { id: string; name: string } | null;
  /** door you can use right now */
  doorPrompt: { label: string; kind: 'enter' | 'leave' } | null;
  /** something to do where you stand inside (sleep, shop, eat…) */
  servicePrompt: { kind: import('../data/places').ServiceKind; label: string } | null;
  /** seconds left of the diner's bonus XP */
  wellFedLeft: number;
  /** in-game time, e.g. "7:42 AM" */
  clock: string;
  walkMode: boolean;
  lockEnabled: boolean;
  /** name of the enemy you're locked on to */
  lockTarget: string | null;
  /** quest items carried */
  items: { id: string; name: string }[];
  /** metres to the current goal (through doors), null if none */
  goalDistance: number | null;
}
