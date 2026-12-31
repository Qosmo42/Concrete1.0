/**
 * CircuitLoft — Phase 4 Interactive 3D Learning Studio Engine (LearningEngine3D)
 *
 * Dedicated single-WebGL2-context 3D showcase engine mounted ONLY while `appMode === 'learning'`:
 * - Mode 1A (Gallery): Dynamic Multi-Component 3D Exhibition Plinth (tiered glowing glass pedestals,
 *   hover lift + click-to-inspect + projected 2D pedestal label coordinates for all catalog families).
 * - Mode 1B (Hero X-Ray Cutaway Lab): Normalized hero Blender GLB + ComponentAnatomy3D / GenericHeroCutaway
 *   internal layers, smooth X-Ray transparency, crisp terminal highlights, magnetic flux loops,
 *   photon rays, live 20 Hz thermal/burnout physics + BurnoutEffects smoke/sparks + 3D leader arrows
 *   (ZERO floating mid-air circle/sphere current particles!).
 * - Mode 2 (4-Instrument Tutorials): Centered real Blender bench instruments (RIGOL DS1054Z,
 *   MATRIX MPS-3005H-3, APS-500X, ROLLS MU118) with live mipmapped CanvasTexture screens matching
 *   each step's demoPreset, pulsing cyan 3D spotlight rings on exact manifest nodes, smooth camera
 *   fly-to, AND live interactive 3D knob/button/dial practice!
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getCatalogDevice } from '../core/catalog';
import type { RigolMeasurementId } from '../core/contracts';
import {
  getComponentLesson,
  getComponentLessonsBySubTrack,
  getInstrumentTutorial,
  getLessonAdvancedGuide,
  type ComponentLesson,
  type InstrumentDemoPreset,
  type InstrumentTutorial,
  type InstrumentTutorialId,
  type InstrumentTutorialStep,
  type LearningComponentId,
  type LearningTab,
  type ModuleGuidedTourStep,
} from '../core/learning';
import type { ElectronicsSubTrackId } from '../core/subtracks';
import type { AcWaveformType, MultimeterMode, StudioTheme } from '../core/types';
import { useStudioStore, type StudioStoreState } from '../store/useStudioStore';
import {
  AssetLoader,
  createContactShadowPlane,
  disposeObjectSubtree,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import { AudioFoley } from './AudioFoley';
import { BurnoutEffects } from './BurnoutEffects';
import {
  ComponentAnatomy3D,
  type AnatomyComponentId,
  type AnatomyControlValues,
  type AnatomyPhysicsInput,
} from './ComponentAnatomy3D';
import { applyIotPreviewScreenToObject } from './componentRig/iotModuleVisuals';
import {
  applyPhase14PreviewDetailsToObject,
  computeVisualMotorOmegaFromVoltage,
  SEVEN_SEG_LIT_PALETTE,
} from './componentRig/phase14Visuals';
import { applyResistorColorBandsToObject } from './componentRig/resistorColorTexture';
import {
  MiniBreadboardDemoRig,
  type LessonBoardDemoState,
  type LessonStepMode,
} from './learning/miniBreadboardDemo';
import { buildRichInternalCutaway, type RichCutawayRig } from './learning/richCutaways';
import type { EnginePerfStats, QualityMode } from './StudioEngine';
import { createStudioSoftboxEnv } from './WorkbenchEnvironment';

export type { LessonBoardDemoState, LessonStepMode };

export interface GalleryHoverInfo {
  id: LearningComponentId;
  x: number;
  y: number;
}

export interface GalleryLabelScreenPos {
  id: LearningComponentId;
  x: number;
  y: number;
  visible: boolean;
  hovered: boolean;
}

export interface CalloutScreenPos {
  id: string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  visible: boolean;
}

export interface LearningEngineCallbacks {
  /** Hover-only projected pixel coordinates for the single hovered Gallery pedestal (zero spam!) */
  onHoverGalleryLesson?: (info: GalleryHoverInfo | null) => void;
  /** Projected pixel coordinates for all pedestals while in Gallery mode (backward-compatible) */
  onGalleryLabels?: (labels: GalleryLabelScreenPos[]) => void;
  /** Projected pixel coordinates for 3D leader-line material callouts in Hero Cutaway mode */
  onCalloutScreenPositions?: (callouts: CalloutScreenPos[]) => void;
  /** Throttled (~2 Hz) honest FPS & GPU telemetry callback */
  onPerfStats?: (stats: EnginePerfStats) => void;
}

interface CameraAnim {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface GalleryPedestalItem {
  lesson: ComponentLesson;
  root: THREE.Group;
  modelHolder: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  hitMesh: THREE.Mesh;
  baseY: number;
  curLift: number;
  accentHex: number;
  model: THREE.Group | null;
  previewTex: THREE.CanvasTexture | null;
}

interface HeroCalloutBinding {
  id: string;
  anchorWorld: THREE.Vector3;
  labelWorld: THREE.Vector3;
  line: THREE.Line;
  dot: THREE.Mesh;
}

const BESPOKE_ANATOMY_IDS: ReadonlySet<string> = new Set<AnatomyComponentId>([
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

/**
 * Clean cutaway, rich internal silicon/mechanical anatomy, terminal-highlight & live commercial-GLB
 * controller for all Phase 14/16/17 Learning Studio lessons outside the 12 bespoke procedural
 * cutaways (74HCxx, CD4511, CD4026, 5161AS, BCD-4, RGB LED, LDR, NTC, LM7805, 9V Battery,
 * Slide/DIP switches, FA-130 Motor, Arduino/ESP32, IoT modules).
 * Renders ZERO floating mid-air current spheres!
 */
class GenericHeroCutaway {
  readonly group = new THREE.Group();
  private readonly savedMeshes: Array<{
    mat: THREE.MeshStandardMaterial;
    colorHex: number;
    emissiveHex: number;
    emissiveIntensity: number;
    opacity: number;
    transparent: boolean;
    depthWrite: boolean;
    isCasing: boolean;
  }> = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly terminalGroup = new THREE.Group();
  private readonly richCutaway: RichCutawayRig;
  private previewTex: THREE.CanvasTexture | null = null;

  private motorShaft: THREE.Object3D | null = null;
  private motorVerticalAxis = false;
  private servoHorn: THREE.Object3D | null = null;
  private slideKnob: THREE.Object3D | null = null;
  private slideBaseX = 0;
  private dipLevers: Array<{ idx: number; obj: THREE.Object3D; baseZ: number }> = [];
  private segMats: Array<{ key: string; mat: THREE.MeshStandardMaterial }> = [];
  private rgbDomeMat: THREE.MeshStandardMaterial | null = null;

  private cutaway = 0.25;
  private motorOmega = 0;
  private servoTargetRad = 0;
  private servoCurRad = 0;
  private disposed = false;

  constructor(
    lesson: ComponentLesson,
    glbModel: THREE.Group,
    glbScale: number,
    manifestEntry: ReturnType<typeof AssetLoader.getManifestAssetByGlb>,
    maxAnisotropy: number,
    overrideCatalogId?: string | null
  ) {
    this.group.name = `GenericHeroCutaway_${lesson.id}`;
    this.terminalGroup.name = 'TerminalHighlights';
    this.group.add(this.terminalGroup);

    const catDev = getCatalogDevice(overrideCatalogId ?? lesson.catalogId);
    const glbPath = catDev?.glbPath ?? lesson.glbPath;
    const activeCatalogId = catDev?.id ?? lesson.catalogId;
    this.motorVerticalAxis = activeCatalogId === 'motor-stepper-28byj48';
    const partLabel =
      catDev?.partNumber ??
      (lesson.titleEn.split('—')[0]?.trim().split(' ')[0] ?? lesson.id.toUpperCase());
    if (catDev?.assetContract?.colorBandMeshName && lesson.id === 'resistor') {
      applyResistorColorBandsToObject(
        glbModel,
        catDev.defaultNumericValue ?? 1000,
        catDev.defaultBandCount ?? 4,
        catDev.defaultTolerancePercent ?? 5,
        maxAnisotropy
      );
    } else {
      this.previewTex = applyIotPreviewScreenToObject(glbModel, glbPath, maxAnisotropy);
      applyPhase14PreviewDetailsToObject(glbModel, activeCatalogId, partLabel, glbPath, maxAnisotropy);
    }

    // Rich unmistakable internal 3D silicon die, gold bond wires, leadframes, battery cells, motor coils, etc.
    this.richCutaway = buildRichInternalCutaway(lesson, glbModel, manifestEntry, maxAnisotropy);
    this.group.add(this.richCutaway.group);

    const leadSet = new Set(manifestEntry?.leadNodeNames ?? []);
    const isSevenSeg = glbPath.includes('display_7seg');

    glbModel.traverse((obj) => {
      if (obj.name === 'Motor_Shaft') this.motorShaft = obj;
      if (obj.name === 'Servo_Horn') this.servoHorn = obj;
      if (obj.name === 'Switch_Slide_Knob') {
        this.slideKnob = obj;
        this.slideBaseX = obj.position.x;
      }
      const dipM = /^DIP_Lever_([1-4])$/.exec(obj.name);
      if (dipM) {
        this.dipLevers.push({ idx: Number(dipM[1]) - 1, obj, baseZ: obj.position.z });
      }

      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      const low = obj.name.toLowerCase();
      const isSeg = isSevenSeg && obj.name.startsWith('Seg_');
      const isRgbDome = obj.name === 'RGB_LED_Dome';
      const isScreen = obj.name === 'Screen_Display' || obj.name === 'LED_Display' || obj.name === 'LCD_Display';
      const isMetal =
        leadSet.has(obj.name) ||
        low.includes('lead') ||
        low.includes('pin') ||
        low.includes('shaft') ||
        low.includes('terminal') ||
        low.includes('horn') ||
        low.includes('knob') ||
        low.includes('lever') ||
        low.includes('marking') ||
        isSeg ||
        isScreen;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (isSeg) {
          m.color.setHex(SEVEN_SEG_LIT_PALETTE.red.albedoHex);
          m.emissive.setHex(SEVEN_SEG_LIT_PALETTE.red.emissiveHex);
          m.emissiveIntensity = SEVEN_SEG_LIT_PALETTE.red.peakIntensity * 0.9;
          this.segMats.push({ key: obj.name.replace('Seg_', '').toLowerCase(), mat: m });
        }
        if (isRgbDome) {
          this.rgbDomeMat = m;
        }
        this.savedMeshes.push({
          mat: m,
          colorHex: m.color.getHex(),
          emissiveHex: m.emissive.getHex(),
          emissiveIntensity: m.emissiveIntensity,
          opacity: m.opacity,
          transparent: m.transparent,
          depthWrite: m.depthWrite,
          isCasing: !isMetal && !isRgbDome,
        });
      }
    });

    // Crisp terminal highlight rings anchored directly on manifest pin tips (zero floating mid-air spheres!)
    const pins = manifestEntry?.pins ?? [];
    if (pins.length > 0 && pins.length <= 36) {
      const rIn = 0.0014 / Math.max(glbScale, 0.01);
      const rOut = 0.0021 / Math.max(glbScale, 0.01);
      const ringGeo = new THREE.RingGeometry(rIn, rOut, 18);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.ownedGeos.push(ringGeo);
      this.ownedMats.push(ringMat);

      for (const p of pins) {
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(p.localTipPos[0], p.localTipPos[1], p.localTipPos[2]);
        ring.renderOrder = 16;
        this.terminalGroup.add(ring);
      }
    }

    this.setCutaway(this.cutaway);
  }

  setCutaway(value: number): void {
    this.cutaway = THREE.MathUtils.clamp(value, 0, 1);
    for (const s of this.savedMeshes) {
      if (!s.isCasing) continue;
      if (this.cutaway <= 0.02) {
        s.mat.transparent = s.transparent;
        s.mat.opacity = s.opacity;
        s.mat.depthWrite = s.depthWrite;
      } else {
        s.mat.transparent = true;
        s.mat.opacity = THREE.MathUtils.lerp(s.opacity, 0.22, this.cutaway);
        s.mat.depthWrite = this.cutaway < 0.35;
      }
      s.mat.needsUpdate = true;
    }
    this.terminalGroup.visible = this.cutaway > 0.18;
    this.richCutaway.setCutaway(this.cutaway);
  }

  applyPhysics(p: AnatomyPhysicsInput, controls: AnatomyControlValues): void {
    const heat = THREE.MathUtils.clamp((p.tempC - 48) / Math.max(30, p.maxTempC - 48), 0, 1);
    for (const s of this.savedMeshes) {
      if (!s.isCasing) continue;
      if (p.burnedOut) {
        s.mat.color.setHex(0x1f1b18);
        s.mat.emissive.setHex(0x7c2d12);
        s.mat.emissiveIntensity = 0.32;
      } else if (heat > 0.05) {
        s.mat.color.setHex(s.colorHex);
        s.mat.emissive.setRGB(heat * 0.9, heat * 0.22, 0.02);
        s.mat.emissiveIntensity = s.emissiveIntensity + heat * 1.1;
      } else {
        s.mat.color.setHex(s.colorHex);
        s.mat.emissive.setHex(s.emissiveHex);
        s.mat.emissiveIntensity = s.emissiveIntensity;
      }
    }

    if (this.motorShaft) {
      const v = typeof controls.voltageV === 'number' ? controls.voltageV : p.outputV;
      this.motorOmega = p.burnedOut ? 0 : computeVisualMotorOmegaFromVoltage(v, 6, 12000, 0.4);
    }

    if (this.servoHorn) {
      const deg = typeof controls.angleDeg === 'number' ? controls.angleDeg : 90;
      this.servoTargetRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(deg, 0, 180) - 90);
    }

    if (this.slideKnob) {
      const closed = Boolean(controls.closed ?? controls.position ?? controls.pressed);
      this.slideKnob.position.x = this.slideBaseX + (closed ? 0.0014 : -0.0014);
    }

    if (this.dipLevers.length > 0) {
      for (const lv of this.dipLevers) {
        const key = `bit${lv.idx}`;
        const alt = `dip${lv.idx + 1}`;
        const on = Boolean(controls[key] ?? controls[alt]);
        lv.obj.position.z = lv.baseZ + (on ? -0.0012 : 0.0012);
      }
    }

    if (this.segMats.length > 0) {
      const colorName = typeof controls.ledColor === 'string' ? controls.ledColor : 'red';
      const litSpec =
        SEVEN_SEG_LIT_PALETTE[colorName as keyof typeof SEVEN_SEG_LIT_PALETTE] ??
        SEVEN_SEG_LIT_PALETTE.red;
      for (const seg of this.segMats) {
        if (p.burnedOut) {
          seg.mat.color.setHex(0x2d2424);
          seg.mat.emissive.setHex(0x000000);
          seg.mat.emissiveIntensity = 0.01;
        } else {
          seg.mat.color.setHex(litSpec.albedoHex);
          seg.mat.emissive.setHex(litSpec.emissiveHex);
          seg.mat.emissiveIntensity = litSpec.peakIntensity * 0.92;
        }
      }
    }

    if (this.rgbDomeMat) {
      const r = typeof controls.redPct === 'number' ? controls.redPct / 100 : 0.25;
      const g = typeof controls.greenPct === 'number' ? controls.greenPct / 100 : 0.82;
      const b = typeof controls.bluePct === 'number' ? controls.bluePct / 100 : 0.96;
      if (p.burnedOut) {
        this.rgbDomeMat.color.setHex(0x26211e);
        this.rgbDomeMat.emissive.setHex(0x000000);
        this.rgbDomeMat.emissiveIntensity = 0;
      } else {
        this.rgbDomeMat.color.setRGB(
          THREE.MathUtils.lerp(0.25, 1, r),
          THREE.MathUtils.lerp(0.25, 1, g),
          THREE.MathUtils.lerp(0.25, 1, b),
          THREE.SRGBColorSpace
        );
        this.rgbDomeMat.emissive.setRGB(r, g, b, THREE.SRGBColorSpace);
        this.rgbDomeMat.emissiveIntensity = 0.45 + Math.max(r, g, b) * 1.4;
      }
    }

    this.richCutaway.applyPhysics(p, controls);
  }

  update(dt: number): boolean {
    if (this.disposed) return false;
    let dirty = false;
    if (this.motorShaft && Math.abs(this.motorOmega) > 0.2) {
      if (this.motorVerticalAxis) {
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
    if (this.richCutaway.update(dt)) {
      dirty = true;
    }
    return dirty;
  }

  dispose(): void {
    this.disposed = true;
    this.richCutaway.dispose();
    this.group.parent?.remove(this.group);
    if (this.previewTex) {
      this.previewTex.dispose();
      this.previewTex = null;
    }
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.savedMeshes.length = 0;
  }
}

const IGPU_PATTERN =
  /intel.*(uhd|hd graphics|iris|gma|xe)|swiftshader|llvmpipe|microsoft basic|software|mali|adreno|angle.*d3d11.*intel/i;

const HERO_SPAN = 0.11;
const HERO_CENTER_Y = 0.064;

const GALLERY_CAM_POS = new THREE.Vector3(0.0, 0.42, 0.61);
const GALLERY_CAM_TARGET = new THREE.Vector3(0.0, 0.014, 0.015);

const HERO_CAM_POS = new THREE.Vector3(0.036, 0.112, 0.255);
const HERO_CAM_TARGET = new THREE.Vector3(0.0, HERO_CENTER_Y, 0.0);

const MINI_BOARD_CAM_POS = new THREE.Vector3(0.012, 0.142, 0.206);
const MINI_BOARD_CAM_TARGET = new THREE.Vector3(0.0, 0.018, 0.0);

// Exact 9-detent 40° CW dial angles matching rolls_mu118.glb (#257)
const DMM_DIAL_ANGLES: Record<string, number> = {
  OFF: 0.0,
  DCV: -0.698,
  ACV: -1.396,
  mV: -2.094,
  HZ: -2.793,
  DCA: 2.793,
  DIODE: 2.094,
  CONT: 1.396,
  OHM: 0.698,
};

const DMM_MODE_ORDER: readonly MultimeterMode[] = ['DCV', 'ACV', 'OHM', 'CONT'];
const AC_WAVE_ORDER: readonly AcWaveformType[] = ['sine', 'square', 'triangle'];
const RIGOL_V_STEPS = [0.1, 0.2, 0.5, 1.0, 2.0, 5.0] as const;
const RIGOL_T_STEPS = [50, 100, 200, 250, 500, 1000] as const;

const MEASURE_SHORT_LABEL: Record<RigolMeasurementId, string> = {
  vpp: 'Vpp',
  vmax: 'Vmax',
  vmin: 'Vmin',
  vamp: 'Vamp',
  vtop: 'Vtop',
  vbase: 'Vbase',
  vavg: 'Vavg',
  vrms: 'Vrms',
  freq: 'Freq',
  period: 'Period',
  duty: 'Duty+',
  negDuty: 'Duty-',
  posWidth: '+Width',
  rise: 'Rise',
  fall: 'Fall',
};

const SEG_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  '-': [0, 0, 0, 0, 0, 0, 1],
  O: [1, 1, 1, 1, 1, 1, 0],
  L: [0, 0, 0, 1, 1, 1, 0],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

function detectGpuRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof r === 'string' && r.trim()) return r.trim();
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' ? fallback : 'WebGL2 GPU';
  } catch {
    return 'WebGL2 GPU';
  }
}

function drawRoundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function drawSevenSegString(
  ctx: CanvasRenderingContext2D,
  str: string,
  x0: number,
  y0: number,
  digitW: number,
  digitH: number,
  gap: number,
  thick: number,
  litColor: string,
  dimColor: string
): void {
  let x = x0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '.') {
      ctx.fillStyle = litColor;
      ctx.beginPath();
      ctx.arc(x - gap * 0.42, y0 + digitH - thick * 0.45, thick * 0.58, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const bits = SEG_MAP[ch] ?? SEG_MAP[' '];
    const halfH = digitH * 0.5;
    const t = thick;
    const pad = t * 0.45;
    const segs: Array<[number, number, number, number]> = [
      [x + pad, y0, digitW - pad * 2, t], // a
      [x + digitW - t, y0 + pad, t, halfH - pad * 1.4], // b
      [x + digitW - t, y0 + halfH + pad * 0.4, t, halfH - pad * 1.4], // c
      [x + pad, y0 + digitH - t, digitW - pad * 2, t], // d
      [x, y0 + halfH + pad * 0.4, t, halfH - pad * 1.4], // e
      [x, y0 + pad, t, halfH - pad * 1.4], // f
      [x + pad, y0 + halfH - t * 0.5, digitW - pad * 2, t], // g
    ];
    for (let s = 0; s < 7; s++) {
      ctx.fillStyle = bits[s] ? litColor : dimColor;
      const [sx, sy, sw, sh] = segs[s];
      drawRoundRect(ctx, sx, sy, sw, sh, t * 0.32);
      ctx.fill();
    }
    x += digitW + gap;
  }
}

export class LearningEngine3D {
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envMaps: Partial<Record<StudioTheme, THREE.Texture>> = {};

  private keyLight: THREE.DirectionalLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private floorMesh: THREE.Mesh | null = null;
  private floorMat: THREE.MeshStandardMaterial | null = null;

  private audio: AudioFoley | null = null;
  private burnoutFx: BurnoutEffects | null = null;
  private callbacks: LearningEngineCallbacks = {};

  // Stage Root Groups (toggled cleanly by mode!)
  private readonly galleryRoot = new THREE.Group();
  private readonly heroRoot = new THREE.Group();
  private readonly instrumentRoot = new THREE.Group();

  // Mode 1A: Dynamic Multi-Component Gallery (strictly isolated per activeSubTrack)
  private galleryBuilt = false;
  private gallerySubTrack: ElectronicsSubTrackId | null = null;
  private galleryCamPos = GALLERY_CAM_POS.clone();
  private galleryCamTarget = GALLERY_CAM_TARGET.clone();
  private readonly galleryItems: GalleryPedestalItem[] = [];
  private readonly galleryHitTargets: THREE.Object3D[] = [];
  private hoveredGalleryId: LearningComponentId | null = null;
  private galleryPlinthMat: THREE.MeshStandardMaterial | null = null;
  private galleryPedestalMat: THREE.MeshStandardMaterial | null = null;

