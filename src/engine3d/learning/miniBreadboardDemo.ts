/**
 * CircuitLoft — Phase 17 Step 3 Live Animated 3D Mini-Breadboard Demo Stage
 *
 * Displayed right inside the Learning Studio 3D viewport when the student enters Step 3
 * ("آزمایش واقعی روی برد" / "Live Board Test") inside ANY of the 32 component lessons:
 * - Photorealistic mini 400-tie-point white ABS breadboard on a dark ESD anti-static pad
 *   (mipmapped CanvasTexture tie-point grid, +5V red & GND blue power rails, recessed DIP trench).
 * - The active lesson's real Blender GLB mounted cleanly in the central component bay with live
 *   actuation (spinning FA-130 motor shaft, sweeping SG90 servo horn, lit 7-segment digits, live
 *   RGB LED dome mixing, sliding/DIP switches, rotating potentiometer, resistor color bands).
 * - Left side: up to 3 glowing Input Pin Indicators with live 3D CanvasTexture value badges
 *   (e.g., A=1, B=0, V=5V) and flat 90° solid-core signal wires that illuminate when HIGH.
 * - Right side: photorealistic 5mm glowing Output LED + radial photon halo + 330 Ω axial
 *   current-limiting resistor wired to GND, reacting live to `outputLedOn` & `outputLevel`.
 */

import * as THREE from 'three';
import { getCatalogDevice } from '../../core/catalog';
import type {
  ComponentLesson,
  LearningControlValues,
  LessonPhysicsOutput,
} from '../../core/learning';
import { AssetLoader, createContactShadowPlane, disposeObjectSubtree } from '../AssetLoader';
import { ComponentAnatomy3D, type AnatomyComponentId } from '../ComponentAnatomy3D';
import { applyIotPreviewScreenToObject } from '../componentRig/iotModuleVisuals';
import {
  applyPhase14PreviewDetailsToObject,
  computeVisualMotorOmegaFromVoltage,
  SEVEN_SEG_LIT_PALETTE,
} from '../componentRig/phase14Visuals';
import { applyResistorColorBandsToObject } from '../componentRig/resistorColorTexture';
import { buildRichInternalCutaway, type RichCutawayRig } from './richCutaways';

export type LessonStepMode = 'anatomy' | 'board-demo' | 'module-tour';

const BESPOKE_BOARD_ANATOMY_IDS: ReadonlySet<string> = new Set<AnatomyComponentId>([
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'led',
  'bjt',
  'mosfet',
  'transformer',
  'ic-dip8',
  'potentiometer',
  'fuse',
  'switch',
]);

export interface LessonBoardDemoState {
  labelFa?: string;
  labelEn?: string;
  inputs?: Record<string, number | boolean | string>;
  outputLedOn?: boolean;
  outputLevel?: number;
  noteFa?: string;
  noteEn?: string;
}

const BOARD_W = 0.132;
const BOARD_H = 0.0084;
const BOARD_D = 0.072;
const PAD_H = 0.0028;
const BOARD_TOP_Y = PAD_H + BOARD_H;

const SEVEN_SEG_DIGIT_BITS: Record<number, number> = {
  0: 0b0111111,
  1: 0b0000110,
  2: 0b1011011,
  3: 0b1001111,
  4: 0b1100110,
  5: 0b1101101,
  6: 0b1111101,
  7: 0b0000111,
  8: 0b1111111,
  9: 0b1101111,
};

const SEG_INDEX_MAP: Record<string, number> = {
  a: 0,
  b: 1,
  c: 2,
  d: 3,
  e: 4,
  f: 5,
  g: 6,
};

interface InputIndicatorSlot {
  group: THREE.Group;
  domeMat: THREE.MeshStandardMaterial;
  wireMat: THREE.MeshStandardMaterial;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
  badgeMesh: THREE.Mesh;
}

/** Generate a crisp 400-tie-point mini white ABS breadboard top-face CanvasTexture */
function createMiniBreadboardTopTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 560;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Warm-white ABS satin base
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#f4f6f9');
  bg.addColorStop(0.5, '#eef1f6');
  bg.addColorStop(1, '#e7ecf3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle plastic chamfer perimeter border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  // Power rail stripes (top red +5V / blue GND, bottom red +5V / blue GND)
  const drawRailStripe = (y: number, color: string, sign: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(42, y, W - 84, 5);
    ctx.font = 'bold 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign, 24, y + 2);
    ctx.fillText(sign, W - 24, y + 2);
  };
  drawRailStripe(22, '#dc2626', '+');
  drawRailStripe(82, '#2563eb', '−');
  drawRailStripe(H - 87, '#dc2626', '+');
  drawRailStripe(H - 27, '#2563eb', '−');

  // Subtle rail separator grooves
  ctx.fillStyle = '#d3dce8';
  ctx.fillRect(14, 98, W - 28, 3);
  ctx.fillRect(14, H - 101, W - 28, 3);

  // Center recessed DIP channel
  const trenchY = H * 0.5 - 20;
  const trenchGrad = ctx.createLinearGradient(0, trenchY, 0, trenchY + 40);
  trenchGrad.addColorStop(0, '#c8d2e0');
  trenchGrad.addColorStop(0.18, '#dde4ee');
  trenchGrad.addColorStop(0.82, '#e2e8f0');
  trenchGrad.addColorStop(1, '#bcc8d8');
  ctx.fillStyle = trenchGrad;
  ctx.fillRect(14, trenchY, W - 28, 40);

  // Tie-point metallic socket helper
  const drawHole = (cx: number, cy: number) => {
    ctx.fillStyle = '#c4cedb';
    ctx.fillRect(cx - 8, cy - 8, 16, 16);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - 5.5, cy - 5.5, 11, 11);
    ctx.fillStyle = '#475569';
    ctx.fillRect(cx - 3.5, cy - 3.5, 7, 2.5);
  };

  // Power rail holes (4 groups of 5 holes)
  const railYs = [42, 66, H - 66, H - 42];
  for (const ry of railYs) {
    for (let grp = 0; grp < 4; grp++) {
      for (let k = 0; k < 5; k++) {
        const hx = 92 + grp * 218 + k * 34;
        drawHole(hx, ry);
      }
    }
  }

  // Main terminal strips: 24 columns × 5 rows top (a..e) & 5 rows bottom (f..j)
  const colStart = 66;
  const colStep = 38.6;
  const topRows = [126, 154, 182, 210, 238];
  const botRows = [322, 350, 378, 406, 434];
  for (let c = 0; c < 24; c++) {
    const cx = colStart + c * colStep;
    for (const ry of topRows) drawHole(cx, ry);
    for (const ry of botRows) drawHole(cx, ry);
  }

  // Crisp silk-screened row letters & column numbers
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const topLetters = ['a', 'b', 'c', 'd', 'e'];
  const botLetters = ['f', 'g', 'h', 'i', 'j'];
  for (let r = 0; r < 5; r++) {
    ctx.fillText(topLetters[r], 28, topRows[r]);
    ctx.fillText(topLetters[r], W - 28, topRows[r]);
    ctx.fillText(botLetters[r], 28, botRows[r]);
    ctx.fillText(botLetters[r], W - 28, botRows[r]);
  }
  for (const colNum of [1, 5, 10, 15, 20, 24]) {
    const cx = colStart + (colNum - 1) * colStep;
    ctx.fillText(String(colNum), cx, 109);
    ctx.fillText(String(colNum), cx, H - 109);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/** Create radial additive photon glow sprite texture for the 5mm Output LED */
function createOutputHaloTexture(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.24, 'rgba(134,239,172,0.88)');
  grad.addColorStop(0.55, 'rgba(34,197,94,0.34)');
  grad.addColorStop(1.0, 'rgba(16,185,129,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** Paint a crisp miniature floating pill badge onto a 256×96 canvas */
function paintMiniPillBadge(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  title: string,
  valueText: string,
  active: boolean,
  accentHex: string
): void {
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Rounded dark translucent capsule
  const r = 18;
  ctx.beginPath();
  ctx.moveTo(r, 4);
  ctx.lineTo(W - r, 4);
  ctx.quadraticCurveTo(W - 4, 4, W - 4, r);
  ctx.lineTo(W - 4, H - r);
  ctx.quadraticCurveTo(W - 4, H - 4, W - r, H - 4);
  ctx.lineTo(r, H - 4);
  ctx.quadraticCurveTo(4, H - 4, 4, H - r);
  ctx.lineTo(4, r);
  ctx.quadraticCurveTo(4, 4, r, 4);
  ctx.closePath();

  ctx.fillStyle = active ? 'rgba(9, 24, 38, 0.94)' : 'rgba(15, 23, 42, 0.86)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = active ? accentHex : '#475569';
  ctx.stroke();

  // Status dot
  ctx.fillStyle = active ? accentHex : '#64748b';
  ctx.beginPath();
  ctx.arc(28, H * 0.5, 9, 0, Math.PI * 2);
  ctx.fill();

  // Key + live value
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.slice(0, 6), 48, H * 0.5);

  ctx.fillStyle = active ? '#f8fafc' : '#94a3b8';
  ctx.font = 'bold 30px "Consolas", "Segoe UI", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(valueText.slice(0, 7), W - 18, H * 0.5);

  tex.needsUpdate = true;
}

/** Build a clean 90°-bent solid-core breadboard jumper wire plunging cleanly into both holes */
function buildOrthogonalWireGeo(points: Array<[number, number, number]>, radius = 0.00048): THREE.TubeGeometry {
  const vecs: THREE.Vector3[] = [];
  for (let i = 0; i < points.length; i++) {
    const cur = new THREE.Vector3(points[i][0], points[i][1], points[i][2]);
    if (i > 0 && i < points.length - 1) {
      const prev = new THREE.Vector3(points[i - 1][0], points[i - 1][1], points[i - 1][2]);
      const next = new THREE.Vector3(points[i + 1][0], points[i + 1][1], points[i + 1][2]);
      const d1 = prev.distanceTo(cur);
      const d2 = next.distanceTo(cur);
      const c = Math.min(0.0018, d1 * 0.3, d2 * 0.3);
      if (c > 0.0002) {
        vecs.push(cur.clone().lerp(prev, c / d1));
        vecs.push(cur.clone().lerp(next, c / d2));
        continue;
      }
    }
    vecs.push(cur);
  }
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.25);
  return new THREE.TubeGeometry(curve, Math.max(24, vecs.length * 6), radius, 8, false);
}

