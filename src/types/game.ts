import type * as THREE from 'three/webgpu';
import type { SoundEffectId } from '../core/AudioSystem';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type RendererBackend = 'WebGPU' | 'WebGL 2';
export type QualityPreset = 'high' | 'medium' | 'low';

// ======================== 境界体系 ========================

export interface RealmDefinition {
  index: number;
  name: string;
  stage: '炼气期' | '筑基期' | '结丹期';
  maxHp: number;
  maxMp: number;
  attack: number;
  defense: number;
  speed: number;
  qiRequired: number;
  flyingSwordCap: number;
  needsTribulation: boolean;
  breakthroughHerbCount: number;
  auraColor: string;
  description: string;
}

// ======================== 技能体系 ========================

export type SkillId =
  | 'sword_slash'
  | 'dash'
  | 'flying_swords'
  | 'gold_seal'
  | 'sword_shield'
  | 'spirit_thunder'
  | 'sword_array';

export interface SkillState {
  id: SkillId;
  name: string;
  shortName: string;
  hotkey: string;
  description: string;
  mpCost: number;
  cooldown: number;
  remainingCooldown: number;
  minRealmIndex: number;
  accentColor: string;
}

// ======================== 世界实体 ========================

export type HerbType = 'nichang' | 'tianling' | 'lingzhi';

export interface SpiritHerb {
  id: string;
  type: HerbType;
  name: string;
  position: Vec3Like;
  zoneId: ZoneId;
  qiValue: number;
  ageYears: number;
  isMatured: boolean;
  collected: boolean;
  respawnTimer: number;
}

export type EnemyKind = 'demon_wolf' | 'blood_puppet' | 'ink_flood_dragon';
export type EnemyAIState = 'idle' | 'patrol' | 'chase' | 'attack' | 'stagger' | 'dead';

export interface EnemyInfo {
  id: string;
  kind: EnemyKind;
  name: string;
  title: string;
  realmLabel: string;
  isBoss: boolean;
  position: Vec3Like;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  state: EnemyAIState;
  zoneId: ZoneId;
  distanceToPlayer: number;
}

export type ZoneId = 'huangfeng_peak' | 'bamboo_forest' | 'jade_pond' | 'blood_altar';

export interface WorldZone {
  id: ZoneId;
  name: string;
  subtitle: string;
  center: Vec3Like;
  radius: number;
  qiDensity: number;
  isSafeZone: boolean;
  accentColor: string;
}

export interface InteractableInfo {
  id: string;
  type: 'herb' | 'altar' | 'stele' | 'spirit_vein';
  name: string;
  prompt: string;
  position: Vec3Like;
  distance: number;
}

// ======================== 主线任务 ========================

export type QuestId = 'q1_gather_qi' | 'q2_foundation_tribulation' | 'q3_purge_blood_beasts' | 'q4_slay_ink_dragon';

export interface QuestStep {
  id: QuestId;
  order: number;
  title: string;
  description: string;
  objectiveText: string;
  currentCount: number;
  targetCount: number;
  completed: boolean;
  active: boolean;
  rewardText: string;
}

// ======================== 玩家与全局状态 ========================

export interface PlayerState {
  name: string;
  realmIndex: number;
  realmName: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  qi: number;
  maxQi: number;
  attack: number;
  defense: number;
  speed: number;
  shield: number;
  maxShield: number;
  flyingSwordCap: number;
  greenBottleCharge: number; // 0 - 100
  spiritStones: number;
  herbs: Record<HerbType, number>;
  totalHerbsCollected: number;
  isFlying: boolean;
  isMeditating: boolean;
  isTribulating: boolean;
  isDead: boolean;
  kills: number;
  bossDefeated: boolean;
  currentZoneId: ZoneId;
  currentZoneName: string;
  currentQiDensity: number;
  nearestInteractable: InteractableInfo | null;
  rendererBackend: RendererBackend;
  fps: number;
  qualityPreset: QualityPreset;
  bloomEnabled: boolean;
  muted: boolean;
  gameStarted: boolean;
}

// ======================== 事件载荷 ========================

export interface DamageNumberEvent {
  amount: number;
  worldPos: Vec3Like;
  kind: 'normal' | 'crit' | 'thunder' | 'heal' | 'qi' | 'player_hurt' | 'shield';
  label?: string;
}

export interface ToastNoticeEvent {
  message: string;
  tone: 'info' | 'success' | 'warning' | 'danger' | 'realm';
  durationMs?: number;
}

export interface BossStatusEvent {
  active: boolean;
  id: string;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
}

