export type RaceMode = 'race' | 'timetrial';

export type GamePhase = 'title' | 'countdown' | 'racing' | 'paused' | 'finished';

export type CameraMode = 'chase' | 'rally' | 'top';

export type GraphicsQuality = 'high' | 'low';

export type TrackId = 'sunburst' | 'tangerine' | 'alpine';

export type SurfaceType = 'asphalt' | 'kerb' | 'offroad' | 'boost';

export type BoostTier = 0 | 1 | 2 | 3;

export interface Vec2 {
  x: number;
  z: number;
}

export interface SplineSample {
  x: number;
  z: number;
  tx: number; // unit tangent x
  tz: number; // unit tangent z
  rx: number; // unit right normal x (forward x up = right = (-tz, tx))
  rz: number; // unit right normal z
  s: number;  // cumulative arc-length from start line
  curvature: number; // signed curvature (positive = turning RIGHT, negative = turning LEFT)
  roadHalfWidth: number;
  barrierHalfWidth: number;
  kerbSide: -1 | 0 | 1 | 2; // 0 none, -1 left, 1 right, 2 both
  gravelSide: -1 | 0 | 1;    // 0 none, -1 left, 1 right
}

export interface BoostPad {
  sStart: number;
  sEnd: number;
  offset: number; // lateral offset along right normal
  width: number;
}

export interface SceneryProp {
  kind:
    | 'pine'
    | 'stonepine'
    | 'palm'
    | 'cactus'
    | 'agave'
    | 'scrub'
    | 'boulder'
    | 'mesa'
    | 'peak'
    | 'chalet'
    | 'umbrella'
    | 'awning'
    | 'bollard'
    | 'pennant'
    | 'marker'
    | 'sailboat'
    | 'tirestack';
  x: number;
  z: number;
  yOffset: number;
  scale: number;
  rotation: number;
  color: string;
  accent?: string;
}

export interface TrackPalette {
  sky: string;
  horizon: string;
  fog: string;
  terrain: string;
  terrainAlt: string;
  water?: string;
  road: string;
  roadLine: string;
  kerbA: string;
  kerbB: string;
  gravel: string;
  barrierA: string;
  barrierB: string;
  accent: string;
  minimapBg: string;
  minimapRoad: string;
}

export interface TrackBounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
}

export interface Track {
  id: TrackId;
  name: string;
  region: string;
  difficulty: 'FAST' | 'TECHNICAL' | 'BALANCED';
  laps: number;
  totalLength: number;
  samples: SplineSample[];
  sampleSpacing: number;
  boostPads: BoostPad[];
  props: SceneryProp[];
  waterLevel: number | null;
  waterMinZ?: number;
  palette: TrackPalette;
  bounds: TrackBounds;
  sectorCount: number;
  svgPath: string;
  svgViewBox: string;
}

export interface CarLivery {
  id: string;
  name: string;
  body: string;
  stripe: string;
  accent: string;
  number: string;
}

export interface CarInput {
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // -1 (LEFT) .. +1 (RIGHT)
  drift: boolean;
  boostRelease: boolean;
}