/** Format an input key nicely for a miniature breadboard pin badge */
function formatPinShortKey(rawKey: string): string {
  const map: Record<string, string> = {
    inputA: 'A',
    inputB: 'B',
    gateType: 'GATE',
    voltageV: 'Vin',
    supplyV: 'Vcc',
    vccV: 'Vcc',
    baseV: 'Vb',
    vgsV: 'Vgs',
    vdsV: 'Vds',
    primaryV: 'Vp',
    freqHz: 'Hz',
    resistanceOhm: 'R',
    wiperPct: 'WPR',
    dutyPct: 'PWM',
    angleDeg: 'ANG',
    redPct: 'R',
    greenPct: 'G',
    bluePct: 'B',
    lux: 'LUX',
    tempC: '°C',
    distanceCm: 'cm',
    humidityPct: 'RH',
    closed: 'SW',
    pressed: 'BTN',
    position: 'POS',
    clockPulse: 'CLK',
    dataD: 'D',
    reset: 'RST',
    digit: 'BCD',
    enable: 'EN',
  };
  if (map[rawKey]) return map[rawKey];
  return rawKey.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'IN';
}

/** Format an input value cleanly for the miniature breadboard badge */
function formatPinShortValue(key: string, val: number | boolean | string): { text: string; active: boolean } {
  if (typeof val === 'boolean') {
    return { text: val ? 'HIGH' : 'LOW', active: val };
  }
  if (typeof val === 'string') {
    return { text: val.slice(0, 6).toUpperCase(), active: val !== 'off' && val !== '0' };
  }
  const k = key.toLowerCase();
  if (k.includes('volt') || k.endsWith('v')) {
    return { text: `${val.toFixed(val < 10 ? 1 : 0)}V`, active: Math.abs(val) > 0.2 };
  }
  if (k.includes('ohm') || k.includes('resist')) {
    const t = val >= 1000 ? `${(val / 1000).toFixed(1)}k` : `${Math.round(val)}Ω`;
    return { text: t, active: true };
  }
  if (k.includes('pct') || k.includes('duty') || k.includes('humid')) {
    return { text: `${Math.round(val)}%`, active: val > 5 };
  }
  if (k.includes('deg') || k.includes('angle')) {
    return { text: `${Math.round(val)}°`, active: val > 2 };
  }
  if (k.includes('freq') || k.includes('hz')) {
    return { text: val >= 1000 ? `${(val / 1000).toFixed(1)}k` : `${Math.round(val)}Hz`, active: val > 0 };
  }
  if (val === 0 || val === 1) {
    return { text: val === 1 ? '1' : '0', active: val === 1 };
  }
  return { text: `${Number(val.toFixed(1))}`, active: Math.abs(val) > 0.05 };
}

export class MiniBreadboardDemoRig {
  readonly group = new THREE.Group();
  readonly lesson: ComponentLesson;
  readonly activeCatalogId: string;
  readonly activeGlbPath: string;

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTexs: THREE.Texture[] = [];

  private readonly componentHolder = new THREE.Group();
  private mountedModel: THREE.Group | null = null;
  private mountedWrapper: THREE.Group | null = null;
  private mountedPreviewTex: THREE.CanvasTexture | null = null;

  // Phase 53: Simultaneous Live Board X-Ray & Internal Cutaway
  private boardAnatomy: ComponentAnatomy3D | null = null;
  private boardRichCutaway: RichCutawayRig | null = null;
  private boardCasingMats: Array<{
    mat: THREE.MeshStandardMaterial;
    colorHex: number;
    emissiveHex: number;
    emissiveIntensity: number;
    opacity: number;
    transparent: boolean;
    depthWrite: boolean;
  }> = [];
  private boardXray = 0;

  // Phase 53: Instanced current/electron pulses flowing along breadboard wire tracks
  private flowMesh: THREE.InstancedMesh | null = null;
  private flowMat: THREE.MeshBasicMaterial | null = null;
  private readonly flowPaths: THREE.Vector3[][] = [];
  private readonly flowDummy = new THREE.Object3D();
  private flowSpeed = 0;
  private flowDirection: -1 | 0 | 1 = 0;
  private flowPhase = 0;

  // Phase 53: Live interactive sensor stimulus prop (heat/light/object distance)
  private stimulusMesh: THREE.Mesh | null = null;
  private stimulusMat: THREE.MeshStandardMaterial | null = null;
  private stimulusBaseZ = -0.044;

