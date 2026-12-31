/**
 * CircuitLoft — Shared Types & Hardware Constants for ComponentRig Subsystems
 */

import * as THREE from 'three';
import type { CatalogDevice } from '../../core/catalog';
import type { LedColorId } from '../../core/contracts';
import type { RealPcbBoardVisualRig } from './pcbBoardMesh';

export const LED_COLOR_PALETTE: Record<
  LedColorId,
  { offDomeHex: number; domeHex: number; glowHex: number; haloCss: string }
> = {
  red: { offDomeHex: 0x6b0d11, domeHex: 0xe01b22, glowHex: 0xff1616, haloCss: 'rgba(255, 42, 34, 0.96)' },
  green: { offDomeHex: 0x0c4f24, domeHex: 0x14b84d, glowHex: 0x00ef52, haloCss: 'rgba(28, 255, 108, 0.96)' },
  blue: { offDomeHex: 0x102f7a, domeHex: 0x1e66f5, glowHex: 0x1c7cff, haloCss: 'rgba(56, 152, 255, 0.96)' },
  yellow: { offDomeHex: 0x7a5005, domeHex: 0xe8a80a, glowHex: 0xffcc00, haloCss: 'rgba(255, 214, 36, 0.96)' },
  white: { offDomeHex: 0x8b97a8, domeHex: 0xdce8f8, glowHex: 0xf4f9ff, haloCss: 'rgba(240, 248, 255, 0.96)' },
};

let sharedLedHaloTexture: THREE.CanvasTexture | null = null;

export function getSharedLedHaloTexture(): THREE.CanvasTexture {
  if (sharedLedHaloTexture) return sharedLedHaloTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0.5, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.2, 'rgba(255, 255, 255, 0.88)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.10)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;
  sharedLedHaloTexture = tex;
  return tex;
}

export const IOT_LED_NODE_NAMES = new Set<string>([
  'LED_Power',
  'LED_Builtin',
  'LED_TX',
  'LED_RX',
  'LED_Backlight',
  'LED_DO',
  'LED_Relay',
  'LED_Active',
]);

export const IOT_ROTATABLE_NODES = new Set<string>(['Servo_Horn', 'Pot_Trim_Screw']);

export const IOT_BUTTON_CONFIG: Record<
  string,
  { action: 'reset' | 'boot'; maxDepress: number; labelEn: string; labelFa: string }
> = {
  Btn_Reset: {
    action: 'reset',
    maxDepress: 0.0008,
    labelEn: 'Reset Button (RESET)',
    labelFa: 'دکمه ریست (RESET)',
  },
  Btn_EN: {
    action: 'reset',
    maxDepress: 0.0006,
    labelEn: 'Enable / Reset (EN)',
    labelFa: 'دکمه ریست (EN)',
  },
  Btn_BOOT: {
    action: 'boot',
    maxDepress: 0.0006,
    labelEn: 'Bootloader Mode (BOOT)',
    labelFa: 'دکمه بوت‌لودر (BOOT)',
  },
};

/** Fallback bench bounds (meters) for instant synchronous framing/collision before manifest loads */
export const BENCH_COMP_FALLBACK_BOUNDS: Record<
  string,
  { size: [number, number, number]; center: [number, number, number]; minY: number }
> = {
  'arduino-uno-r3': { size: [0.0712, 0.0138, 0.0534], center: [0, 0.0069, 0], minY: 0 },
  'lcd-16x4-green': { size: [0.087, 0.0158, 0.06], center: [0.01145, 0.0045, 0.0267], minY: -0.0034 },
  'actuator-servo-sg90': { size: [0.0322, 0.0344, 0.0187], center: [0, 0.0138, -0.0081], minY: -0.0034 },
  'module-relay-1ch': { size: [0.043, 0.023, 0.0175], center: [0.0191, 0.0081, 0], minY: -0.0034 },
  'rfid-rc522': { size: [0.06, 0.0106, 0.04], center: [-0.0258, 0.0019, 0], minY: -0.0034 },
  'battery-9v-6f22': { size: [0.0265, 0.0485, 0.0175], center: [0, 0.02425, 0], minY: 0 },
  'battery-box-dc': { size: [0.048, 0.0175, 0.0303], center: [0, 0.00875, 0.00015], minY: 0 },
  'motor-dc-fa130': { size: [0.02016, 0.0153, 0.0395], center: [0, 0.00765, 0.00285], minY: 0 },
  'motor-bldc-fan-12v': { size: [0.0445, 0.04, 0.0122], center: [0.0022, 0.02, 0], minY: 0 },
  'fan-mini-2010-5v': { size: [0.024, 0.0203, 0.0101], center: [0.002, 0.0101, 0], minY: 0 },
  'fan-mini-3010-5v': { size: [0.034, 0.0303, 0.0101], center: [0.002, 0.0151, 0], minY: 0 },
  'cool-pad-to220': { size: [0.021, 0.024, 0.0163], center: [0, 0.012, 0.0008], minY: 0 },
  'cool-pad-board': { size: [0.0805, 0.0123, 0.055], center: [0, 0.0061, 0], minY: 0 },
};

