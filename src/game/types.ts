export type GamePhase =
  | 'menu'
  | 'level_select'
  | 'intro'
  | 'aiming'
  | 'launched'
  | 'settling'
  | 'victory'
  | 'failed';

export type ThemeId = 'meadow' | 'canyon' | 'alpine';

export type BirdType =
  | 'red'
  | 'chuck'
  | 'bomb'
  | 'blues'
  | 'matilda'
  | 'terence'
  | 'hal'
  | 'bubbles'
  | 'stella'
  | 'silver';

export type PigType = 'scout' | 'guard' | 'king';

export type BlockMaterial = 'wood' | 'glass' | 'stone' | 'tnt' | 'barrel';

export type BlockShape = 'rect' | 'triangle' | 'wedge_l' | 'wedge_r';

export type DifficultyTier = 'easy' | 'intermediate' | 'advanced';

export type PlatformKind = 'island' | 'terrace' | 'moving' | 'suspended';

export type ObstacleKind = 'bumper' | 'iron_pillar';

export type BonusObjectiveType =
  | 'save_bird'
  | 'destruction_pct'
  | 'trigger_blast'
  | 'use_ability'
  | 'one_shot';

export type GestureKind = 'none' | 'point' | 'pinch' | 'pull' | 'open_palm';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'loading_model'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface BlockDef {
  /** Center X in 2D world pixels */
  x: number;
  /** Center Y in 2D world pixels (smaller Y is higher up) */
  y: number;
  w: number;
  h: number;
  material: BlockMaterial;
  angle?: number;
  shape?: BlockShape;
}

export interface PlatformMotion {
  axis: 'x' | 'y';
  amplitude: number;
  speed: number;
  phase?: number;
}

export interface PlatformDef {
  /** Center X in 2D world pixels */
  x: number;
  /** Top surface Y in 2D world pixels */
  topY: number;
  w: number;
  h: number;
  kind: PlatformKind;
  motion?: PlatformMotion;
  /** Top anchor Y for suspended cables (defaults to 40) */
  anchorY?: number;
}

export interface ObstacleDef {
  x: number;
  y: number;
  kind: ObstacleKind;
  r?: number;
  w?: number;
  h?: number;
}

export interface WindConfig {
  /** Base horizontal acceleration applied per fixed step (positive = right, negative = left) */
  forceX: number;
  gustAmp?: number;
  gustSpeed?: number;
}

export interface BonusObjectiveDef {
  id: string;
  type: BonusObjectiveType;
  target: number;
  label: string;
  reward: number;
}

export interface PigDef {
  x: number;
  y: number;
  type: PigType;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  theme: ThemeId;
  difficulty: DifficultyTier;
  mechanicTag: string;
  isChallenge?: boolean;
  wind?: WindConfig;
  obstacles?: ObstacleDef[];
  bonusObjective?: BonusObjectiveDef;
  birds: BirdType[];
  platforms?: PlatformDef[];
  blocks: BlockDef[];
  pigs: PigDef[];
  starThresholds: [number, number, number];
}

export interface HandInputState {
  hasHand: boolean;
  gesture: GestureKind;
  cursorX: number;
  cursorY: number;
  handScale: number;
  pinchDistance: number;
  openPalmReset: boolean;
}

export interface FloatingPopup {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  scale?: number;
}

export interface BirdStats {
  power: number;
  speed: number;
  blast: number;
  weight: number;
}

export interface BirdMeta {
  type: BirdType;
  name: string;
  role: string;
  color: string;
  accent: string;
  abilityLabel: string;
  abilityDescription: string;
  bestAgainst: string;
  stats: BirdStats;
  density: number;
  radius: number;
}

export const BIRD_TYPES: BirdType[] = [
  'red',
  'chuck',
  'bomb',
  'blues',
  'matilda',
  'terence',
  'hal',
  'bubbles',
  'stella',
  'silver',
];