  // Live mounted component handles
  private motorShaft: THREE.Object3D | null = null;
  private servoHorn: THREE.Object3D | null = null;
  private potShaft: THREE.Object3D | null = null;
  private slideKnob: THREE.Object3D | null = null;
  private slideBaseX = 0;
  private switchCap: THREE.Object3D | null = null;
  private switchCapBaseY = 0;
  private dipLevers: Array<{ idx: number; obj: THREE.Object3D; baseZ: number }> = [];
  private segMats: Array<{ key: string; mat: THREE.MeshStandardMaterial }> = [];
  private rgbDomeMat: THREE.MeshStandardMaterial | null = null;
  private ledDomeMat: THREE.MeshStandardMaterial | null = null;

  // Input indicator slots (left side of breadboard)
  private readonly inputSlots: InputIndicatorSlot[] = [];

  // Output 5mm LED + halo + badge (right side of breadboard)
  private outputLedDomeMat!: THREE.MeshStandardMaterial;
  private outputLedDieMat!: THREE.MeshStandardMaterial;
  private outputSignalWireMat!: THREE.MeshStandardMaterial;
  private outputHalo!: THREE.Sprite;
  private outputHaloMat!: THREE.SpriteMaterial;
  private outputBadgeCanvas!: HTMLCanvasElement;
  private outputBadgeTex!: THREE.CanvasTexture;

  // Live animation state
  private outputLedOn = false;
  private outputLevel = 0;
  private motorOmega = 0;
  private servoTargetRad = 0;
  private servoCurRad = 0;
  private animPhase = 0;
  private lastDemoState: LessonBoardDemoState | null = null;
  private lastPhysics: LessonPhysicsOutput | null = null;
  private lastControls: LearningControlValues = {};
  private disposed = false;

  constructor(
    lesson: ComponentLesson,
    private readonly maxAnisotropy: number,
    private readonly isDarkTheme: boolean,
    private readonly onLoaded?: () => void,
    overrideCatalogId?: string | null
  ) {
    this.lesson = lesson;
    const overrideDev = overrideCatalogId ? getCatalogDevice(overrideCatalogId) : undefined;
    this.activeCatalogId = overrideDev?.id ?? lesson.catalogId;
    this.activeGlbPath = overrideDev?.glbPath ?? lesson.glbPath;
    this.group.name = `MiniBreadboardDemo_${lesson.id}`;
    this.componentHolder.name = 'MiniBoard_ActiveComponent';
    this.group.add(this.componentHolder);

    this.buildBaseAndBreadboard();
    this.buildPowerBusWires();
    this.buildInputIndicators();
    this.buildOutputLedAndResistor();
    this.buildAuxiliaryCircuit();
    this.buildWireCurrentPulses();

    void this.loadMountedComponent();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMats.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.ownedTexs.push(t);
    return t;
  }