/** Reserved Phase 2 thermal FLIR / burnout hook handle per placed component */
export interface ThermalMaterialHook {
  setThermalState: (temperatureC: number, burnoutFactor: number) => void;
}

export type SevenSegKey = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp';

export interface DipLeverBinding {
  index: number;
  obj: THREE.Object3D;
  baseZ: number;
  curOffset: number;
  targetOffset: number;
}

export interface ComponentInteractiveHit {
  componentId: string;
  designator: string;
  kind:
    | 'pot-shaft'
    | 'switch-cap'
    | 'iot-button'
    | 'usb-plug'
    | 'slide-switch'
    | 'dip-lever'
    | 'encoder-shaft'
    | 'antenna-tune';
  buttonNodeName?: string;
  pulseAction?: 'reset' | 'boot';
  usbPlugged?: boolean;
  slideClosed?: boolean;
  dipIndex?: number;
  dipOn?: boolean;
  labelEn?: string;
  labelFa?: string;
}

export interface McuUsbCableHandle {
  readonly plugGroup: THREE.Group;
  readonly cableGroup: THREE.Group;
  isPlugged(): boolean;
  setEnvIntensity(intensity: number): void;
  setHovered(hovered: boolean): boolean;
  syncState(plugged: boolean, lifted: boolean, burnedOut: boolean): boolean;
  syncPose(): boolean;
  getWorldHitBox(outBox: THREE.Box3): boolean;
  getRaycastTargets(): THREE.Object3D[];
  dispose(): void;
}

export interface ComponentPinPick {
  componentId: string;
  designator: string;
  pinId: string;
  pinName: string;
  worldPos: [number, number, number];
}

export interface SavedCompMaterial {
  mat: THREE.MeshStandardMaterial;
  colorHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  opacity: number;
  transparent: boolean;
  map: THREE.Texture | null;
}

export interface IotLedBinding {
  mat: THREE.MeshStandardMaterial;
  baseColorHex: number;
  baseEmissiveHex: number;
  baseEmissiveIntensity: number;
}

export interface IotButtonBinding {
  nodeName: string;
  action: 'reset' | 'boot';
  obj: THREE.Object3D;
  baseY: number;
  curDepress: number;
  holdTimer: number;
  maxDepress: number;
}

export interface IotRotNodeBinding {
  obj: THREE.Object3D;
  curRad: number;
  targetRad: number;
}

export interface IoTCanvasBinding {
  screenKind: 'lcd-16x4' | 'oled-096' | null;
  screenMesh: THREE.Mesh | null;
  screenMat: THREE.MeshStandardMaterial | null;
  screenCanvas: HTMLCanvasElement | null;
  screenTex: THREE.CanvasTexture | null;
  lastScreenSig: string;
}

export interface ManagedComponentEntry extends IoTCanvasBinding {
  id: string;
  catalogId: string;
  designator: string;
  physicalPreviewId: CatalogDevice['physicalPreviewId'];
  isBenchComponent: boolean;
  benchPosSig: string;
  seatY: number;
  bodyCenterLocal: THREE.Vector3;
  contactShadow: THREE.Mesh | null;
  root: THREE.Group;
  bodyWrapper: THREE.Group;
  bodyModel: THREE.Group | null;
  leadsGroup: THREE.Group;
  labelsGroup: THREE.Group;
  shortRing: THREE.Mesh;
  selectRing: THREE.Mesh;
  thermalHook: ThermalMaterialHook;

  // Phase 2 live physics & interactive sub-part bindings
  savedMaterials: SavedCompMaterial[];
  ledDomeMat: THREE.MeshStandardMaterial | null;
  ledHalo: THREE.Sprite | null;
  ledColor: LedColorId;
  ledBrightness: number;
  fuseFilament: THREE.Object3D | null;
  fuseGlassMat: THREE.MeshStandardMaterial | null;
  potShaft: THREE.Object3D | null;
  potCurAngle: number;
  potTargetAngle: number;
  switchCap: THREE.Object3D | null;
  switchBaseCapY: number;
  switchCurDepress: number;
  switchTargetDepress: number;