  // Mode 1B: Hero Component X-Ray Cutaway + Page 2 Mini-Breadboard Lab / Cinematic Module Tour Stage
  private readonly heroAnatomyStage = new THREE.Group();
  private readonly boardDemoRoot = new THREE.Group();
  private readonly moduleTourSpotlightGroup = new THREE.Group();
  private moduleTourRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }> = [];
  private activeModuleTourStep: ModuleGuidedTourStep | null = null;
  private lessonStepMode: LessonStepMode = 'anatomy';
  private activeDemoState: LessonBoardDemoState | null = null;
  private boardDemoRig: MiniBreadboardDemoRig | null = null;
  private heroLoadSeq = 0;
  private activeHeroId: LearningComponentId | null = null;
  private activeHeroCatalogId: string | null = null;
  private heroBodyBox: THREE.Box3 | null = null;
  private heroModelWrapper: THREE.Group | null = null;
  private heroModel: THREE.Group | null = null;
  private heroAnatomy: ComponentAnatomy3D | null = null;
  private heroGeneric: GenericHeroCutaway | null = null;
  private readonly heroCalloutsGroup = new THREE.Group();
  private heroCallouts: HeroCalloutBinding[] = [];
  private heroTurntableMat: THREE.MeshStandardMaterial | null = null;
  private prevHeroBurnedOut = false;
  private physicsAccum = 0;
  private renderPaused = false;

  // Mode 2: 4-Instrument Interactive Tutorial Stage
  private instLoadSeq = 0;
  private activeInstId: InstrumentTutorialId | null = null;
  private activeInstStepIdx = 0;
  private instModel: THREE.Group | null = null;
  private instContactShadow: THREE.Mesh | null = null;
  private instBenchMat: THREE.MeshStandardMaterial | null = null;
  private instInteractiveMeshes: THREE.Object3D[] = [];
  private instLedMats: Record<string, THREE.MeshStandardMaterial> = {};
  private instButtonMats: Record<string, THREE.MeshStandardMaterial[]> = {};
  private instDialPivot: THREE.Object3D | null = null;
  private instDialCurAngle = -0.58;
  private readonly spotlightGroup = new THREE.Group();
  private spotlightRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseScale: number }> = [];
  private liveDemoPreset: InstrumentDemoPreset = {};

  // Dedicated Live Mipmapped Instrument Tutorial CanvasTextures (8x anisotropy)
  private rigolCanvas: HTMLCanvasElement | null = null;
  private rigolTex: THREE.CanvasTexture | null = null;
  private rigolScreenMat: THREE.MeshStandardMaterial | null = null;

  private psuCanvas: HTMLCanvasElement | null = null;
  private psuTex: THREE.CanvasTexture | null = null;
  private psuScreenMat: THREE.MeshStandardMaterial | null = null;

  private acCanvas: HTMLCanvasElement | null = null;
  private acTex: THREE.CanvasTexture | null = null;
  private acScreenMat: THREE.MeshStandardMaterial | null = null;

  private dmmCanvas: HTMLCanvasElement | null = null;
  private dmmTex: THREE.CanvasTexture | null = null;
  private dmmScreenMat: THREE.MeshStandardMaterial | null = null;

  private instScreenAccum = 0;
  private animClock = 0;

  // Quality, HiDPI + DRS, Smart Render-On-Demand & Honest RAF FPS
  private qualityMode: QualityMode = 'auto';
  private effectiveTier: 'performance' | 'balanced' | 'ultra' = 'balanced';
  private gpuRenderer = 'WebGL2 GPU';
  private isLowPowerGpu = false;
  private maxAniso = 16;
  private stationaryPixelRatio = 1;
  private activePixelRatio = 1;
  private drsActive = false;
  private drsRestoreTimer: number | null = null;
  private shadowsActive = true;
  private shadowDirty = true;
  private needsRender = true;
  private currentTheme: StudioTheme = 'dark';

  private perfRafCount = 0;
  private perfRenderCount = 0;
  private perfRenderCpuSumMs = 0;
  private perfSmoothedRenderMs = 2.0;
  private perfWindowStart = 0;
  private lastPerfStats: EnginePerfStats = {
    fps: 60,
    frameTimeMs: 2.0,
    drawCalls: 0,
    triangles: 0,
    gpuRenderer: 'WebGL2 GPU',
    pixelRatio: 1,
    qualityMode: 'auto',
    effectiveTier: 'balanced',
    rendersPerSec: 0,
    isIdle: false,
  };

  // Pointer, Camera Animation & Projection Caches
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly projScratch = new THREE.Vector3();
  private readonly hoverAnchorScratch = new THREE.Vector3();
  private readonly pinchScratch = new THREE.Vector3();
  private lastExternalPinchMs = -1000;
  private canvasRect: DOMRect | null = null;
  private isOrbitDragging = false;
  private pointerDownPos: { x: number; y: number } | null = null;
  private pendingHoverClient: { x: number; y: number } | null = null;
  private cameraAnim: CameraAnim | null = null;

  private lastGalleryHoverSig = '';
  private lastGalleryEmitSig = '';
  private lastCalloutEmitSig = '';

  private resizeObserver: ResizeObserver | null = null;
  private unsubscribeStore: (() => void) | null = null;
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private prevState: StudioStoreState | null = null;
  private mounted = false;

  constructor(callbacks: LearningEngineCallbacks = {}) {
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: LearningEngineCallbacks): void {
    this.callbacks = callbacks;
    this.lastGalleryHoverSig = '';
    this.lastGalleryEmitSig = '';
    this.lastCalloutEmitSig = '';
  }

  /**
   * Phase 53: Pause WebGL rendering completely (0% GPU usage, ZERO context leaks!) while the
   * student reads full-width Page 3 (Advanced Physics & Datasheet), and resume cleanly on return.
   */
  setRenderPaused(paused: boolean): void {
    if (this.renderPaused === paused) return;
    this.renderPaused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      return;
    }
    if (this.mounted) {
      this.handleResize();
      this.invalidateShadows();
      this.clock.getDelta();
      if (this.rafId === null) {
        this.rafId = requestAnimationFrame(this.renderLoop);
      }
    }
  }

  private clearModuleTourSpotlights(): void {
    for (const r of this.moduleTourRings) {
      this.moduleTourSpotlightGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.moduleTourRings = [];
  }

  /** Apply a Page 2 Cinematic Zoom Guided Tour stop on the normalized hero board GLB */
  applyModuleTourStep(step: ModuleGuidedTourStep): void {
    this.activeModuleTourStep = step;
    this.clearModuleTourSpotlights();
    if (!this.heroBodyBox) return;

    const bodyCenter = this.heroBodyBox.getCenter(new THREE.Vector3());
    const rawHalf = this.heroBodyBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const focusWorld = new THREE.Vector3(
      bodyCenter.x + step.focusLocal[0] * Math.max(rawHalf.x, 0.012),
      bodyCenter.y + step.focusLocal[1] * Math.max(rawHalf.y, 0.008),
      bodyCenter.z + step.focusLocal[2] * Math.max(rawHalf.z, 0.012)
    );

    const ringColor = new THREE.Color(step.accentHex ?? '#22d3ee').getHex();
    const rIn = Math.max(0.005, step.ringRadius * 0.82);
    const rOut = Math.max(rIn + 0.0018, step.ringRadius);
    const mat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(focusWorld.x, this.heroBodyBox.max.y + 0.0028, focusWorld.z);
    ring.renderOrder = 26;
    this.moduleTourSpotlightGroup.add(ring);
    this.moduleTourRings.push({ mesh: ring, mat, baseScale: 1.0 });

    const haloMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const halo = new THREE.Mesh(new THREE.RingGeometry(rOut + 0.0012, rOut + 0.0044, 40), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(focusWorld.x, this.heroBodyBox.max.y + 0.0025, focusWorld.z);
    halo.renderOrder = 25;
    this.moduleTourSpotlightGroup.add(halo);
    this.moduleTourRings.push({ mesh: halo, mat: haloMat, baseScale: 1.0 });

    const camPos = focusWorld.clone().add(new THREE.Vector3(...step.cameraOffset));
    this.startCameraAnim(camPos, focusWorld, 0.56);
    this.requestRender();
  }

  /**
   * Switch an active Component Lesson between Page 1 X-Ray Anatomy ('anatomy'),
   * Page 2 Live Mini-Breadboard Lab ('board-demo'), and Page 2 Cinematic Module Tour ('module-tour').
   */
  setLessonStepMode(
    mode: LessonStepMode,
    demoState?: LessonBoardDemoState,
    tourStep?: ModuleGuidedTourStep | null
  ): void {
    const prevMode = this.lessonStepMode;
    this.lessonStepMode = mode;
    if (demoState !== undefined) {
      this.activeDemoState = demoState;
    }

    const st = useStudioStore.getState();

    if (mode === 'board-demo') {
      this.clearModuleTourSpotlights();
      this.activeModuleTourStep = null;
      const targetId = this.activeHeroId ?? st.activeLessonComponentId;
      const lesson = targetId ? getComponentLesson(targetId) : null;
      const subCid = st.activeSubModelCatalogId ?? lesson?.catalogId ?? null;
      if (lesson) {
        if (
          !this.boardDemoRig ||
          this.boardDemoRig.lesson.id !== lesson.id ||
          this.boardDemoRig.activeCatalogId !== (subCid ?? lesson.catalogId)
        ) {
          this.disposeBoardDemoRig();
          this.boardDemoRig = new MiniBreadboardDemoRig(
            lesson,
            this.maxAniso,
            this.currentTheme === 'dark',
            () => {
              updateSubtreeEnvIntensity(this.boardDemoRoot, this.currentTheme === 'dark' ? 0.98 : 0.88);
              this.invalidateShadows();
            },
            subCid
          );
          this.boardDemoRoot.add(this.boardDemoRig.group);
        }
        this.boardDemoRig.setBoardXray(st.learningBoardXray);
        if (st.learningPhysics && st.learningPhysics.lessonId === lesson.id) {
          this.boardDemoRig.applyLivePhysics(st.learningPhysics, st.learningControls);
        } else {
          this.boardDemoRig.applyDemoState(
            this.activeDemoState ?? { inputs: {}, outputLedOn: false, outputLevel: 0 }
          );
        }
      }

      this.heroAnatomyStage.visible = false;
      this.boardDemoRoot.visible = true;
      this.callbacks.onCalloutScreenPositions?.([]);
      this.lastCalloutEmitSig = 'empty';
      if (prevMode !== 'board-demo' && this.heroRoot.visible) {
        this.startCameraAnim(MINI_BOARD_CAM_POS, MINI_BOARD_CAM_TARGET, 0.52);
      }
      this.invalidateShadows();
      return;
    }

    if (mode === 'module-tour') {
      this.heroAnatomyStage.visible = true;
      this.boardDemoRoot.visible = false;
      this.heroCalloutsGroup.visible = false;
      this.callbacks.onCalloutScreenPositions?.([]);
      this.lastCalloutEmitSig = 'empty';
      // Crisp opaque PCB for cinematic board tour
      this.heroAnatomy?.setCutaway(0);
      this.heroGeneric?.setCutaway(0);
      if (tourStep) {
        this.applyModuleTourStep(tourStep);
      } else {
        this.clearModuleTourSpotlights();
        if (prevMode !== 'module-tour' && this.heroRoot.visible) {
          this.startCameraAnim(HERO_CAM_POS, HERO_CAM_TARGET, 0.52);
        }
      }
      this.invalidateShadows();
      return;
    }

    // Back to Page 1 'anatomy' cutaway view
    this.clearModuleTourSpotlights();
    this.activeModuleTourStep = null;
    this.heroAnatomyStage.visible = true;
    this.boardDemoRoot.visible = false;
    this.heroCalloutsGroup.visible = st.learningShowCallouts;
    this.heroAnatomy?.setCutaway(st.learningCutaway);
    this.heroGeneric?.setCutaway(st.learningCutaway);
    this.lastCalloutEmitSig = '';
    if (prevMode !== 'anatomy' && this.heroRoot.visible) {
      this.startCameraAnim(HERO_CAM_POS, HERO_CAM_TARGET, 0.52);
    }
    this.emitHeroCalloutsIfChanged();
    this.invalidateShadows();
  }

  private disposeBoardDemoRig(): void {
    if (this.boardDemoRig) {
      this.boardDemoRig.dispose();
      this.boardDemoRig = null;
    }
    this.boardDemoRoot.clear();
  }

  getQualityMode(): QualityMode {
    return this.qualityMode;
  }

  getPerfStats(): EnginePerfStats {
    return { ...this.lastPerfStats };
  }

  requestRender(): void {
    this.needsRender = true;
  }

  setQualityMode(mode: QualityMode): void {
    this.qualityMode = mode;
    this.applyQualityProfile();
    this.lastPerfStats = {
      ...this.lastPerfStats,
      qualityMode: this.qualityMode,
      effectiveTier: this.effectiveTier,
      pixelRatio: this.activePixelRatio,
    };
    this.callbacks.onPerfStats?.(this.getPerfStats());
  }

  /** Mount the interactive 3D Learning Studio WebGL2 renderer into a DOM container */
  mount(container: HTMLElement): void {
    if (this.mounted) this.dispose();
    this.container = container;
    this.mounted = true;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const initialState = useStudioStore.getState();
    this.currentTheme = initialState.theme;

    // 1. Direct Three.js WebGL2 Renderer (AgX + SRGB + PCFSoftShadowMap on-demand)
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    this.gpuRenderer = detectGpuRenderer(gl);
    this.isLowPowerGpu = IGPU_PATTERN.test(this.gpuRenderer);
    const hwAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = this.isLowPowerGpu ? Math.min(4, hwAniso) : Math.min(16, hwAniso);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = initialState.theme === 'dark' ? 1.02 : 0.98;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = this.isLowPowerGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    // 2. Scene, Cycles Softbox Cyclorama IBL & Sculpted 3-Point Studio Lighting
    const scene = new THREE.Scene();
    this.scene = scene;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.hemiLight = new THREE.HemisphereLight(0xbfd4f2, 0x101722, 0.28);
    this.keyLight = new THREE.DirectionalLight(0xfff5e8, 3.05);
    this.keyLight.position.set(-0.45, 1.05, 0.72);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.2;
    this.keyLight.shadow.camera.far = 3.2;
    this.keyLight.shadow.camera.left = -0.58;
    this.keyLight.shadow.camera.right = 0.58;
    this.keyLight.shadow.camera.top = 0.52;
    this.keyLight.shadow.camera.bottom = -0.52;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.003;
    this.keyLight.shadow.radius = 2.8;

    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.54);
    this.fillLight.position.set(0.75, 0.55, 0.65);

    this.rimLight = new THREE.DirectionalLight(0x9ecbff, 1.55);
    this.rimLight.position.set(0.35, 0.75, -0.85);

    scene.add(this.hemiLight, this.keyLight, this.fillLight, this.rimLight);

    // Subtle dark exhibition floor plane
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b1019,
      roughness: 0.58,
      metalness: 0.12,
    });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -0.012;
    this.floorMesh.receiveShadow = true;
    scene.add(this.floorMesh);

    // 3. Camera & Smooth OrbitControls
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.004, 15);
    camera.position.copy(GALLERY_CAM_POS);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.95;
    controls.panSpeed = 0.75;
    controls.minDistance = 0.08;
    controls.maxDistance = 1.45;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.copy(GALLERY_CAM_TARGET);
    controls.update();
    controls.addEventListener('start', () => {
      this.isOrbitDragging = true;
      this.pendingHoverClient = null;
      this.cameraAnim = null;
      if (this.galleryRoot.visible && this.hoveredGalleryId !== null) {
        this.hoveredGalleryId = null;
        this.lastGalleryHoverSig = 'null';
        this.lastGalleryEmitSig = '';
        this.callbacks.onHoverGalleryLesson?.(null);
      }
      this.enterDrsMode();
      this.requestRender();
    });
    controls.addEventListener('change', () => {
      this.requestRender();
    });
    controls.addEventListener('end', () => {
      this.isOrbitDragging = false;
      this.scheduleDrsRestore(120);
      this.requestRender();
    });
    this.controls = controls;

    // 4. Shared AudioFoley, BurnoutEffects, Instrument Live CanvasTextures & Stage Roots
    this.audio = new AudioFoley();
    this.burnoutFx = new BurnoutEffects(scene);
    this.initInstrumentScreenTextures();

    this.galleryRoot.name = 'LearningGalleryStage';
    this.heroRoot.name = 'LearningHeroCutawayStage';
    this.heroAnatomyStage.name = 'HeroAnatomySubStage';
    this.heroCalloutsGroup.name = 'HeroLeaderCallouts';
    this.moduleTourSpotlightGroup.name = 'ModuleTourSpotlights';
    this.heroAnatomyStage.add(this.heroCalloutsGroup, this.moduleTourSpotlightGroup);
    this.boardDemoRoot.name = 'LearningMiniBreadboardStage';
    this.boardDemoRoot.visible = false;
    this.heroRoot.add(this.heroAnatomyStage, this.boardDemoRoot);
    this.instrumentRoot.name = 'LearningInstrumentStage';
    this.spotlightGroup.name = 'InstrumentSpotlights';
    this.instrumentRoot.add(this.spotlightGroup);
    scene.add(this.galleryRoot, this.heroRoot, this.instrumentRoot);

    this.buildHeroTurntableStage();
    this.buildInstrumentBenchStage();
    this.applyTheme(initialState.theme);
    this.applyQualityProfile();
    this.canvasRect = renderer.domElement.getBoundingClientRect();

    // 5. Load manifest & sync initial Learning Studio state
    this.prevState = initialState;
    void AssetLoader.loadManifest().then(() => {
      if (!this.mounted) return;
      this.syncModeFromStore(useStudioStore.getState(), true);
    });
    this.syncModeFromStore(initialState, true);

    // 6. Subscribe to Zustand store (event-driven sync — ZERO React re-renders inside RAF!)
    this.unsubscribeStore = useStudioStore.subscribe((state) => {
      this.handleStoreChange(state);
    });

    // 7. Bind DOM events & ResizeObserver
    const dom = renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove, { passive: true });
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('wheel', this.onWheel, { passive: false, capture: true });
    window.addEventListener('vc-canvas-pinch-zoom', this.onPinchZoomEvent as EventListener);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // 8. Start Smart CAD Render-On-Demand RAF Loop
    this.needsRender = true;
    this.perfRafCount = 0;
    this.perfRenderCount = 0;
    this.perfRenderCpuSumMs = 0;
    this.perfSmoothedRenderMs = 2.0;
    this.perfWindowStart = performance.now();
    this.clock.start();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }

  // ==================== QUALITY, HiDPI + DRS & THEME ====================

  private invalidateShadows(): void {
    if (this.shadowsActive) this.shadowDirty = true;
    this.needsRender = true;
  }

  private applyRendererPixelRatio(dpr: number): void {
    if (!this.renderer) return;
    const clamped = Number(Math.max(1.0, dpr).toFixed(2));
    if (Math.abs(clamped - this.activePixelRatio) < 0.005) return;
    this.activePixelRatio = clamped;
    this.renderer.setPixelRatio(clamped);
    if (this.container) {
      this.renderer.setSize(
        Math.max(this.container.clientWidth, 1),
        Math.max(this.container.clientHeight, 1)
      );
    }
    this.needsRender = true;
  }

  private enterDrsMode(): void {
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    if (!this.isLowPowerGpu || this.qualityMode === 'ultra' || this.stationaryPixelRatio <= 1.05) {
      return;
    }
    const drsDpr = Math.max(1.0, Number((this.stationaryPixelRatio * 0.78).toFixed(2)));
    this.drsActive = true;
    this.applyRendererPixelRatio(drsDpr);
  }

  private scheduleDrsRestore(delayMs = 120): void {
    if (!this.drsActive) return;
    if (this.drsRestoreTimer !== null) window.clearTimeout(this.drsRestoreTimer);
    this.drsRestoreTimer = window.setTimeout(() => {
      this.drsRestoreTimer = null;
      if (!this.mounted || this.isOrbitDragging) return;
      this.drsActive = false;
      this.applyRendererPixelRatio(this.stationaryPixelRatio);
      this.lastPerfStats = { ...this.lastPerfStats, pixelRatio: this.activePixelRatio };
      this.callbacks.onPerfStats?.(this.getPerfStats());
    }, delayMs);
  }

  private applyQualityProfile(): void {
    if (!this.renderer || !this.keyLight) return;
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    this.drsActive = false;

    const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
    let targetDpr = Math.min(nativeDpr, 1.75);
    let shadows = true;
    let mapSize = 2048;
    let shadowType: THREE.ShadowMapType = THREE.PCFSoftShadowMap;
    let tier: 'performance' | 'balanced' | 'ultra' = 'balanced';

    if (this.qualityMode === 'performance') {
      tier = 'performance';
      targetDpr = 1.0;
      shadows = false;
      mapSize = 1024;
      shadowType = THREE.PCFShadowMap;
    } else if (this.qualityMode === 'ultra') {
      tier = 'ultra';
      targetDpr = Math.min(nativeDpr, 2.0);
      mapSize = 2048;
      shadowType = THREE.PCFSoftShadowMap;
    } else if (this.qualityMode === 'auto' && this.isLowPowerGpu) {
      // Smart iGPU profile: crisp 1.35x HiDPI + fast 4-tap 1024 PCFShadowMap
      tier = 'balanced';
      targetDpr = Math.min(nativeDpr, 1.35);
      mapSize = 1024;
      shadowType = THREE.PCFShadowMap;
    }

    const prevShadows = this.shadowsActive;
    const prevShadowType = this.renderer.shadowMap.type;

    this.effectiveTier = tier;
    this.stationaryPixelRatio = Number(targetDpr.toFixed(2));
    this.activePixelRatio = this.stationaryPixelRatio;
    this.shadowsActive = shadows;

    this.renderer.setPixelRatio(this.activePixelRatio);
    if (this.container) {
      this.renderer.setSize(
        Math.max(this.container.clientWidth, 1),
        Math.max(this.container.clientHeight, 1)
      );
    }
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = shadowType;
    this.keyLight.castShadow = shadows;
    if (shadows && this.keyLight.shadow.mapSize.x !== mapSize) {
      this.keyLight.shadow.mapSize.set(mapSize, mapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    if (this.scene && (prevShadows !== shadows || prevShadowType !== shadowType)) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.needsUpdate = true;
        }
      });
    }
    this.invalidateShadows();
  }

  private applyTheme(theme: StudioTheme): void {
    this.currentTheme = theme;
    if (!this.scene || !this.renderer || !this.pmrem) return;

    if (!this.envMaps[theme]) {
      this.envMaps[theme] = createStudioSoftboxEnv(this.pmrem, theme);
    }
    const isDark = theme === 'dark';
    this.scene.background = new THREE.Color(isDark ? 0x0a0f18 : 0xe4ebf4);
    this.scene.fog = new THREE.FogExp2(isDark ? 0x0a0f18 : 0xe4ebf4, 0.28);
    this.scene.environment = this.envMaps[theme]!;
    this.renderer.toneMappingExposure = isDark ? 1.02 : 0.98;

    if (this.keyLight) this.keyLight.intensity = isDark ? 3.05 : 2.65;
    if (this.fillLight) this.fillLight.intensity = isDark ? 0.54 : 0.82;
    if (this.rimLight) this.rimLight.intensity = isDark ? 1.55 : 1.0;
    if (this.hemiLight) {
      this.hemiLight.intensity = isDark ? 0.28 : 0.48;
      this.hemiLight.color.setHex(isDark ? 0xbfd4f2 : 0xffffff);
      this.hemiLight.groundColor.setHex(isDark ? 0x101722 : 0xbfcadd);
    }
    if (this.floorMat) this.floorMat.color.setHex(isDark ? 0x0b1019 : 0xd6e0ec);
    if (this.galleryPlinthMat) this.galleryPlinthMat.color.setHex(isDark ? 0x162030 : 0xcad6e6);
    if (this.galleryPedestalMat) this.galleryPedestalMat.color.setHex(isDark ? 0x1e2c40 : 0xdbe5f2);
    if (this.heroTurntableMat) this.heroTurntableMat.color.setHex(isDark ? 0x172132 : 0xcbd7e8);
    if (this.instBenchMat) this.instBenchMat.color.setHex(isDark ? 0x1d2938 : 0xc7d5e6);

    const envInt = isDark ? 0.98 : 0.88;
    updateSubtreeEnvIntensity(this.galleryRoot, envInt);
    updateSubtreeEnvIntensity(this.heroRoot, envInt);
    updateSubtreeEnvIntensity(this.instrumentRoot, envInt);
    this.invalidateShadows();
  }

  private startCameraAnim(pos: THREE.Vector3, target: THREE.Vector3, duration = 0.56): void {
    if (!this.camera || !this.controls) return;
    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: pos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: target.clone(),
      elapsed: 0,
      duration,
    };
    this.requestRender();
  }

  // ==================== MODE 1A: 12-COMPONENT 3D SHOWCASE GALLERY ====================

  private ensureGalleryBuilt(): void {
    const rawTab = useStudioStore.getState().learningTrackTab;
    const activeTrack: ElectronicsSubTrackId = rawTab === 'instruments' ? 'analog' : rawTab;
    if (this.galleryBuilt && this.gallerySubTrack === activeTrack) return;
    this.galleryBuilt = true;
    this.gallerySubTrack = activeTrack;
    this.galleryRoot.clear();
    this.galleryItems.length = 0;
    this.galleryHitTargets.length = 0;

    const visibleLessons = getComponentLessonsBySubTrack(activeTrack);
    const isDark = this.currentTheme === 'dark';
    const total = Math.max(1, visibleLessons.length);
    const cols = total <= 12 ? 4 : total <= 20 ? 5 : total <= 30 ? 6 : 7;
    const rows = Math.ceil(total / cols);
    const pitchX = total <= 12 ? 0.143 : 0.126;
    const pitchZ = total <= 12 ? 0.146 : 0.132;
    const plinthW = Math.max(0.68, cols * pitchX + 0.11);
    const plinthD = Math.max(0.48, rows * pitchZ + 0.085);

    // Auto-compute gallery camera so ALL dynamic pedestals fit comfortably in view!
    const span = Math.max(plinthW * 0.92, plinthD * 1.32);
    this.galleryCamPos.set(0, Math.max(0.42, span * 0.66), Math.max(0.61, span * 0.92));
    this.galleryCamTarget.set(0, 0.016, 0.015);
    if (this.controls) {
      this.controls.maxDistance = Math.max(1.45, span * 1.95);
    }

    // Sleek dark-slate exhibition plinth slab (generous depth for zero row-to-label overlap!)
    this.galleryPlinthMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x162030 : 0xcad6e6,
      roughness: 0.52,
      metalness: 0.24,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(plinthW, 0.014, plinthD), this.galleryPlinthMat);
    plinth.position.set(0, -0.007, 0);
    plinth.receiveShadow = true;
    this.galleryRoot.add(plinth);

    // Subtle glowing cyan perimeter accent border around plinth
    const borderMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
    });
    const borderEdges = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(plinthW + 0.002, 0.0142, plinthD + 0.002)
    );
    const borderLines = new THREE.LineSegments(borderEdges, borderMat);
    borderLines.position.set(0, -0.007, 0);
    this.galleryRoot.add(borderLines);

    // Pedestal shared geometry & material
    this.galleryPedestalMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x1e2c40 : 0xdbe5f2,
      roughness: 0.36,
      metalness: 0.35,
    });
    const pedScale = total <= 12 ? 1.0 : 0.9;
    const pedGeo = new THREE.CylinderGeometry(0.044 * pedScale, 0.048 * pedScale, 0.008, 28);
    const ringGeo = new THREE.RingGeometry(0.0415 * pedScale, 0.045 * pedScale, 32);
    const hitGeo = new THREE.CylinderGeometry(0.052 * pedScale, 0.052 * pedScale, 0.065, 16);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const stepPerRow = rows > 1 ? Math.min(0.012, 0.036 / (rows - 1)) : 0;

    visibleLessons.forEach((lesson, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const rowCount = row === rows - 1 ? total - row * cols : cols;
      const px = (col - (rowCount - 1) * 0.5) * pitchX;
      const pz = (row - (rows - 1) * 0.5) * pitchZ;
      const baseY = (rows - 1 - row) * stepPerRow;
      const accentHex = new THREE.Color(lesson.accentHex).getHex();

      const itemRoot = new THREE.Group();
      itemRoot.name = `GalleryPedestal_${lesson.id}`;
      itemRoot.position.set(px, baseY, pz);

      // Subtle step riser under rear & middle tiers
      if (baseY > 0.001) {
        const riser = new THREE.Mesh(
          new THREE.CylinderGeometry(0.049 * pedScale, 0.052 * pedScale, baseY, 22),
          this.galleryPlinthMat!
        );
        riser.position.y = -baseY * 0.5;
        riser.receiveShadow = true;
        itemRoot.add(riser);
      }

      const disc = new THREE.Mesh(pedGeo, this.galleryPedestalMat!);
      disc.position.y = 0.004;
      disc.receiveShadow = true;
      disc.castShadow = true;
      itemRoot.add(disc);

      const ringMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.0083;
      itemRoot.add(ringMesh);

      const shadow = createContactShadowPlane(0.075 * pedScale, 0.075 * pedScale, 0, 0, 0.55);
      shadow.position.y = 0.0084;
      itemRoot.add(shadow);

      // Invisible generous raycast hit target for effortless 1-click selection!
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 0.038;
      hitMesh.userData.galleryLessonId = lesson.id;
      itemRoot.add(hitMesh);
      this.galleryHitTargets.push(hitMesh);

      const modelHolder = new THREE.Group();
      modelHolder.position.y = 0.0082;
      itemRoot.add(modelHolder);

      this.galleryRoot.add(itemRoot);

      const rec: GalleryPedestalItem = {
        lesson,
        root: itemRoot,
        modelHolder,
        ringMesh,
        ringMat,
        hitMesh,
        baseY,
        curLift: 0,
        accentHex,
        model: null,
        previewTex: null,
      };
      this.galleryItems.push(rec);

      void this.loadGalleryItemModel(rec);
    });
  }

  private async loadGalleryItemModel(rec: GalleryPedestalItem): Promise<void> {
    try {
      const clone = await AssetLoader.loadSceneClone(rec.lesson.glbPath, {
        envIntensity: this.currentTheme === 'dark' ? 1.02 : 0.9,
        maxAnisotropy: this.maxAniso,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
      });
      if (!this.mounted) {
        disposeObjectSubtree(clone);
        return;
      }

      if (rec.lesson.id === 'resistor') {
        applyResistorColorBandsToObject(clone, 1000, 4, 5, this.maxAniso);
      } else if (rec.lesson.id === 'led') {
        clone.traverse((o) => {
          if (o instanceof THREE.Mesh && o.name === 'LED_Dome' && o.material instanceof THREE.MeshStandardMaterial) {
            o.material.color.setHex(0xdc2626);
            o.material.emissive.setHex(0xef4444);
            o.material.emissiveIntensity = 0.35;
          }
        });
      } else {
        rec.previewTex = applyIotPreviewScreenToObject(clone, rec.lesson.glbPath, this.maxAniso);
        const catDev = getCatalogDevice(rec.lesson.catalogId);
        const partLabel =
          catDev?.partNumber ??
          (rec.lesson.titleEn.split('—')[0]?.trim().split(' ')[0] ?? rec.lesson.id.toUpperCase());
        applyPhase14PreviewDetailsToObject(clone, rec.lesson.catalogId, partLabel, rec.lesson.glbPath, this.maxAniso);
        if (rec.lesson.glbPath.includes('display_7seg')) {
          clone.traverse((o) => {
            if (o instanceof THREE.Mesh && o.name.startsWith('Seg_') && o.material instanceof THREE.MeshStandardMaterial) {
              o.material.color.setHex(0xff3333);
              o.material.emissive.setHex(0xff1e1e);
              o.material.emissiveIntensity = 1.65;
            }
          });
        }
      }

      // Auto-normalize cleanly with capped vertical height (<= 42 mm) seated flush on pedestal top!
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
      const scale = Math.min(0.054 / maxDim, 0.042 / Math.max(size.y, 1e-5));

      clone.scale.setScalar(scale);
      clone.position.set(
        -center.x * scale,
        -box.min.y * scale + 0.0005,
        -center.z * scale
      );

      rec.modelHolder.add(clone);
      rec.model = clone;
      this.invalidateShadows();
    } catch (err) {
      console.error(`[LearningEngine3D] Failed loading gallery model ${rec.lesson.glbPath}:`, err);
    }
  }

  // ==================== MODE 1B: HERO 3D X-RAY CUTAWAY STAGE ====================

  private buildHeroTurntableStage(): void {
    this.heroTurntableMat = new THREE.MeshStandardMaterial({
      color: 0x172132,
      roughness: 0.42,
      metalness: 0.35,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.102, 0.01, 48), this.heroTurntableMat);
    base.position.y = -0.005;
    base.receiveShadow = true;
    this.heroAnatomyStage.add(base);

    const accentRing = new THREE.Mesh(
      new THREE.RingGeometry(0.091, 0.0955, 64),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    accentRing.rotation.x = -Math.PI / 2;
    accentRing.position.y = 0.0005;
    this.heroAnatomyStage.add(accentRing);

    const shadow = createContactShadowPlane(0.145, 0.145, 0, 0, 0.65);
    shadow.position.y = 0.0006;
    this.heroAnatomyStage.add(shadow);
  }

  private clearHeroComponent(): void {
    this.heroLoadSeq++;
    this.activeHeroId = null;
    this.activeHeroCatalogId = null;
    this.heroBodyBox = null;
    this.prevHeroBurnedOut = false;
    this.burnoutFx?.clearAllEffects();

    this.disposeBoardDemoRig();
    this.clearModuleTourSpotlights();
    this.activeModuleTourStep = null;
    this.lessonStepMode = 'anatomy';
    this.activeDemoState = null;
    this.boardDemoRoot.visible = false;
    this.heroAnatomyStage.visible = true;

    if (this.heroAnatomy) {
      this.heroAnatomy.dispose();
      this.heroAnatomy = null;
    }
    if (this.heroGeneric) {
      this.heroGeneric.dispose();
      this.heroGeneric = null;
    }
    if (this.heroModelWrapper) {
      this.heroAnatomyStage.remove(this.heroModelWrapper);
      if (this.heroModel) disposeObjectSubtree(this.heroModel);
      this.heroModelWrapper = null;
      this.heroModel = null;
    }
    this.clearHeroCallouts();
    this.callbacks.onCalloutScreenPositions?.([]);
    this.lastCalloutEmitSig = '';
  }

  private clearHeroCallouts(): void {
    for (const c of this.heroCallouts) {
      this.heroCalloutsGroup.remove(c.line, c.dot);
      c.line.geometry.dispose();
      (c.line.material as THREE.Material).dispose();
      c.dot.geometry.dispose();
      (c.dot.material as THREE.Material).dispose();
    }
    this.heroCallouts = [];
  }

  private async loadHeroComponent(
    lesson: ComponentLesson,
    overrideCatalogId?: string | null
  ): Promise<void> {
    const prevStepMode = this.lessonStepMode;
    const prevTourStep = this.activeModuleTourStep;
    this.clearHeroComponent();
    this.lessonStepMode = prevStepMode;
    this.activeModuleTourStep = prevTourStep;
    this.activeHeroId = lesson.id;

    const overrideDev = overrideCatalogId ? getCatalogDevice(overrideCatalogId) : undefined;
    const activeCatalogId = overrideDev?.id ?? lesson.catalogId;
    const activeGlbPath = overrideDev?.glbPath ?? lesson.glbPath;
    this.activeHeroCatalogId = activeCatalogId;
    const seq = ++this.heroLoadSeq;

    try {
      const model = await AssetLoader.loadSceneClone(activeGlbPath, {
        envIntensity: this.currentTheme === 'dark' ? 1.05 : 0.92,
        maxAnisotropy: this.maxAniso,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
      });

      if (!this.mounted || seq !== this.heroLoadSeq) {
        disposeObjectSubtree(model);
        return;
      }

      // Normalize component cleanly to HERO_SPAN = 0.11 m centered at (0, HERO_CENTER_Y, 0)!
      model.updateMatrixWorld(true);
      const fullBox = new THREE.Box3().setFromObject(model);
      const size = fullBox.getSize(new THREE.Vector3());
      const center = fullBox.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
      const scale = HERO_SPAN / maxDim;

      const wrapper = new THREE.Group();
      wrapper.name = `HeroWrapper_${lesson.id}_${activeCatalogId}`;
      wrapper.scale.setScalar(scale);
      wrapper.position.set(
        -center.x * scale,
        HERO_CENTER_Y - center.y * scale,
        -center.z * scale
      );
      wrapper.add(model);

      const manifestEntry = AssetLoader.getManifestAssetByGlb(activeGlbPath);
      const isPrimaryGlb = activeGlbPath === lesson.glbPath;
      if (isPrimaryGlb && BESPOKE_ANATOMY_IDS.has(lesson.id)) {
        const anatomy = new ComponentAnatomy3D(
          lesson.id as AnatomyComponentId,
          model,
          scale,
          manifestEntry?.leadNodeNames ?? [],
          this.maxAniso
        );
        // Phase 16 Fix: completely remove floating-in-mid-air circle/sphere current particles!
        const floatingBeads = anatomy.group.getObjectByName('CurrentFlowBeads');
        if (floatingBeads) {
          anatomy.group.remove(floatingBeads);
        }
        wrapper.add(anatomy.group);
        this.heroAnatomy = anatomy;
      } else {
        const generic = new GenericHeroCutaway(
          lesson,
          model,
          scale,
          manifestEntry,
          this.maxAniso,
          activeCatalogId
        );
        wrapper.add(generic.group);
        this.heroGeneric = generic;
      }

      this.heroAnatomyStage.add(wrapper);
      this.heroModelWrapper = wrapper;
      this.heroModel = model;

      // Compute exact scaled body bounds for millimeter-accurate 3D leader-line callout arrows & tour rings!
      wrapper.updateMatrixWorld(true);
      const bodyNodes = new Set(manifestEntry?.bodyNodeNames ?? []);
      const bodyBox = new THREE.Box3();
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh && (bodyNodes.size === 0 || bodyNodes.has(obj.name))) {
          bodyBox.expandByObject(obj);
        }
      });
      if (bodyBox.isEmpty()) bodyBox.setFromObject(wrapper);
      this.heroBodyBox = bodyBox.clone();

      this.buildHeroCalloutArrows(lesson, bodyBox);

      const st = useStudioStore.getState();
      const cutawayVal = this.lessonStepMode === 'module-tour' ? 0 : st.learningCutaway;
      this.heroAnatomy?.setCutaway(cutawayVal);
      this.heroGeneric?.setCutaway(cutawayVal);
      if (st.learningPhysics) {
        const sanitizedPhysics = { ...st.learningPhysics, flowSpeed: 0 };
        this.heroAnatomy?.applyPhysics(sanitizedPhysics, st.learningControls);
        this.heroGeneric?.applyPhysics(sanitizedPhysics, st.learningControls);
        this.prevHeroBurnedOut = st.learningPhysics.burnedOut;
      }
      this.heroCalloutsGroup.visible =
        this.lessonStepMode === 'anatomy' && st.learningShowCallouts;

      if (this.lessonStepMode === 'module-tour') {
        const guide = getLessonAdvancedGuide(lesson.id);
        const step =
          this.activeModuleTourStep ??
          guide?.guidedTourSteps?.[Math.min(st.activeModuleTourStepIdx, (guide?.guidedTourSteps?.length ?? 1) - 1)];
        if (step) this.applyModuleTourStep(step);
      }

      this.invalidateShadows();
      this.lastCalloutEmitSig = '';
      this.emitHeroCalloutsIfChanged();
    } catch (err) {
      console.error(`[LearningEngine3D] Failed loading hero component ${activeGlbPath}:`, err);
    }
  }

  private buildHeroCalloutArrows(lesson: ComponentLesson, bodyBox: THREE.Box3): void {
    this.clearHeroCallouts();

    const bodyCenter = bodyBox.getCenter(new THREE.Vector3());
    const rawHalf = bodyBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    // Keep outer label tips well-spaced even for slender axial parts (resistor / diode / fuse)
    const labelHalf = new THREE.Vector3(
      Math.max(rawHalf.x, 0.036),
      Math.max(rawHalf.y, 0.028),
      Math.max(rawHalf.z, 0.018)
    );

    for (const c of lesson.anatomyCallouts) {
      const anchorWorld = new THREE.Vector3(
        bodyCenter.x + c.anchorLocal[0] * Math.max(rawHalf.x, 0.008),
        bodyCenter.y + c.anchorLocal[1] * Math.max(rawHalf.y, 0.008),
        bodyCenter.z + c.anchorLocal[2] * Math.max(rawHalf.z, 0.006)
      );
      const labelWorld = new THREE.Vector3(
        bodyCenter.x + c.labelOffsetLocal[0] * labelHalf.x,
        bodyCenter.y + c.labelOffsetLocal[1] * labelHalf.y,
        bodyCenter.z + c.labelOffsetLocal[2] * labelHalf.z
      );

      const elbow = anchorWorld.clone().lerp(labelWorld, 0.58);
      elbow.y = THREE.MathUtils.lerp(anchorWorld.y, labelWorld.y, 0.85);

      const colorHex = new THREE.Color(c.colorHex).getHex();
      const lineGeo = new THREE.BufferGeometry().setFromPoints([anchorWorld, elbow, labelWorld]);
      const lineMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.88,
        depthTest: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 22;

      const dotGeo = new THREE.SphereGeometry(0.0021, 10, 8);
      const dotMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        depthTest: false,
      });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(anchorWorld);
      dot.renderOrder = 23;

      this.heroCalloutsGroup.add(line, dot);
      this.heroCallouts.push({ id: c.id, anchorWorld, labelWorld, line, dot });
    }
  }

  // ==================== MODE 2: 4-INSTRUMENT INTERACTIVE TUTORIAL STAGE ====================

  private initInstrumentScreenTextures(): void {
    const lcdAniso = Math.min(8, Math.max(1, this.maxAniso));
    const makeTex = (w: number, h: number): [HTMLCanvasElement, THREE.CanvasTexture] => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = lcdAniso;
      return [canvas, tex];
    };

    [this.rigolCanvas, this.rigolTex] = makeTex(1280, 768);
    this.rigolScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Learn_RIGOL_Screen',
      color: 0x05070a,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.rigolTex,
      emissiveIntensity: 1.28,
      roughness: 0.14,
      metalness: 0.05,
    });
    this.rigolScreenMat.userData.sharedMaterial = true;

    [this.psuCanvas, this.psuTex] = makeTex(1024, 192);
    this.psuScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Learn_PSU_Screen',
      map: this.psuTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.psuTex,
      emissiveIntensity: 1.12,
      roughness: 0.16,
      metalness: 0.04,
    });
    this.psuScreenMat.userData.sharedMaterial = true;

    [this.acCanvas, this.acTex] = makeTex(800, 576);
    this.acScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Learn_AC_Screen',
      map: this.acTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.acTex,
      emissiveIntensity: 1.0,
      roughness: 0.18,
      metalness: 0.04,
    });
    this.acScreenMat.userData.sharedMaterial = true;

    [this.dmmCanvas, this.dmmTex] = makeTex(640, 360);
    this.dmmScreenMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Learn_DMM_Screen',
      map: this.dmmTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.dmmTex,
      emissiveIntensity: 0.38,
      roughness: 0.24,
      metalness: 0.04,
    });
    this.dmmScreenMat.userData.sharedMaterial = true;
  }

  private buildInstrumentBenchStage(): void {
    this.instBenchMat = new THREE.MeshStandardMaterial({
      color: 0x1d2938,
      roughness: 0.65,
      metalness: 0.12,
    });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.012, 0.48), this.instBenchMat);
    slab.position.set(0, -0.006, -0.06);
    slab.receiveShadow = true;
    this.instrumentRoot.add(slab);
  }

  private clearInstrumentStage(): void {
    this.instLoadSeq++;
    this.activeInstId = null;
    if (this.instModel) {
      this.instrumentRoot.remove(this.instModel);
      disposeObjectSubtree(this.instModel);
      this.instModel = null;
    }
    if (this.instContactShadow) {
      this.instrumentRoot.remove(this.instContactShadow);
      this.instContactShadow.geometry.dispose();
      (this.instContactShadow.material as THREE.Material).dispose();
      this.instContactShadow = null;
    }
    this.instInteractiveMeshes = [];
    this.instLedMats = {};
    this.instButtonMats = {};
    this.instDialPivot = null;
    this.clearSpotlights();
  }

  private clearSpotlights(): void {
    for (const s of this.spotlightRings) {
      this.spotlightGroup.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mat.dispose();
    }
    this.spotlightRings = [];
  }

  private async loadInstrumentTutorialModel(
    tutorial: InstrumentTutorial,
    stepIdx: number
  ): Promise<void> {
    this.clearInstrumentStage();
    this.activeInstId = tutorial.id;
    this.activeInstStepIdx = stepIdx;
    const seq = ++this.instLoadSeq;

    try {
      const model = await AssetLoader.loadSceneClone(tutorial.glbPath, {
        envIntensity: this.currentTheme === 'dark' ? 0.98 : 0.88,
        maxAnisotropy: this.maxAniso,
        cloneMaterials: true,
        castShadow: true,
        receiveShadow: true,
      });

      if (!this.mounted || seq !== this.instLoadSeq) {
        disposeObjectSubtree(model);
        return;
      }

      // Bind live CanvasTexture screen, LEDs, backlit buttons, DMM dial & interactive raycast controls
      const screenName =
        tutorial.id === 'rigol' || tutorial.id === 'ac-source'
          ? 'Screen_Display'
          : tutorial.id === 'psu'
            ? 'LED_Display'
            : 'LCD_Display';
      const screenMat =
        tutorial.id === 'rigol'
          ? this.rigolScreenMat!
          : tutorial.id === 'psu'
            ? this.psuScreenMat!
            : tutorial.id === 'ac-source'
              ? this.acScreenMat!
              : this.dmmScreenMat!;

      model.traverse((obj) => {
        if (tutorial.id === 'multimeter' && obj.name === 'Pivot_Dial_Selector') {
          this.instDialPivot = obj;
        }
        if (tutorial.id === 'rigol' && obj.name.startsWith('Pivot_Btn_')) {
          const id = obj.name.replace('Pivot_', '');
          const mats: THREE.MeshStandardMaterial[] = [];
          obj.traverse((c) => {
            if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
              if (c.material.map) c.material.emissiveMap = c.material.map;
              mats.push(c.material);
              c.userData.tutorialControlId = id;
              c.userData.tutorialControlKind = 'button';
              this.instInteractiveMeshes.push(c);
            }
          });
          this.instButtonMats[id] = mats;
        }
        if (!(obj instanceof THREE.Mesh)) return;

        if (obj.name === screenName) {
          obj.material = screenMat;
          obj.castShadow = false;
          obj.receiveShadow = false;
          return;
        }

        if (obj.name.startsWith('LED_') && obj.material instanceof THREE.MeshStandardMaterial) {
          this.instLedMats[obj.name] = obj.material;
        }

        const pName = obj.parent?.name ?? '';
        if (
          obj.name.startsWith('Knob_') ||
          obj.name === 'Dial_Rotor_Disc' ||
          pName.startsWith('Pivot_Knob_') ||
          pName === 'Pivot_Dial_Selector'
        ) {
          obj.userData.tutorialControlId =
            obj.name === 'Dial_Rotor_Disc' || pName === 'Pivot_Dial_Selector'
              ? 'Dial_Selector'
              : obj.name.startsWith('Knob_')
                ? obj.name
                : pName.replace(/^Pivot_/, '');
          obj.userData.tutorialControlKind = 'knob';
          this.instInteractiveMeshes.push(obj);
        } else if (
          (obj.name.startsWith('Btn_') || pName.startsWith('Pivot_Btn_')) &&
          !obj.userData.tutorialControlId
        ) {
          obj.userData.tutorialControlId = obj.name.startsWith('Btn_')
            ? obj.name
            : pName.replace(/^Pivot_/, '');
          obj.userData.tutorialControlKind = 'button';
          this.instInteractiveMeshes.push(obj);
        }
      });

      this.instrumentRoot.add(model);
      this.instModel = model;

      // Grounded contact shadow matching exact instrument footprint
      const shadowDims: Record<InstrumentTutorialId, [number, number, number]> = {
        rigol: [0.365, 0.188, -0.056],
        psu: [0.312, 0.32, -0.122],
        'ac-source': [0.292, 0.296, -0.11],
        multimeter: [0.088, 0.066, -0.012],
      };
      const [sw, sd, sz] = shadowDims[tutorial.id];
      this.instContactShadow = createContactShadowPlane(sw, sd, 0, sz, 0.78);
      this.instrumentRoot.add(this.instContactShadow);

      this.applyInstrumentTutorialStep(tutorial, stepIdx);
      this.invalidateShadows();
    } catch (err) {
      console.error(`[LearningEngine3D] Failed loading instrument ${tutorial.glbPath}:`, err);
    }
  }

  private applyInstrumentTutorialStep(tutorial: InstrumentTutorial, stepIdx: number): void {
    const safeIdx = Math.max(0, Math.min(stepIdx, tutorial.steps.length - 1));
    this.activeInstStepIdx = safeIdx;
    const step: InstrumentTutorialStep | undefined = tutorial.steps[safeIdx];
    if (!step) return;

    // Deep-clone demoPreset so user can interactively turn knobs/click buttons during this step!
    this.liveDemoPreset = JSON.parse(JSON.stringify(step.demoPreset)) as InstrumentDemoPreset;

    // Smooth camera fly-to step's optimal viewpoint (keeping OrbitControls unlocked for free inspection!)
    this.startCameraAnim(
      new THREE.Vector3(...step.cameraLocalPos),
      new THREE.Vector3(...step.cameraLocalTarget),
      0.58
    );

    // Position pulsing luminous cyan 3D spotlight halos over every exact manifest node in step.spotlightNodes
    this.rebuildSpotlightsForStep(step);

    // Paint live screen & sync LEDs/dial immediately!
    this.renderActiveInstrumentScreen();
    this.requestRender();
  }

  private rebuildSpotlightsForStep(step: InstrumentTutorialStep): void {
    this.clearSpotlights();
    if (!this.instModel) return;
    this.instModel.updateMatrixWorld(true);

    for (const nodeName of step.spotlightNodes) {
      const target =
        this.instModel.getObjectByName(nodeName) ??
        this.instModel.getObjectByName(`Pivot_${nodeName}`);
      if (!target) continue;

      const box = new THREE.Box3().setFromObject(target);
      if (box.isEmpty()) continue;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const frontZ = box.max.z + 0.0028;

      const isScreen =
        nodeName === 'Screen_Display' || nodeName === 'LED_Display' || nodeName === 'LCD_Display';

      if (isScreen) {
        // Crisp glowing rectangular neon cyan bezel spotlight around screen!
        const pad = 0.004;
        const w = Math.max(size.x, 0.03) + pad * 2;
        const h = Math.max(size.y, 0.02) + pad * 2;
        const thick = 0.0022;
        const shape = new THREE.Shape();
        shape.moveTo(-w / 2, -h / 2);
        shape.lineTo(w / 2, -h / 2);
        shape.lineTo(w / 2, h / 2);
        shape.lineTo(-w / 2, h / 2);
        shape.closePath();
        const hole = new THREE.Path();
        hole.moveTo(-w / 2 + thick, -h / 2 + thick);
        hole.lineTo(w / 2 - thick, -h / 2 + thick);
        hole.lineTo(w / 2 - thick, h / 2 - thick);
        hole.lineTo(-w / 2 + thick, h / 2 - thick);
        hole.closePath();
        shape.holes.push(hole);

        const mat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthTest: false,
        });
        const frame = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
        frame.position.set(center.x, center.y, frontZ);
        frame.renderOrder = 25;
        this.spotlightGroup.add(frame);
        this.spotlightRings.push({ mesh: frame, mat, baseScale: 1.0 });
      } else {
        // Proportional pulsing luminous cyan double-ring spotlight (crisp on small DMM jacks, bold on big knobs!)
        const nodeSpan = Math.max(size.x, size.y);
        const rInner = THREE.MathUtils.clamp(nodeSpan * 0.54, 0.0036, 0.024);
        const thick = THREE.MathUtils.clamp(rInner * 0.24, 0.001, 0.0024);
        const rOuter = rInner + thick;
        const mat = new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthTest: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(rInner, rOuter, 36), mat);
        ring.position.set(center.x, center.y, frontZ);
        ring.renderOrder = 25;
        this.spotlightGroup.add(ring);
        this.spotlightRings.push({ mesh: ring, mat, baseScale: 1.0 });

        const haloMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthTest: false,
        });
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(rOuter + thick * 0.35, rOuter + thick * 1.15, 36),
          haloMat
        );
        halo.position.set(center.x, center.y, frontZ - 0.0002);
        halo.renderOrder = 24;
        this.spotlightGroup.add(halo);
        this.spotlightRings.push({ mesh: halo, mat: haloMat, baseScale: 1.0 });
      }
    }
  }

  private renderActiveInstrumentScreen(): void {
    if (!this.activeInstId) return;
    if (this.activeInstId === 'rigol') this.renderTutorialRigolScreen();
    else if (this.activeInstId === 'psu') this.renderTutorialPsuScreen();
    else if (this.activeInstId === 'ac-source') this.renderTutorialAcScreen();
    else if (this.activeInstId === 'multimeter') this.renderTutorialDmmScreen();
  }

  private renderTutorialRigolScreen(): void {
    if (!this.rigolCanvas || !this.rigolTex) return;
    const ctx = this.rigolCanvas.getContext('2d');
    if (!ctx) return;

    const r = this.liveDemoPreset.rigol ?? {
      power: true,
      running: true,
      vScale: 1.0,
      offsetDivs: 0,
      timeScaleUs: 500,
      trigLevel: 1.5,
      trigMode: 'AUTO' as const,
      showMeasure: true,
      showCursor: false,
      calLugActive: true,
      signalKind: 'cal-1khz' as const,
      selectedMeasurements: ['vpp', 'freq', 'vrms', 'vavg', 'duty'] as RigolMeasurementId[],
    };

    // Sync backlit RIGOL panel buttons
    const setBtn = (id: string, hex: number, intensity: number) => {
      const mats = this.instButtonMats[id];
      if (!mats) return;
      for (const m of mats) {
        m.emissive.setHex(hex);
        m.emissiveIntensity = intensity;
      }
    };
    setBtn('Btn_Power', r.power ? 0x22e568 : 0xff8c1a, r.power ? 0.9 : 0.7);
    setBtn('Btn_RunStop', r.running ? 0x18e058 : 0xf4221c, r.power ? 1.15 : 0);
    setBtn('Btn_CH1', 0xffd814, r.power ? 1.25 : 0);
    setBtn('Btn_Measure', 0x4da6ff, r.power && r.showMeasure ? 0.85 : 0.08);
    setBtn('Btn_Cursor', 0x4da6ff, r.power && r.showCursor ? 0.85 : 0.08);

    const W = 1280;
    const H = 768;
    ctx.fillStyle = '#080b10';
    ctx.fillRect(0, 0, W, H);

    if (!r.power) {
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 28px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STANDBY  —  Press POWER', W / 2, H / 2);
      ctx.textAlign = 'left';
      this.rigolTex.needsUpdate = true;
      return;
    }

    // Header bar
    ctx.fillStyle = '#111824';
    ctx.fillRect(0, 0, W, 58);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px "Segoe UI", sans-serif';
    ctx.fillText('RIGOL', 16, 40);

    ctx.fillStyle = r.running ? '#168238' : '#c62828';
    drawRoundRect(ctx, 134, 10, 92, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(r.running ? "T'D" : 'STOP', 180, 37);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#e2eef8';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillText(`H ${r.timeScaleUs >= 1000 ? `${(r.timeScaleUs / 1000).toFixed(1)}ms` : `${r.timeScaleUs}us`}`, 248, 38);
    ctx.fillStyle = '#9bb4ce';
    ctx.fillText('1.00GSa/s', 450, 38);

    ctx.fillStyle = '#ffe81e';
    ctx.fillText(`T +${r.trigLevel.toFixed(2)}V  (${r.trigMode})`, 940, 38);

    // Graticule
    const gx0 = 48;
    const gy0 = 68;
    const gx1 = r.showMeasure ? 1018 : W - 26;
    const gy1 = 692;
    const gw = gx1 - gx0;
    const gh = gy1 - gy0;
    const cols = 12;
    const rows = 8;

    ctx.fillStyle = '#04070b';
    ctx.fillRect(gx0, gy0, gw, gh);
    ctx.strokeStyle = '#52657d';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx0, gy0, gw, gh);

    ctx.strokeStyle = '#243040';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 5]);
    for (let c = 1; c < cols; c++) {
      const x = gx0 + (c * gw) / cols;
      ctx.beginPath();
      ctx.moveTo(x, gy0);
      ctx.lineTo(x, gy1);
      ctx.stroke();
    }
    for (let row = 1; row < rows; row++) {
      const y = gy0 + (row * gh) / rows;
      ctx.beginPath();
      ctx.moveTo(gx0, y);
      ctx.lineTo(gx1, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Live Waveform Trace
    const divPxY = gh / rows;
    const centerY = gy0 + gh * 0.5;
    const yZero = centerY - r.offsetDivs * divPxY;
    const totalSpanS = r.timeScaleUs * 1e-6 * cols;
    const phaseShift = r.running ? (this.animClock * 0.08) % 1 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(gx0 + 1, gy0 + 1, gw - 2, gh - 2);
    ctx.clip();

    const drawWave = (lw: number, stroke: string) => {
      ctx.beginPath();
      const n = 360;
      for (let i = 0; i < n; i++) {
        const frac = i / (n - 1);
        const t = frac * totalSpanS;
        let v = 0;
        if (r.signalKind === 'cal-1khz') {
          const cyc = (t * 1000 + phaseShift * 0.02) % 1;
          v = cyc < 0.5 ? 3.0 : 0.0;
          if (Math.abs(cyc) < 0.02 || Math.abs(cyc - 0.5) < 0.02) v += cyc < 0.5 ? 0.06 : -0.05;
        } else if (r.signalKind === 'sine-1khz') {
          v = 2.5 * Math.sin(2 * Math.PI * 1000 * t + phaseShift * Math.PI * 2);
        }
        v += (Math.sin(i * 19.3 + this.animClock * 30) * 0.012);
        const x = gx0 + frac * gw;
        const y = yZero - (v / Math.max(r.vScale, 0.05)) * divPxY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    };
    drawWave(7.5, 'rgba(255,224,20,0.42)');
    drawWave(3.4, '#ffe81e');

    // Trigger dashed line
    const trigY = yZero - (r.trigLevel / Math.max(r.vScale, 0.05)) * divPxY;
    if (trigY >= gy0 && trigY <= gy1) {
      ctx.strokeStyle = 'rgba(255, 175, 40, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(gx0, trigY);
      ctx.lineTo(gx1, trigY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (r.showCursor) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      const cxA = gx0 + gw * 0.28;
      const cxB = gx0 + gw * 0.68;
      ctx.beginPath();
      ctx.moveTo(cxA, gy0);
      ctx.lineTo(cxA, gy1);
      ctx.moveTo(cxB, gy0);
      ctx.lineTo(cxB, gy1);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Configurable MEASURE sidebar
    if (r.showMeasure) {
      const sx0 = 1034;
      const sw = W - sx0 - 10;
      ctx.fillStyle = '#0d131d';
      ctx.fillRect(sx0, gy0, sw, gh);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 21px "Segoe UI", sans-serif';
      ctx.fillText('MEASURE', sx0 + 14, gy0 + 28);

      const vals: Record<RigolMeasurementId, string> =
        r.signalKind === 'cal-1khz'
          ? {
              vpp: '3.04 V',
              vmax: '3.06 V',
              vmin: '-0.02 V',
              vamp: '3.00 V',
              vtop: '3.00 V',
              vbase: '0.00 V',
              vavg: '1.50 V',
              vrms: '2.12 V',
              freq: '1.00 kHz',
              period: '1.00 ms',
              duty: '50.0%',
              negDuty: '50.0%',
              posWidth: '500.0 µs',
              rise: '1.2 µs',
              fall: '1.2 µs',
            }
          : r.signalKind === 'sine-1khz'
            ? {
                vpp: '5.00 V',
                vmax: '2.50 V',
                vmin: '-2.50 V',
                vamp: '5.00 V',
                vtop: '2.50 V',
                vbase: '-2.50 V',
                vavg: '0.00 V',
                vrms: '1.77 V',
                freq: '1.00 kHz',
                period: '1.00 ms',
                duty: '50.0%',
                negDuty: '50.0%',
                posWidth: '500.0 µs',
                rise: '295 µs',
                fall: '295 µs',
              }
            : {
                vpp: '12.0 mV',
                vmax: '6.0 mV',
                vmin: '-6.0 mV',
                vamp: '0.0 mV',
                vtop: '6.0 mV',
                vbase: '-6.0 mV',
                vavg: '0.0 mV',
                vrms: '4.2 mV',
                freq: '----',
                period: '----',
                duty: '----',
                negDuty: '----',
                posWidth: '----',
                rise: '----',
                fall: '----',
              };

      let cy = gy0 + 52;
      for (const mId of (r.selectedMeasurements ?? ['vpp', 'freq', 'vrms', 'vavg']).slice(0, 5)) {
        ctx.fillStyle = '#121926';
        ctx.strokeStyle = '#304056';
        ctx.lineWidth = 1.6;
        drawRoundRect(ctx, sx0 + 8, cy, sw - 16, 102, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffe81e';
        ctx.fillRect(sx0 + 8, cy + 7, 6, 88);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 19px "Segoe UI", sans-serif';
        ctx.fillText(`CH1 ${MEASURE_SHORT_LABEL[mId]}`, sx0 + 23, cy + 32);
        ctx.fillStyle = '#ffe81e';
        ctx.font = 'bold 27px Consolas, monospace';
        ctx.fillText(vals[mId], sx0 + 23, cy + 78);
        cy += 112;
      }
    }

    // Bottom status bar
    ctx.fillStyle = '#0f141e';
    ctx.fillRect(0, 702, W, H - 702);
    ctx.fillStyle = '#ffe81e';
    drawRoundRect(ctx, 28, 715, 38, 40, 5);
    ctx.fill();
    ctx.fillStyle = '#080b10';
    ctx.font = 'bold 25px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('1', 47, 744);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillText(`${r.vScale >= 1 ? `${r.vScale.toFixed(1)}V` : `${Math.round(r.vScale * 1000)}mV`} DC`, 78, 744);
    ctx.fillStyle = '#4ade80';
    ctx.textAlign = 'right';
    ctx.fillText(r.calLugActive ? 'CAL 1 kHz / 3.0 Vpp' : 'CH1 ACTIVE', W - 24, 744);
    ctx.textAlign = 'left';

    this.rigolTex.needsUpdate = true;
  }

  private renderTutorialPsuScreen(): void {
    if (!this.psuCanvas || !this.psuTex) return;
    const ctx = this.psuCanvas.getContext('2d');
    if (!ctx) return;

    const p = this.liveDemoPreset.psu ?? {
      power: true,
      outputEnabled: true,
      ch1V: 5.0,
      ch1ILim: 0.5,
      ch1ActualV: 5.0,
      ch1ActualA: 0.015,
      ch1Mode: 'CV' as const,
      ch2V: 12.0,
      ch2ActualV: 12.0,
      ch2ActualA: 0.0,
      ch2Mode: 'CV' as const,
      shortActive: false,
    };

    // Hardware status LEDs
    const setLed = (name: string, hex: number, inten: number) => {
      const m = this.instLedMats[name];
      if (!m) return;
      m.emissive.setHex(hex);
      m.emissiveIntensity = inten;
    };
    const blink = Math.floor(this.animClock * 4) % 2 === 0;
    setLed('LED_CH1_CV', 0x22c55e, p.outputEnabled && p.ch1Mode === 'CV' ? 1.5 : 0.06);
    setLed('LED_CH1_CC', 0xef4444, p.ch1Mode === 'SHORT' ? (blink ? 2.4 : 0.3) : p.ch1Mode === 'CC' ? 1.8 : 0.06);
    setLed('LED_CH2_CV', 0x22c55e, p.outputEnabled && p.ch2Mode === 'CV' ? 1.4 : 0.06);
    setLed('LED_CH2_CC', 0xef4444, p.ch2Mode === 'CC' || p.ch2Mode === 'SHORT' ? 1.8 : 0.06);

    const W = 1024;
    const H = 192;
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, W, H);

    const drawCh = (x0: number, title: string, vSet: number, iLim: number, vAct: number, iAct: number, mode: string) => {
      const live = p.outputEnabled && mode !== 'OFF';
      const vStr = (live ? vAct : vSet).toFixed(2).padStart(5, ' ');
      const iStr = (live ? iAct : iLim).toFixed(2).padStart(4, ' ');
      ctx.fillStyle = '#0d1118';
      drawRoundRect(ctx, x0, 12, 484, 168, 8);
      ctx.fill();
      ctx.strokeStyle = mode === 'SHORT' ? (blink ? '#ef4444' : '#7f1d1d') : '#334155';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 20px "Segoe UI", sans-serif';
      ctx.fillText(title, x0 + 16, 38);

      const pillBg =
        mode === 'SHORT'
          ? blink
            ? '#dc2626'
            : '#7f1d1d'
          : mode === 'CC'
            ? '#b45309'
            : live
              ? '#15803d'
              : '#1e293b';
      ctx.fillStyle = pillBg;
      drawRoundRect(ctx, x0 + 360, 18, 110, 28, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(mode === 'SHORT' ? 'SHORT!' : mode === 'CC' ? 'CC LIM' : live ? 'CV ON' : 'OUT OFF', x0 + 415, 38);
      ctx.textAlign = 'left';

      drawSevenSegString(ctx, iStr, x0 + 18, 66, 36, 74, 10, 7.5, mode === 'SHORT' ? '#ff2a3c' : '#ff4545', '#251014');
      ctx.fillStyle = '#f87171';
      ctx.font = 'bold 26px Consolas, monospace';
      ctx.fillText('A', x0 + 196, 138);

      drawSevenSegString(ctx, vStr, x0 + 236, 66, 36, 74, 10, 7.5, live ? '#22f078' : '#2ea860', '#0c2416');
      ctx.fillStyle = '#4ade80';
      ctx.fillText('V', x0 + 448, 138);
    };

    drawCh(18, 'CH1', p.ch1V, p.ch1ILim, p.ch1ActualV, p.ch1ActualA, p.ch1Mode);
    drawCh(522, 'CH2', p.ch2V, 1.0, p.ch2ActualV, p.ch2ActualA, p.ch2Mode);
    this.psuTex.needsUpdate = true;
  }

  private renderTutorialAcScreen(): void {
    if (!this.acCanvas || !this.acTex) return;
    const ctx = this.acCanvas.getContext('2d');
    if (!ctx) return;

    const a = this.liveDemoPreset.ac ?? {
      power: true,
      outputEnabled: true,
      vrms: 12.0,
      freqHz: 50,
      waveform: 'sine' as const,
      actualVrms: 12.0,
      actualIrms: 0.12,
      ocpShort: false,
    };

    const mPow = this.instLedMats.LED_Power;
    if (mPow) {
      mPow.emissive.setHex(0x22c55e);
      mPow.emissiveIntensity = a.power ? 1.5 : 0.05;
    }
    const mOcp = this.instLedMats.LED_OCP;
    if (mOcp) {
      mOcp.emissive.setHex(0xef4444);
      mOcp.emissiveIntensity = a.ocpShort ? 2.2 : 0.05;
    }

    const W = 800;
    const H = 576;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#101827';
    ctx.fillRect(0, 0, W, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px "Segoe UI", sans-serif';
    ctx.fillText('APS-500X', 22, 42);

    ctx.fillStyle = a.ocpShort ? '#dc2626' : a.outputEnabled ? '#15803d' : '#334155';
    drawRoundRect(ctx, W - 210, 14, 186, 36, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(a.ocpShort ? 'OCP TRIP!' : a.outputEnabled ? 'OUTPUT ON' : 'STANDBY', W - 117, 39);
    ctx.textAlign = 'left';

    // Numeric Vrms / Vpp / Freq cards
    const vpk = a.vrms * Math.SQRT2;
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 58px Consolas, monospace';
    ctx.fillText(`${a.vrms.toFixed(1)} Vrms`, 28, 148);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillText(`Vpp = ${(vpk * 2).toFixed(1)} V  •  I = ${a.actualIrms.toFixed(2)} A`, 28, 192);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 46px Consolas, monospace';
    ctx.fillText(`${a.freqHz} Hz`, 28, 266);
    ctx.fillStyle = '#c084fc';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.fillText(a.waveform.toUpperCase(), 340, 264);

    // Live animated dual-trace V/I plot
    const gx = 24;
    const gy = 314;
    const gw = W - 48;
    const gh = 236;
    ctx.fillStyle = '#04070c';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);

    const midY = gy + gh * 0.5;
    const phase = a.outputEnabled ? this.animClock * 2.2 : 0;
    const drawAcTrace = (ampPx: number, color: string, phOff: number) => {
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const u = i / 180;
        const th = u * Math.PI * 4 + phase + phOff;
        let val = Math.sin(th);
        if (a.waveform === 'square') val = Math.sin(th) >= 0 ? 1 : -1;
        else if (a.waveform === 'triangle') val = (2 / Math.PI) * Math.asin(Math.sin(th));
        const x = gx + u * gw;
        const y = midY - val * ampPx;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    };
    drawAcTrace(a.outputEnabled ? 84 : 18, '#facc15', 0);
    if (a.outputEnabled) drawAcTrace(42, '#22d3ee', 0.25);

    this.acTex.needsUpdate = true;
  }

  private renderTutorialDmmScreen(): void {
    if (!this.dmmCanvas || !this.dmmTex) return;
    const ctx = this.dmmCanvas.getContext('2d');
    if (!ctx) return;

    const d = this.liveDemoPreset.dmm ?? {
      power: true,
      mode: 'DCV' as const,
      hold: false,
      backlight: false,
      liveFormatted: '5.00 V',
      overload: false,
      continuityBeep: false,
    };

    const W = 640;
    const H = 360;
    const lit = Boolean(d.backlight);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (lit) {
      grad.addColorStop(0, '#4be2f8');
      grad.addColorStop(1, '#1cb8d4');
    } else {
      grad.addColorStop(0, '#9fae97');
      grad.addColorStop(1, '#879680');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(15, 23, 20, 0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const ink = lit ? '#051d26' : '#121a14';
    const ghost = lit ? 'rgba(5, 29, 38, 0.14)' : 'rgba(18, 26, 20, 0.12)';

    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillStyle = d.mode === 'DCV' ? ink : ghost;
    ctx.fillText('DC V', 28, 46);
    ctx.fillStyle = d.mode === 'ACV' ? ink : ghost;
    ctx.fillText('AC V', 132, 46);
    ctx.fillStyle = d.mode === 'OHM' ? ink : ghost;
    ctx.fillText('OHM', 240, 46);
    ctx.fillStyle = d.mode === 'CONT' ? ink : ghost;
    ctx.fillText('CONT', 330, 46);
    ctx.fillStyle = d.hold ? ink : ghost;
    ctx.fillText('HOLD', 530, 46);

    const parts = d.liveFormatted.trim().split(/\s+/);
    const numPart = d.overload ? '0L' : (parts[0] ?? '0.00');
    const unitPart = d.overload ? '' : (parts[1] ?? '');

    drawSevenSegString(ctx, numPart.slice(0, 6), 34, 92, 68, 146, 16, 13, ink, ghost);
    ctx.fillStyle = ink;
    ctx.font = 'bold 48px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(unitPart, W - 26, 234);
    ctx.textAlign = 'left';

    for (let i = 0; i < 40; i++) {
      const tx = 28 + i * 14.5;
      const th = i % 5 === 0 ? 28 : 18;
      ctx.fillStyle = i < (d.overload ? 0 : 20) ? ink : ghost;
      ctx.fillRect(tx, 296 + (28 - th), 9, th);
    }

    this.dmmTex.needsUpdate = true;
  }

  private handleInstrumentInteractiveAction(controlId: string, dir: number): void {
    if (!this.activeInstId) return;

    if (this.activeInstId === 'rigol' && this.liveDemoPreset.rigol) {
      const r = this.liveDemoPreset.rigol;
      if (controlId === 'Btn_Power') r.power = !r.power;
      else if (controlId === 'Btn_RunStop') r.running = !r.running;
      else if (controlId === 'Btn_Measure') r.showMeasure = !r.showMeasure;
      else if (controlId === 'Btn_Cursor') r.showCursor = !r.showCursor;
      else if (controlId === 'Btn_Auto') {
        r.vScale = 1.0;
        r.timeScaleUs = 250;
        r.offsetDivs = 0;
      } else if (controlId === 'Knob_Vertical_Scale') {
        const idx = RIGOL_V_STEPS.findIndex((v) => v >= r.vScale);
        const next = THREE.MathUtils.clamp((idx < 0 ? 3 : idx) - dir, 0, RIGOL_V_STEPS.length - 1);
        r.vScale = RIGOL_V_STEPS[next];
      } else if (controlId === 'Knob_Horizontal_Scale') {
        const idx = RIGOL_T_STEPS.findIndex((t) => t >= r.timeScaleUs);
        const next = THREE.MathUtils.clamp((idx < 0 ? 3 : idx) - dir, 0, RIGOL_T_STEPS.length - 1);
        r.timeScaleUs = RIGOL_T_STEPS[next];
      } else if (controlId === 'Knob_Vertical_Position') {
        r.offsetDivs = THREE.MathUtils.clamp(r.offsetDivs + dir * 0.25, -3, 3);
      } else if (controlId === 'Knob_Trigger_Level') {
        r.trigLevel = THREE.MathUtils.clamp(r.trigLevel + dir * 0.25, -3, 3);
      }
      this.audio?.playDetentTick();
      this.renderTutorialRigolScreen();
      this.requestRender();
    } else if (this.activeInstId === 'psu' && this.liveDemoPreset.psu) {
      const p = this.liveDemoPreset.psu;
      if (controlId === 'Btn_Output1') {
        p.outputEnabled = !p.outputEnabled;
        p.ch1Mode = p.outputEnabled ? (p.shortActive ? 'SHORT' : 'CV') : 'OFF';
      } else if (controlId === 'Knob_CH1_Voltage') {
        p.ch1V = THREE.MathUtils.clamp(Number((p.ch1V + dir * 1.0).toFixed(1)), 0, 30);
        if (p.outputEnabled && !p.shortActive) p.ch1ActualV = p.ch1V;
      } else if (controlId === 'Knob_CH1_Voltage_Fine') {
        p.ch1V = THREE.MathUtils.clamp(Number((p.ch1V + dir * 0.1).toFixed(1)), 0, 30);
        if (p.outputEnabled && !p.shortActive) p.ch1ActualV = p.ch1V;
      } else if (controlId === 'Knob_CH1_Current') {
        p.ch1ILim = THREE.MathUtils.clamp(Number((p.ch1ILim + dir * 0.05).toFixed(2)), 0.01, 5.0);
      }
      this.audio?.playDetentTick();
      this.renderTutorialPsuScreen();
      this.requestRender();
    } else if (this.activeInstId === 'ac-source' && this.liveDemoPreset.ac) {
      const a = this.liveDemoPreset.ac;
      if (controlId === 'Btn_AC_Output') a.outputEnabled = !a.outputEnabled;
      else if (controlId === 'Btn_Wave_Sine') a.waveform = 'sine';
      else if (controlId === 'Btn_Wave_Square') a.waveform = 'square';
      else if (controlId === 'Btn_Wave_Triangle') a.waveform = 'triangle';
      else if (controlId === 'Btn_Range_Down') {
        a.freqHz = THREE.MathUtils.clamp(a.freqHz / 10, 10, 10_000_000);
      } else if (controlId === 'Btn_Range_Up') {
        a.freqHz = THREE.MathUtils.clamp(a.freqHz * 10, 10, 10_000_000);
      } else if (controlId === 'Knob_AC_Freq') {
        const exp = Math.floor(Math.log10(Math.max(10, a.freqHz)));
        const step = Math.pow(10, Math.max(0, exp - 1));
        a.freqHz = THREE.MathUtils.clamp(a.freqHz + (dir || 1) * step, 10, 10_000_000);
      } else if (controlId === 'Knob_AC_Vrms') {
        a.vrms = THREE.MathUtils.clamp(Number((a.vrms + (dir || 1) * 1.0).toFixed(1)), 0.1, 300);
        a.actualVrms = a.outputEnabled ? a.vrms : 0;
      } else if (controlId === 'Btn_Wave') {
        const i = AC_WAVE_ORDER.indexOf(a.waveform);
        a.waveform = AC_WAVE_ORDER[(i + 1) % AC_WAVE_ORDER.length];
      }
      this.audio?.playDetentTick();
      this.renderTutorialAcScreen();
      this.requestRender();
    } else if (this.activeInstId === 'multimeter' && this.liveDemoPreset.dmm) {
      const d = this.liveDemoPreset.dmm;
      if (controlId === 'Dial_Selector') {
        const i = DMM_MODE_ORDER.indexOf(d.mode);
        d.mode = DMM_MODE_ORDER[(i + (dir >= 0 ? 1 : DMM_MODE_ORDER.length - 1)) % DMM_MODE_ORDER.length];
        d.liveFormatted =
          d.mode === 'DCV' ? '5.00 V' : d.mode === 'ACV' ? '12.0 V' : d.mode === 'OHM' ? '1.00 kΩ' : '0.4 Ω';
      } else if (controlId === 'Btn_HoldSel') {
        d.hold = !d.hold;
      } else if (controlId === 'Btn_Backlight') {
        d.backlight = !d.backlight;
      }
      this.audio?.playDetentTick();
      this.renderTutorialDmmScreen();
      this.requestRender();
    }
  }

  // ==================== STORE SYNC ====================

  private syncModeFromStore(state: StudioStoreState, forceCamera = false): void {
    const tab: LearningTab = state.learningTab;
    const compId = state.activeLessonComponentId;

    if (tab === 'components' && compId === null) {
      // Mode 1A: Multi-Component 3D Exhibition Showcase Gallery
      this.ensureGalleryBuilt();
      this.galleryRoot.visible = true;
      this.heroRoot.visible = false;
      this.instrumentRoot.visible = false;
      if (this.activeHeroId !== null) this.clearHeroComponent();
      if (this.activeInstId !== null) this.clearInstrumentStage();
      if (forceCamera) {
        this.startCameraAnim(this.galleryCamPos, this.galleryCamTarget, 0.55);
      }
      this.lastGalleryHoverSig = '';
      this.lastGalleryEmitSig = '';
      this.invalidateShadows();
      return;
    }

    if (tab === 'components' && compId !== null) {
      // Mode 1B: Hero 3D Component X-Ray Cutaway & Live Physics Stage (+ Step 3 Mini-Breadboard Demo)
      this.galleryRoot.visible = false;
      this.heroRoot.visible = true;
      this.instrumentRoot.visible = false;
      this.hoveredGalleryId = null;
      this.callbacks.onHoverGalleryLesson?.(null);
      this.callbacks.onGalleryLabels?.([]);
      this.lastGalleryHoverSig = 'null';
      this.lastGalleryEmitSig = '';
      if (this.activeInstId !== null) this.clearInstrumentStage();

      const lesson = getComponentLesson(compId);
      const desiredCid = state.activeSubModelCatalogId ?? lesson?.catalogId ?? null;
      if (lesson && (this.activeHeroId !== compId || this.activeHeroCatalogId !== desiredCid)) {
        const wasSameLesson = this.activeHeroId === compId;
        void this.loadHeroComponent(lesson, state.activeSubModelCatalogId);
        if (!wasSameLesson) {
          this.startCameraAnim(HERO_CAM_POS, HERO_CAM_TARGET, 0.55);
        } else if (this.lessonStepMode === 'board-demo') {
          this.setLessonStepMode('board-demo');
        }
      } else if (forceCamera) {
        const camPos = this.lessonStepMode === 'board-demo' ? MINI_BOARD_CAM_POS : HERO_CAM_POS;
        const camTgt = this.lessonStepMode === 'board-demo' ? MINI_BOARD_CAM_TARGET : HERO_CAM_TARGET;
        this.startCameraAnim(camPos, camTgt, 0.55);
      }
      if (this.heroAnatomy || this.heroGeneric) {
        const cutVal = this.lessonStepMode === 'module-tour' ? 0 : state.learningCutaway;
        this.heroAnatomy?.setCutaway(cutVal);
        this.heroGeneric?.setCutaway(cutVal);
        if (state.learningPhysics) {
          const sanitized = { ...state.learningPhysics, flowSpeed: 0 };
          this.heroAnatomy?.applyPhysics(sanitized, state.learningControls);
          this.heroGeneric?.applyPhysics(sanitized, state.learningControls);
        }
      }
      this.heroCalloutsGroup.visible =
        this.lessonStepMode === 'anatomy' && state.learningShowCallouts;
      this.requestRender();
      return;
    }

    // Mode 2: Interactive 4-Instrument Tutorial Stage
    this.galleryRoot.visible = false;
    this.heroRoot.visible = false;
    this.instrumentRoot.visible = true;
    this.hoveredGalleryId = null;
    this.callbacks.onHoverGalleryLesson?.(null);
    this.callbacks.onGalleryLabels?.([]);
    this.callbacks.onCalloutScreenPositions?.([]);
    this.lastGalleryHoverSig = 'null';
    this.lastGalleryEmitSig = '';
    this.lastCalloutEmitSig = '';
    if (this.activeHeroId !== null) this.clearHeroComponent();

    const tutorial = getInstrumentTutorial(state.activeInstrumentTutorialId);
    if (!tutorial) return;

    if (this.activeInstId !== tutorial.id) {
      void this.loadInstrumentTutorialModel(tutorial, state.activeInstrumentStepIdx);
    } else if (this.activeInstStepIdx !== state.activeInstrumentStepIdx || forceCamera) {
      this.applyInstrumentTutorialStep(tutorial, state.activeInstrumentStepIdx);
    }
  }

  private handleStoreChange(state: StudioStoreState): void {
    const prev = this.prevState;
    this.prevState = state;
    if (!prev) return;

    if (state.theme !== prev.theme) {
      this.applyTheme(state.theme);
    }

    if (
      state.learningTab !== prev.learningTab ||
      state.learningTrackTab !== prev.learningTrackTab ||
      state.activeLessonComponentId !== prev.activeLessonComponentId ||
      state.activeSubModelCatalogId !== prev.activeSubModelCatalogId ||
      state.activeInstrumentTutorialId !== prev.activeInstrumentTutorialId ||
      state.activeInstrumentStepIdx !== prev.activeInstrumentStepIdx
    ) {
      this.syncModeFromStore(state, state.activeSubModelCatalogId === prev.activeSubModelCatalogId);
      return;
    }

    if (state.learningBoardXray !== prev.learningBoardXray && this.boardDemoRig) {
      this.boardDemoRig.setBoardXray(state.learningBoardXray);
      this.requestRender();
    }

    if (state.learningCutaway !== prev.learningCutaway && (this.heroAnatomy || this.heroGeneric)) {
      if (this.lessonStepMode === 'anatomy') {
        this.heroAnatomy?.setCutaway(state.learningCutaway);
        this.heroGeneric?.setCutaway(state.learningCutaway);
        this.requestRender();
      }
    }

    if (state.learningShowCallouts !== prev.learningShowCallouts) {
      this.heroCalloutsGroup.visible =
        this.lessonStepMode === 'anatomy' && state.learningShowCallouts;
      this.lastCalloutEmitSig = '';
      this.emitHeroCalloutsIfChanged();
      this.requestRender();
    }

    if (
      (state.learningPhysics !== prev.learningPhysics || state.learningControls !== prev.learningControls) &&
      state.learningPhysics
    ) {
      const p = state.learningPhysics;
      const sanitized = { ...p, flowSpeed: 0 };
      this.heroAnatomy?.applyPhysics(sanitized, state.learningControls);
      this.heroGeneric?.applyPhysics(sanitized, state.learningControls);
      if (this.boardDemoRig && this.lessonStepMode === 'board-demo') {
        this.boardDemoRig.applyLivePhysics(p, state.learningControls);
      }

      // Fire sparks + rising smoke plume + pop/sizzle on burnout edge (false -> true)!
      if (p.burnedOut && !this.prevHeroBurnedOut) {
        const fxPos =
          this.lessonStepMode === 'board-demo'
            ? new THREE.Vector3(0, 0.022, 0)
            : new THREE.Vector3(0, HERO_CENTER_Y, 0);
        this.burnoutFx?.triggerBurnoutBurst(p.lessonId, fxPos);
        this.audio?.playBurnoutPopSizzle();
      } else if (!p.burnedOut && this.prevHeroBurnedOut) {
        // User clicked Reset Burnout -> clear all smoke & sparks immediately!
        this.burnoutFx?.clearAllEffects();
        this.audio?.playDetentTick();
      }
      this.prevHeroBurnedOut = p.burnedOut;
      this.requestRender();
    }
  }

  // ==================== POINTER & INTERACTION ====================

  private updateRaycaster(clientX: number, clientY: number): boolean {
    if (!this.renderer || !this.camera) return false;
    const rect = this.canvasRect ?? this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private setCursor(cursor: string): void {
    if (this.renderer && this.renderer.domElement.style.cursor !== cursor) {
      this.renderer.domElement.style.cursor = cursor;
    }
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.isOrbitDragging || e.buttons !== 0) return;
    this.pendingHoverClient = { x: e.clientX, y: e.clientY };
  };

  private processHover(clientX: number, clientY: number): void {
    if (!this.updateRaycaster(clientX, clientY)) return;

    if (this.galleryRoot.visible) {
      const hits = this.raycaster.intersectObjects(this.galleryHitTargets, false);
      const nextId =
        hits.length > 0
          ? ((hits[0].object.userData.galleryLessonId as LearningComponentId | undefined) ?? null)
          : null;
      if (nextId !== this.hoveredGalleryId) {
        this.hoveredGalleryId = nextId;
        this.setCursor(nextId ? 'pointer' : 'grab');
        this.lastGalleryHoverSig = '';
        this.lastGalleryEmitSig = '';
        this.emitGalleryHoverIfChanged();
        this.requestRender();
      }
      return;
    }

    if (this.instrumentRoot.visible && this.instInteractiveMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(this.instInteractiveMeshes, false);
      if (hits.length > 0) {
        const kind = hits[0].object.userData.tutorialControlKind;
        this.setCursor(kind === 'knob' ? 'ns-resize' : 'pointer');
        return;
      }
    }

    this.setCursor('grab');
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const down = this.pointerDownPos;
    this.pointerDownPos = null;
    if (!down || e.button !== 0) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    if (!this.updateRaycaster(e.clientX, e.clientY)) return;

    if (this.galleryRoot.visible) {
      const hits = this.raycaster.intersectObjects(this.galleryHitTargets, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.galleryLessonId as LearningComponentId | undefined;
        if (id) {
          this.audio?.playButtonClick('button');
          useStudioStore.getState().selectLearningComponent(id);
        }
      }
      return;
    }

    if (this.instrumentRoot.visible && this.instInteractiveMeshes.length > 0) {
      const hits = this.raycaster.intersectObjects(this.instInteractiveMeshes, false);
      if (hits.length > 0) {
        const cid = hits[0].object.userData.tutorialControlId as string | undefined;
        if (cid) this.handleInstrumentInteractiveAction(cid, 1);
      }
    }
  };

  private readonly onPointerLeave = (): void => {
    this.pendingHoverClient = null;
    if (this.hoveredGalleryId !== null) {
      this.hoveredGalleryId = null;
      this.lastGalleryHoverSig = '';
      this.lastGalleryEmitSig = '';
      this.emitGalleryHoverIfChanged();
      this.requestRender();
    }
  };

  /** Smoothly dolly Learning Studio camera for laptop pinch-zoom / Ctrl+Wheel without zooming browser page */
  private applyPinchZoomDelta(deltaY: number): void {
    if (!this.camera || !this.controls || !this.controls.enabled) return;
    if (!Number.isFinite(deltaY) || deltaY === 0) return;

    this.cameraAnim = null;
    const offset = this.pinchScratch.copy(this.camera.position).sub(this.controls.target);
    const curDist = offset.length();
    if (curDist < 1e-6) return;

    const norm =
      Math.abs(deltaY) < 35
        ? deltaY * 0.0072
        : Math.sign(deltaY) * Math.min(0.24, Math.abs(deltaY) * 0.0018);
    const nextDist = THREE.MathUtils.clamp(
      curDist * Math.exp(norm),
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.multiplyScalar(nextDist / curDist);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);

    this.enterDrsMode();
    this.scheduleDrsRestore(140);
    this.requestRender();
  }

  private readonly onPinchZoomEvent = (e: Event): void => {
    const detail = (e as CustomEvent<{ deltaY?: number; clientX?: number; clientY?: number }>).detail;
    if (detail && typeof detail.deltaY === 'number') {
      this.lastExternalPinchMs = performance.now();
      this.applyPinchZoomDelta(detail.deltaY);
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      if (performance.now() - this.lastExternalPinchMs > 4) {
        this.applyPinchZoomDelta(e.deltaY);
      }
      return;
    }

    if (this.instrumentRoot.visible && this.instInteractiveMeshes.length > 0 && this.updateRaycaster(e.clientX, e.clientY)) {
      const hits = this.raycaster.intersectObjects(this.instInteractiveMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.tutorialControlKind === 'knob') {
        e.preventDefault();
        e.stopPropagation();
        const cid = hits[0].object.userData.tutorialControlId as string | undefined;
        if (cid) this.handleInstrumentInteractiveAction(cid, e.deltaY < 0 ? 1 : -1);
        return;
      }
    }
    this.enterDrsMode();
    this.scheduleDrsRestore(140);
    this.requestRender();
  };

  private handleResize(): void {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.canvasRect = this.renderer.domElement.getBoundingClientRect();
    this.lastGalleryHoverSig = '';
    this.lastGalleryEmitSig = '';
    this.lastCalloutEmitSig = '';
    this.requestRender();
  }

  // ==================== PROJECTED 2D OVERLAY COORDINATES ====================

  private projectToScreen(worldPt: THREE.Vector3): { x: number; y: number; visible: boolean } {
    if (!this.camera || !this.container) return { x: 0, y: 0, visible: false };
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.projScratch.copy(worldPt).project(this.camera);
    const visible = this.projScratch.z >= -1 && this.projScratch.z <= 1;
    return {
      x: Math.round((this.projScratch.x * 0.5 + 0.5) * w),
      y: Math.round((-this.projScratch.y * 0.5 + 0.5) * h),
      visible,
    };
  }

  private emitGalleryHoverIfChanged(): void {
    if (!this.callbacks.onHoverGalleryLesson || !this.galleryRoot.visible) return;
    if (this.hoveredGalleryId === null || this.isOrbitDragging) {
      if (this.lastGalleryHoverSig !== 'null') {
        this.lastGalleryHoverSig = 'null';
        this.callbacks.onHoverGalleryLesson(null);
      }
      return;
    }
    const item = this.galleryItems.find((g) => g.lesson.id === this.hoveredGalleryId);
    if (!item) {
      if (this.lastGalleryHoverSig !== 'null') {
        this.lastGalleryHoverSig = 'null';
        this.callbacks.onHoverGalleryLesson(null);
      }
      return;
    }
    this.hoverAnchorScratch.set(
      item.root.position.x,
      item.baseY + 0.004,
      item.root.position.z + 0.044
    );
    const p = this.projectToScreen(this.hoverAnchorScratch);
    if (!p.visible) {
      if (this.lastGalleryHoverSig !== 'null') {
        this.lastGalleryHoverSig = 'null';
        this.callbacks.onHoverGalleryLesson(null);
      }
      return;
    }
    const sig = `${item.lesson.id}:${p.x},${p.y}`;
    if (sig !== this.lastGalleryHoverSig) {
      this.lastGalleryHoverSig = sig;
      this.callbacks.onHoverGalleryLesson({ id: item.lesson.id, x: p.x, y: p.y });
    }
  }

  private emitGalleryLabelsIfChanged(): void {
    if (!this.callbacks.onGalleryLabels || !this.galleryRoot.visible) return;
    const out: GalleryLabelScreenPos[] = [];
    const sigParts: string[] = [];
    for (const item of this.galleryItems) {
      this.hoverAnchorScratch.set(
        item.root.position.x,
        item.baseY + 0.004,
        item.root.position.z + 0.044
      );
      const p = this.projectToScreen(this.hoverAnchorScratch);
      const hov = item.lesson.id === this.hoveredGalleryId;
      out.push({ id: item.lesson.id, x: p.x, y: p.y, visible: p.visible, hovered: hov });
      sigParts.push(`${p.x},${p.y},${hov ? 1 : 0}`);
    }
    const sig = sigParts.join('|');
    if (sig !== this.lastGalleryEmitSig) {
      this.lastGalleryEmitSig = sig;
      this.callbacks.onGalleryLabels(out);
    }
  }

  private emitHeroCalloutsIfChanged(): void {
    if (!this.callbacks.onCalloutScreenPositions || !this.heroRoot.visible) return;
    if (
      this.lessonStepMode !== 'anatomy' ||
      !this.heroCalloutsGroup.visible ||
      this.heroCallouts.length === 0
    ) {
      if (this.lastCalloutEmitSig !== 'empty') {
        this.lastCalloutEmitSig = 'empty';
        this.callbacks.onCalloutScreenPositions([]);
      }
      return;
    }
    const out: CalloutScreenPos[] = [];
    const sigParts: string[] = [];
    for (const c of this.heroCallouts) {
      const lp = this.projectToScreen(c.labelWorld);
      const ap = this.projectToScreen(c.anchorWorld);
      out.push({
        id: c.id,
        x: lp.x,
        y: lp.y,
        anchorX: ap.x,
        anchorY: ap.y,
        visible: lp.visible && ap.visible,
      });
      sigParts.push(`${lp.x},${lp.y}`);
    }
    const sig = sigParts.join('|');
    if (sig !== this.lastCalloutEmitSig) {
      this.lastCalloutEmitSig = sig;
      this.callbacks.onCalloutScreenPositions(out);
    }
  }

  // ==================== SMART CAD RENDER-ON-DEMAND LOOP ====================

  private readonly renderLoop = (): void => {
    if (!this.mounted || this.renderPaused) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.renderLoop);

    const nowMs = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());
    this.animClock += dt;
    this.perfRafCount++;

    if (this.pendingHoverClient && !this.isOrbitDragging) {
      const pt = this.pendingHoverClient;
      this.pendingHoverClient = null;
      this.processHover(pt.x, pt.y);
    }

    // 1. Camera fly-to interpolation
    if (this.cameraAnim && this.camera && this.controls) {
      this.cameraAnim.elapsed += dt;
      const t = Math.min(1, this.cameraAnim.elapsed / this.cameraAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
      this.controls.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, ease);
      if (t >= 1) this.cameraAnim = null;
      this.needsRender = true;
    }

    // 2. Mode 1A Gallery animations (smooth hover lift + pedestal glow + gentle showcase spin)
    if (this.galleryRoot.visible) {
      for (const item of this.galleryItems) {
        const isHov = item.lesson.id === this.hoveredGalleryId;
        const targetLift = isHov ? 0.0085 : 0;
        if (Math.abs(targetLift - item.curLift) > 0.0001) {
          item.curLift += (targetLift - item.curLift) * Math.min(1, dt * 14);
          item.modelHolder.position.y = 0.0082 + item.curLift;
          this.needsRender = true;
        }
        const targetOp = isHov ? 0.96 : 0.42;
        if (Math.abs(targetOp - item.ringMat.opacity) > 0.01) {
          item.ringMat.opacity += (targetOp - item.ringMat.opacity) * Math.min(1, dt * 14);
          item.ringMesh.scale.setScalar(isHov ? 1.07 : 1.0);
          this.needsRender = true;
        }
        if (isHov && item.modelHolder) {
          item.modelHolder.rotation.y += dt * 0.95;
          this.needsRender = true;
        }
      }
    }

    // 3. Mode 1B Hero X-Ray Cutaway / Page 2 Mini-Breadboard Live Physics / Cinematic Module Tour
    if (this.heroRoot.visible && this.activeHeroId !== null) {
      if (this.lessonStepMode === 'board-demo' && this.boardDemoRoot.visible) {
        this.physicsAccum += dt;
        if (this.physicsAccum >= 1 / 20) {
          const stepDt = Math.min(0.1, this.physicsAccum);
          this.physicsAccum = 0;
          useStudioStore.getState().stepLearningPhysics(stepDt);
        }
        if (this.boardDemoRig?.update(dt)) {
          this.needsRender = true;
        }
        this.burnoutFx?.update(dt);
        if (this.burnoutFx?.hasActiveEffects()) {
          this.needsRender = true;
        }
      } else if (this.lessonStepMode === 'module-tour') {
        if (this.moduleTourRings.length > 0) {
          const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 4.5);
          for (let i = 0; i < this.moduleTourRings.length; i++) {
            const sr = this.moduleTourRings[i];
            sr.mesh.scale.setScalar(sr.baseScale * (1.0 + pulse * (i % 2 === 1 ? 0.16 : 0.05)));
            sr.mat.opacity = i % 2 === 1 ? 0.24 + pulse * 0.44 : 0.72 + pulse * 0.28;
          }
          this.needsRender = true;
        }
      } else {
        this.physicsAccum += dt;
        if (this.physicsAccum >= 1 / 20) {
          const stepDt = Math.min(0.1, this.physicsAccum);
          this.physicsAccum = 0;
          useStudioStore.getState().stepLearningPhysics(stepDt);
        }

        if (this.heroAnatomy?.update(dt) || this.heroGeneric?.update(dt)) {
          this.needsRender = true;
        }
        this.burnoutFx?.update(dt);
        if (this.burnoutFx?.hasActiveEffects()) {
          this.needsRender = true;
        }
      }
    }

    // 4. Mode 2 Instrument Tutorial animations (spotlight ring pulse, DMM dial smooth rot, live screens!)
    if (this.instrumentRoot.visible && this.activeInstId !== null) {
      if (this.spotlightRings.length > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 4.5);
        for (let i = 0; i < this.spotlightRings.length; i++) {
          const sr = this.spotlightRings[i];
          sr.mesh.scale.setScalar(sr.baseScale * (1.0 + pulse * (i % 2 === 1 ? 0.14 : 0.04)));
          sr.mat.opacity = i % 2 === 1 ? 0.25 + pulse * 0.45 : 0.72 + pulse * 0.28;
        }
        this.needsRender = true;
      }

      if (this.activeInstId === 'multimeter' && this.instDialPivot && this.liveDemoPreset.dmm) {
        const targetAng = DMM_DIAL_ANGLES[this.liveDemoPreset.dmm.mode] ?? -0.58;
        const diff = targetAng - this.instDialCurAngle;
        if (Math.abs(diff) > 0.002) {
          this.instDialCurAngle += diff * Math.min(1, dt * 14);
          this.instDialPivot.rotation.z = this.instDialCurAngle;
          this.needsRender = true;
        }
      }

      const animatedScreen =
        (this.activeInstId === 'rigol' && Boolean(this.liveDemoPreset.rigol?.power && this.liveDemoPreset.rigol?.running)) ||
        (this.activeInstId === 'ac-source' && Boolean(this.liveDemoPreset.ac?.power && this.liveDemoPreset.ac?.outputEnabled)) ||
        (this.activeInstId === 'psu' && Boolean(this.liveDemoPreset.psu?.shortActive));
      if (animatedScreen) {
        this.instScreenAccum += dt;
        if (this.instScreenAccum >= 1 / 12) {
          this.instScreenAccum = 0;
          this.renderActiveInstrumentScreen();
          this.needsRender = true;
        }
      }
    }

    // 5. Update OrbitControls damping
    this.controls?.update();

    // 6. Smart CAD Render-On-Demand
    if (this.needsRender && this.renderer && this.scene && this.camera) {
      if (this.shadowsActive && this.shadowDirty) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
      }

      const tStart = performance.now();
      this.renderer.render(this.scene, this.camera);
      const workMs = performance.now() - tStart;

      this.needsRender = false;
      this.perfRenderCount++;
      this.perfRenderCpuSumMs += workMs;

      if (this.galleryRoot.visible) {
        this.emitGalleryHoverIfChanged();
        this.emitGalleryLabelsIfChanged();
      } else if (this.heroRoot.visible) {
        this.emitHeroCalloutsIfChanged();
      }
    }

    // 7. Honest ~2 Hz RAF FPS telemetry
    const elapsed = nowMs - this.perfWindowStart;
    if (elapsed >= 500 && this.renderer) {
      const rendersPerSec = Math.round((this.perfRenderCount * 1000) / elapsed);
      const rafFps = Math.min(240, Math.max(1, Math.round((this.perfRafCount * 1000) / elapsed)));
      const isIdle = this.perfRenderCount === 0;
      if (!isIdle) {
        const avgMs = this.perfRenderCpuSumMs / this.perfRenderCount;
        this.perfSmoothedRenderMs = this.perfSmoothedRenderMs * 0.35 + avgMs * 0.65;
      }
      this.lastPerfStats = {
        fps: rafFps,
        frameTimeMs: Number(Math.max(0.1, this.perfSmoothedRenderMs).toFixed(1)),
        drawCalls: isIdle ? this.lastPerfStats.drawCalls : this.renderer.info.render.calls,
        triangles: isIdle ? this.lastPerfStats.triangles : this.renderer.info.render.triangles,
        gpuRenderer: this.gpuRenderer,
        pixelRatio: this.activePixelRatio,
        qualityMode: this.qualityMode,
        effectiveTier: this.effectiveTier,
        rendersPerSec,
        isIdle,
      };
      this.perfRafCount = 0;
      this.perfRenderCount = 0;
      this.perfRenderCpuSumMs = 0;
      this.perfWindowStart = nowMs;
      this.callbacks.onPerfStats?.(this.getPerfStats());
    }
  };

  /** Cleanly stop RAF, remove listeners & free 100% of GPU resources (zero context leaks!) */
  dispose(): void {
    this.mounted = false;
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointermove', this.onPointerMove);
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('pointerup', this.onPointerUp);
      dom.removeEventListener('pointerleave', this.onPointerLeave);
      dom.removeEventListener('wheel', this.onWheel, { capture: true });
      dom.parentElement?.removeChild(dom);
    }
    window.removeEventListener('vc-canvas-pinch-zoom', this.onPinchZoomEvent as EventListener);

    this.clearHeroComponent();
    this.clearInstrumentStage();
    this.burnoutFx?.dispose();
    this.audio?.dispose();

    // Dispose gallery items
    for (const item of this.galleryItems) {
      if (item.previewTex) {
        item.previewTex.dispose();
        item.previewTex = null;
      }
      if (item.model) disposeObjectSubtree(item.model);
      item.ringMat.dispose();
    }
    this.galleryItems.length = 0;
    this.galleryHitTargets.length = 0;
    this.galleryBuilt = false;

    // Dispose stage static geometry & materials
    const disposeGroup = (g: THREE.Group) => {
      g.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.LineSegments) {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m && !m.userData?.sharedMaterial) m.dispose();
          }
        }
      });
      g.clear();
    };
    disposeGroup(this.galleryRoot);
    disposeGroup(this.heroRoot);
    disposeGroup(this.instrumentRoot);

    this.floorMesh?.geometry.dispose();
    this.floorMat?.dispose();

    this.rigolTex?.dispose();
    this.rigolScreenMat?.dispose();
    this.psuTex?.dispose();
    this.psuScreenMat?.dispose();
    this.acTex?.dispose();
    this.acScreenMat?.dispose();
    this.dmmTex?.dispose();
    this.dmmScreenMat?.dispose();

    for (const tex of Object.values(this.envMaps)) tex?.dispose();
    this.envMaps = {};
    this.pmrem?.dispose();
    this.controls?.dispose();
    this.renderer?.dispose();

    this.burnoutFx = null;
    this.audio = null;
    this.pmrem = null;
    this.controls = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.container = null;
    this.canvasRect = null;
  }
}