export interface GameEventMap {
  'game:start': { skipIntro?: boolean };
  'game:restart': undefined;
  'game:victory': { elapsedSeconds: number; kills: number; realmName: string };
  'game:player_dead': undefined;

  'state:changed': { reason: string };
  'zone:changed': { zone: WorldZone };

  'combat:damage_number': DamageNumberEvent;
  'combat:skill_cast': { skillId: SkillId };
  'combat:enemy_killed': { enemy: EnemyInfo; qiReward: number; stoneReward: number };
  'combat:boss_status': BossStatusEvent;
  'combat:player_hit': { damage: number; absorbedByShield: number };

  'cultivation:qi_gained': { amount: number; source: string };
  'cultivation:herb_collected': { herb: SpiritHerb };
  'cultivation:herb_matured': { herb: SpiritHerb };
  'cultivation:tribulation_start': { targetRealm: RealmDefinition };
  'cultivation:tribulation_complete': { newRealm: RealmDefinition; success: boolean };
  'cultivation:realm_up': { newRealm: RealmDefinition };
  'cultivation:meditate_toggle': { active: boolean };
  'cultivation:flight_toggle': { active: boolean };

  'quest:updated': { quests: QuestStep[]; activeQuest: QuestStep | null };
  'quest:completed': { quest: QuestStep };

  'ui:toast': ToastNoticeEvent;
  'ui:trigger_skill': { skillId: SkillId };
  'ui:trigger_interact': undefined;
  'ui:trigger_meditate': undefined;
  'ui:trigger_flight': undefined;
  'ui:trigger_breakthrough': undefined;
  'ui:trigger_green_bottle': undefined;
  'ui:toggle_bloom': { enabled?: boolean };
  'ui:set_quality': { preset: QualityPreset };
  'ui:toggle_mute': undefined;

  'audio:play': { sound: SoundEffectId };
}

// ======================== 子系统契约接口 ========================

export interface IWorldManager {
  init(scene: THREE.Scene): void;
  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void;
  getTerrainHeight(x: number, z: number): number;
  getHerbs(): SpiritHerb[];
  collectHerb(id: string): SpiritHerb | null;
  respawnOrMatureHerb(id: string): SpiritHerb | null;
  getZones(): WorldZone[];
  getNearestInteractable(playerPos: THREE.Vector3): InteractableInfo | null;
  setTribulationIntensity(v: number): void;
  dispose(): void;
}

export interface IPlayerCombatManager {
  init(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    world: IWorldManager,
    canvas: HTMLCanvasElement
  ): void;
  update(dt: number, elapsed: number): void;
  triggerSkill(skillId: SkillId): boolean;
  toggleFlight(): boolean;
  toggleMeditation(): boolean;
  attemptBreakthrough(): boolean;
  useGreenBottle(): boolean;
  interact(): boolean;
  getPlayerPosition(): THREE.Vector3;
  getPlayerYaw(): number;
  getEnemies(): EnemyInfo[];
  reset(): void;
  dispose(): void;
}

export interface HudDependencies {
  camera: THREE.PerspectiveCamera;
  world: IWorldManager;
  combat: IPlayerCombatManager;
}

export interface IHudManager {
  init(): void;
  update(dt: number): void;
  dispose(): void;
}

// ======================== 调试/验收接口 ========================

export interface FanrenDebugAPI {
  getState: () => {
    rendererBackend: RendererBackend;
    fps: number;
    realm: string;
    realmIndex: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    qi: number;
    maxQi: number;
    shield: number;
    greenBottleCharge: number;
    spiritStones: number;
    isFlying: boolean;
    isMeditating: boolean;
    isTribulating: boolean;
    position: Vec3Like;
    yaw: number;
    zone: string;
    enemiesCount: number;
    herbsCount: number;
    activeQuest: string | null;
    gameStarted: boolean;
    bloomEnabled: boolean;
    qualityPreset: QualityPreset;
  };
  startGame: () => void;
  restartGame: () => void;
  triggerSkill: (skillId: SkillId) => boolean;
  toggleFlight: () => boolean;
  toggleMeditation: () => boolean;
  attemptBreakthrough: () => boolean;
  useGreenBottle: () => boolean;
  interact: () => boolean;
  grantQi: (amount: number) => void;
  setBloom: (enabled: boolean) => void;
  getScultaAssets: () => {
    totalManifest: number;
    loadedCount: number;
    allWatertight: boolean;
    totalTris: number;
    totalBytes: number;
    loadTimeMs: number;
    ids: string[];
  };
}

declare global {
  interface Window {
    __FANREN_DEBUG__?: FanrenDebugAPI;
  }
}