  // Phase 5/6/7/14 Embedded, IoT & Commercial Digital/Actuator bindings
  iotLedMats: Map<string, IotLedBinding>;
  lastIotLedSig: string;
  iotRotNodes: Map<string, IotRotNodeBinding>;
  iotButtons: IotButtonBinding[];
  prevRelayClosed: boolean | null;
  prevBuzzerActive: boolean;
  buzzerFreqHz: number;
  buzzerChirpTimer: number;
  usbCableRig: McuUsbCableHandle | null;
  lastUsbStateSig: string;

  // Phase 14: DIP IC marking, 5161AS 7-seg, RGB LED, FA-130 motor, SS12D00 slide switch, DS-04 DIP switch
  icMarkingMesh: THREE.Mesh | null;
  sevenSegMats: Map<SevenSegKey, THREE.MeshStandardMaterial>;
  lastSevenSegSig: string;
  rgbDomeMat: THREE.MeshStandardMaterial | null;
  lastRgbSig: string;
  motorShaftObj: THREE.Object3D | null;
  motorRpm: number;
  motorNominalRpm: number;
  motorDir: -1 | 0 | 1;
  motorCurAngleRad: number;
  motorTargetAngleRad: number | null;
  motorAxis: 'X' | 'Y' | 'Z';
  fanAirflowGroup: THREE.Group | null;
  fanAirflowPhase: number;
  slideSwitchKnob: THREE.Object3D | null;
  slideSwitchBaseX: number;
  slideSwitchCurOffset: number;
  slideSwitchTargetOffset: number;
  dipLevers: DipLeverBinding[];

  // Phase 53 & 54: 10-Seg Bar Graph LEDs, Speaker Cone, Peltier Plates, Toggle Lever, EC11 Encoder, Magnetic Test & Tunable Antennas
  barGraphMats: Map<number, THREE.MeshStandardMaterial>;
  lastBarGraphSig: string;
  speakerConeObj: THREE.Object3D | null;
  speakerConeBaseZ: number;
  speakerExcursionNorm: number;
  speakerPhase: number;
  peltierColdMat: THREE.MeshStandardMaterial | null;
  peltierHotMat: THREE.MeshStandardMaterial | null;
  lastPeltierSig: string;
  toggleLeverObj: THREE.Object3D | null;
  toggleLeverCurRad: number;
  toggleLeverTargetRad: number;
  encoderShaftObj: THREE.Object3D | null;
  encoderCurRad: number;
  encoderTargetRad: number;
  antWhipObj: THREE.Object3D | null;
  antWhipBaseY: number;
  antWhipCurY: number;
  antWhipTargetY: number;
  antHingeObj: THREE.Object3D | null;
  antHingeCurRad: number;
  antHingeTargetRad: number;
  magneticClickObj: THREE.Object3D | null;

  // Phase 18: Procedural Black-Box DIP IC live status LED & top laser plate + Real 3D PCB Board live visual rig
  bbxStatusLedMat: THREE.MeshStandardMaterial | null;
  bbxTopPlateMesh: THREE.Mesh | null;
  lastBbxLedSig: string;
  pcbBoardRig: RealPcbBoardVisualRig | null;
  lastPcbVisualSig: string;

  // Last applied visual physics state (dirty guard to skip idle material writes)
  lastVisualSig: string;
  tempC: number;
  thermalStress: number;
  burnedOut: boolean;
  voltageV: number;
  currentA: number;

  // Optional floating live V / I overlay badge sprite (allocated lazily when showViOverlay is enabled)
  viBadgeSprite: THREE.Sprite | null;
  viBadgeCanvas: HTMLCanvasElement | null;
  viBadgeTex: THREE.CanvasTexture | null;
  viBadgeHeightY: number;
  lastViBadgeSig: string;

  // Animation state
  animMode: 'plunge' | 'idle' | 'extracting' | 'lifted';
  animTime: number;
  liftY: number;
  baseBodyY: number;
  plungeSoundPlayed: boolean;

  // Tracked state to avoid redundant rebuilds
  pinSignature: string;
  rotationDeg: 0 | 90 | 180 | 270;
  resistorVisualKey: string;
  worldCenter: THREE.Vector3;
  worldBox: THREE.Box3;
  /** Tight physical 3D body bounds (no +2mm mouse-pick padding) for zero-intersection wire/cable routing */
  physicalBodyBox: THREE.Box3;
  loading: boolean;
}