export interface CarState {
  id: string;
  name: string;
  isPlayer: boolean;
  livery: CarLivery;
  // Planar 3D ground coordinates (x, z), y = 0
  x: number;
  z: number;
  vx: number;
  vz: number;
  // Heading angle around +Y axis: forward = (sin(h), 0, cos(h)), right = (-cos(h), 0, sin(h))
  // LEFT increases heading; RIGHT decreases heading.
  heading: number;
  yawVel: number;
  steerAngle: number; // visual front wheel steer angle (radians, positive = left)
  wheelSpin: number;  // cumulative rotation angle for wheels
  speed: number;
  forwardSpeed: number;
  lateralSpeed: number;
  slipAngle: number;
  drifting: boolean;
  driftDir: number; // -1 = left drift, +1 = right drift, 0 = none
  driftCharge: number;
  driftTier: BoostTier;
  storedBoostTier: BoostTier;
  boostTimer: number;
  boostStrength: number;
  boostActiveTier: BoostTier;
  surface: SurfaceType;
  wallScraping: boolean;
  lastImpactSpeed: number;
  braking: boolean;
  gear: number;
  // Suspension visual state (reactive bodyGroup roll/pitch/bounce)
  bodyRoll: number;
  bodyPitch: number;
  bodyBounce: number;
  // Track spline progress & anti-cheat lap tracking
  sampleIndex: number;
  lapProgress: number;
  distanceFromCenter: number;
  signedOffset: number; // positive along right normal
  lap: number;
  highestSector: number;
  sectorsPassedMask: number;
  sectorTimes: number[];
  lastSectorDelta: number | null;
  lastSectorFlashTimer: number;
  lapStartTime: number;
  bestLapTime: number | null;
  lastLapTime: number | null;
  finished: boolean;
  finishTime: number | null;
  totalProgress: number;
  // AI properties
  aiSkill: number;
  aiPreferredOffset: number;
  aiLaneTimer: number;
  // Visual feedback
  hitFlash: number;
  prevRearLeft: Vec2 | null;
  prevRearRight: Vec2 | null;
}

export interface GhostFrame {
  t: number;
  x: number;
  z: number;
  heading: number;
  steerAngle: number;
  drifting: boolean;
  boosting: boolean;
}

export interface Particle {
  active: boolean;
  kind: 'smoke' | 'dust' | 'spark' | 'confetti';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  life: number;
  maxLife: number;
  colorHex: number;
  alpha: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spin: number;
}

export interface SavedTrackRecord {
  bestRaceTime: number | null;
  bestLapTime: number | null;
  bestSectorSplits: number[];
  ghostFrames: GhostFrame[];
  ghostLiveryId: string | null;
}

export interface StandingRow {
  id: string;
  name: string;
  isPlayer: boolean;
  livery: CarLivery;
  position: number;
  finishTime: number | null;
  bestLapTime: number | null;
  finished: boolean;
  gapSeconds: number;
}

export interface MinimapCar {
  id: string;
  x: number;
  z: number;
  heading: number;
  color: string;
  isPlayer: boolean;
  isGhost?: boolean;
}

export interface PopupNotice {
  id: number;
  text: string;
  tone: 'amber' | 'orange' | 'gold' | 'green' | 'red';
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: RaceMode;
  cameraMode: CameraMode;
  trackId: TrackId;
  trackName: string;
  selectedLiveryId: string;
  muted: boolean;
  countdownValue: number; // 3, 2, 1, 0 (GO!)
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  raceTime: number;
  currentLapTime: number;
  bestLapTime: number | null;
  personalBestLap: number | null;
  lastLapTime: number | null;
  speedKmh: number;
  gear: number;
  driftChargeRatio: number;
  driftTier: BoostTier;
  storedBoostTier: BoostTier;
  boosting: boolean;
  boostActiveTier: BoostTier;
  wrongWay: boolean;
  surface: SurfaceType;
  sectorDelta: number | null;
  sectorDeltaTimer: number;
  lapFlashTimer: number;
  hasGhost: boolean;
  hintAlpha: number;
  newLapRecord: boolean;
  newRaceRecord: boolean;
  bestSectorSplits: number[];
  playerLapSectorSplits: number[];
  topSpeedKmh: number;
  driftBoostCount: number;
  previousBestRaceTime: number | null;
  previousBestLapTime: number | null;
  previousBestSectorSplits: number[];
  standings: StandingRow[];
  minimapCars: MinimapCar[];
  trackRecords: Record<TrackId, SavedTrackRecord>;
  popup: PopupNotice | null;
  webglError: string | null;
  webglFailed: boolean;
  contextLost: boolean;
  engineReady: boolean;
  graphicsQuality: GraphicsQuality;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
}