  private buildBaseAndBreadboard(): void {
    // 1. Dark ESD anti-static silicone workbench mat pad
    const padMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.isDarkTheme ? 0x10212e : 0x1e3a4c,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    const pad = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.168, PAD_H, 0.108)), padMat);
    pad.position.set(0, PAD_H * 0.5, 0);
    pad.receiveShadow = true;
    this.group.add(pad);

    // Subtle cyan perimeter edge around ESD mat
    const edgeMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
    );
    const edgeLines = new THREE.LineSegments(
      this.trackGeo(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.169, PAD_H + 0.0004, 0.109))),
      edgeMat
    );
    edgeLines.position.set(0, PAD_H * 0.5, 0);
    this.group.add(edgeLines);

    // Soft contact shadow directly underneath breadboard
    const shadow = createContactShadowPlane(BOARD_W + 0.014, BOARD_D + 0.014, 0, 0, 0.55);
    shadow.position.y = PAD_H + 0.0002;
    this.group.add(shadow);

    // 2. White ABS Mini Breadboard body with mipmapped socket grid top texture
    const topTex = this.trackTex(createMiniBreadboardTopTexture(this.maxAnisotropy));
    const sideMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6ebf2,
        roughness: 0.36,
        metalness: 0.04,
      })
    );
    const topMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.34,
        metalness: 0.06,
      })
    );
    const boardMaterials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
    const boardMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D)),
      boardMaterials
    );
    boardMesh.position.set(0, PAD_H + BOARD_H * 0.5, 0);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    this.group.add(boardMesh);

    // Subtle physical mounting bezel framing central component bay
    const bayMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.lesson.accentHex).getHex(),
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );
    const bayFrame = new THREE.LineSegments(
      this.trackGeo(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.048, 0.0006, 0.040))),
      bayMat
    );
    bayFrame.position.set(0, BOARD_TOP_Y + 0.0004, 0);
    this.group.add(bayFrame);
  }

  private buildPowerBusWires(): void {
    const redMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.08 })
    );
    const blackMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.12 })
    );

    const yPlug = BOARD_TOP_Y - 0.0012;
    const yFlat = BOARD_TOP_Y + 0.0016;

    // +5V red power jumper from top red rail (-0.0305 z) into central component VCC
    const vccWire = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo([
          [-0.012, yPlug, -0.0305],
          [-0.012, yFlat, -0.0305],
          [-0.012, yFlat, -0.016],
          [-0.006, yFlat, -0.016],
          [-0.006, yPlug, -0.016],
        ])
      ),
      redMat
    );
    vccWire.castShadow = true;
    this.group.add(vccWire);

    // +5V red feed to input switches rail
    const inVccWire = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo([
          [-0.052, yPlug, -0.0305],
          [-0.052, yFlat, -0.0305],
          [-0.052, yFlat, -0.015],
          [-0.048, yFlat, -0.015],
          [-0.048, yPlug, -0.015],
        ])
      ),
      redMat
    );
    inVccWire.castShadow = true;
    this.group.add(inVccWire);

    // GND black jumper from central component GND to bottom blue rail (+0.0305 z)
    const gndWire = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo([
          [0.008, yPlug, 0.016],
          [0.008, yFlat, 0.016],
          [0.008, yFlat, 0.0305],
          [0.014, yFlat, 0.0305],
          [0.014, yPlug, 0.0305],
        ])
      ),
      blackMat
    );
    gndWire.castShadow = true;
    this.group.add(gndWire);
  }

  private buildInputIndicators(): void {
    const slotZs = [-0.015, 0.0, 0.015];
    const wireColors = [0x38bdf8, 0xf59e0b, 0xa78bfa];

    const housingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.25 })
    );
    const pinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.94 })
    );
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.0036, 0.0040, 0.0034, 18));
    const domeGeo = this.trackGeo(new THREE.SphereGeometry(0.0029, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62));
    const pinGeo = this.trackGeo(new THREE.CylinderGeometry(0.00035, 0.00035, 0.003, 6));
    const badgeGeo = this.trackGeo(new THREE.PlaneGeometry(0.024, 0.009));

    const yPlug = BOARD_TOP_Y - 0.0012;
    const yFlat = BOARD_TOP_Y + 0.0018;

    for (let i = 0; i < 3; i++) {
      const sz = slotZs[i];
      const slotGroup = new THREE.Group();
      slotGroup.name = `MiniBoard_InputSlot_${i}`;
      slotGroup.visible = false;

      // Miniature tactile indicator socket + glowing dome
      const base = new THREE.Mesh(baseGeo, housingMat);
      base.position.set(-0.047, BOARD_TOP_Y + 0.0017, sz);
      base.castShadow = true;
      slotGroup.add(base);

      const pinL = new THREE.Mesh(pinGeo, pinMat);
      pinL.position.set(-0.0485, BOARD_TOP_Y, sz);
      const pinR = new THREE.Mesh(pinGeo, pinMat);
      pinR.position.set(-0.0455, BOARD_TOP_Y, sz);
      slotGroup.add(pinL, pinR);

      const domeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          emissive: new THREE.Color(wireColors[i]),
          emissiveIntensity: 0.06,
          roughness: 0.16,
          metalness: 0.08,
        })
      );
      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.set(-0.047, BOARD_TOP_Y + 0.0033, sz);
      slotGroup.add(dome);

      // Flat orthogonal signal jumper wire from indicator to component left terminal
      const wireMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: wireColors[i],
          emissive: new THREE.Color(wireColors[i]),
          emissiveIntensity: 0.05,
          roughness: 0.34,
          metalness: 0.1,
        })
      );
      const targetZ = (i - 1) * 0.0072;
      const elbowX = -0.029 - i * 0.0032;
      const wireMesh = new THREE.Mesh(
        this.trackGeo(
          buildOrthogonalWireGeo([
            [-0.042, yPlug, sz],
            [-0.042, yFlat, sz],
            [elbowX, yFlat, sz],
            [elbowX, yFlat, targetZ],
            [-0.017, yFlat, targetZ],
            [-0.017, yPlug, targetZ],
          ])
        ),
        wireMat
      );
      wireMesh.castShadow = true;
      slotGroup.add(wireMesh);

      // Crisp 3D tilted CanvasTexture value pill resting right beside the input indicator
      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = 256;
      badgeCanvas.height = 96;
      const badgeTex = this.trackTex(new THREE.CanvasTexture(badgeCanvas));
      badgeTex.colorSpace = THREE.SRGBColorSpace;
      badgeTex.anisotropy = Math.min(4, this.maxAnisotropy);
      const badgeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: badgeTex,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const badgeMesh = new THREE.Mesh(badgeGeo, badgeMat);
      badgeMesh.position.set(-0.062, BOARD_TOP_Y + 0.0095, sz);
      badgeMesh.rotation.x = -0.58;
      badgeMesh.renderOrder = 14;
      slotGroup.add(badgeMesh);

      this.group.add(slotGroup);
      this.inputSlots.push({
        group: slotGroup,
        domeMat,
        wireMat,
        badgeCanvas,
        badgeTex,
        badgeMesh,
      });
    }
  }

  private buildOutputLedAndResistor(): void {
    const outX = 0.046;
    const ledZ = -0.007;
    const yPlug = BOARD_TOP_Y - 0.0012;
    const yFlat = BOARD_TOP_Y + 0.0018;

    const leadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.95 })
    );

    // 1. Signal wire from component output pin (+0.017, 0) to Output LED anode
    this.outputSignalWireMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 0.05,
        roughness: 0.34,
        metalness: 0.1,
      })
    );
    const outWire = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo([
          [0.017, yPlug, 0.0],
          [0.017, yFlat, 0.0],
          [0.031, yFlat, 0.0],
          [0.031, yFlat, ledZ],
          [outX - 0.0025, yFlat, ledZ],
          [outX - 0.0025, yPlug, ledZ],
        ])
      ),
      this.outputSignalWireMat
    );
    outWire.castShadow = true;
    this.group.add(outWire);

    // 2. Photorealistic 5mm Output LED (leads, collar flange, translucent dome, internal glowing die + halo)
    const ledGroup = new THREE.Group();
    ledGroup.name = 'MiniBoard_OutputLED';
    ledGroup.position.set(outX, BOARD_TOP_Y, ledZ);

    const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.00034, 0.00034, 0.0065, 8));
    const legA = new THREE.Mesh(legGeo, leadMat);
    legA.position.set(-0.0014, 0.0024, 0);
    const legK = new THREE.Mesh(legGeo, leadMat);
    legK.position.set(0.0014, 0.0024, 0);
    ledGroup.add(legA, legK);

    this.outputLedDomeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x166534,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 0.04,
        roughness: 0.14,
        metalness: 0.05,
        transparent: true,
        opacity: 0.86,
      })
    );

    const collar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.0033, 0.0033, 0.0011, 20)),
      this.outputLedDomeMat
    );
    collar.position.y = 0.0056;
    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0052, 20)),
      this.outputLedDomeMat
    );
    barrel.position.y = 0.0086;
    barrel.castShadow = true;
    const domeTop = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.0028, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      this.outputLedDomeMat
    );
    domeTop.position.y = 0.0112;
    ledGroup.add(collar, barrel, domeTop);

    // Internal glowing semiconductor LED die inside the 5mm dome
    this.outputLedDieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x15803d,
        emissive: new THREE.Color(0x4ade80),
        emissiveIntensity: 0.05,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    const dieMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.0011, 0.0008, 0.0011)),
      this.outputLedDieMat
    );
    dieMesh.position.y = 0.0085;
    ledGroup.add(dieMesh);

    // Radial additive photon halo sprite (hidden when LED is OFF)
    const haloTex = this.trackTex(createOutputHaloTexture());
    this.outputHaloMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0x4ade80,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.outputHalo = new THREE.Sprite(this.outputHaloMat);
    this.outputHalo.position.set(0, 0.0108, 0);
    this.outputHalo.scale.setScalar(0.024);
    this.outputHalo.visible = false;
    this.outputHalo.renderOrder = 16;
    ledGroup.add(this.outputHalo);

    this.group.add(ledGroup);

    // 3. Miniature 330 Ω axial protective resistor (Orange-Orange-Brown-Gold) in series to GND
    const resX = outX + 0.0014;
    const resZ0 = ledZ + 0.003;
    const resZ1 = 0.020;
    const resMidZ = (resZ0 + resZ1) * 0.5;
    const resY = BOARD_TOP_Y + 0.0026;

    const resLead = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo(
          [
            [resX, yPlug, resZ0],
            [resX, resY, resZ0],
            [resX, resY, resZ1],
            [resX, yPlug, resZ1],
          ],
          0.00032
        )
      ),
      leadMat
    );
    this.group.add(resLead);

    const tanBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe6c38c, roughness: 0.42, metalness: 0.04 })
    );
    const resBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.00135, 0.00135, 0.0072, 14)),
      tanBodyMat
    );
    resBody.rotation.x = Math.PI / 2;
    resBody.position.set(resX, resY, resMidZ);
    resBody.castShadow = true;
    this.group.add(resBody);

    // 4 color bands (Orange 3, Orange 3, Brown ×10 = 330 Ω, Gold 5%)
    const bandColors = [0xf97316, 0xf97316, 0x78350f, 0xeab308];
    const bandOffsets = [-0.0022, -0.0008, 0.0006, 0.0022];
    const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.00140, 0.00140, 0.00072, 14));
    for (let i = 0; i < 4; i++) {
      const bMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: bandColors[i], roughness: 0.35, metalness: i === 3 ? 0.7 : 0.08 })
      );
      const band = new THREE.Mesh(bandGeo, bMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(resX, resY, resMidZ + bandOffsets[i]);
      this.group.add(band);
    }

    // Black GND jumper from 330 Ω resistor to bottom blue rail
    const gndMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.12 })
    );
    const resToGnd = new THREE.Mesh(
      this.trackGeo(
        buildOrthogonalWireGeo([
          [resX, yPlug, resZ1],
          [resX, yFlat, resZ1],
          [resX, yFlat, 0.0305],
          [resX, yPlug, 0.0305],
        ])
      ),
      gndMat
    );
    this.group.add(resToGnd);

    // 4. Crisp 3D floating "OUT" status pill badge beside Output LED
    this.outputBadgeCanvas = document.createElement('canvas');
    this.outputBadgeCanvas.width = 256;
    this.outputBadgeCanvas.height = 96;
    this.outputBadgeTex = this.trackTex(new THREE.CanvasTexture(this.outputBadgeCanvas));
    this.outputBadgeTex.colorSpace = THREE.SRGBColorSpace;
    this.outputBadgeTex.anisotropy = Math.min(4, this.maxAnisotropy);
    const outBadgeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.outputBadgeTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const outBadge = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.025, 0.0094)), outBadgeMat);
    outBadge.position.set(0.061, BOARD_TOP_Y + 0.014, ledZ);
    outBadge.rotation.x = -0.58;
    outBadge.renderOrder = 14;
    this.group.add(outBadge);

    paintMiniPillBadge(this.outputBadgeCanvas, this.outputBadgeTex, 'OUT', 'OFF', false, '#22c55e');
  }

  /** Phase 53: Mount realistic component-specific auxiliary circuit parts on the breadboard */
  private buildAuxiliaryCircuit(): void {
    const id = this.lesson.id;
    const yPlug = BOARD_TOP_Y - 0.0012;
    const yFlat = BOARD_TOP_Y + 0.0018;
    const leadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.24, metalness: 0.92 })
    );

    const addMiniResistor = (x0: number, z0: number, x1: number, z1: number, bodyHex: number) => {
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const yR = BOARD_TOP_Y + 0.0028;
      const wire = new THREE.Mesh(
        this.trackGeo(
          buildOrthogonalWireGeo(
            [
              [x0, yPlug, z0],
              [x0, yR, z0],
              [x1, yR, z1],
              [x1, yPlug, z1],
            ],
            0.0003
          )
        ),
        leadMat
      );
      this.group.add(wire);
      const body = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.00125, 0.00125, Math.max(0.005, len * 0.58), 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.4, metalness: 0.06 }))
      );
      body.position.set(mx, yR, mz);
      body.rotation.z = Math.PI / 2;
      if (Math.abs(z1 - z0) > Math.abs(x1 - x0)) {
        body.rotation.z = 0;
        body.rotation.x = Math.PI / 2;
      }
      body.castShadow = true;
      this.group.add(body);
    };

    if (id === 'ic-dip8') {
      // Real Op-Amp feedback network: R_in (blue metal film) + R_f bridging IN- to OUT
      addMiniResistor(-0.029, -0.014, -0.017, -0.014, 0x3b82f6);
      addMiniResistor(-0.011, -0.018, 0.013, -0.018, 0x3b82f6);
      const fbWire = new THREE.Mesh(
        this.trackGeo(
          buildOrthogonalWireGeo([
            [-0.011, yPlug, -0.018],
            [-0.011, yFlat + 0.003, -0.018],
            [0.013, yFlat + 0.003, -0.018],
            [0.013, yPlug, -0.018],
          ])
        ),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.38 }))
      );
      this.group.add(fbWire);
    } else if (id === 'ntc-mf52' || id === 'ldr-gl5528' || id === 'dht22-soil-pir' || id === 'hcsr04') {
      // Precision 10k reference divider resistor + interactive live test stimulus prop on ESD pad!
      addMiniResistor(0.016, -0.016, 0.028, -0.016, 0x2563eb);
      const isObstacle = id === 'hcsr04' || id === 'dht22-soil-pir';
      const stimGeo = isObstacle
        ? this.trackGeo(new THREE.BoxGeometry(0.018, 0.018, 0.006))
        : this.trackGeo(new THREE.SphereGeometry(0.0072, 18, 14));
      this.stimulusMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: id === 'ldr-gl5528' ? 0xfef08a : id === 'ntc-mf52' ? 0xf97316 : 0x38bdf8,
          emissive: id === 'ldr-gl5528' ? 0xfacc15 : id === 'ntc-mf52' ? 0xef4444 : 0x0284c7,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.12,
        })
      );
      this.stimulusMesh = new THREE.Mesh(stimGeo, this.stimulusMat);
      this.stimulusBaseZ = -0.044;
      this.stimulusMesh.position.set(0, BOARD_TOP_Y + 0.014, this.stimulusBaseZ);
      this.stimulusMesh.castShadow = true;
      this.group.add(this.stimulusMesh);
    } else if (id === 'motor-dc') {
      // Protective flyback diode (1N4007 black cylinder + silver cathode band) + MOSFET driver pad
      const dBody = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0068, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.38 }))
      );
      dBody.rotation.z = Math.PI / 2;
      dBody.position.set(0.022, BOARD_TOP_Y + 0.003, -0.016);
      this.group.add(dBody);
      const dBand = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.00165, 0.00165, 0.0011, 12)),
        leadMat
      );
      dBand.rotation.z = Math.PI / 2;
      dBand.position.set(0.0242, BOARD_TOP_Y + 0.003, -0.016);
      this.group.add(dBand);
    } else if (id === 'capacitor' || id === 'diode' || id === 'transformer' || id === 'reg-lm7805') {
      // Smoothing/decoupling miniature electrolytic cap beside output stage
      const cCan = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0075, 16)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.35, metalness: 0.22 }))
      );
      cCan.position.set(0.024, BOARD_TOP_Y + 0.0042, -0.016);
      cCan.castShadow = true;
      this.group.add(cCan);
      addMiniResistor(-0.028, -0.016, -0.018, -0.016, 0xe6c38c);
    } else if (id === 'bjt' || id === 'mosfet') {
      // Base/gate stopper resistor + collector/drain load resistor
      addMiniResistor(-0.029, -0.015, -0.018, -0.015, 0xe6c38c);
      addMiniResistor(0.018, -0.015, 0.029, -0.015, 0x3b82f6);
    }
  }

  /** Phase 53: Single-draw-call InstancedMesh current flow pulses traveling cleanly along breadboard wires */
  private buildWireCurrentPulses(): void {
    const yFlow = BOARD_TOP_Y + 0.0021;
    // Left supply/input wire track -> center component bay
    this.flowPaths.push([
      new THREE.Vector3(-0.044, yFlow, -0.008),
      new THREE.Vector3(-0.032, yFlow, -0.008),
      new THREE.Vector3(-0.016, yFlow, -0.008),
    ]);
    // Center component bay -> right output LED & 330Ω load -> GND rail
    this.flowPaths.push([
      new THREE.Vector3(0.016, yFlow, 0.006),
      new THREE.Vector3(0.030, yFlow, 0.006),
      new THREE.Vector3(0.043, yFlow, 0.006),
    ]);

    const beadCount = 12;
    const beadGeo = this.trackGeo(new THREE.SphereGeometry(0.00095, 8, 8));
    this.flowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.flowMesh = new THREE.InstancedMesh(beadGeo, this.flowMat, beadCount);
    this.flowMesh.name = 'BreadboardCurrentPulses';
    this.flowMesh.visible = false;
    this.flowMesh.renderOrder = 18;
    this.group.add(this.flowMesh);
  }

  /** Toggle simultaneous live X-Ray cutaway directly on the breadboard-mounted component */
  setBoardXray(xray01: number): void {
    this.boardXray = THREE.MathUtils.clamp(Number.isFinite(xray01) ? xray01 : 0, 0, 1);
    if (this.boardAnatomy) {
      this.boardAnatomy.setCutaway(this.boardXray);
      this.boardAnatomy.group.visible = this.boardXray > 0.03;
    }
    if (this.boardRichCutaway) {
      this.boardRichCutaway.setCutaway(this.boardXray);
    }
    for (const s of this.boardCasingMats) {
      if (this.boardXray <= 0.02) {
        s.mat.transparent = s.transparent;
        s.mat.opacity = s.opacity;
        s.mat.depthWrite = s.depthWrite;
      } else {
        s.mat.transparent = true;
        s.mat.opacity = THREE.MathUtils.lerp(s.opacity, 0.2, this.boardXray);
        s.mat.depthWrite = this.boardXray < 0.35;
      }
      s.mat.needsUpdate = true;
    }
  }

  /** Drive the entire live Page 2 breadboard directly from real MNA/LessonPhysics telemetry */
  applyLivePhysics(physics: LessonPhysicsOutput, controls: LearningControlValues): void {
    this.lastPhysics = physics;
    this.lastControls = controls;
    this.flowSpeed = physics.burnedOut ? 0 : Math.min(1.8, Math.max(0, physics.flowSpeed));
    this.flowDirection = physics.burnedOut ? 0 : physics.flowDirection;

    // Derive clean output LED level & status from live physics
    const level = physics.burnedOut
      ? 0
      : Math.max(
          physics.ledBrightness,
          physics.logicOutputHigh ? 1 : 0,
          Math.min(1, Math.abs(physics.outputV) / 5),
          Math.min(1, Math.abs(physics.currentA) * 25),
          physics.fluxIntensity
        );
    const ledOn = !physics.burnedOut && level > 0.08;

    this.applyDemoState({
      inputs: controls,
      outputLedOn: ledOn,
      outputLevel: THREE.MathUtils.clamp(level, 0, 1),
    });

    // Update live simultaneous X-Ray internals on the mounted component
    const sanitized = { ...physics, flowSpeed: 0 };
    this.boardAnatomy?.applyPhysics(sanitized, controls);
    this.boardRichCutaway?.applyPhysics(sanitized, controls);

    // Thermal glow & burnout char directly on the mounted breadboard component
    const heat = THREE.MathUtils.clamp((physics.tempC - 48) / Math.max(30, physics.maxTempC - 48), 0, 1);
    for (const s of this.boardCasingMats) {
      if (physics.burnedOut) {
        s.mat.color.setHex(0x1f1b18);
        s.mat.emissive.setHex(0x7c2d12);
        s.mat.emissiveIntensity = 0.35;
      } else if (heat > 0.05) {
        s.mat.color.setHex(s.colorHex);
        s.mat.emissive.setRGB(heat * 0.9, heat * 0.24, 0.02);
        s.mat.emissiveIntensity = s.emissiveIntensity + heat * 1.15;
      } else {
        s.mat.color.setHex(s.colorHex);
        s.mat.emissive.setHex(s.emissiveHex);
        s.mat.emissiveIntensity = s.emissiveIntensity;
      }
    }

    // Interactive sensor stimulus prop animation
    if (this.stimulusMesh && this.stimulusMat) {
      if (this.lesson.id === 'ntc-mf52') {
        const t = typeof controls.ambientTempC === 'number' ? controls.ambientTempC : 25;
        const frac = THREE.MathUtils.clamp((t + 10) / 110, 0, 1);
        this.stimulusMat.color.setHSL(0.62 - frac * 0.6, 0.88, 0.52);
        this.stimulusMat.emissive.setHSL(0.62 - frac * 0.6, 0.95, 0.42);
        this.stimulusMat.emissiveIntensity = 0.25 + frac * 1.4;
      } else if (this.lesson.id === 'ldr-gl5528') {
        const lux = typeof controls.lux === 'number' ? controls.lux : 100;
        const frac = THREE.MathUtils.clamp(Math.log10(Math.max(1, lux)) / 3, 0, 1);
        this.stimulusMat.emissiveIntensity = 0.06 + frac * 1.85;
        this.stimulusMesh.scale.setScalar(0.75 + frac * 0.55);
      } else if (this.lesson.id === 'hcsr04') {
        const d = typeof controls.distanceCm === 'number' ? controls.distanceCm : 35;
        const frac = THREE.MathUtils.clamp((d - 2) / 250, 0, 1);
        this.stimulusMesh.position.z = -0.028 - frac * 0.024;
      } else if (this.lesson.id === 'dht22-soil-pir') {
        const motion = Boolean(controls.pirMotion);
        this.stimulusMat.color.setHex(motion ? 0xef4444 : 0x38bdf8);
        this.stimulusMat.emissive.setHex(motion ? 0xef4444 : 0x0284c7);
        this.stimulusMat.emissiveIntensity = motion ? 1.45 : 0.28;
        this.stimulusMesh.position.x = motion ? 0.012 : 0;
      }
    }

    // Wire pulse tint (amber when hot/high power, cyan when nominal)
    if (this.flowMat) {
      this.flowMat.color.setHex(heat > 0.45 ? 0xf59e0b : 0x38bdf8);
    }
  }

  private async loadMountedComponent(): Promise<void> {
    try {
      const clone = await AssetLoader.loadSceneClone(this.activeGlbPath, {
        envIntensity: this.isDarkTheme ? 1.04 : 0.92,
        maxAnisotropy: this.maxAnisotropy,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
      });
      if (this.disposed) {
        disposeObjectSubtree(clone);
        return;
      }

      const catDev = getCatalogDevice(this.activeCatalogId);
      const usesColorBands = Boolean(catDev?.assetContract?.colorBandMeshName) || this.activeGlbPath.endsWith('resistor_1k.glb');
      if (usesColorBands && this.lesson.id === 'resistor') {
        applyResistorColorBandsToObject(clone, 1000, catDev?.defaultBandCount ?? 4, catDev?.defaultTolerancePercent ?? 5, this.maxAnisotropy);
      } else {
        this.mountedPreviewTex = applyIotPreviewScreenToObject(
          clone,
          this.activeGlbPath,
          this.maxAnisotropy
        );
        const partLabel =
          catDev?.partNumber ??
          (this.lesson.titleEn.split('—')[0]?.trim().split(' ')[0] ?? this.lesson.id.toUpperCase());
        applyPhase14PreviewDetailsToObject(
          clone,
          this.activeCatalogId,
          partLabel,
          this.activeGlbPath,
          this.maxAnisotropy
        );
      }

      // Bind live actuation handles on mounted GLB
      const manifestEntry = AssetLoader.getManifestAssetByGlb(this.activeGlbPath);
      const leadSet = new Set(manifestEntry?.leadNodeNames ?? []);
      const isSevenSeg = this.activeGlbPath.includes('display_7seg');
      this.boardCasingMats = [];
      clone.traverse((obj) => {
        if (obj.name === 'Motor_Shaft' || obj.name === 'Fan_Hub' || obj.name === 'Fan_Blades') {
          if (!this.motorShaft) this.motorShaft = obj;
        }
        if (obj.name === 'Servo_Horn') this.servoHorn = obj;
        if (obj.name === 'Pot_Shaft' || obj.name.toLowerCase().includes('shaft')) {
          if (this.lesson.id === 'potentiometer' || this.activeCatalogId === 'cap-trimmer-rf') {
            this.potShaft = obj;
          }
        }
        if (obj.name === 'Switch_Slide_Knob') {
          this.slideKnob = obj;
          this.slideBaseX = obj.position.x;
        }
        if (this.lesson.id === 'switch' && obj.name.toLowerCase().includes('cap')) {
          this.switchCap = obj;
          this.switchCapBaseY = obj.position.y;
        }
        const dipM = /^DIP_Lever_([1-4])$/.exec(obj.name);
        if (dipM) {
          this.dipLevers.push({ idx: Number(dipM[1]) - 1, obj, baseZ: obj.position.z });
        }

        if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
        if (isSevenSeg && obj.name.startsWith('Seg_')) {
          this.segMats.push({ key: obj.name.replace('Seg_', '').toLowerCase(), mat: obj.material });
        }
        if (obj.name === 'RGB_LED_Dome') this.rgbDomeMat = obj.material;
        if (obj.name === 'LED_Dome') this.ledDomeMat = obj.material;

        const low = obj.name.toLowerCase();
        const isMetal =
          leadSet.has(obj.name) ||
          low.includes('lead') ||
          low.includes('pin') ||
          low.includes('shaft') ||
          low.includes('horn') ||
          low.includes('knob') ||
          low.includes('lever') ||
          low.includes('marking') ||
          (isSevenSeg && obj.name.startsWith('Seg_')) ||
          obj.name === 'RGB_LED_Dome' ||
          obj.name === 'LED_Dome' ||
          obj.name === 'Screen_Display';
        if (!isMetal) {
          this.boardCasingMats.push({
            mat: obj.material,
            colorHex: obj.material.color.getHex(),
            emissiveHex: obj.material.emissive.getHex(),
            emissiveIntensity: obj.material.emissiveIntensity,
            opacity: obj.material.opacity,
            transparent: obj.material.transparent,
            depthWrite: obj.material.depthWrite,
          });
        }
      });

      // Auto-scale cleanly into the central breadboard component bay
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = Math.min(
        0.044 / Math.max(size.x, 1e-5),
        0.038 / Math.max(size.y, 1e-5),
        0.038 / Math.max(size.z, 1e-5)
      );

      const wrapper = new THREE.Group();
      wrapper.name = `MiniBoardWrapper_${this.activeCatalogId}`;
      wrapper.scale.setScalar(scale);
      wrapper.position.set(
        -center.x * scale,
        BOARD_TOP_Y - box.min.y * scale + 0.0004,
        -center.z * scale
      );
      wrapper.add(clone);

      // Attach simultaneous live X-Ray internal anatomy directly inside the mounted component!
      const isPrimaryGlb = this.activeGlbPath === this.lesson.glbPath;
      if (isPrimaryGlb && BESPOKE_BOARD_ANATOMY_IDS.has(this.lesson.id)) {
        const anatomy = new ComponentAnatomy3D(
          this.lesson.id as AnatomyComponentId,
          clone,
          scale,
          manifestEntry?.leadNodeNames ?? [],
          this.maxAnisotropy
        );
        const floatingBeads = anatomy.group.getObjectByName('CurrentFlowBeads');
        if (floatingBeads) anatomy.group.remove(floatingBeads);
        anatomy.setCutaway(this.boardXray);
        anatomy.group.visible = this.boardXray > 0.03;
        wrapper.add(anatomy.group);
        this.boardAnatomy = anatomy;
      } else {
        const rich = buildRichInternalCutaway(this.lesson, clone, manifestEntry, this.maxAnisotropy);
        rich.setCutaway(this.boardXray);
        wrapper.add(rich.group);
        this.boardRichCutaway = rich;
      }

      this.mountedWrapper = wrapper;
      this.mountedModel = clone;
      this.componentHolder.add(wrapper);
      this.setBoardXray(this.boardXray);

      if (this.lastPhysics) {
        this.applyLivePhysics(this.lastPhysics, this.lastControls);
      } else if (this.lastDemoState) {
        this.applyDemoState(this.lastDemoState);
      }
      this.onLoaded?.();
    } catch (err) {
      console.error(`[MiniBreadboardDemoRig] Failed loading ${this.activeGlbPath}:`, err);
    }
  }

  /** Apply live demo step inputs, output LED brightness, and mounted component state */
  applyDemoState(state: LessonBoardDemoState): void {
    this.lastDemoState = state;
    const inputs = state.inputs ?? {};
    const entries = Object.entries(inputs).slice(0, 3);
    const accentHexes = ['#38bdf8', '#f59e0b', '#a78bfa'];

    // 1. Update left-side Input Pin Indicators + live value pills + flat signal wire glow
    for (let i = 0; i < this.inputSlots.length; i++) {
      const slot = this.inputSlots[i];
      const pair = entries[i];
      if (!pair) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      const [key, val] = pair;
      const shortKey = formatPinShortKey(key);
      const formatted = formatPinShortValue(key, val);

      slot.domeMat.color.setHex(formatted.active ? new THREE.Color(accentHexes[i]).getHex() : 0x334155);
      slot.domeMat.emissiveIntensity = formatted.active ? 1.15 : 0.05;
      slot.wireMat.emissiveIntensity = formatted.active ? 0.55 : 0.04;
      paintMiniPillBadge(
        slot.badgeCanvas,
        slot.badgeTex,
        shortKey,
        formatted.text,
        formatted.active,
        accentHexes[i]
      );
    }

    // 2. Update right-side 5mm Output LED + additive photon halo + OUT pill
    const lvl = THREE.MathUtils.clamp(
      typeof state.outputLevel === 'number' ? state.outputLevel : state.outputLedOn ? 1 : 0,
      0,
      1
    );
    const ledOn = Boolean(state.outputLedOn ?? lvl > 0.08);
    this.outputLedOn = ledOn;
    this.outputLevel = lvl;

    if (ledOn) {
      const ledHex = lvl >= 0.55 ? 0x22c55e : 0xf59e0b;
      const badgeAccent = lvl >= 0.55 ? '#22c55e' : '#f59e0b';
      this.outputLedDomeMat.color.setHex(ledHex);
      this.outputLedDomeMat.emissive.setHex(ledHex);
      this.outputLedDomeMat.emissiveIntensity = 0.75 + lvl * 1.15;
      this.outputLedDieMat.color.setHex(0xffffff);
      this.outputLedDieMat.emissive.setHex(ledHex);
      this.outputLedDieMat.emissiveIntensity = 1.6 + lvl * 1.4;
      this.outputSignalWireMat.emissiveIntensity = 0.65;
      this.outputHalo.visible = true;
      this.outputHaloMat.color.setHex(ledHex);
      this.outputHaloMat.opacity = 0.35 + lvl * 0.52;
      this.outputHalo.scale.setScalar(0.018 + lvl * 0.014);
      const pctText = lvl > 0.02 && lvl < 0.98 ? `${Math.round(lvl * 100)}%` : 'ON';
      paintMiniPillBadge(this.outputBadgeCanvas, this.outputBadgeTex, 'OUT', pctText, true, badgeAccent);
    } else {
      this.outputLedDomeMat.color.setHex(0x166534);
      this.outputLedDomeMat.emissive.setHex(0x22c55e);
      this.outputLedDomeMat.emissiveIntensity = 0.03;
      this.outputLedDieMat.color.setHex(0x14532d);
      this.outputLedDieMat.emissiveIntensity = 0.02;
      this.outputSignalWireMat.emissiveIntensity = 0.04;
      this.outputHalo.visible = false;
      this.outputHaloMat.opacity = 0;
      paintMiniPillBadge(this.outputBadgeCanvas, this.outputBadgeTex, 'OUT', 'OFF', false, '#22c55e');
    }

    // 3. Drive live actuation on the mounted Blender GLB itself!
    const catDev = getCatalogDevice(this.activeCatalogId);
    const usesColorBands = Boolean(catDev?.assetContract?.colorBandMeshName) || this.activeGlbPath.endsWith('resistor_1k.glb');
    if (this.mountedModel && usesColorBands && this.lesson.id === 'resistor') {
      const rVal = typeof inputs.resistanceOhms === 'number'
        ? inputs.resistanceOhms
        : typeof inputs.resistanceOhm === 'number'
          ? inputs.resistanceOhm
          : null;
      if (rVal !== null) {
        applyResistorColorBandsToObject(this.mountedModel, rVal, catDev?.defaultBandCount ?? 4, catDev?.defaultTolerancePercent ?? 5, this.maxAnisotropy);
      }
    }
    if (this.ledDomeMat) {
      this.ledDomeMat.color.setHex(ledOn ? 0xef4444 : 0x7f1d1d);
      this.ledDomeMat.emissive.setHex(0xef4444);
      this.ledDomeMat.emissiveIntensity = ledOn ? 0.55 + lvl * 1.45 : 0.04;
    }
    if (this.rgbDomeMat) {
      const r = typeof inputs.redPct === 'number' ? inputs.redPct / 100 : ledOn ? 0.2 : 0.05;
      const g = typeof inputs.greenPct === 'number' ? inputs.greenPct / 100 : ledOn ? 0.85 : 0.05;
      const b = typeof inputs.bluePct === 'number' ? inputs.bluePct / 100 : ledOn ? 0.95 : 0.05;
      this.rgbDomeMat.color.setRGB(0.2 + r * 0.8, 0.2 + g * 0.8, 0.2 + b * 0.8, THREE.SRGBColorSpace);
      this.rgbDomeMat.emissive.setRGB(r, g, b, THREE.SRGBColorSpace);
      this.rgbDomeMat.emissiveIntensity = ledOn ? 0.55 + Math.max(r, g, b) * 1.25 : 0.08;
    }
    if (this.motorShaft) {
      const v = typeof inputs.voltageV === 'number' ? inputs.voltageV : ledOn ? lvl * 6 : 0;
      this.motorOmega = computeVisualMotorOmegaFromVoltage(v, 6, 12000, 0.4);
    }
    if (this.servoHorn) {
      const deg = typeof inputs.angleDeg === 'number' ? inputs.angleDeg : lvl * 180;
      this.servoTargetRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(deg, 0, 180) - 90);
    }
    if (this.potShaft) {
      const pct = typeof inputs.wiperPct === 'number' ? inputs.wiperPct : lvl * 100;
      this.potShaft.rotation.y = THREE.MathUtils.degToRad((pct / 100) * 270 - 135);
    }
    if (this.slideKnob) {
      const on = Boolean(inputs.closed ?? inputs.position ?? inputs.pressed ?? ledOn);
      this.slideKnob.position.x = this.slideBaseX + (on ? 0.0014 : -0.0014);
    }
    if (this.switchCap) {
      const pressed = Boolean(inputs.closed ?? inputs.pressed ?? ledOn);
      this.switchCap.position.y = this.switchCapBaseY - (pressed ? 0.0009 : 0);
    }
    if (this.dipLevers.length > 0) {
      for (const lv of this.dipLevers) {
        const on = Boolean(inputs[`bit${lv.idx}`] ?? inputs[`dip${lv.idx + 1}`] ?? (ledOn && lv.idx === 0));
        lv.obj.position.z = lv.baseZ + (on ? -0.0012 : 0.0012);
      }
    }
    if (this.segMats.length > 0) {
      const digitRaw =
        typeof inputs.digit === 'number'
          ? Math.round(inputs.digit)
          : Math.round(lvl * 9);
      const digit = THREE.MathUtils.clamp(digitRaw, 0, 9);
      const mask = ledOn ? (SEVEN_SEG_DIGIT_BITS[digit] ?? 0b1111111) : 0;
      const colorName = typeof inputs.ledColor === 'string' ? inputs.ledColor : 'red';
      const litSpec =
        SEVEN_SEG_LIT_PALETTE[colorName as keyof typeof SEVEN_SEG_LIT_PALETTE] ??
        SEVEN_SEG_LIT_PALETTE.red;
      for (const seg of this.segMats) {
        const bit = SEG_INDEX_MAP[seg.key];
        const on = bit !== undefined && ((mask >> bit) & 1) === 1;
        if (on) {
          seg.mat.color.setHex(litSpec.albedoHex);
          seg.mat.emissive.setHex(litSpec.emissiveHex);
          seg.mat.emissiveIntensity = litSpec.peakIntensity * 0.92;
        } else {
          seg.mat.color.setHex(0x2a2424);
          seg.mat.emissive.setHex(0x000000);
          seg.mat.emissiveIntensity = 0.01;
        }
      }
    }
  }

  /** Step smooth 60 FPS animations (motor spin, servo sweep, wire current flow pulses, board X-Ray, LED halo) */
  update(dt: number): boolean {
    if (this.disposed) return false;
    let dirty = false;
    this.animPhase += dt;

    if (this.motorShaft && Math.abs(this.motorOmega) > 0.15) {
      if (this.activeCatalogId === 'motor-stepper-28byj48') {
        this.motorShaft.rotation.y = (this.motorShaft.rotation.y + this.motorOmega * dt) % (Math.PI * 2);
      } else {
        this.motorShaft.rotation.z = (this.motorShaft.rotation.z + this.motorOmega * dt) % (Math.PI * 2);
      }
      dirty = true;
    }
    if (this.servoHorn) {
      const diff = this.servoTargetRad - this.servoCurRad;
      if (Math.abs(diff) > 0.002) {
        this.servoCurRad += diff * Math.min(1, dt * 14);
        this.servoHorn.rotation.y = this.servoCurRad;
        dirty = true;
      }
    }
    if (this.outputLedOn && this.outputHalo.visible) {
      const pulse = 0.92 + 0.12 * Math.sin(this.animPhase * 5.2);
      this.outputHalo.scale.setScalar((0.018 + this.outputLevel * 0.014) * pulse);
      dirty = true;
    }

    // Animate current/electron pulses along real breadboard wire tracks
    if (this.flowMesh && this.flowPaths.length > 0) {
      const activeFlow = this.flowSpeed > 0.02 && this.flowDirection !== 0;
      this.flowMesh.visible = activeFlow;
      if (activeFlow) {
        this.flowPhase = (this.flowPhase + dt * (0.45 + this.flowSpeed * 1.15) * this.flowDirection + 10) % 1;
        const perPath = Math.floor(this.flowMesh.count / this.flowPaths.length);
        let idx = 0;
        for (let pIdx = 0; pIdx < this.flowPaths.length; pIdx++) {
          const pts = this.flowPaths[pIdx];
          for (let k = 0; k < perPath; k++) {
            const u = (k / perPath + this.flowPhase) % 1;
            const segF = u * (pts.length - 1);
            const s0 = Math.min(pts.length - 2, Math.floor(segF));
            const t = segF - s0;
            this.flowDummy.position.lerpVectors(pts[s0], pts[s0 + 1], t);
            const sc = 0.78 + 0.35 * Math.sin((u + this.animPhase * 2) * Math.PI);
            this.flowDummy.scale.setScalar(sc);
            this.flowDummy.updateMatrix();
            this.flowMesh.setMatrixAt(idx++, this.flowDummy.matrix);
          }
        }
        this.flowMesh.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    }

    if (this.boardXray > 0.03) {
      if (this.boardAnatomy?.update(dt)) dirty = true;
      if (this.boardRichCutaway?.update(dt)) dirty = true;
    }

    return dirty;
  }

  dispose(): void {
    this.disposed = true;
    this.boardAnatomy?.dispose();
    this.boardAnatomy = null;
    this.boardRichCutaway?.dispose();
    this.boardRichCutaway = null;
    this.boardCasingMats = [];
    this.group.parent?.remove(this.group);
    if (this.mountedPreviewTex) {
      this.mountedPreviewTex.dispose();
      this.mountedPreviewTex = null;
    }
    if (this.mountedWrapper) {
      this.componentHolder.remove(this.mountedWrapper);
      this.mountedWrapper = null;
    }
    if (this.mountedModel) {
      disposeObjectSubtree(this.mountedModel);
      this.mountedModel = null;
    }
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTexs) t.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.ownedTexs.length = 0;
    this.inputSlots.length = 0;
  }
}