export const BIRD_META: Record<BirdType, BirdMeta> = {
  red: {
    type: 'red',
    name: 'Red',
    role: 'Flock Leader',
    color: '#ef4444',
    accent: '#fca5a5',
    abilityLabel: 'Battle cry',
    abilityDescription:
      'The short-tempered leader unleashes a sonic battle cry mid-air, jolting nearby structures and cracking glass.',
    bestAgainst: 'Wood & Balanced Forts',
    stats: { power: 3, speed: 3, blast: 2, weight: 3 },
    density: 0.0046,
    radius: 22,
  },
  chuck: {
    type: 'chuck',
    name: 'Chuck',
    role: 'Speedster',
    color: '#facc15',
    accent: '#fef08a',
    abilityLabel: 'Superspeed dash',
    abilityDescription:
      'A hyperactive, fast-talking yellow bird who rockets forward mid-air along a flatter path to slice timber.',
    bestAgainst: 'Wood & Distant Towers',
    stats: { power: 3, speed: 5, blast: 1, weight: 2 },
    density: 0.0038,
    radius: 20,
  },
  bomb: {
    type: 'bomb',
    name: 'Bomb',
    role: 'Demolitionist',
    color: '#334155',
    accent: '#fb923c',
    abilityLabel: 'Shockwave blast',
    abilityDescription:
      'A chill black bird with explosive blast powers that detonate nearby structures and trigger TNT chains.',
    bestAgainst: 'Stone Clusters & TNT',
    stats: { power: 4, speed: 2, blast: 5, weight: 4 },
    density: 0.0056,
    radius: 25,
  },
  blues: {
    type: 'blues',
    name: 'The Blues',
    role: 'Ice Triplets',
    color: '#0ea5e9',
    accent: '#bae6fd',
    abilityLabel: 'Triple split',
    abilityDescription:
      'Jay, Jake, and Jim split into three small blue triplets mid-air to tear clean through ice and glass.',
    bestAgainst: 'Glass & Ice Vaults',
    stats: { power: 2, speed: 4, blast: 2, weight: 1 },
    density: 0.0036,
    radius: 16,
  },
  matilda: {
    type: 'matilda',
    name: 'Matilda',
    role: 'Sky Bomber',
    color: '#f8fafc',
    accent: '#fde68a',
    abilityLabel: 'Egg drop',
    abilityDescription:
      'A nurturing white hen who vaults upward mid-flight while dropping an explosive egg bomb directly below.',
    bestAgainst: 'Roofs & Guarded Pits',
    stats: { power: 4, speed: 3, blast: 4, weight: 3 },
    density: 0.0044,
    radius: 23,
  },
  terence: {
    type: 'terence',
    name: 'Terence',
    role: 'Heavy Powerhouse',
    color: '#991b1b',
    accent: '#fca5a5',
    abilityLabel: 'Heavy slam',
    abilityDescription:
      'A massive, silent powerhouse bird whose crushing slam triggers a shockwave dust ring and flattens stone.',
    bestAgainst: 'Thick Stone & Keeps',
    stats: { power: 5, speed: 1, blast: 3, weight: 5 },
    density: 0.0098,
    radius: 31,
  },
  hal: {
    type: 'hal',
    name: 'Hal',
    role: 'Boomerang',
    color: '#16a34a',
    accent: '#86efac',
    abilityLabel: 'Boomerang spin',
    abilityDescription:
      'A clever green bird with a curved beak who spins backward mid-air to strike behind towering shields.',
    bestAgainst: 'Rear Weak Points',
    stats: { power: 3, speed: 4, blast: 2, weight: 3 },
    density: 0.0043,
    radius: 21,
  },
  bubbles: {
    type: 'bubbles',
    name: 'Bubbles',
    role: 'Expander',
    color: '#f97316',
    accent: '#fed7aa',
    abilityLabel: 'Mega inflate',
    abilityDescription:
      'A small orange bird that puffs up to giant size mid-air, knocking cramped towers and debris apart.',
    bestAgainst: 'Tight Timber Frames',
    stats: { power: 4, speed: 3, blast: 4, weight: 4 },
    density: 0.004,
    radius: 17,
  },
  stella: {
    type: 'stella',
    name: 'Stella',
    role: 'Bubble Striker',
    color: '#ec4899',
    accent: '#fbcfe8',
    abilityLabel: 'Bubble lift',
    abilityDescription:
      'An optimistic pink bird whose shimmering pink bubbles float blocks and pigs upward before dropping them.',
    bestAgainst: 'Stacked Columns',
    stats: { power: 3, speed: 4, blast: 3, weight: 2 },
    density: 0.004,
    radius: 19,
  },
  silver: {
    type: 'silver',
    name: 'Silver',
    role: 'Loop Tactician',
    color: '#94a3b8',
    accent: '#e2e8f0',
    abilityLabel: 'Loop dive',
    abilityDescription:
      'A quick-witted silver bird who pulls a sharp swooping loop and dives straight down with crushing force.',
    bestAgainst: 'High Spires & Stone',
    stats: { power: 4, speed: 5, blast: 2, weight: 3 },
    density: 0.0052,
    radius: 20,
  },
};

export interface PigStats {
  radius: number;
  hp: number;
  score: number;
  density: number;
}

export const PIG_STATS: Record<PigType, PigStats> = {
  scout: { radius: 21, hp: 20, score: 3000, density: 0.0024 },
  guard: { radius: 23, hp: 38, score: 4500, density: 0.003 },
  king: { radius: 30, hp: 64, score: 8000, density: 0.0038 },
};

export type PredictedTarget =
  | 'none'
  | 'ground'
  | 'wood'
  | 'glass'
  | 'stone'
  | 'tnt'
  | 'barrel'
  | 'obstacle'
  | 'pig';

export interface GameHudSnapshot {
  phase: GamePhase;
  levelId: number;
  levelName: string;
  levelSubtitle: string;
  theme: ThemeId;
  score: number;
  bestScore: number;
  pigsAlive: number;
  pigsTotal: number;
  birdsRemaining: BirdType[];
  activeBird: BirdType | null;
  abilityReady: boolean;
  isAiming: boolean;
  aimSource: 'none' | 'mouse' | 'hand';
  powerPct: number;
  yawDeg: number;
  pitchDeg: number;
  slowMotion: boolean;
  starsEarned: number;
  bonusBirds: number;
  isNewBest?: boolean;
  handCursor: { x: number; y: number; visible: boolean; pinching: boolean };
  popups: FloatingPopup[];
  muted: boolean;
  progressHint: string;
  blocksTotal?: number;
  blocksDestroyed?: number;
  birdsUsed?: number;
  birdsTotal?: number;
  abilitiesUsed?: number;
  predictedTarget?: PredictedTarget;
  shotFeedback?: string;
  abilityState?: 'none' | 'ready' | 'active' | 'used';
  abilityCallout?: string;
  abilityFeedbackPct?: number;
  precisionAim?: boolean;
  comboCount?: number;
  difficulty?: DifficultyTier;
  mechanicTag?: string;
  isChallenge?: boolean;
  windSpeed?: number;
  bonusObjective?: {
    label: string;
    achieved: boolean;
    reward: number;
    progressText?: string;
  };
}

export interface LevelProgress {
  stars: number;
  bestScore: number;
  completed?: boolean;
  bonusComplete?: boolean;
}

export const WORLD_2D = {
  WIDTH: 1520,
  GROUND_Y: 620,
  SLING_X: 250,
  POUCH_Y: 486,
  MAX_PULL: 118,
  MIN_PULL: 18,
  /** Fixed Matter.js step size in ms */
  STEP_MS: 1000 / 60,
  /** Gravity scale matching Matter.js default (y=1, scale=0.001) */
  GRAVITY_SCALE: 0.001,
  /** Max launch velocity in px per fixed step */
  LAUNCH_SPEED_SCALE: 0.186,
  AIR_DRAG: 0.0014,
  TRAJECTORY_DOTS: 26,
};
