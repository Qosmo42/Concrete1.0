/**
 * CircuitLoft — Phase 34 Photorealistic 3D PCB & Bare-Board Guided Assembly Engine (PcbEngine3D)
 *
 * STRICTLY LAZY-ONLY: Do NOT export from `src/engine3d/index.ts` so Vite bundles this exclusively
 * inside the lazy `pcb-studio` chunk (`src/ui/PcbStudioView.tsx`).
 *
 * Visual & Engineering Craftsmanship (matching Phase 27 / 33 museum-grade WebGL2 PBR standards):
 * - Custom Pro Softbox + Negative-Fill HDRI lighting (`createStudioSoftboxEnv`) + dedicated underside
 *   inspection bounce light so bottom `B.Cu` traces & silver solder fillets gleam cleanly.
 * - Chamfered `1.6 mm` FR-4 fiberglass core slab (`#c7b07b`) with real drilled gold-ringed M3 corner
 *   mounting holes, brass barrels & subtle radial via stitching.
 * - Dynamic `2048px` Top (`F.Cu`) & Bottom (`B.Cu`) BaseColor CanvasTextures + `1024px` Sobel raised
 *   copper-trace NormalMaps + packed glTF ORM (`G = roughness`, `B = metalness`) maps giving real
 *   metallic ENIG gold pads right beside glossy clearcoated raised copper-under-soldermask traces!
 * - Real upgraded `/models/*.glb` components loaded via `AssetLoader` (`calibrateGlbMaterials`),
 *   exact pin-to-pad auto-alignment, auto-formed tinned-copper bent axial leads on `isTwoPinAxial`
 *   parts, live IEC 60062 resistor color bands, translucent 5mm LED optical acrylic, and laser-etched
 *   commercial IC markings.
 * - Bare-PCB Step 0 -> N guided assembly: damped vertical drop-in spring animation (`+28 mm -> 0`),
 *   animated cyan courtyard & pad highlight frame, and gleaming SAC305 concave conical silver solder
 *   fillets blooming smoothly on bottom `B.Cu` pads as each component lands!
 * - Unrestricted 360° spherical OrbitControls (`hero | top | bottom | side`), semi-transparent
 *   instanced Copper X-Ray layer inspection (`F.Cu` red + `B.Cu` blue + gold vias), and Smart CAD
 *   Render-On-Demand idle sleep with capped DPR <= 1.75 for locked 60 FPS on Intel UHD 620.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getCatalogDevice } from '../core/catalog';
import { parseResistanceInput } from '../core/colorCodes';
import type { AssetManifestEntry, LedColorId } from '../core/contracts';
import {
  getPcbCornerRadiusMm,
  getPcbFabSpec,
  PCB_FINISH_SPECS,
  PCB_MATERIAL_SPECS,
  PCB_SILKSCREEN_HEX,
} from '../core/pcb';
import type {
  PcbBoardDocument,
  PcbConnectorKind,
  PcbFootprint,
  PcbLayer,
  PcbPad,
  PcbSoldermaskColor,
  PcbSurfaceFinish,
  PcbTraceSegment,
} from '../core/pcb';
import {
  AssetLoader,
  disposeObjectSubtree,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import { applyPhase14PreviewDetailsToObject } from './componentRig/phase14Visuals';
import { applyResistorColorBandsToObject } from './componentRig/resistorColorTexture';
import { LED_COLOR_PALETTE } from './componentRig/types';
import { createStudioSoftboxEnv } from './WorkbenchEnvironment';

const MM = 0.001; // 1 mm = 0.001 m in CircuitLoft 3D world space

export type PcbTheme = 'dark' | 'light';
export type PcbCameraPreset = 'hero' | 'top' | 'bottom' | 'side';

/** Return true when a PCB pad is a surface-mount (SMD) pad with no through-hole drill */
export function isSmdPad(pad: PcbPad): boolean {
  return pad.drillMm <= 0.01;
}

/**
 * Compute authentic footprint-local `[widthMm, heightMm]` of an SMD ENIG landing pad.
 * For `ESP-WROOM-32` (`1.27 mm` castellated pitch), orients crisp `1.35 × 0.80 mm` / `0.80 × 1.35 mm`
 * pads perpendicular to each edge so adjacent pads maintain a clean `0.47 mm` soldermask dam!
 */
function getSmdPadLocalDimsMm(fp: PcbFootprint, pad: PcbPad): [number, number] {
  const isEsp32 =
    fp.glbPath.includes('pcb_esp32_wroom32') || /ESP-?WROOM-?32/i.test(fp.packageName);
  if (isEsp32) {
    if (Math.abs(pad.localXMm) > 7) {
      return [1.35, 0.8];
    }
    if (pad.localYMm > 10) {
      return [0.8, 1.35];
    }
  }
  const s = Math.max(0.55, pad.diameterMm);
  return [s, s];
}

/** Resolve the physical 3D PCB connector style for silkscreen keying notches & chamfers */
export function resolvePcbConnectorKind(fp: PcbFootprint): PcbConnectorKind | null {
  if (fp.pcbConnectorKind) return fp.pcbConnectorKind;
  if (
    /^TB-/i.test(fp.packageName) ||
    fp.glbPath.includes('pcb_kf301') ||
    fp.catalogId === 'pcb-header-pwr-2pin' ||
    fp.catalogId === 'pcb-header-ac-2pin'
  ) {
    return 'screw-tb';
  }
  const meta = `${fp.glbPath} ${fp.packageName} ${fp.partNumber} ${fp.value}`;
  if (/pcb_jst_xh|JST-?XH|B[34]B-XH/i.test(meta)) return 'jst-xh';
  if (/pcb_hdr_1x\d+m|SERVO|HDR-1x\d+M/i.test(meta)) return 'male-servo';
  if (/pcb_hdr_1x\d+f|FH-1x\d+|HDR-1x\d+F|FEMALE/i.test(meta)) return 'female-header';
  return null;
}

export interface SoldermaskPalette {
  maskBase: string;
  maskPour: string;
  maskTrace: string;
  silkscreen: string;
  clearcoat: number;
  clearcoatRoughness: number;
}

/** Authentic 6-color Flux/JLCPCB satin soldermask palettes with vivid raised-copper contrast */
export const PCB_SOLDERMASK_PALETTES: Record<PcbSoldermaskColor, SoldermaskPalette> = {
  green: {
    maskBase: '#0d3b1b',
    maskPour: '#1f6a33',
    maskTrace: '#4db853',
    silkscreen: '#f8fafc',
    clearcoat: 0.68,
    clearcoatRoughness: 0.14,
  },
  teal: {
    maskBase: '#084750',
    maskPour: '#127380',
    maskTrace: '#2dc1cf',
    silkscreen: '#f4fafb',
    clearcoat: 0.66,
    clearcoatRoughness: 0.14,
  },
  blue: {
    maskBase: '#0a275c',
    maskPour: '#154ba8',
    maskTrace: '#3b82f6',
    silkscreen: '#f5f8fd',
    clearcoat: 0.66,
    clearcoatRoughness: 0.14,
  },
  black: {
    maskBase: '#11151d',
    maskPour: '#1f2836',
    maskTrace: '#42536b',
    silkscreen: '#f8fafc',
    clearcoat: 0.44,
    clearcoatRoughness: 0.24,
  },
  red: {
    maskBase: '#6e0e16',
    maskPour: '#a51c27',
    maskTrace: '#ef4444',
    silkscreen: '#fdf4f4',
    clearcoat: 0.64,
    clearcoatRoughness: 0.15,
  },
  purple: {
    maskBase: '#36135e',
    maskPour: '#5b2496',
    maskTrace: '#9352dc',
    silkscreen: '#fef5d8',
    clearcoat: 0.66,
    clearcoatRoughness: 0.14,
  },
};

const PCB_THEME_STYLE: Record<
  PcbTheme,
  {
    bgHex: number;
    exposure: number;
    envIntensity: number;
    keyIntensity: number;
    fillIntensity: number;
    rimIntensity: number;
    underIntensity: number;
    hemiIntensity: number;
  }
> = {
  dark: {
    bgHex: 0x111419,
    exposure: 0.94,
    envIntensity: 0.78,
    keyIntensity: 1.92,
    fillIntensity: 0.42,
    rimIntensity: 1.05,
    underIntensity: 1.25,
    hemiIntensity: 0.28,
  },
  light: {
    bgHex: 0xd5deea,
    exposure: 0.92,
    envIntensity: 0.74,
    keyIntensity: 1.78,
    fillIntensity: 0.46,
    rimIntensity: 0.72,
    underIntensity: 1.15,
    hemiIntensity: 0.36,
  },
};

/** Map PCB 2D mm `(0..widthMm, 0..heightMm)` to centered Three.js world XZ meters */
export function pcbMmToWorldXZ(
  xMm: number,
  yMm: number,
  widthMm: number,
  heightMm: number
): [number, number] {
  return [(xMm - widthMm * 0.5) * MM, (yMm - heightMm * 0.5) * MM];
}

/** Clockwise 2D PCB pad rotation matching Three.js `rotation.y = -degToRad(rotationDeg)` */
export function rotateLocalPadMm(
  localXMm: number,
  localYMm: number,
  rotationDeg: 0 | 90 | 180 | 270
): [number, number] {
  switch (rotationDeg) {
    case 90:
      return [-localYMm, localXMm];
    case 180:
      return [-localXMm, -localYMm];
    case 270:
      return [localYMm, -localXMm];
    default:
      return [localXMm, localYMm];
  }
}

/** Resolve world 2D mm coordinates of a footprint pad */
export function getPadBoardMm(fp: PcbFootprint, pad: PcbPad): [number, number] {
  const [rx, ry] = rotateLocalPadMm(pad.localXMm, pad.localYMm, fp.rotationDeg);
  return [fp.xMm + rx, fp.yMm + ry];
}

function looksLikeCathodePad(pad: PcbPad): boolean {
  const id = pad.pinId.trim().toLowerCase();
  const name = pad.pinName.trim().toLowerCase();
  return (
    id === 'k' ||
    id === '-' ||
    id === 'neg' ||
    id === 'cathode' ||
    id === 'gnd' ||
    name === 'k' ||
    name === '-' ||
    name === 'gnd' ||
    name.includes('cathode')
  );
}

function looksLikeAnodePad(pad: PcbPad): boolean {
  const id = pad.pinId.trim().toLowerCase();
  const name = pad.pinName.trim().toLowerCase();
  return (
    id === 'a' ||
    id === '+' ||
    id === 'pos' ||
    id === 'anode' ||
    id === 'vcc' ||
    name === 'a' ||
    name === '+' ||
    name === 'vcc' ||
    name.includes('anode')
  );
}

function isGlbPinAnode(id: string): boolean {
  const low = id.trim().toLowerCase();
  return low === 'a' || low === '+' || low === 'pos' || low === 'anode' || low === 'vcc';
}

function isGlbPinCathode(id: string): boolean {
  const low = id.trim().toLowerCase();
  return low === 'k' || low === '-' || low === 'neg' || low === 'cathode' || low === 'gnd';
}

export interface GlbPinAlignmentResult {
  yawRad: number;
  offsetX: number;
  offsetZ: number;
  maxErrorM: number;
  pinAligned: boolean;
}

/**
 * Compute exact cardinal Y-axis yaw (`0 / ±90° / 180°`) and XZ centroid registration offset
 * aligning a GLB's manifest pins strictly onto `fp.pads`!
 *
 * Guarantees physical cathode bands, electrolytic negative stripes, LED flat rims, IC U-notches,
 * TO-92 flat faces, TO-220 heatsink tabs, and multi-pin module headers land dead-center inside
 * their drilled PCB pads at ALL FOUR rotations (`0° / 90° / 180° / 270°`).
 */
export function computeGlbPinAlignment(
  fp: PcbFootprint,
  manifestEntry: AssetManifestEntry | null
): GlbPinAlignmentResult {
  const gPins = manifestEntry?.pins;
  if (!gPins || gPins.length < 2 || fp.pads.length < 2) {
    // Polarity fallback when manifest hasn't loaded yet
    if (
      fp.pads.length === 2 &&
      (fp.glbPath.includes('led_5mm') || fp.glbPath.includes('cap_electrolytic'))
    ) {
      const p0 = fp.pads[0];
      const p1 = fp.pads[1];
      const p0IsAnode = looksLikeAnodePad(p0) || (!looksLikeCathodePad(p0) && p0.shape === 'rect');
      if (p0IsAnode && p0.localXMm < p1.localXMm) {
        return { yawRad: Math.PI, offsetX: 0, offsetZ: 0, maxErrorM: 0, pinAligned: true };
      }
    }
    return { yawRad: 0, offsetX: 0, offsetZ: 0, maxErrorM: Infinity, pinAligned: false };
  }

  // 1. Build ordered (fpPad, glbPin) correspondence pairs
  type PinPair = { pad: PcbPad; gPin: NonNullable<AssetManifestEntry['pins']>[number] };
  const pairs: PinPair[] = [];

  const glbHasPolarityPinIds = gPins.some((g) => isGlbPinAnode(g.id) || isGlbPinCathode(g.id));
  if (
    fp.pads.length === 2 &&
    glbHasPolarityPinIds &&
    (fp.isPolarized || fp.glbPath.includes('led_5mm') || fp.glbPath.includes('cap_electrolytic'))
  ) {
    const p0 = fp.pads[0];
    const p1 = fp.pads[1];
    const fpAnode =
      looksLikeAnodePad(p0)
        ? p0
        : looksLikeAnodePad(p1)
          ? p1
          : looksLikeCathodePad(p0)
            ? p1
            : looksLikeCathodePad(p1)
              ? p0
              : p0.shape === 'rect'
                ? p0
                : p1.shape === 'rect'
                  ? p1
                  : p0;
    const fpCathode = fpAnode === p0 ? p1 : p0;
    const gAnode = gPins.find((g) => isGlbPinAnode(g.id)) ?? gPins[gPins.length - 1];
    const gCathode = gPins.find((g) => g !== gAnode && isGlbPinCathode(g.id)) ?? (gAnode === gPins[0] ? gPins[1] : gPins[0]);
    if (gAnode && gCathode) {
      pairs.push({ pad: fpAnode, gPin: gAnode }, { pad: fpCathode, gPin: gCathode });
    }
  } else {
    // Try exact pinId / pinName matching first (handles subset headers & buzzer 2-of-3 pins)
    const usedGlb = new Set<number>();
    for (const pad of fp.pads) {
      const pid = pad.pinId.trim().toLowerCase();
      const pname = pad.pinName.trim().toLowerCase();
      const idx = gPins.findIndex((g, gi) => {
        if (usedGlb.has(gi)) return false;
        const gid = g.id.trim().toLowerCase();
        return (
          gid === pid ||
          gid === pname ||
          (looksLikeAnodePad(pad) && isGlbPinAnode(g.id)) ||
          (looksLikeCathodePad(pad) && isGlbPinCathode(g.id))
        );
      });
      if (idx >= 0) {
        usedGlb.add(idx);
        pairs.push({ pad, gPin: gPins[idx] });
      }
    }

    // Fall back to direct index pairing when device pinout labels differ from generic GLB labels
    // (e.g. LM317 ADJ/OUT/IN on reg_lm7805.glb IN/GND/OUT, or TIP31C B/C/E on mosfet_to220.glb G/D/S)
    if (pairs.length < fp.pads.length && gPins.length === fp.pads.length) {
      pairs.length = 0;
      for (let i = 0; i < fp.pads.length; i++) {
        pairs.push({ pad: fp.pads[i], gPin: gPins[i] });
      }
    }
  }

  if (pairs.length < 2) {
    return { yawRad: 0, offsetX: 0, offsetZ: 0, maxErrorM: Infinity, pinAligned: false };
  }

  // 2. Evaluate all 4 cardinal Three.js Y-rotations (`0, +90°, 180°, -90°`) for globally optimal fit!
  const candidates = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];
  const evaluatePairedYaw = (pinPairs: PinPair[]) => {
    let bestYaw = 0;
    let bestOffX = 0;
    let bestOffZ = 0;
    let bestScore = Infinity;
    let bestMaxErr = Infinity;

    for (const yaw of candidates) {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      let sumDx = 0;
      let sumDz = 0;
      for (const { pad, gPin } of pinPairs) {
        const gx = gPin.localTipPos[0] * cosY + gPin.localTipPos[2] * sinY;
        const gz = -gPin.localTipPos[0] * sinY + gPin.localTipPos[2] * cosY;
        sumDx += pad.localXMm * MM - gx;
        sumDz += pad.localYMm * MM - gz;
      }
      const offX = sumDx / pinPairs.length;
      const offZ = sumDz / pinPairs.length;

      let sumSq = 0;
      let maxErr = 0;
      for (const { pad, gPin } of pinPairs) {
        const gx = gPin.localTipPos[0] * cosY + gPin.localTipPos[2] * sinY + offX;
        const gz = -gPin.localTipPos[0] * sinY + gPin.localTipPos[2] * cosY + offZ;
        const ex = pad.localXMm * MM - gx;
        const ez = pad.localYMm * MM - gz;
        const d2 = ex * ex + ez * ez;
        sumSq += d2;
        const d = Math.sqrt(d2);
        if (d > maxErr) maxErr = d;
      }

      // Tiny deterministic tie-breaker preferring yaw=0 when symmetric (e.g. non-polarized 2-pin parts)
      const tieBias = Math.abs(yaw) * 1e-10;
      const score = sumSq + tieBias;
      if (score < bestScore) {
        bestScore = score;
        bestYaw = yaw;
        bestOffX = Math.abs(offX) < 1e-6 ? 0 : offX;
        bestOffZ = Math.abs(offZ) < 1e-6 ? 0 : offZ;
        bestMaxErr = maxErr;
      }
    }

    return { bestYaw, bestOffX, bestOffZ, bestMaxErr };
  };

  let res = evaluatePairedYaw(pairs);

  // If multi-pin GLB uses generic numeric IDs (`1..30`) in different row traversal order than `fp.pads`
  // (e.g. top-down vs counter-clockwise U-order on 2-row carriers), anchor Pin 1 (`pads[0] <-> gPins[0]`)
  // and verify exact 1-to-1 geometric pin registration across all pins!
  if (res.bestMaxErr > 0.0006 && fp.pads.length >= 4 && gPins.length === fp.pads.length) {
    let geoBestYaw = res.bestYaw;
    let geoBestOffX = res.bestOffX;
    let geoBestOffZ = res.bestOffZ;
    let geoBestErr = res.bestMaxErr;

    for (const yaw of candidates) {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      let padCx = 0;
      let padCz = 0;
      let glbCx = 0;
      let glbCz = 0;
      for (let i = 0; i < fp.pads.length; i++) {
        padCx += fp.pads[i].localXMm * MM;
        padCz += fp.pads[i].localYMm * MM;
        const gp = gPins[i].localTipPos;
        glbCx += gp[0] * cosY + gp[2] * sinY;
        glbCz += -gp[0] * sinY + gp[2] * cosY;
      }
      const offX = (padCx - glbCx) / fp.pads.length;
      const offZ = (padCz - glbCz) / fp.pads.length;

      // Require Pin 1 (`fp.pads[0]`) to stay anchored to GLB Pin 1 (`gPins[0]`) so orientation never flips 180°!
      const p0x = gPins[0].localTipPos[0] * cosY + gPins[0].localTipPos[2] * sinY + offX;
      const p0z = -gPins[0].localTipPos[0] * sinY + gPins[0].localTipPos[2] * cosY + offZ;
      if (Math.hypot(fp.pads[0].localXMm * MM - p0x, fp.pads[0].localYMm * MM - p0z) > 0.0006) {
        continue;
      }

      const used = new Set<number>();
      let maxErr = 0;
      for (const pad of fp.pads) {
        let bestIdx = -1;
        let bestD = Infinity;
        for (let gi = 0; gi < gPins.length; gi++) {
          if (used.has(gi)) continue;
          const gp = gPins[gi].localTipPos;
          const gx = gp[0] * cosY + gp[2] * sinY + offX;
          const gz = -gp[0] * sinY + gp[2] * cosY + offZ;
          const d = Math.hypot(pad.localXMm * MM - gx, pad.localYMm * MM - gz);
          if (d < bestD) {
            bestD = d;
            bestIdx = gi;
          }
        }
        if (bestIdx >= 0) used.add(bestIdx);
        if (bestD > maxErr) maxErr = bestD;
      }

      if (maxErr < geoBestErr) {
        geoBestErr = maxErr;
        geoBestYaw = yaw;
        geoBestOffX = Math.abs(offX) < 1e-6 ? 0 : offX;
        geoBestOffZ = Math.abs(offZ) < 1e-6 ? 0 : offZ;
      }
    }

    res = {
      bestYaw: geoBestYaw,
      bestOffX: geoBestOffX,
      bestOffZ: geoBestOffZ,
      bestMaxErr: geoBestErr,
    };
  }

  return {
    yawRad: res.bestYaw,
    offsetX: res.bestOffX,
    offsetZ: res.bestOffZ,
    maxErrorM: res.bestMaxErr,
    pinAligned: res.bestMaxErr <= 0.0006,
  };
}

/**
 * Compute exact extra Y-axis yaw (radians) needed to align a GLB's manifest pin layout
 * onto `fp.pads` (handles horizontal vs vertical DIP ICs, LED/Electrolytic polarity, etc.)!
 */
export function computeGlbYawOffsetForPads(
  fp: PcbFootprint,
  manifestEntry: AssetManifestEntry | null
): number {
  return computeGlbPinAlignment(fp, manifestEntry).yawRad;
}

/**
 * Compute an upright, collision-avoiding silkscreen designator position in board mm,
 * strictly clamped inside `[margin, widthMm - margin] × [2.2, heightMm - 2.2]` so labels
 * never flip upside-down at `180°`, never collide with rotated pads/M3 holes, and never
 * clip off compact `40×30 mm` boards!
 */
export function computeUprightSilkscreenLabelPosMm(
  fp: PcbFootprint,
  doc: PcbBoardDocument,
  fontMm = 1.45
): { xMm: number; yMm: number } {
  const widthMm = Math.max(20, doc.widthMm || 80);
  const heightMm = Math.max(20, doc.heightMm || 55);
  const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
  const halfW = (isRot90 ? fp.heightMm : fp.widthMm) * 0.5;
  const halfH = (isRot90 ? fp.widthMm : fp.heightMm) * 0.5;

  const estHalfTextW = Math.max(1.2, fp.designator.length * fontMm * 0.34);
  const estHalfTextH = Math.max(0.65, fontMm * 0.55);
  const marginX = Math.min(widthMm * 0.45, Math.max(2.2, estHalfTextW + 0.5));
  const marginY = Math.min(heightMm * 0.45, 2.2);

  const clampX = (x: number) => Math.max(marginX, Math.min(widthMm - marginX, x));
  const clampY = (y: number) => Math.max(marginY, Math.min(heightMm - marginY, y));

  // Prefer upright above -> below -> right -> left using actual rotated footprint half-extents
  const rawCandidates: Array<{ x: number; y: number; pref: number }> = [
    { x: fp.xMm, y: fp.yMm - halfH - 1.15, pref: 0 },
    { x: fp.xMm, y: fp.yMm + halfH + 1.2, pref: 0.35 },
    { x: fp.xMm + halfW + estHalfTextW + 0.85, y: fp.yMm, pref: 0.75 },
    { x: fp.xMm - halfW - estHalfTextW - 0.85, y: fp.yMm, pref: 0.9 },
  ];

  // Reserve space above the bottom silkscreen title band when possible
  const titleSafeMaxY = heightMm - 3.0;

  let bestX = clampX(fp.xMm);
  let bestY = clampY(fp.yMm - halfH - 1.15);
  let bestPenalty = Infinity;

  for (const cand of rawCandidates) {
    const cx = clampX(cand.x);
    const cy = clampY(cand.y);
    let penalty = cand.pref;

    // Penalize clamping displacement (means candidate ran off the edge of a compact board!)
    penalty += (Math.abs(cx - cand.x) + Math.abs(cy - cand.y)) * 8.0;
    if (cy > titleSafeMaxY) {
      penalty += (cy - titleSafeMaxY) * 6.0;
    }

    // Penalize overlapping own footprint body (happens if clamping pushed label back onto part!)
    if (
      Math.abs(cx - fp.xMm) < halfW + estHalfTextW * 0.6 &&
      Math.abs(cy - fp.yMm) < halfH + estHalfTextH * 0.6
    ) {
      penalty += 40.0;
    }

    // Penalize overlapping ANY pad or neighboring footprint body
    for (const other of doc.footprints) {
      if (other.id !== fp.id) {
        const oRot90 = other.rotationDeg === 90 || other.rotationDeg === 270;
        const oHalfW = (oRot90 ? other.heightMm : other.widthMm) * 0.5;
        const oHalfH = (oRot90 ? other.widthMm : other.heightMm) * 0.5;
        if (
          Math.abs(cx - other.xMm) < oHalfW + estHalfTextW * 0.7 &&
          Math.abs(cy - other.yMm) < oHalfH + estHalfTextH * 0.7
        ) {
          penalty += 18.0;
        }
      }
      for (const pad of other.pads) {
        const [px, py] = getPadBoardMm(other, pad);
        const padR = pad.diameterMm * 0.5 + 0.35;
        if (
          Math.abs(cx - px) < padR + estHalfTextW * 0.85 &&
          Math.abs(cy - py) < padR + estHalfTextH
        ) {
          penalty += 26.0;
        }
      }
    }

    // Penalize overlapping M3 corner mounting holes
    for (const mh of doc.mountingHolesMm) {
      const mhR = mh.drillMm * 0.5 + 1.4;
      if (Math.hypot(cx - mh.x, cy - mh.y) < mhR + estHalfTextW * 0.7) {
        penalty += 30.0;
      }
    }

    // Mild penalty for covering vias
    for (const via of doc.vias) {
      const viaR = Math.max(0.5, via.diameterMm * 0.5) + 0.3;
      if (
        Math.abs(cx - via.xMm) < viaR + estHalfTextW * 0.75 &&
        Math.abs(cy - via.yMm) < viaR + estHalfTextH
      ) {
        penalty += 6.0;
      }
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestX = cx;
      bestY = cy;
    }
  }

  return { xMm: bestX, yMm: bestY };
}

interface BakedSideTextures {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  orm: THREE.CanvasTexture;
  dispose: () => void;
}

interface SphericalCameraAnim {
  startSph: THREE.Spherical;
  endSph: THREE.Spherical;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface SolderPadInstanceSpec {
  wx: number;
  botY: number;
  wz: number;
  baseR: number;
  leadR: number;
}

interface FootprintInstanceRig {
  footprint: PcbFootprint;
  stepNumber: number; // 1..N assembly step order
  rootGroup: THREE.Group; // Positioned at (wx, topY, wz), rotated by -rotationDeg
  animGroup: THREE.Group; // Vertical spring drop-in carrier (y = dropOffsetY)
  solderStartIdx: number; // Start index in shared PcbSolderFillets_Instanced & PcbClippedLeadTips_Instanced
  solderCount: number; // Number of through-hole bottom solder pads belonging to this footprint
  ownedGeos: THREE.BufferGeometry[]; // Dynamic leads / procedural pin headers owned by this rig
  dropOffsetY: number;
  dropVelocityY: number;
  dropTargetY: number;
  solderScale: number;
  solderTargetScale: number;
  visible: boolean;
  loaded: boolean;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const cr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawPadShape2D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  diaPx: number,
  shape: PcbPad['shape'],
  rotationDeg: number,
  expandPx = 0
): void {
  const r = diaPx * 0.5 + expandPx;
  if (shape === 'rect') {
    const s = r * 2;
    drawRoundedRectPath(ctx, cx - r, cy - r, s, s, Math.max(1.5, r * 0.24));
    return;
  }
  if (shape === 'oval') {
    const horizontal = rotationDeg === 0 || rotationDeg === 180;
    const rx = horizontal ? r * 1.24 : r * 0.92;
    const ry = horizontal ? r * 0.92 : r * 1.24;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
}

/**
 * Dynamically bake crisp 2048px BaseColor + 1024px Sobel Raised-Copper NormalMap + packed glTF ORM
 * (`G = roughness`, `B = metalness`) CanvasTextures for Top (`F.Cu`) or Bottom (`B.Cu`) PCB face!
 */
export function bakePcbSideTextures(
  doc: PcbBoardDocument,
  layer: PcbLayer,
  maxAnisotropy = 8
): BakedSideTextures {
  const widthMm = Math.max(20, doc.widthMm || 80);
  const heightMm = Math.max(20, doc.heightMm || 55);
  const longMm = Math.max(widthMm, heightMm);

  const makeDims = (maxSide: number): [number, number] => {
    const scale = maxSide / longMm;
    const cw = Math.max(256, Math.round((widthMm * scale) / 2) * 2);
    const ch = Math.max(256, Math.round((heightMm * scale) / 2) * 2);
    return [cw, ch];
  };

  const [aw, ah] = makeDims(maxAnisotropy >= 8 ? 2560 : 2048);
  const [hw, hh] = makeDims(1024);
  const boardCornerMm = getPcbCornerRadiusMm(doc);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = aw;
  albedoCanvas.height = ah;
  const aCtx = albedoCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = hw;
  heightCanvas.height = hh;
  const hCtx = heightCanvas.getContext('2d')!;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = hw;
  metalCanvas.height = hh;
  const mCtx = metalCanvas.getContext('2d')!;

  const basePalette = PCB_SOLDERMASK_PALETTES[doc.soldermask] ?? PCB_SOLDERMASK_PALETTES.green;
  const fab = getPcbFabSpec(doc);
  const matSpec = PCB_MATERIAL_SPECS[fab.material];
  const finSpec = PCB_FINISH_SPECS[fab.surfaceFinish];
  const silkColor = doc.fabSpec ? PCB_SILKSCREEN_HEX[fab.silkscreenColor] : basePalette.silkscreen;
  const palette: SoldermaskPalette = { ...basePalette, silkscreen: silkColor };
  const silkSoftColor =
    silkColor === '#141920' || silkColor === '#1e293b'
      ? 'rgba(20, 25, 32, 0.78)'
      : silkColor === '#facc15'
        ? 'rgba(250, 204, 21, 0.82)'
        : 'rgba(244, 248, 252, 0.78)';
  const copperPourHeight = fab.copperOz >= 2 ? 168 : fab.copperOz <= 0.5 ? 124 : 148;
  const copperBevelHeight = fab.copperOz >= 2 ? 208 : fab.copperOz <= 0.5 ? 160 : 188;
  const copperTraceHeight = fab.copperOz >= 2 ? 255 : fab.copperOz <= 0.5 ? 216 : 248;
  const finishGradStops: Record<PcbSurfaceFinish, [string, string, string, string]> = {
    enig: ['#fff0a8', '#e5b43c', '#a97518', 'rgba(72, 46, 8, 0.62)'],
    'hasl-leadfree': ['#f2f5f9', '#cfd6df', '#9aa4b2', 'rgba(55, 65, 81, 0.55)'],
    hasl: ['#e8edf2', '#bfc8d2', '#8c96a4', 'rgba(51, 65, 85, 0.55)'],
    osp: ['#f3b88b', '#d98245', '#a65a24', 'rgba(92, 46, 16, 0.55)'],
    'immersion-silver': ['#ffffff', '#e2e8f0', '#b8c3d0', 'rgba(71, 85, 105, 0.52)'],
  };
  const [finHi, finMid, finLo, finStroke] = finishGradStops[fab.surfaceFinish] ?? finishGradStops.enig;
  const finRoughByte = Math.max(24, Math.min(180, Math.round(finSpec.roughness * 255)));
  const finMetalByte = Math.max(180, Math.min(252, Math.round(finSpec.metalness * 255)));
  const finOrmStyle = `rgb(255, ${finRoughByte}, ${finMetalByte})`;

  const pxA = aw / widthMm;
  const pyA = ah / heightMm;
  const pmmA = (pxA + pyA) * 0.5;
  const pxH = hw / widthMm;
  const pyH = hh / heightMm;
  const pmmH = (pxH + pyH) * 0.5;

  const isTop = layer === 'F.Cu';
  const layerTraces: PcbTraceSegment[] = doc.traces.filter((t) => t.layer === layer);
  const gndNetId = doc.gndNetId;

  // 1. Base soldermask + subtle woven FR-4 fiberglass micro-texture
  aCtx.fillStyle = palette.maskBase;
  aCtx.fillRect(0, 0, aw, ah);

  // Authentic FR-4 subtle cross-weave micro-pattern under soldermask
  aCtx.strokeStyle = 'rgba(255, 255, 255, 0.024)';
  aCtx.lineWidth = 1;
  const weaveStep = Math.max(4, Math.round(0.32 * pmmA));
  aCtx.beginPath();
  for (let x = 0; x < aw; x += weaveStep) {
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, ah);
  }
  for (let y = 0; y < ah; y += weaveStep) {
    aCtx.moveTo(0, y);
    aCtx.lineTo(aw, y);
  }
  aCtx.stroke();

  // Height base = 58 (bare FR-4), ORM channel base: G=94 (rough 0.37), B=10 (metal 0.04)
  hCtx.fillStyle = 'rgb(58, 58, 58)';
  hCtx.fillRect(0, 0, hw, hh);
  mCtx.fillStyle = 'rgb(255, 94, 10)';
  mCtx.fillRect(0, 0, hw, hh);

  // 2. Copper GND Pour with isolation moats & 4-spoke thermal reliefs
  if (doc.showGndPour) {
    const insetMm = 1.1;
    const cornerMm = Math.max(0.4, boardCornerMm - insetMm * 0.6);

    aCtx.fillStyle = palette.maskPour;
    drawRoundedRectPath(
      aCtx,
      insetMm * pxA,
      insetMm * pyA,
      (widthMm - insetMm * 2) * pxA,
      (heightMm - insetMm * 2) * pyA,
      cornerMm * pmmA
    );
    aCtx.fill();

    hCtx.fillStyle = `rgb(${copperPourHeight}, ${copperPourHeight}, ${copperPourHeight})`;
    drawRoundedRectPath(
      hCtx,
      insetMm * pxH,
      insetMm * pyH,
      (widthMm - insetMm * 2) * pxH,
      (heightMm - insetMm * 2) * pyH,
      cornerMm * pmmH
    );
    hCtx.fill();

    mCtx.fillStyle = 'rgb(255, 62, 14)';
    drawRoundedRectPath(
      mCtx,
      insetMm * pxH,
      insetMm * pyH,
      (widthMm - insetMm * 2) * pxH,
      (heightMm - insetMm * 2) * pyH,
      cornerMm * pmmH
    );
    mCtx.fill();

    aCtx.lineCap = 'round';
    aCtx.lineJoin = 'round';
    hCtx.lineCap = 'round';
    hCtx.lineJoin = 'round';
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';

    for (const seg of layerTraces) {
      if (gndNetId && seg.netId === gndNetId) continue;
      // Scale GND-pour isolation moat smoothly in mm so 45° diagonal traces stay crisp on 40×30mm boards too!
      const baseW = Math.max(seg.widthMm, 0.3);
      const moatW = baseW + Math.min(0.68, Math.max(0.5, baseW * 1.45));
      aCtx.strokeStyle = palette.maskBase;
      aCtx.lineWidth = moatW * pmmA;
      aCtx.beginPath();
      aCtx.moveTo(seg.x1 * pxA, seg.y1 * pyA);
      aCtx.lineTo(seg.x2 * pxA, seg.y2 * pyA);
      aCtx.stroke();

      hCtx.strokeStyle = 'rgb(58, 58, 58)';
      hCtx.lineWidth = moatW * pmmH;
      hCtx.beginPath();
      hCtx.moveTo(seg.x1 * pxH, seg.y1 * pyH);
      hCtx.lineTo(seg.x2 * pxH, seg.y2 * pyH);
      hCtx.stroke();

      mCtx.strokeStyle = 'rgb(255, 94, 10)';
      mCtx.lineWidth = moatW * pmmH;
      mCtx.beginPath();
      mCtx.moveTo(seg.x1 * pxH, seg.y1 * pyH);
      mCtx.lineTo(seg.x2 * pxH, seg.y2 * pyH);
      mCtx.stroke();
    }

    for (const fp of doc.footprints) {
      const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
      for (const pad of fp.pads) {
        const smd = isSmdPad(pad);
        // SMD pads live strictly on F.Cu — keep B.Cu GND copper pour completely unbroken underneath!
        if (smd && !isTop) continue;

        const [bx, by] = getPadBoardMm(fp, pad);
        if (smd) {
          const [locW, locH] = getSmdPadLocalDimsMm(fp, pad);
          const padW = isRot90 ? locH : locW;
          const padH = isRot90 ? locW : locH;
          const expandMm = 0.2;
          const mw = padW + expandMm * 2;
          const mh = padH + expandMm * 2;
          const cr = Math.min(mw, mh) * 0.22;

          aCtx.fillStyle = palette.maskBase;
          drawRoundedRectPath(aCtx, (bx - mw * 0.5) * pxA, (by - mh * 0.5) * pyA, mw * pxA, mh * pyA, cr * pmmA);
          aCtx.fill();

          hCtx.fillStyle = 'rgb(58, 58, 58)';
          drawRoundedRectPath(hCtx, (bx - mw * 0.5) * pxH, (by - mh * 0.5) * pyH, mw * pxH, mh * pyH, cr * pmmH);
          hCtx.fill();

          mCtx.fillStyle = 'rgb(255, 94, 10)';
          drawRoundedRectPath(mCtx, (bx - mw * 0.5) * pxH, (by - mh * 0.5) * pyH, mw * pxH, mh * pyH, cr * pmmH);
          mCtx.fill();

          if (gndNetId && pad.netId === gndNetId) {
            const spokeX = padW * 0.5 + expandMm + 0.18;
            const spokeY = padH * 0.5 + expandMm + 0.18;
            const spokeW = 0.24;
            aCtx.strokeStyle = palette.maskPour;
            aCtx.lineWidth = spokeW * pmmA;
            aCtx.beginPath();
            aCtx.moveTo((bx - spokeX) * pxA, by * pyA);
            aCtx.lineTo((bx + spokeX) * pxA, by * pyA);
            aCtx.moveTo(bx * pxA, (by - spokeY) * pyA);
            aCtx.lineTo(bx * pxA, (by + spokeY) * pyA);
            aCtx.stroke();

            hCtx.strokeStyle = 'rgb(138, 138, 138)';
            hCtx.lineWidth = spokeW * pmmH;
            hCtx.beginPath();
            hCtx.moveTo((bx - spokeX) * pxH, by * pyH);
            hCtx.lineTo((bx + spokeX) * pxH, by * pyH);
            hCtx.moveTo(bx * pxH, (by - spokeY) * pyH);
            hCtx.lineTo(bx * pxH, (by + spokeY) * pyH);
            hCtx.stroke();

            mCtx.strokeStyle = 'rgb(255, 62, 14)';
            mCtx.lineWidth = spokeW * pmmH;
            mCtx.beginPath();
            mCtx.moveTo((bx - spokeX) * pxH, by * pyH);
            mCtx.lineTo((bx + spokeX) * pxH, by * pyH);
            mCtx.moveTo(bx * pxH, (by - spokeY) * pyH);
            mCtx.lineTo(bx * pxH, (by + spokeY) * pyH);
            mCtx.stroke();
          }
          continue;
        }

        const expandMm = 0.4;
        aCtx.fillStyle = palette.maskBase;
        drawPadShape2D(
          aCtx,
          bx * pxA,
          by * pyA,
          pad.diameterMm * pmmA,
          pad.shape,
          fp.rotationDeg,
          expandMm * pmmA
        );
        aCtx.fill();

        hCtx.fillStyle = 'rgb(58, 58, 58)';
        drawPadShape2D(
          hCtx,
          bx * pxH,
          by * pyH,
          pad.diameterMm * pmmH,
          pad.shape,
          fp.rotationDeg,
          expandMm * pmmH
        );
        hCtx.fill();

        mCtx.fillStyle = 'rgb(255, 94, 10)';
        drawPadShape2D(
          mCtx,
          bx * pxH,
          by * pyH,
          pad.diameterMm * pmmH,
          pad.shape,
          fp.rotationDeg,
          expandMm * pmmH
        );
        mCtx.fill();

        // Authentic 4-spoke thermal relief bridges connecting GND pads to GND copper pour
        if (gndNetId && pad.netId === gndNetId) {
          const spokeLen = pad.diameterMm * 0.5 + expandMm + 0.25;
          const spokeW = 0.36;
          aCtx.strokeStyle = palette.maskPour;
          aCtx.lineWidth = spokeW * pmmA;
          aCtx.beginPath();
          aCtx.moveTo((bx - spokeLen) * pxA, by * pyA);
          aCtx.lineTo((bx + spokeLen) * pxA, by * pyA);
          aCtx.moveTo(bx * pxA, (by - spokeLen) * pyA);
          aCtx.lineTo(bx * pxA, (by + spokeLen) * pyA);
          aCtx.stroke();

          hCtx.strokeStyle = 'rgb(138, 138, 138)';
          hCtx.lineWidth = spokeW * pmmH;
          hCtx.beginPath();
          hCtx.moveTo((bx - spokeLen) * pxH, by * pyH);
          hCtx.lineTo((bx + spokeLen) * pxH, by * pyH);
          hCtx.moveTo(bx * pxH, (by - spokeLen) * pyH);
          hCtx.lineTo(bx * pxH, (by + spokeLen) * pyH);
          hCtx.stroke();

          mCtx.strokeStyle = 'rgb(255, 62, 14)';
          mCtx.lineWidth = spokeW * pmmH;
          mCtx.beginPath();
          mCtx.moveTo((bx - spokeLen) * pxH, by * pyH);
          mCtx.lineTo((bx + spokeLen) * pxH, by * pyH);
          mCtx.moveTo(bx * pxH, (by - spokeLen) * pyH);
          mCtx.lineTo(bx * pxH, (by + spokeLen) * pyH);
          mCtx.stroke();
        }
      }
    }

    // Clean GND-pour isolation moats around all non-GND vias (albedo + height + ORM!)
    for (const via of doc.vias) {
      if (gndNetId && via.netId === gndNetId) continue;
      const rMoat = Math.max(via.diameterMm, 0.85) * 0.5 + 0.34;
      aCtx.fillStyle = palette.maskBase;
      aCtx.beginPath();
      aCtx.arc(via.xMm * pxA, via.yMm * pyA, rMoat * pmmA, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = 'rgb(58, 58, 58)';
      hCtx.beginPath();
      hCtx.arc(via.xMm * pxH, via.yMm * pyH, rMoat * pmmH, 0, Math.PI * 2);
      hCtx.fill();
      mCtx.fillStyle = 'rgb(255, 94, 10)';
      mCtx.beginPath();
      mCtx.arc(via.xMm * pxH, via.yMm * pyH, rMoat * pmmH, 0, Math.PI * 2);
      mCtx.fill();
    }
    for (const mh of doc.mountingHolesMm) {
      const rClear = mh.drillMm * 0.5 + 1.95;
      aCtx.fillStyle = palette.maskBase;
      aCtx.beginPath();
      aCtx.arc(mh.x * pxA, mh.y * pyA, rClear * pmmA, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = 'rgb(58, 58, 58)';
      hCtx.beginPath();
      hCtx.arc(mh.x * pxH, mh.y * pyH, rClear * pmmH, 0, Math.PI * 2);
      hCtx.fill();
      mCtx.fillStyle = 'rgb(255, 94, 10)';
      mCtx.beginPath();
      mCtx.arc(mh.x * pxH, mh.y * pyH, rClear * pmmH, 0, Math.PI * 2);
      mCtx.fill();
    }
  }

  // 3. Raised Routed Copper Traces on this layer (F.Cu or B.Cu)
  // Rendered in clean global passes (shadow -> body -> highlight; bevel -> plateau) so 45° diagonal
  // corners and tee-junctions merge seamlessly with ZERO dark vertex seams!
  aCtx.lineCap = 'round';
  aCtx.lineJoin = 'round';
  hCtx.lineCap = 'round';
  hCtx.lineJoin = 'round';
  mCtx.lineCap = 'round';
  mCtx.lineJoin = 'round';

  // Pass 3A: Dark shadow shoulder around all raised copper tracks (Albedo) + bevel skirt (Height)
  aCtx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  hCtx.strokeStyle = `rgb(${copperBevelHeight}, ${copperBevelHeight}, ${copperBevelHeight})`;
  for (const seg of layerTraces) {
    const traceW = Math.max(seg.widthMm, 0.3);
    const bevelMm = Math.min(0.18, Math.max(0.11, traceW * 0.42));
    aCtx.lineWidth = (traceW + bevelMm) * pmmA;
    aCtx.beginPath();
    aCtx.moveTo(seg.x1 * pxA, seg.y1 * pyA);
    aCtx.lineTo(seg.x2 * pxA, seg.y2 * pyA);
    aCtx.stroke();

    hCtx.lineWidth = (traceW + bevelMm) * pmmH;
    hCtx.beginPath();
    hCtx.moveTo(seg.x1 * pxH, seg.y1 * pyH);
    hCtx.lineTo(seg.x2 * pxH, seg.y2 * pyH);
    hCtx.stroke();
  }

  // Pass 3B: Continuous raised copper-under-soldermask body (Albedo), full plateau (Height) & glossy ORM
  aCtx.strokeStyle = palette.maskTrace;
  hCtx.strokeStyle = `rgb(${copperTraceHeight}, ${copperTraceHeight}, ${copperTraceHeight})`;
  mCtx.strokeStyle = 'rgb(255, 52, 18)';
  for (const seg of layerTraces) {
    const traceW = Math.max(seg.widthMm, 0.3);
    aCtx.lineWidth = traceW * pmmA;
    aCtx.beginPath();
    aCtx.moveTo(seg.x1 * pxA, seg.y1 * pyA);
    aCtx.lineTo(seg.x2 * pxA, seg.y2 * pyA);
    aCtx.stroke();

    hCtx.lineWidth = traceW * pmmH;
    hCtx.beginPath();
    hCtx.moveTo(seg.x1 * pxH, seg.y1 * pyH);
    hCtx.lineTo(seg.x2 * pxH, seg.y2 * pyH);
    hCtx.stroke();

    mCtx.lineWidth = traceW * pmmH;
    mCtx.beginPath();
    mCtx.moveTo(seg.x1 * pxH, seg.y1 * pyH);
    mCtx.lineTo(seg.x2 * pxH, seg.y2 * pyH);
    mCtx.stroke();
  }

  // Pass 3C: Crisp centerline specular crown across all raised tracks (highlights serpentine meanders & arcs!)
  aCtx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  for (const seg of layerTraces) {
    const traceW = Math.max(seg.widthMm, 0.3);
    aCtx.lineWidth = Math.max(1.2, traceW * 0.36 * pmmA);
    aCtx.beginPath();
    aCtx.moveTo(seg.x1 * pxA, seg.y1 * pyA);
    aCtx.lineTo(seg.x2 * pxA, seg.y2 * pyA);
    aCtx.stroke();
  }

  // 4. Exposed ENIG Gold Pads, Plated Vias & M3 Corner Mounting Rings
  const drawEnigDisc = (
    cxMm: number,
    cyMm: number,
    outerDiaMm: number,
    drillDiaMm: number,
    shape: PcbPad['shape'],
    rotDeg: number
  ) => {
    const cxA = cxMm * pxA;
    const cyA = cyMm * pyA;
    const rA = outerDiaMm * 0.5 * pmmA;

    aCtx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    drawPadShape2D(aCtx, cxA, cyA, outerDiaMm * pmmA, shape, rotDeg, 0.1 * pmmA);
    aCtx.fill();

    const goldGrad = aCtx.createRadialGradient(
      cxA - rA * 0.25,
      cyA - rA * 0.25,
      rA * 0.1,
      cxA,
      cyA,
      rA * 1.15
    );
    goldGrad.addColorStop(0.0, finHi);
    goldGrad.addColorStop(0.55, finMid);
    goldGrad.addColorStop(1.0, finLo);
    aCtx.fillStyle = goldGrad;
    drawPadShape2D(aCtx, cxA, cyA, outerDiaMm * pmmA, shape, rotDeg, 0);
    aCtx.fill();

    aCtx.strokeStyle = finStroke;
    aCtx.lineWidth = Math.max(1, 0.06 * pmmA);
    aCtx.stroke();

    const drillRA = Math.max(1.5, drillDiaMm * 0.5 * pmmA);
    aCtx.fillStyle = '#070a10';
    aCtx.beginPath();
    aCtx.arc(cxA, cyA, drillRA, 0, Math.PI * 2);
    aCtx.fill();

    // Height & ORM (exposed metallic surface finish -> real metalness & roughness!)
    const cxH = cxMm * pxH;
    const cyH = cyMm * pyH;
    const drillRH = Math.max(1, drillDiaMm * 0.5 * pmmH);

    hCtx.fillStyle = 'rgb(248, 248, 248)';
    drawPadShape2D(hCtx, cxH, cyH, outerDiaMm * pmmH, shape, rotDeg, 0);
    hCtx.fill();
    hCtx.fillStyle = 'rgb(14, 14, 14)';
    hCtx.beginPath();
    hCtx.arc(cxH, cyH, drillRH, 0, Math.PI * 2);
    hCtx.fill();

    mCtx.fillStyle = finOrmStyle;
    drawPadShape2D(mCtx, cxH, cyH, outerDiaMm * pmmH, shape, rotDeg, 0);
    mCtx.fill();
    mCtx.fillStyle = 'rgb(140, 232, 10)';
    mCtx.beginPath();
    mCtx.arc(cxH, cyH, drillRH, 0, Math.PI * 2);
    mCtx.fill();
  };

  const drawEnigSmdPad = (cxMm: number, cyMm: number, wMm: number, hMm: number) => {
    const cxA = cxMm * pxA;
    const cyA = cyMm * pyA;
    const wA = wMm * pxA;
    const hA = hMm * pyA;
    const rA = Math.min(wA, hA) * 0.22;
    const shadowPadA = 0.08 * pmmA;

    aCtx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    drawRoundedRectPath(
      aCtx,
      cxA - wA * 0.5 - shadowPadA,
      cyA - hA * 0.5 - shadowPadA,
      wA + shadowPadA * 2,
      hA + shadowPadA * 2,
      rA + shadowPadA * 0.5
    );
    aCtx.fill();

    const gradR = Math.max(wA, hA) * 0.65;
    const goldGrad = aCtx.createRadialGradient(
      cxA - wA * 0.16,
      cyA - hA * 0.16,
      gradR * 0.08,
      cxA,
      cyA,
      gradR
    );
    goldGrad.addColorStop(0.0, finHi);
    goldGrad.addColorStop(0.55, finMid);
    goldGrad.addColorStop(1.0, finLo);
    aCtx.fillStyle = goldGrad;
    drawRoundedRectPath(aCtx, cxA - wA * 0.5, cyA - hA * 0.5, wA, hA, rA);
    aCtx.fill();

    aCtx.strokeStyle = finStroke;
    aCtx.lineWidth = Math.max(0.8, 0.05 * pmmA);
    aCtx.stroke();

    // Solid metallic SMD landing pad in Height & ORM (NO black drill hole!)
    const cxH = cxMm * pxH;
    const cyH = cyMm * pyH;
    const wH = wMm * pxH;
    const hH = hMm * pyH;
    const rH = Math.min(wH, hH) * 0.22;

    hCtx.fillStyle = 'rgb(248, 248, 248)';
    drawRoundedRectPath(hCtx, cxH - wH * 0.5, cyH - hH * 0.5, wH, hH, rH);
    hCtx.fill();

    mCtx.fillStyle = finOrmStyle;
    drawRoundedRectPath(mCtx, cxH - wH * 0.5, cyH - hH * 0.5, wH, hH, rH);
    mCtx.fill();
  };

  for (const fp of doc.footprints) {
    const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
    for (const pad of fp.pads) {
      const [bx, by] = getPadBoardMm(fp, pad);
      if (isSmdPad(pad)) {
        // True SMD pads exist ONLY on F.Cu (solid metallic ENIG landing pads, never on B.Cu!)
        if (!isTop) continue;
        const [locW, locH] = getSmdPadLocalDimsMm(fp, pad);
        drawEnigSmdPad(bx, by, isRot90 ? locH : locW, isRot90 ? locW : locH);
      } else {
        drawEnigDisc(bx, by, pad.diameterMm, pad.drillMm, pad.shape, fp.rotationDeg);
      }
    }
  }

  for (const via of doc.vias) {
    drawEnigDisc(
      via.xMm,
      via.yMm,
      Math.max(via.diameterMm, 0.85),
      Math.max(via.drillMm, 0.4),
      'circle',
      0
    );
  }

  for (const mh of doc.mountingHolesMm) {
    drawEnigDisc(mh.x, mh.y, mh.drillMm + 2.4, mh.drillMm, 'circle', 0);
    // 8 radial via-stitching dots around the gold M3 mounting ring
    const ringR = mh.drillMm * 0.5 + 0.72;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const vx = (mh.x + Math.cos(ang) * ringR) * pxA;
      const vy = (mh.y + Math.sin(ang) * ringR) * pyA;
      aCtx.fillStyle = '#0c1018';
      aCtx.beginPath();
      aCtx.arc(vx, vy, Math.max(1.2, 0.16 * pmmA), 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  // 5. Crisp High-Contrast Silkscreen Legend
  const isCompactBoard = widthMm <= 54 || heightMm <= 42;
  aCtx.strokeStyle = palette.silkscreen;
  aCtx.fillStyle = palette.silkscreen;
  aCtx.lineWidth = Math.max(1.2, 0.15 * pmmA);
  drawRoundedRectPath(
    aCtx,
    0.75 * pxA,
    0.75 * pyA,
    (widthMm - 1.5) * pxA,
    (heightMm - 1.5) * pyA,
    Math.max(0.4, boardCornerMm - 0.65) * pmmA
  );
  aCtx.stroke();

  // Compute safe horizontal corridor between bottom corner M3 mounting holes for the title block
  let titleLeftMm = 2.6;
  let titleRightMm = widthMm - 2.6;
  for (const mh of doc.mountingHolesMm) {
    if (mh.y > heightMm * 0.65) {
      const clearR = mh.drillMm * 0.5 + 2.15;
      if (mh.x < widthMm * 0.5) {
        titleLeftMm = Math.max(titleLeftMm, mh.x + clearR);
      } else {
        titleRightMm = Math.min(titleRightMm, mh.x - clearR);
      }
    }
  }
  const titleAvailMm = Math.max(12, titleRightMm - titleLeftMm);

  if (isTop) {
    const labelFontMm = isCompactBoard ? 1.28 : 1.48;
    const fontPx = Math.max(11, Math.min(28, Math.round(labelFontMm * pmmA)));

    for (const fp of doc.footprints) {
      aCtx.save();
      aCtx.translate(fp.xMm * pxA, fp.yMm * pyA);
      aCtx.rotate((fp.rotationDeg * Math.PI) / 180);

      const bw = Math.max(3.4, fp.widthMm - 0.5) * pmmA;
      const bh = Math.max(2.4, fp.heightMm - 0.5) * pmmA;
      const connKind = resolvePcbConnectorKind(fp);
      const isLed5mm = fp.glbPath.includes('led_5mm');
      const isElecCap = fp.glbPath.includes('cap_electrolytic');
      const isBuzzer12mm =
        fp.glbPath.includes('pcb_buzzer_12mm') || /BUZZER-?12MM/i.test(fp.packageName);
      const isEsp32Wroom =
        fp.glbPath.includes('pcb_esp32_wroom32') || /ESP-?WROOM-?32/i.test(fp.packageName);
      const isRelaySrd05 =
        fp.glbPath.includes('pcb_relay_srd05') || /RELAY-?SRD/i.test(fp.packageName);
      const isTo92 = fp.glbPath.includes('bjt_to92') || /\bTO-?92\b/i.test(fp.packageName);
      const isTo220 =
        fp.glbPath.includes('mosfet_to220') ||
        fp.glbPath.includes('reg_lm7805') ||
        /\bTO-?220\b/i.test(fp.packageName);
      const isSevenSeg = fp.glbPath.includes('display_7seg');
      const isDipIcPkg =
        fp.glbPath.includes('ic_dip') ||
        fp.glbPath.includes('pcb_atmega328p') ||
        (/^DIP-/i.test(fp.packageName) && !isSevenSeg && !fp.glbPath.includes('switch_dip'));

      aCtx.strokeStyle = palette.silkscreen;
      aCtx.lineWidth = Math.max(1.25, 0.145 * pmmA);

      if (isLed5mm) {
        // 5mm LED outline with flat cathode rim chord strictly matched to Cathode pad side!
        const cr = Math.max(2.3, Math.min(fp.widthMm, fp.heightMm) * 0.44) * pmmA;
        const kPad = fp.pads.find(looksLikeCathodePad) ?? fp.pads[1];
        const kAngle = kPad && kPad.localXMm < 0 ? Math.PI : 0;
        aCtx.beginPath();
        aCtx.arc(0, 0, cr, kAngle + 0.38, kAngle + Math.PI * 2 - 0.38);
        aCtx.closePath();
        aCtx.stroke();
      } else if (isElecCap) {
        // Electrolytic capacitor circle + shaded negative crescent strictly on '-' pad side!
        const cr = Math.max(2.6, Math.min(fp.widthMm, fp.heightMm) * 0.44) * pmmA;
        const negPad = fp.pads.find(looksLikeCathodePad) ?? fp.pads[1];
        const negRight = !negPad || negPad.localXMm >= 0;
        aCtx.beginPath();
        aCtx.arc(0, 0, cr, 0, Math.PI * 2);
        aCtx.stroke();

        // Crisp negative-side crescent fill (matches 3D white '-' stripe at 0°/90°/180°/270°!)
        aCtx.save();
        aCtx.beginPath();
        aCtx.arc(0, 0, cr * 0.96, 0, Math.PI * 2);
        aCtx.clip();
        aCtx.fillStyle = palette.silkscreen;
        aCtx.globalAlpha = 0.28;
        aCtx.fillRect(negRight ? cr * 0.48 : -cr, -cr, cr * 0.56, cr * 2);
        aCtx.globalAlpha = 1.0;
        aCtx.beginPath();
        const barX = negRight ? cr * 0.48 : -cr * 0.48;
        aCtx.moveTo(barX, -cr);
        aCtx.lineTo(barX, cr);
        aCtx.stroke();
        aCtx.restore();
      } else if (isBuzzer12mm) {
        // Bare Ø12 mm active piezo buzzer: crisp circular ring + inner acoustic port ring!
        const cr = Math.max(4.6, Math.min(fp.widthMm, fp.heightMm) * 0.46) * pmmA;
        aCtx.beginPath();
        aCtx.arc(0, 0, cr, 0, Math.PI * 2);
        aCtx.stroke();

        aCtx.save();
        aCtx.globalAlpha = 0.45;
        aCtx.beginPath();
        aCtx.arc(0, 0, cr * 0.27, 0, Math.PI * 2);
        aCtx.stroke();
        aCtx.restore();
      } else if (isTo92) {
        // Authentic TO-92 D-shape: rounded back at -Y (-Z in GLB), flat face at +Y (+Z in GLB)!
        const rx = Math.max(2.4, fp.widthMm * 0.38) * pmmA;
        const flatY = Math.max(1.2, fp.heightMm * 0.3) * pmmA;
        const arcAngle = Math.asin(Math.min(0.85, flatY / Math.max(rx, 0.001)));
        aCtx.beginPath();
        aCtx.arc(0, 0, rx, arcAngle, Math.PI - arcAngle, true);
        aCtx.closePath();
        aCtx.stroke();
      } else {
        drawRoundedRectPath(aCtx, -bw * 0.5, -bh * 0.5, bw, bh, Math.max(1.5, 0.3 * pmmA));
        aCtx.stroke();
      }

      // Bare ESP-WROOM-32 SMD module (18.0 × 25.5 mm): top 6.4 mm Wi-Fi antenna keepout diagonal hatch + outside Pin-1 dot
      if (isEsp32Wroom) {
        const keepH = Math.min(bh * 0.3, 6.4 * pmmA);
        const topY0 = -bh * 0.5;
        const divY = topY0 + keepH;
        aCtx.beginPath();
        aCtx.moveTo(-bw * 0.5, divY);
        aCtx.lineTo(bw * 0.5, divY);
        aCtx.stroke();

        // Crisp 45° diagonal keepout hatch strictly inside top antenna overhang zone (-12.75..-6.35 mm)
        aCtx.save();
        aCtx.beginPath();
        aCtx.rect(-bw * 0.49, topY0 + 0.08 * pmmA, bw * 0.98, keepH - 0.16 * pmmA);
        aCtx.clip();
        aCtx.globalAlpha = 0.45;
        aCtx.lineWidth = Math.max(1.0, 0.11 * pmmA);
        const step = Math.max(3.5, 1.35 * pmmA);
        aCtx.beginPath();
        for (let sx = -bw * 0.6 - keepH; sx <= bw * 0.6 + keepH; sx += step) {
          aCtx.moveTo(sx, topY0);
          aCtx.lineTo(sx + keepH, divY);
        }
        aCtx.stroke();
        aCtx.restore();

        if (fp.pads.length > 0) {
          const p0 = fp.pads[0];
          aCtx.fillStyle = palette.silkscreen;
          // Place Pin-1 silkscreen dot strictly OUTSIDE left edge beside Pin 1 (never touches castellated SMD pad!)
          const dotX = -bw * 0.5 - 1.15 * pmmA;
          const dotY = p0.localYMm * pmmA;
          aCtx.beginPath();
          aCtx.arc(dotX, dotY, Math.max(1.8, 0.34 * pmmA), 0, Math.PI * 2);
          aCtx.fill();
        }
      }

      // Bare 5-pin SRD-05VDC-SL-C sugar-cube PCB relay: centered coil / contact isolation divider + Pin-1 dot
      if (isRelaySrd05) {
        const divX = 0;
        aCtx.save();
        aCtx.lineWidth = Math.max(2.2, 0.34 * pmmA);
        aCtx.beginPath();
        aCtx.moveTo(divX, -bh * 0.46);
        aCtx.lineTo(divX, bh * 0.46);
        aCtx.stroke();
        aCtx.lineWidth = Math.max(1.1, 0.13 * pmmA);
        aCtx.setLineDash([Math.max(2.5, 0.7 * pmmA), Math.max(2.0, 0.55 * pmmA)]);
        aCtx.beginPath();
        aCtx.moveTo(divX + 0.85 * pmmA, -bh * 0.44);
        aCtx.lineTo(divX + 0.85 * pmmA, bh * 0.44);
        aCtx.stroke();
        aCtx.setLineDash([]);
        aCtx.restore();

        if (fp.pads.length > 0) {
          const p0 = fp.pads[0];
          aCtx.fillStyle = palette.silkscreen;
          const dotX = (p0.localXMm + 1.85) * pmmA;
          const dotY = p0.localYMm * pmmA;
          aCtx.beginPath();
          aCtx.arc(dotX, dotY, Math.max(1.8, 0.34 * pmmA), 0, Math.PI * 2);
          aCtx.fill();
        }
      }

      // PCB Connectors (`jst-xh` / `female-header` / `male-servo`): front keying notch + Pin-1 chamfer/dot!
      if (connKind && connKind !== 'screw-tb') {
        const notchW = Math.min(bw * 0.36, 3.6 * pmmA);
        const notchD = Math.min(bh * 0.24, 0.9 * pmmA);
        // Front (+Y) keying notch matching JST-XH latch window / Female Header front bevel / Servo keying!
        aCtx.beginPath();
        aCtx.moveTo(-notchW * 0.5, bh * 0.5);
        aCtx.lineTo(-notchW * 0.5, bh * 0.5 - notchD);
        aCtx.lineTo(notchW * 0.5, bh * 0.5 - notchD);
        aCtx.lineTo(notchW * 0.5, bh * 0.5);
        aCtx.stroke();

        // Bold rear polarizing bar on male servo headers matching 3D rear backwall (-Y)
        if (connKind === 'male-servo') {
          aCtx.lineWidth = Math.max(2.4, 0.36 * pmmA);
          aCtx.beginPath();
          aCtx.moveTo(-bw * 0.46, -bh * 0.45);
          aCtx.lineTo(bw * 0.46, -bh * 0.45);
          aCtx.stroke();
          aCtx.lineWidth = Math.max(1.25, 0.145 * pmmA);
        }

        // Pin-1 corner chamfer + crisp Pin-1 silkscreen dot beside Pad 0
        if (fp.pads.length > 0) {
          const p0 = fp.pads[0];
          const p0Side = p0.localXMm <= 0 ? -1 : 1;
          const cham = Math.min(bw * 0.16, bh * 0.32, 1.15 * pmmA);
          aCtx.beginPath();
          aCtx.moveTo(p0Side * (bw * 0.5 - cham), -bh * 0.5);
          aCtx.lineTo(p0Side * bw * 0.5, -bh * 0.5 + cham);
          aCtx.stroke();

          aCtx.fillStyle = palette.silkscreen;
          const dotX = p0.localXMm * pmmA;
          const dotY = -bh * 0.5 - Math.max(2.4, 0.52 * pmmA);
          aCtx.beginPath();
          aCtx.arc(dotX, dotY, Math.max(1.7, 0.3 * pmmA), 0, Math.PI * 2);
          aCtx.fill();
        }
      }

      // Bold rear metal heatsink bar for TO-220 regulators & power MOSFETs (matches GLB tab at -Z)
      if (isTo220) {
        aCtx.lineWidth = Math.max(2.8, 0.46 * pmmA);
        aCtx.beginPath();
        aCtx.moveTo(-bw * 0.48, -bh * 0.46);
        aCtx.lineTo(bw * 0.48, -bh * 0.46);
        aCtx.stroke();
        aCtx.lineWidth = Math.max(1.25, 0.145 * pmmA);
      }

      // 7-Segment Display bottom-right Decimal Point (DP) orientation mark
      if (isSevenSeg) {
        aCtx.fillStyle = palette.silkscreen;
        aCtx.beginPath();
        aCtx.arc(bw * 0.32, bh * 0.34, Math.max(2.0, 0.42 * pmmA), 0, Math.PI * 2);
        aCtx.fill();
      }

      // DIP IC Pin-1 U-notch & dot oriented automatically to Pin 1 / Pin N edge (DIP-8/14/16/28!)
      if (isDipIcPkg && fp.pads.length >= 4) {
        const pFirst = fp.pads[0];
        const pLast = fp.pads[fp.pads.length - 1];
        const notchMidX = (pFirst.localXMm + pLast.localXMm) * 0.5;
        const notchMidY = (pFirst.localYMm + pLast.localYMm) * 0.5;
        const notchR = Math.max(2.2, 0.85 * pmmA);
        if (Math.abs(notchMidX) >= Math.abs(notchMidY)) {
          const edgeX = notchMidX <= 0 ? -bw * 0.5 : bw * 0.5;
          aCtx.beginPath();
          aCtx.arc(
            edgeX,
            0,
            notchR,
            notchMidX <= 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
            notchMidX <= 0 ? Math.PI * 0.5 : Math.PI * 1.5
          );
          aCtx.stroke();
        } else {
          const edgeY = notchMidY <= 0 ? -bh * 0.5 : bh * 0.5;
          aCtx.beginPath();
          aCtx.arc(
            0,
            edgeY,
            notchR,
            notchMidY <= 0 ? 0 : Math.PI,
            notchMidY <= 0 ? Math.PI : Math.PI * 2
          );
          aCtx.stroke();
        }
        // Pin-1 silkscreen dot anchored cleanly right beside Pin 1 regardless of DIP-8..DIP-28 span!
        aCtx.fillStyle = palette.silkscreen;
        const dotX = (pFirst.localXMm - Math.sign(pFirst.localXMm || -1) * 1.15) * pmmA;
        const dotY = (pFirst.localYMm - Math.sign(pFirst.localYMm || 1) * 1.55) * pmmA;
        aCtx.beginPath();
        aCtx.arc(dotX, dotY, Math.max(1.8, 0.34 * pmmA), 0, Math.PI * 2);
        aCtx.fill();
      }

      // Diode / Zener cathode band silkscreen mark placed strictly on Cathode pad side
      if (fp.glbPath.includes('diode_') && fp.pads.length >= 2) {
        const kPad =
          fp.pads.find(looksLikeCathodePad) ??
          fp.pads.find((p) => p.shape === 'rect') ??
          fp.pads[1];
        const sign = kPad.localXMm >= 0 ? 1 : -1;
        const barX = sign * bw * 0.24;
        aCtx.lineWidth = Math.max(2.4, 0.42 * pmmA);
        aCtx.beginPath();
        aCtx.moveTo(barX, -bh * 0.44);
        aCtx.lineTo(barX, bh * 0.44);
        aCtx.stroke();
      }

      // Crisp '+' polarity mark on 2-pin polarized DC parts (LED, Electrolytic, DC Terminal) & Ø12mm Buzzer!
      if (
        (isBuzzer12mm ||
          (fp.isPolarized &&
            fp.pads.length === 2 &&
            !fp.glbPath.includes('diode_') &&
            fp.catalogId !== 'pcb-header-ac-2pin')) &&
        fp.pads.length >= 2
      ) {
        const posPad =
          fp.pads.find(looksLikeAnodePad) ??
          fp.pads.find((p) => p.shape === 'rect') ??
          fp.pads[0];
        const clearOffsetMm = posPad.diameterMm * 0.5 + (isBuzzer12mm ? 1.05 : 0.85);
        const plusX = posPad.localXMm * pmmA;
        const plusY = (posPad.localYMm - clearOffsetMm) * pmmA;
        const ps = Math.max(2.6, (isBuzzer12mm ? 0.62 : 0.48) * pmmA);
        aCtx.lineWidth = Math.max(1.5, (isBuzzer12mm ? 0.24 : 0.17) * pmmA);
        aCtx.beginPath();
        aCtx.moveTo(plusX - ps, plusY);
        aCtx.lineTo(plusX + ps, plusY);
        aCtx.moveTo(plusX, plusY - ps);
        aCtx.lineTo(plusX, plusY + ps);
        aCtx.stroke();
      }

      aCtx.restore();

      // Upright, collision-avoided, board-margin-clamped designator (NEVER upside-down at 180°!)
      const labelPos = computeUprightSilkscreenLabelPosMm(fp, doc, labelFontMm);
      aCtx.fillStyle = palette.silkscreen;
      aCtx.font = `700 ${fontPx}px Consolas, "JetBrains Mono", monospace`;
      aCtx.textAlign = 'center';
      aCtx.textBaseline = 'middle';
      aCtx.fillText(fp.designator, labelPos.xMm * pxA, labelPos.yMm * pyA);

      // Value silkscreen inside courtyard (visible on Bare PCB Step 0; auto-fitted to rotated width!)
      if (fp.value) {
        const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
        const rotInnerWMm = (isRot90 ? fp.heightMm : fp.widthMm) - 1.3;
        const rotInnerHMm = (isRot90 ? fp.widthMm : fp.heightMm) - 1.2;
        if (rotInnerWMm >= 2.8 && rotInnerHMm >= 2.0) {
          const valText = fp.value.slice(0, 9);
          let valFontPx = Math.max(9, Math.min(18, Math.round((isCompactBoard ? 0.94 : 1.04) * pmmA)));
          aCtx.font = `600 ${valFontPx}px Consolas, "JetBrains Mono", monospace`;
          const maxPx = rotInnerWMm * pxA;
          const measured = aCtx.measureText(valText).width;
          if (measured > maxPx && measured > 1) {
            valFontPx = Math.max(8, Math.floor(valFontPx * (maxPx / measured)));
            aCtx.font = `600 ${valFontPx}px Consolas, "JetBrains Mono", monospace`;
          }
          if (aCtx.measureText(valText).width <= maxPx * 1.08) {
            aCtx.fillStyle = silkSoftColor;
            aCtx.fillText(valText, fp.xMm * pxA, fp.yMm * pyA);
          }
        }
      }

      const ormHalfW = Math.max(1.2, fp.designator.length * labelFontMm * 0.34);
      mCtx.fillStyle = 'rgb(255, 145, 4)';
      mCtx.fillRect(
        (labelPos.xMm - ormHalfW) * pxH,
        (labelPos.yMm - 0.55) * pyH,
        ormHalfW * 2 * pxH,
        1.1 * pyH
      );

      // Flux-style crisp white silkscreen power-net callouts (`GND`, `+5V`, `+12V`, `VIN`) beside headers & terminals
      if (resolvePcbConnectorKind(fp) !== null) {
        const netFontPx = Math.max(9, Math.min(17, Math.round(0.95 * pmmA)));
        aCtx.font = `700 ${netFontPx}px Consolas, "JetBrains Mono", monospace`;
        aCtx.fillStyle = palette.silkscreen;
        aCtx.textAlign = 'center';
        aCtx.textBaseline = 'middle';
        for (const pad of fp.pads) {
          if (!pad.netId) continue;
          const shortNet = pad.netId.slice(0, 6);
          const [bx, by] = getPadBoardMm(fp, pad);
          const lblY = by < heightMm * 0.5 ? by + pad.diameterMm * 0.5 + 1.1 : by - pad.diameterMm * 0.5 - 1.1;
          if (lblY > 1.8 && lblY < heightMm - 2.6 && bx > 2.2 && bx < widthMm - 2.2) {
            aCtx.fillText(shortNet, bx * pxA, lblY * pyA);
          }
        }
      }
    }

    // Compact-board-safe silkscreen title block (cleanly centered between bottom M3 corner holes!)
    const topTitle =
      widthMm < 60
        ? `CIRCUITLOFT 2L · ${matSpec.shortLabel} ${doc.thicknessMm.toFixed(1)}mm`
        : `CIRCUITLOFT PCB STUDIO  ·  2L ${matSpec.shortLabel} ${doc.thicknessMm.toFixed(1)}mm  ·  ${fab.copperOz}oz ${finSpec.shortLabel}`;
    let titlePx = Math.max(11, Math.min(26, Math.round((isCompactBoard ? 1.16 : 1.38) * pmmA)));
    aCtx.fillStyle = palette.silkscreen;
    aCtx.font = `700 ${titlePx}px "Segoe UI", Consolas, monospace`;
    const maxTitlePx = titleAvailMm * pxA;
    const measuredTitle = aCtx.measureText(topTitle).width;
    if (measuredTitle > maxTitlePx && measuredTitle > 1) {
      titlePx = Math.max(9, Math.floor(titlePx * (maxTitlePx / measuredTitle)));
      aCtx.font = `700 ${titlePx}px "Segoe UI", Consolas, monospace`;
    }
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'bottom';
    aCtx.fillText(
      topTitle,
      ((titleLeftMm + titleRightMm) * 0.5) * pxA,
      (heightMm - 1.45) * pyA
    );
  } else {
    // Bottom face (`B.Cu`) mirrored silkscreen legend so it reads left-to-right from underneath!
    const botTitle =
      widthMm < 60
        ? `CIRCUITLOFT · B.Cu · ${finSpec.shortLabel}`
        : `CIRCUITLOFT  ·  B.Cu SOLDER SIDE  ·  ${finSpec.shortLabel} · ${fab.copperOz}oz Cu`;
    let titlePx = Math.max(11, Math.min(24, Math.round((isCompactBoard ? 1.12 : 1.32) * pmmA)));
    aCtx.font = `700 ${titlePx}px "Segoe UI", Consolas, monospace`;
    const maxTitlePx = titleAvailMm * pxA;
    const measuredTitle = aCtx.measureText(botTitle).width;
    if (measuredTitle > maxTitlePx && measuredTitle > 1) {
      titlePx = Math.max(9, Math.floor(titlePx * (maxTitlePx / measuredTitle)));
    }
    aCtx.save();
    aCtx.translate(((titleLeftMm + titleRightMm) * 0.5) * pxA, (heightMm - 1.48) * pyA);
    aCtx.scale(-1, 1);
    aCtx.fillStyle = palette.silkscreen;
    aCtx.font = `700 ${titlePx}px "Segoe UI", Consolas, monospace`;
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'bottom';
    aCtx.fillText(botTitle, 0, 0);
    aCtx.restore();

    const desFontMm = isCompactBoard ? 1.08 : 1.22;
    const desFontPx = Math.max(10, Math.min(22, Math.round(desFontMm * pmmA)));
    aCtx.font = `700 ${desFontPx}px Consolas, monospace`;
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'middle';
    aCtx.fillStyle = silkSoftColor;
    for (const fp of doc.footprints) {
      const labelPos = computeUprightSilkscreenLabelPosMm(fp, doc, desFontMm);
      aCtx.save();
      aCtx.translate(labelPos.xMm * pxA, labelPos.yMm * pyA);
      aCtx.scale(-1, 1);
      aCtx.fillText(fp.designator, 0, 0);
      aCtx.restore();
    }
  }

  // 6. Fast Typed-Array Sobel NormalMap from the 1024px Height Buffer
  // Gently adapt Sobel gradient strength to pixel-per-mm density so raised 45° copper traces
  // stay razor-sharp on compact 40×30 mm boards AND large 160×100 mm boards alike!
  const hImg = hCtx.getImageData(0, 0, hw, hh).data;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = hw;
  normalCanvas.height = hh;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(hw, hh);
  const nOut = nImg.data;
  const densityBoost = Math.min(1.48, Math.max(0.95, Math.sqrt(pmmH / 12.0)));
  const strength = (3.35 * densityBoost) / 255.0;

  for (let y = 0; y < hh; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < hh - 1 ? y + 1 : hh - 1;
    const rowM = ym * hw;
    const row0 = y * hw;
    const rowP = yp * hw;

    for (let x = 0; x < hw; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < hw - 1 ? x + 1 : hw - 1;

      const tl = hImg[(rowM + xm) * 4];
      const tc = hImg[(rowM + x) * 4];
      const tr = hImg[(rowM + xp) * 4];
      const ml = hImg[(row0 + xm) * 4];
      const mr = hImg[(row0 + xp) * 4];
      const bl = hImg[(rowP + xm) * 4];
      const bc = hImg[(rowP + x) * 4];
      const br = hImg[(rowP + xp) * 4];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (row0 + x) * 4;
      nOut[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nOut[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nOut[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nOut[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const aniso = Math.max(1, maxAnisotropy);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.flipY = false;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = aniso;
  albedo.generateMipmaps = true;
  albedo.minFilter = THREE.LinearMipmapLinearFilter;
  albedo.magFilter = THREE.LinearFilter;
  albedo.needsUpdate = true;

  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.flipY = false;
  normal.anisotropy = aniso;
  normal.generateMipmaps = true;
  normal.minFilter = THREE.LinearMipmapLinearFilter;
  normal.magFilter = THREE.LinearFilter;
  normal.needsUpdate = true;

  const orm = new THREE.CanvasTexture(metalCanvas);
  orm.flipY = false;
  orm.anisotropy = aniso;
  orm.generateMipmaps = true;
  orm.minFilter = THREE.LinearMipmapLinearFilter;
  orm.magFilter = THREE.LinearFilter;
  orm.needsUpdate = true;

  return {
    albedo,
    normal,
    orm,
    dispose: () => {
      albedo.dispose();
      normal.dispose();
      orm.dispose();
    },
  };
}

/** Build rounded-rectangle PCB 2D shape with real circular corner mounting holes punched through */
function createPcbBoardShape(
  widthM: number,
  heightM: number,
  cornerRadiusM: number,
  mountingHolesMm: PcbBoardDocument['mountingHolesMm'],
  flipZForTop: boolean
): THREE.Shape {
  const hw = widthM * 0.5;
  const hh = heightM * 0.5;
  const r = Math.min(cornerRadiusM, hw * 0.35, hh * 0.35);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const widthMm = widthM / MM;
  const heightMm = heightM / MM;
  for (const mh of mountingHolesMm) {
    const [wx, wz] = pcbMmToWorldXZ(mh.x, mh.y, widthMm, heightMm);
    const sx = wx;
    const sy = flipZForTop ? -wz : wz;
    const holeR = Math.max(0.4, mh.drillMm * 0.5) * MM;
    const path = new THREE.Path();
    path.absarc(sx, sy, holeR, 0, Math.PI * 2, true);
    shape.holes.push(path);
  }
  return shape;
}

/** Map planar top/bottom ShapeGeometry vertices directly to `[0..1]` PCB canvas UV coordinates (`flipY = false`) */
function applyPlanarPcbUvs(geo: THREE.BufferGeometry, widthM: number, heightM: number): void {
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const hw = widthM * 0.5;
  const hh = heightM * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    uv[i * 2] = (vx + hw) / widthM;
    uv[i * 2 + 1] = (vz + hh) / heightM;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Build ONE shared unit IPC-A-610 concave volcano conical silver solder fillet LatheGeometry (outward normals!) */
function createUnitConicalSolderFilletGeometry(): THREE.LatheGeometry {
  const r0 = 1.0;
  const rl = 0.45;
  // Bottom apex -> top pad base ordering produces strictly outward-facing FrontSide normals!
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.00094),
    new THREE.Vector2(rl * 1.04, -0.0009),
    new THREE.Vector2(rl * 1.24, -0.00072),
    new THREE.Vector2(THREE.MathUtils.lerp(rl, r0, 0.3), -0.00046),
    new THREE.Vector2(THREE.MathUtils.lerp(rl, r0, 0.58), -0.00024),
    new THREE.Vector2(r0 * 0.94, -0.00007),
    new THREE.Vector2(r0, 0.00002),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

/** Build a crisp bent axial or radial tinned-copper PCB lead plunging cleanly into bottom B.Cu solder fillet */
function buildPcbBentLeadGeometry(
  exitLocal: [number, number, number],
  targetX: number,
  axial: boolean,
  leadRadiusM: number,
  boardThicknessM: number
): THREE.TubeGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const [ex, ey, ez] = exitLocal;
  const sign = targetX >= 0 ? 1 : -1;
  const plungeBottom = -(boardThicknessM + 0.00065);

  if (axial) {
    const absExit = Math.abs(ex);
    const absPad = Math.abs(targetX);
    if (absPad >= absExit + 0.00065) {
      const bendR = Math.min(0.00092, (absPad - absExit) * 0.72, Math.max(0.0004, ey * 0.68));
      const pExit = new THREE.Vector3(ex, ey, ez);
      const pPre = new THREE.Vector3(sign * (absPad - bendR), ey, 0);
      const pCorner = new THREE.Vector3(targetX, ey, 0);
      const pPost = new THREE.Vector3(targetX, ey - bendR, 0);
      const pBot = new THREE.Vector3(targetX, plungeBottom, 0);
      if (pExit.distanceTo(pPre) > 1e-5) {
        path.add(new THREE.LineCurve3(pExit, pPre));
      }
      path.add(new THREE.QuadraticBezierCurve3(pPre, pCorner, pPost));
      path.add(new THREE.LineCurve3(pPost, pBot));
    } else {
      const stubX = ex + sign * 0.00055;
      const pExit = new THREE.Vector3(ex, ey, ez);
      const pOut = new THREE.Vector3(stubX, ey, 0);
      const pC1 = new THREE.Vector3(stubX + sign * 0.00035, ey - 0.0011, 0);
      const pC2 = new THREE.Vector3(targetX, 0.001, 0);
      const pIn = new THREE.Vector3(targetX, 0.0002, 0);
      const pBot = new THREE.Vector3(targetX, plungeBottom, 0);
      path.add(new THREE.LineCurve3(pExit, pOut));
      path.add(new THREE.CubicBezierCurve3(pOut, pC1, pC2, pIn));
      path.add(new THREE.LineCurve3(pIn, pBot));
    }
  } else {
    const pExit = new THREE.Vector3(ex, ey, ez);
    if (Math.abs(targetX - ex) < 0.00025) {
      path.add(new THREE.LineCurve3(pExit, new THREE.Vector3(targetX, plungeBottom, 0)));
    } else {
      const entryY = 0.00065;
      const midY = (ey + entryY) * 0.5;
      const pEntry = new THREE.Vector3(targetX, entryY, 0);
      const pC1 = new THREE.Vector3(ex, midY + (ey - entryY) * 0.14, ez * 0.5);
      const pC2 = new THREE.Vector3(targetX, midY - (ey - entryY) * 0.14, 0);
      path.add(new THREE.CubicBezierCurve3(pExit, pC1, pC2, pEntry));
      path.add(new THREE.LineCurve3(pEntry, new THREE.Vector3(targetX, plungeBottom, 0)));
    }
  }

  return new THREE.TubeGeometry(path, 14, leadRadiusM, 6, false);
}

/** Emergency fallback 3D ENIG gold pin header used strictly when a footprint has an empty GLB path or fails to load */
function createProceduralPinHeader3D(
  fp: PcbFootprint,
  boardThicknessM: number,
  envIntensity: number,
  ownedGeos: THREE.BufferGeometry[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = `PinHeader_${fp.designator}`;
  if (fp.pads.length === 0) return group;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of fp.pads) {
    const x = p.localXMm * MM;
    const z = p.localYMm * MM;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const housingW = Math.max(0.00254, maxX - minX + 0.00254);
  const housingD = Math.max(0.00254, maxZ - minZ + 0.00254);
  const housingH = 0.0025;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const housingGeo = new THREE.BoxGeometry(housingW, housingH, housingD);
  ownedGeos.push(housingGeo);
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.54,
    metalness: 0.04,
    envMapIntensity: envIntensity * 0.85,
  });
  const housingMesh = new THREE.Mesh(housingGeo, housingMat);
  housingMesh.position.set(cx, housingH * 0.5, cz);
  housingMesh.castShadow = true;
  housingMesh.receiveShadow = true;
  group.add(housingMesh);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf4c44e,
    roughness: 0.18,
    metalness: 0.96,
    envMapIntensity: envIntensity * 1.4,
  });

  const pinAbove = 0.0062;
  const pinBelow = boardThicknessM + 0.0007;
  const totalPinH = pinAbove + pinBelow;
  const pinGeo = new THREE.BoxGeometry(0.00064, totalPinH, 0.00064);
  ownedGeos.push(pinGeo);

  for (const pad of fp.pads) {
    const pinMesh = new THREE.Mesh(pinGeo, goldMat);
    pinMesh.position.set(pad.localXMm * MM, (pinAbove - pinBelow) * 0.5, pad.localYMm * MM);
    pinMesh.castShadow = true;
    group.add(pinMesh);
  }

  return group;
}

/** Create a subtle grounded drop-shadow quad (FrontSide only -> 100% invisible when orbiting underneath!) */
function createFloatingStudioShadowMesh(widthM: number, heightM: number): THREE.Mesh {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0.0, 'rgba(2, 6, 14, 0.42)');
  grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.22)');
  grad.addColorStop(1.0, 'rgba(2, 6, 14, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(widthM * 1.42, heightM * 1.42);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.0155;
  mesh.renderOrder = -1;
  mesh.name = 'PcbStudioFloorShadow';
  return mesh;
}

/**
 * Create a modern Flux.ai-inspired studio floor engineering grid with smooth radial fade
 * (FrontSide ONLY -> 100% invisible when orbiting underneath to inspect B.Cu solder fillets!).
 */
function createStudioFloorGridMesh(widthM: number, heightM: number, theme: PcbTheme): THREE.Mesh {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const isDark = theme === 'dark';
  const minorStroke = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(51, 65, 85, 0.12)';
  const majorStroke = isDark ? 'rgba(203, 213, 225, 0.24)' : 'rgba(30, 41, 59, 0.20)';

  const cells = 32;
  const step = size / cells;
  for (let i = 0; i <= cells; i++) {
    const p = i * step;
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? majorStroke : minorStroke;
    ctx.lineWidth = isMajor ? 1.25 : 0.75;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Soft radial alpha mask so grid fades seamlessly into the dark charcoal studio backdrop
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.12,
    size * 0.5,
    size * 0.5,
    size * 0.49
  );
  fade.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  fade.addColorStop(0.62, 'rgba(255, 255, 255, 0.65)');
  fade.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const span = Math.max(widthM, heightM) * 3.8 + 0.14;
  const geo = new THREE.PlaneGeometry(span, span);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: isDark ? 0.78 : 0.55,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.0168;
  mesh.renderOrder = -2;
  mesh.name = 'PcbStudioFloorGrid';
  return mesh;
}

/** Resolve authentic 5mm LED color from catalogId or value string */
function resolvePcbLedColor(fp: PcbFootprint): LedColorId {
  const dev = getCatalogDevice(fp.catalogId);
  if (dev?.defaultParams15?.ledColor) return dev.defaultParams15.ledColor;
  const low = `${fp.catalogId} ${fp.value} ${fp.partNumber}`.toLowerCase();
  if (low.includes('green')) return 'green';
  if (low.includes('blue')) return 'blue';
  if (low.includes('yellow') || low.includes('amber')) return 'yellow';
  if (low.includes('white')) return 'white';
  return 'red';
}

const PCB_IGPU_PATTERN =
  /intel.*(uhd|hd graphics|iris|gma|xe)|swiftshader|llvmpipe|microsoft basic|software|mali|adreno|angle.*d3d11.*intel/i;

function detectPcbGpuRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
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

const ELECTROLYTIC_SLEEVE_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

function createElectrolyticSleeveTexture(
  rawValue: string,
  maxAniso: number
): THREE.CanvasTexture | null {
  const label = rawValue.replace(/\s+/g, ' ').trim() || '100 µF';
  const cached = ELECTROLYTIC_SLEEVE_TEX_CACHE.get(label);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Authentic deep-navy Nichicon/Rubycon PVC shrink-sleeve base
  ctx.fillStyle = '#101d35';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle metallic gradient sheen across sleeve height
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, 'rgba(255,255,255,0.10)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Crisp silver negative (−) polarity stripe on one side
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(24, 0, 62, canvas.height);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const cy of [54, 128, 202]) {
    ctx.fillText('−', 55, cy);
  }

  // Dynamic white printed component value + temp rating (never hardcoded 470µF 25V!)
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label.slice(0, 14), 296, 108);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('105°C  CIRCUITLOFT', 296, 152);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  ELECTROLYTIC_SLEEVE_TEX_CACHE.set(label, tex);
  return tex;
}

export class PcbEngine3D {
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;

  private pmrem: THREE.PMREMGenerator | null = null;
  private envMaps: Partial<Record<PcbTheme, THREE.Texture>> = {};

  private keyLight: THREE.DirectionalLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private underLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;

  private boardRoot = new THREE.Group();
  private boardSubstrateGroup = new THREE.Group();
  private componentsGroup = new THREE.Group();
  private solderRootGroup = new THREE.Group();
  private xrayGroup = new THREE.Group();
  private highlightGroup = new THREE.Group();
  private floorShadowMesh: THREE.Mesh | null = null;
  private floorGridMesh: THREE.Mesh | null = null;

  private coreSlabMat: THREE.MeshStandardMaterial | null = null;
  private finishHardwareMats: THREE.MeshStandardMaterial[] = [];
  private topFaceMat: THREE.MeshPhysicalMaterial | null = null;
  private botFaceMat: THREE.MeshPhysicalMaterial | null = null;
  private bakedTop: BakedSideTextures | null = null;
  private bakedBot: BakedSideTextures | null = null;

  private footprintRigs: FootprintInstanceRig[] = [];
  private rigByFootprintId = new Map<string, FootprintInstanceRig>();
  private solderPadSpecs: SolderPadInstanceSpec[] = [];
  private solderFilletsInstanced: THREE.InstancedMesh | null = null;
  private solderTipsInstanced: THREE.InstancedMesh | null = null;
  private readonly solderDummy = new THREE.Object3D();
  private highlightPulseMats: THREE.MeshBasicMaterial[] = [];
  private dropGuideLines: THREE.LineSegments | null = null;
  private dropGuideMat: THREE.LineBasicMaterial | null = null;

  private currentDoc: PcbBoardDocument | null = null;
  private boardBuilt = false;
  private lastFootprintsSig = '';
  private fullBoardMode = true;
  private currentAssemblyStep = 0;
  private currentPreset: PcbCameraPreset = 'hero';
  private theme: PcbTheme = 'dark';
  private copperXray = false;
  private buildSeq = 0;
  private maxAniso = 8;
  private isLowPowerGpu = false;
  private maxDpr = 1.75;
  private stationaryDpr = 1;
  private activeDpr = 1;
  private drsActive = false;
  private drsRestoreTimer: number | null = null;
  private isOrbitDragging = false;
  private shadowDirty = true;
  private wasDropping = false;
  private lastDropShadowMs = 0;

  private cameraAnim: SphericalCameraAnim | null = null;
  private readonly tmpSph = new THREE.Spherical();
  private readonly tmpVec = new THREE.Vector3();
  private pulseClock = 0;
  private pulseUntilTime = 0;
  private needsRender = true;
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private mounted = false;

  /** Mount the dedicated 3D PCB WebGL2 engine into a DOM container */
  mount(container: HTMLElement, initialTheme: PcbTheme = 'dark'): void {
    if (this.mounted) {
      this.dispose();
    }
    this.container = container;
    this.theme = initialTheme;
    this.mounted = true;

    const width = Math.max(container.clientWidth, 160);
    const height = Math.max(container.clientHeight, 120);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const gpuRenderer = detectPcbGpuRenderer(gl);
    this.isLowPowerGpu = PCB_IGPU_PATTERN.test(gpuRenderer);
    this.maxDpr = this.isLowPowerGpu ? 1.35 : 1.75;
    this.stationaryDpr = Number(Math.min(window.devicePixelRatio || 1, this.maxDpr).toFixed(2));
    this.activeDpr = this.stationaryDpr;
    this.drsActive = false;
    this.isOrbitDragging = false;

    // Smart iGPU-aware DPR (1.35x on iGPU, 1.75x on discrete) + on-demand shadow map baking (0 shadow passes on orbit!)
    renderer.setPixelRatio(this.activeDpr);
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = PCB_THEME_STYLE[initialTheme].exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = this.isLowPowerGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;
    const hwAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = this.isLowPowerGpu ? Math.min(4, hwAniso) : Math.min(8, hwAniso);
    this.shadowDirty = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PCB_THEME_STYLE[initialTheme].bgHex);
    this.scene = scene;

    // Pro Softbox + Negative-Fill HDRI lighting (same studio cyclorama as Phase 27/33!)
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    this.pmrem = pmrem;
    scene.environment = this.ensureThemeEnv(initialTheme);

    const style = PCB_THEME_STYLE[initialTheme];
    const keyLight = new THREE.DirectionalLight(0xfff6ea, style.keyIntensity);
    keyLight.position.set(-0.14, 0.24, 0.16);
    keyLight.castShadow = true;
    const shadowSize = this.isLowPowerGpu ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 0.02;
    keyLight.shadow.camera.far = 0.9;
    keyLight.shadow.camera.left = -0.09;
    keyLight.shadow.camera.right = 0.09;
    keyLight.shadow.camera.top = 0.09;
    keyLight.shadow.camera.bottom = -0.09;
    keyLight.shadow.bias = -0.00018;
    keyLight.shadow.normalBias = 0.00045;
    keyLight.shadow.radius = 1.8;
    scene.add(keyLight);
    this.keyLight = keyLight;

    const fillLight = new THREE.DirectionalLight(0xcfe0fa, style.fillIntensity);
    fillLight.position.set(0.22, 0.14, 0.15);
    scene.add(fillLight);
    this.fillLight = fillLight;

    const rimLight = new THREE.DirectionalLight(0x90c8ff, style.rimIntensity);
    rimLight.position.set(0.11, 0.18, -0.24);
    scene.add(rimLight);
    this.rimLight = rimLight;

    // Dedicated underside inspection bounce light so bottom B.Cu traces & silver solder fillets gleam!
    const underLight = new THREE.DirectionalLight(0xeef5ff, style.underIntensity);
    underLight.position.set(0.08, -0.26, 0.14);
    scene.add(underLight);
    this.underLight = underLight;

    const hemiLight = new THREE.HemisphereLight(0xc8daf0, 0x263246, style.hemiIntensity);
    scene.add(hemiLight);
    this.hemiLight = hemiLight;

    // Scene hierarchy
    this.boardRoot = new THREE.Group();
    this.boardRoot.name = 'PcbBoardRoot';
    this.boardSubstrateGroup = new THREE.Group();
    this.boardSubstrateGroup.name = 'PcbSubstrate';
    this.componentsGroup = new THREE.Group();
    this.componentsGroup.name = 'PcbComponents';
    this.solderRootGroup = new THREE.Group();
    this.solderRootGroup.name = 'PcbBottomSolderFillets';
    this.xrayGroup = new THREE.Group();
    this.xrayGroup.name = 'PcbCopperXray';
    this.highlightGroup = new THREE.Group();
    this.highlightGroup.name = 'PcbStepHighlight';
    this.boardRoot.add(
      this.boardSubstrateGroup,
      this.componentsGroup,
      this.solderRootGroup,
      this.xrayGroup,
      this.highlightGroup
    );
    scene.add(this.boardRoot);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.002, 4.0);
    camera.position.set(0.07, 0.105, 0.115);
    this.camera = camera;

    // Unrestricted 360° OrbitControls so 'bottom' flips smoothly underneath!
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.minDistance = 0.02;
    controls.maxDistance = 0.65;
    controls.minPolarAngle = 0.01;
    controls.maxPolarAngle = Math.PI - 0.01;
    controls.target.set(0, 0, 0);
    controls.addEventListener('change', () => {
      this.requestRender();
    });
    controls.addEventListener('start', () => {
      this.isOrbitDragging = true;
      this.cameraAnim = null;
      this.enterDrsMode();
      this.requestRender();
    });
    controls.addEventListener('end', () => {
      this.isOrbitDragging = false;
      this.scheduleDrsRestore(100);
      this.requestRender();
    });
    controls.update();
    this.controls = controls;
    renderer.domElement.addEventListener('wheel', this.onWheelDrs, { passive: true });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Pre-fetch manifest so asset pin metadata is ready
    void AssetLoader.loadManifest();

    if (this.currentDoc) {
      this.rebuildFromDocument(this.currentDoc, true);
    }

    this.lastFrameTs = performance.now();
    this.requestRender();
    this.startLoop();
  }

  /** Rebuild dynamic 3D FR-4 board, 2048px copper textures, plated pads, vias & real GLB components */
  setDocument(doc: PcbBoardDocument): void {
    // Fast O(1) guard: skip redundant full rebuild when React re-syncs the exact same document reference
    // (critical so stepping through assembly 0 -> 1 -> ... -> N triggers smooth +28mm spring drop-in!)
    if (this.mounted && this.boardBuilt && this.currentDoc === doc) {
      return;
    }

    const prevDoc = this.currentDoc;
    const isFirstDoc = !prevDoc || !this.boardBuilt;
    const prevSizeChanged =
      !prevDoc ||
      Math.abs(prevDoc.widthMm - doc.widthMm) > 0.05 ||
      Math.abs(prevDoc.heightMm - doc.heightMm) > 0.05 ||
      Math.abs((prevDoc.thicknessMm || 1.6) - (doc.thicknessMm || 1.6)) > 0.05;

    const nextFpSig = this.computeFootprintsSignature(doc);
    const footprintsUnchanged =
      !isFirstDoc && !prevSizeChanged && nextFpSig === this.lastFootprintsSig;

    this.currentDoc = doc;

    const maxStep = this.getMaxAssemblyStep(doc);
    if (this.fullBoardMode) {
      this.currentAssemblyStep = maxStep;
    } else if (this.currentAssemblyStep > maxStep) {
      this.currentAssemblyStep = maxStep;
    }

    if (!this.mounted || !this.scene) return;

    if (footprintsUnchanged) {
      // Zero-flicker instant surface update for Soldermask swatch, GND Pour toggle, or trace edits!
      this.rebuildBoardSurfaceOnly(doc);
      return;
    }

    this.lastFootprintsSig = nextFpSig;
    this.rebuildFromDocument(doc, isFirstDoc || prevSizeChanged);
  }

  /**
   * Pure 3D Output Mode (Phase 55 default): render 100% of finished components seated flush
   * on the board with gleaming bottom solder fillets immediately — zero drop-in animation and
   * zero cyan step-highlight clutter.
   */
  showFullBoard(): void {
    this.fullBoardMode = true;
    const maxStep = this.currentDoc ? this.getMaxAssemblyStep(this.currentDoc) : 0;
    this.currentAssemblyStep = maxStep;
    if (!this.mounted || !this.currentDoc) return;
    this.applyAssemblyStepState(maxStep, maxStep);
    this.clearHighlightGroup();
    this.invalidateShadows();
  }

  /** Capture a crisp PNG snapshot of the current 3D PCB Output canvas */
  capturePngDataUrl(): string | null {
    if (!this.mounted || !this.renderer || !this.scene || !this.camera) return null;
    if (this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;
    try {
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  isFullBoardMode(): boolean {
    return this.fullBoardMode;
  }

  /**
   * Backwards-compatible step control API (used by automated regression tests).
   * Interactive PCB Studio UI uses `showFullBoard()` for pure 3D Output rendering.
   */
  setAssemblyStep(stepIndex: number): void {
    this.fullBoardMode = false;
    const maxStep = this.currentDoc ? this.getMaxAssemblyStep(this.currentDoc) : Math.max(0, stepIndex);
    const clamped = Math.max(0, Math.min(maxStep, Math.round(stepIndex)));
    const prevStep = this.currentAssemblyStep;
    this.currentAssemblyStep = clamped;

    if (!this.mounted || !this.currentDoc) return;
    this.applyAssemblyStepState(clamped, prevStep);
    this.rebuildActiveHighlight();
    this.pulseUntilTime = this.pulseClock + 3.8;
    this.invalidateShadows();
  }

  /** Switch dark / light studio lighting & Pro Softbox HDRI */
  setTheme(theme: PcbTheme): void {
    this.theme = theme;
    if (!this.mounted || !this.scene || !this.renderer) return;

    const style = PCB_THEME_STYLE[theme];
    this.scene.background = new THREE.Color(style.bgHex);
    this.scene.environment = this.ensureThemeEnv(theme);
    this.renderer.toneMappingExposure = style.exposure;

    if (this.keyLight) this.keyLight.intensity = style.keyIntensity;
    if (this.fillLight) this.fillLight.intensity = style.fillIntensity;
    if (this.rimLight) this.rimLight.intensity = style.rimIntensity;
    if (this.underLight) this.underLight.intensity = style.underIntensity;
    if (this.hemiLight) this.hemiLight.intensity = style.hemiIntensity;

    updateSubtreeEnvIntensity(this.boardRoot, style.envIntensity);
    if (this.topFaceMat) this.topFaceMat.envMapIntensity = style.envIntensity * 1.25;
    if (this.botFaceMat) this.botFaceMat.envMapIntensity = style.envIntensity * 1.25;
    if (this.copperXray) {
      this.applyCopperXrayVisuals();
    }
    if (this.floorGridMesh && this.scene && this.currentDoc) {
      this.scene.remove(this.floorGridMesh);
      disposeObjectSubtree(this.floorGridMesh, { disposeGeometries: true, disposeTextures: true });
      this.floorGridMesh = createStudioFloorGridMesh(
        Math.max(20, this.currentDoc.widthMm || 80) * MM,
        Math.max(20, this.currentDoc.heightMm || 55) * MM,
        theme
      );
      this.scene.add(this.floorGridMesh);
    }
    this.invalidateShadows();
  }

  /** Smoothly orbit camera along a spherical arc to Hero 3/4, Top, Bottom (underside), or Side macro */
  setCameraPreset(preset: PcbCameraPreset): void {
    this.currentPreset = preset;
    if (!this.mounted || !this.camera || !this.controls) return;
    const { pos, target } = this.computePresetCamera(preset);
    const startSph = new THREE.Spherical().setFromVector3(
      this.camera.position.clone().sub(this.controls.target)
    );
    const endSph = new THREE.Spherical().setFromVector3(pos.clone().sub(target));
    // Shortest angular path around theta
    let dTheta = endSph.theta - startSph.theta;
    while (dTheta > Math.PI) dTheta -= Math.PI * 2;
    while (dTheta < -Math.PI) dTheta += Math.PI * 2;
    endSph.theta = startSph.theta + dTheta;

    // Skip no-op animation when camera is already settled at this preset
    if (
      Math.abs(endSph.radius - startSph.radius) < 1e-4 &&
      Math.abs(endSph.phi - startSph.phi) < 1e-3 &&
      Math.abs(endSph.theta - startSph.theta) < 1e-3 &&
      this.controls.target.distanceTo(target) < 1e-4
    ) {
      this.cameraAnim = null;
      return;
    }

    this.cameraAnim = {
      startSph,
      endSph,
      startTarget: this.controls.target.clone(),
      endTarget: target,
      elapsed: 0,
      duration: 0.52,
    };
    this.requestRender();
  }

  /** Toggle semi-transparent Copper X-Ray view revealing Top red (`F.Cu`) & Bottom blue (`B.Cu`) layers */
  setShowCopperXray(enabled: boolean): void {
    this.copperXray = enabled;
    this.needsRender = true;
    if (!this.mounted) return;
    this.applyCopperXrayVisuals();
    this.invalidateShadows();
    this.requestRender();
  }

  /** Expose render-dirty state for deterministic verification tests */
  isRenderPending(): boolean {
    return this.needsRender;
  }

  getAssemblyStep(): number {
    return this.currentAssemblyStep;
  }

  getCameraPreset(): PcbCameraPreset {
    return this.currentPreset;
  }

  isCopperXrayEnabled(): boolean {
    return this.copperXray;
  }

  /** Cleanly tear down WebGL2 resources, textures, observers & animation loop */
  dispose(): void {
    this.mounted = false;
    this.buildSeq++;

    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    this.drsActive = false;
    this.isOrbitDragging = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('wheel', this.onWheelDrs);
    }

    this.clearBoardScene();

    this.envMaps.dark?.dispose();
    this.envMaps.light?.dispose();
    this.envMaps = {};
    this.pmrem?.dispose();
    this.pmrem = null;

    this.controls?.dispose();
    this.controls = null;

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.container = null;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Internal Board & Component Builders
  // ───────────────────────────────────────────────────────────────────────────

  private ensureThemeEnv(theme: PcbTheme): THREE.Texture {
    let tex = this.envMaps[theme];
    if (!tex && this.pmrem) {
      tex = createStudioSoftboxEnv(this.pmrem, theme);
      this.envMaps[theme] = tex;
    }
    return tex!;
  }

  private getMaxAssemblyStep(doc: PcbBoardDocument): number {
    if (doc.assemblySteps.length > 0) {
      return Math.max(0, doc.assemblySteps.length - 1);
    }
    return doc.footprints.length;
  }

  private getStepOrderMap(doc: PcbBoardDocument): Map<string, number> {
    const map = new Map<string, number>();
    for (const step of doc.assemblySteps) {
      if (step.footprintId && step.stepNumber > 0) {
        map.set(step.footprintId, step.stepNumber);
      }
    }
    let nextStep = map.size + 1;
    for (const fp of doc.footprints) {
      if (!map.has(fp.id)) {
        map.set(fp.id, nextStep++);
      }
    }
    return map;
  }

  private computeFootprintsSignature(doc: PcbBoardDocument): string {
    const fpParts = doc.footprints.map(
      (f) =>
        `${f.id}:${f.catalogId}:${f.glbPath}:${resolvePcbConnectorKind(f) ?? ''}:${f.packageName}:${f.xMm}:${f.yMm}:${f.rotationDeg}:${f.value}:${f.pads.length}`
    );
    const stepParts = doc.assemblySteps.map((s) => `${s.stepNumber}:${s.footprintId ?? ''}`);
    const viaParts = doc.vias.map((v) => `${v.xMm.toFixed(2)},${v.yMm.toFixed(2)},${v.diameterMm.toFixed(2)}`);
    const holeParts = doc.mountingHolesMm.map((h) => `${h.x.toFixed(2)},${h.y.toFixed(2)},${h.drillMm.toFixed(2)}`);
    const cr = getPcbCornerRadiusMm(doc).toFixed(2);
    return `${fpParts.join('|')}#${stepParts.join(',')}#v:${viaParts.join(';')}#h:${holeParts.join(';')}#cr:${cr}`;
  }

  /** Sync substrate core material, exposed pad/via surface finish & copper relief normal scale */
  private applyFabSpecMaterials(doc: PcbBoardDocument): void {
    const fab = getPcbFabSpec(doc);
    const matSpec = PCB_MATERIAL_SPECS[fab.material];
    const finSpec = PCB_FINISH_SPECS[fab.surfaceFinish];
    const normalScale = fab.copperOz >= 2 ? 1.52 : fab.copperOz <= 0.5 ? 0.96 : 1.22;

    if (this.coreSlabMat) {
      this.coreSlabMat.color.set(matSpec.edgeHex);
      if (fab.material === 'aluminum-mcpcb') {
        this.coreSlabMat.metalness = 0.82;
        this.coreSlabMat.roughness = 0.3;
      } else if (fab.material === 'rogers-ro4350b') {
        this.coreSlabMat.metalness = 0.04;
        this.coreSlabMat.roughness = 0.52;
      } else {
        this.coreSlabMat.metalness = 0.02;
        this.coreSlabMat.roughness = 0.62;
      }
      this.coreSlabMat.needsUpdate = true;
    }

    for (const mat of this.finishHardwareMats) {
      mat.color.set(finSpec.padHex);
      mat.roughness = finSpec.roughness;
      mat.metalness = finSpec.metalness;
      mat.needsUpdate = true;
    }

    if (this.topFaceMat) {
      this.topFaceMat.normalScale.set(normalScale, normalScale);
    }
    if (this.botFaceMat) {
      this.botFaceMat.normalScale.set(normalScale, normalScale);
    }
  }

  /** Fast zero-flicker update of Top/Bottom copper textures, fab finish/material, soldermask & Copper X-Ray only */
  private rebuildBoardSurfaceOnly(doc: PcbBoardDocument): void {
    const thicknessM = Math.max(0.6, doc.thicknessMm || 1.6) * MM;
    const palette = PCB_SOLDERMASK_PALETTES[doc.soldermask] ?? PCB_SOLDERMASK_PALETTES.green;

    const nextTop = bakePcbSideTextures(doc, 'F.Cu', this.maxAniso);
    const nextBot = bakePcbSideTextures(doc, 'B.Cu', this.maxAniso);

    this.bakedTop?.dispose();
    this.bakedBot?.dispose();
    this.bakedTop = nextTop;
    this.bakedBot = nextBot;

    if (this.topFaceMat) {
      this.topFaceMat.map = nextTop.albedo;
      this.topFaceMat.normalMap = nextTop.normal;
      this.topFaceMat.roughnessMap = nextTop.orm;
      this.topFaceMat.metalnessMap = nextTop.orm;
      this.topFaceMat.clearcoat = palette.clearcoat;
      this.topFaceMat.clearcoatRoughness = palette.clearcoatRoughness;
      this.topFaceMat.needsUpdate = true;
    }
    if (this.botFaceMat) {
      this.botFaceMat.map = nextBot.albedo;
      this.botFaceMat.normalMap = nextBot.normal;
      this.botFaceMat.roughnessMap = nextBot.orm;
      this.botFaceMat.metalnessMap = nextBot.orm;
      this.botFaceMat.clearcoat = palette.clearcoat;
      this.botFaceMat.clearcoatRoughness = palette.clearcoatRoughness;
      this.botFaceMat.needsUpdate = true;
    }
    this.applyFabSpecMaterials(doc);

    disposeObjectSubtree(this.xrayGroup, { disposeGeometries: true, disposeTextures: false });
    this.xrayGroup.clear();
    this.buildCopperXrayOverlay(doc, thicknessM);
    this.applyCopperXrayVisuals();
    this.invalidateShadows();
  }

  private clearBoardScene(): void {
    this.boardBuilt = false;
    this.bakedTop?.dispose();
    this.bakedTop = null;
    this.bakedBot?.dispose();
    this.bakedBot = null;

    disposeObjectSubtree(this.boardSubstrateGroup, { disposeGeometries: true, disposeTextures: true });
    this.boardSubstrateGroup.clear();

    for (const rig of this.footprintRigs) {
      // Dispose cloned materials without touching AssetLoader's shared GLB geometries,
      // then explicitly dispose dynamic bent leads & procedural pin-header geometries!
      disposeObjectSubtree(rig.rootGroup, { disposeGeometries: false, disposeTextures: false });
      for (const geo of rig.ownedGeos) {
        geo.dispose();
      }
      rig.ownedGeos.length = 0;
    }
    this.componentsGroup.clear();
    if (this.solderFilletsInstanced) {
      this.solderRootGroup.remove(this.solderFilletsInstanced);
      this.solderFilletsInstanced.geometry.dispose();
      (this.solderFilletsInstanced.material as THREE.Material).dispose();
      this.solderFilletsInstanced.dispose();
      this.solderFilletsInstanced = null;
    }
    if (this.solderTipsInstanced) {
      this.solderRootGroup.remove(this.solderTipsInstanced);
      this.solderTipsInstanced.geometry.dispose();
      (this.solderTipsInstanced.material as THREE.Material).dispose();
      this.solderTipsInstanced.dispose();
      this.solderTipsInstanced = null;
    }
    this.solderRootGroup.clear();
    this.solderPadSpecs = [];
    this.footprintRigs = [];
    this.rigByFootprintId.clear();

    disposeObjectSubtree(this.xrayGroup, { disposeGeometries: true, disposeTextures: false });
    this.xrayGroup.clear();

    this.clearHighlightGroup();

    if (this.floorShadowMesh && this.scene) {
      this.scene.remove(this.floorShadowMesh);
      disposeObjectSubtree(this.floorShadowMesh, { disposeGeometries: true, disposeTextures: true });
      this.floorShadowMesh = null;
    }
    if (this.floorGridMesh && this.scene) {
      this.scene.remove(this.floorGridMesh);
      disposeObjectSubtree(this.floorGridMesh, { disposeGeometries: true, disposeTextures: true });
      this.floorGridMesh = null;
    }

    this.coreSlabMat = null;
    this.finishHardwareMats = [];
    this.topFaceMat = null;
    this.botFaceMat = null;
  }

  private clearHighlightGroup(): void {
    disposeObjectSubtree(this.highlightGroup, { disposeGeometries: true, disposeTextures: false });
    this.highlightGroup.clear();
    this.highlightPulseMats = [];
    this.dropGuideLines = null;
    this.dropGuideMat = null;
  }

  private rebuildFromDocument(doc: PcbBoardDocument, resetCamera: boolean): void {
    const seq = ++this.buildSeq;
    this.clearBoardScene();

    const widthM = Math.max(20, doc.widthMm || 80) * MM;
    const heightM = Math.max(20, doc.heightMm || 55) * MM;
    const thicknessM = Math.max(0.6, doc.thicknessMm || 1.6) * MM;
    const topY = thicknessM * 0.5;
    const botY = -thicknessM * 0.5;
    const cornerR = getPcbCornerRadiusMm(doc) * MM;
    const style = PCB_THEME_STYLE[this.theme];
    const palette = PCB_SOLDERMASK_PALETTES[doc.soldermask] ?? PCB_SOLDERMASK_PALETTES.green;

    // Fit directional shadow frustum tightly to board extents for crisp millimeter shadows
    if (this.keyLight) {
      const halfSpan = Math.max(widthM, heightM) * 0.78 + 0.025;
      this.keyLight.shadow.camera.left = -halfSpan;
      this.keyLight.shadow.camera.right = halfSpan;
      this.keyLight.shadow.camera.top = halfSpan;
      this.keyLight.shadow.camera.bottom = -halfSpan;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    }

    // 1. Chamfered FR-4 Fiberglass Core Slab (`#c7b07b`) with real drilled M3 mounting holes
    const bevel = Math.min(0.00014, thicknessM * 0.1);
    const coreShape = createPcbBoardShape(widthM, heightM, cornerR, doc.mountingHolesMm, true);
    const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
      depth: Math.max(0.0002, thicknessM - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 18,
    });
    coreGeo.rotateX(-Math.PI / 2);
    coreGeo.computeBoundingBox();
    if (coreGeo.boundingBox) {
      const midY = (coreGeo.boundingBox.min.y + coreGeo.boundingBox.max.y) * 0.5;
      coreGeo.translate(0, -midY, 0);
    }

    const coreMat = new THREE.MeshStandardMaterial({
      name: 'Mat_PCB_FR4_Core',
      color: 0xc7b07b,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: style.envIntensity * 0.9,
      side: THREE.FrontSide,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    coreMesh.name = 'PCB_FR4_Core';
    this.boardSubstrateGroup.add(coreMesh);
    this.coreSlabMat = coreMat;

    // 2. Dynamic 2048px Top (F.Cu) & Bottom (B.Cu) Copper + Normal + ORM Textures
    this.bakedTop = bakePcbSideTextures(doc, 'F.Cu', this.maxAniso);
    this.bakedBot = bakePcbSideTextures(doc, 'B.Cu', this.maxAniso);

    const topGeo = new THREE.ShapeGeometry(coreShape, 18);
    topGeo.rotateX(-Math.PI / 2);
    applyPlanarPcbUvs(topGeo, widthM, heightM);

    const topMat = new THREE.MeshPhysicalMaterial({
      name: 'Mat_PCB_Top_FCu',
      map: this.bakedTop.albedo,
      normalMap: this.bakedTop.normal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.bakedTop.orm,
      metalnessMap: this.bakedTop.orm,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: palette.clearcoat,
      clearcoatRoughness: palette.clearcoatRoughness,
      envMapIntensity: style.envIntensity * 1.25,
      side: THREE.FrontSide,
    });
    const topMesh = new THREE.Mesh(topGeo, topMat);
    topMesh.position.y = topY + 0.000025;
    topMesh.receiveShadow = true;
    topMesh.name = 'PCB_Top_FCu';
    this.boardSubstrateGroup.add(topMesh);
    this.topFaceMat = topMat;

    const botShape = createPcbBoardShape(widthM, heightM, cornerR, doc.mountingHolesMm, false);
    const botGeo = new THREE.ShapeGeometry(botShape, 18);
    botGeo.rotateX(Math.PI / 2);
    applyPlanarPcbUvs(botGeo, widthM, heightM);

    const botMat = new THREE.MeshPhysicalMaterial({
      name: 'Mat_PCB_Bottom_BCu',
      map: this.bakedBot.albedo,
      normalMap: this.bakedBot.normal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.bakedBot.orm,
      metalnessMap: this.bakedBot.orm,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: palette.clearcoat,
      clearcoatRoughness: palette.clearcoatRoughness,
      envMapIntensity: style.envIntensity * 1.25,
      side: THREE.FrontSide,
    });
    const botMesh = new THREE.Mesh(botGeo, botMat);
    botMesh.position.y = botY - 0.000025;
    botMesh.receiveShadow = true;
    botMesh.name = 'PCB_Bottom_BCu';
    this.boardSubstrateGroup.add(botMesh);
    this.botFaceMat = botMat;

    // 3. Physical 3D Metallic Plated Mounting Barrels, Surface-Finish Pad Collars & Via Rings
    this.buildPhysicalCopperHardware(doc, thicknessM, style.envIntensity);
    this.applyFabSpecMaterials(doc);

    // 4. Instanced Copper X-Ray 3D Overlay Layer (3 draw calls total!)
    this.buildCopperXrayOverlay(doc, thicknessM);

    // 5. Modern Flux-style FrontSide-only studio floor grid + soft contact shadow (zero underside occlusion!)
    if (this.scene) {
      this.floorGridMesh = createStudioFloorGridMesh(widthM, heightM, this.theme);
      this.scene.add(this.floorGridMesh);
      this.floorShadowMesh = createFloatingStudioShadowMesh(widthM, heightM);
      this.scene.add(this.floorShadowMesh);
    }

    // 6. Create footprint rig carriers + 2 shared InstancedMeshes for ALL bottom SAC305 solder fillets & clipped tips (~640 -> 2 draws!)
    if (doc.footprints.length > 0) {
      const stepMap = this.getStepOrderMap(doc);
      const padSpecs: SolderPadInstanceSpec[] = [];

      for (const fp of doc.footprints) {
        const [wx, wz] = pcbMmToWorldXZ(fp.xMm, fp.yMm, doc.widthMm, doc.heightMm);
        const rotY = -THREE.MathUtils.degToRad(fp.rotationDeg);

        const rootGroup = new THREE.Group();
        rootGroup.name = `PcbFootprint_${fp.designator}`;
        rootGroup.position.set(wx, topY, wz);
        rootGroup.rotation.y = rotY;

        const animGroup = new THREE.Group();
        animGroup.name = `PcbFootprintAnim_${fp.designator}`;
        rootGroup.add(animGroup);
        this.componentsGroup.add(rootGroup);

        const solderStartIdx = padSpecs.length;
        for (const pad of fp.pads) {
          // True SMD pads (`drillMm <= 0.01`) have ZERO underside B.Cu through-hole solder cones!
          if (isSmdPad(pad)) continue;
          const [bx, by] = getPadBoardMm(fp, pad);
          const [padWx, padWz] = pcbMmToWorldXZ(bx, by, doc.widthMm, doc.heightMm);
          const baseR = Math.max(0.00052, pad.diameterMm * 0.44 * MM);
          const leadR = Math.max(0.00022, pad.drillMm * 0.34 * MM);
          padSpecs.push({ wx: padWx, botY, wz: padWz, baseR, leadR });
        }
        const solderCount = padSpecs.length - solderStartIdx;

        const stepNumber = stepMap.get(fp.id) ?? 1;
        const rig: FootprintInstanceRig = {
          footprint: fp,
          stepNumber,
          rootGroup,
          animGroup,
          solderStartIdx,
          solderCount,
          ownedGeos: [],
          dropOffsetY: 0,
          dropVelocityY: 0,
          dropTargetY: 0,
          solderScale: 0,
          solderTargetScale: 0,
          visible: false,
          loaded: false,
        };
        this.footprintRigs.push(rig);
        this.rigByFootprintId.set(fp.id, rig);
      }

      this.solderPadSpecs = padSpecs;
      if (padSpecs.length > 0) {
        const solderMat = new THREE.MeshStandardMaterial({
          name: 'Mat_SAC305_Silver_Solder',
          color: 0xeef3f8,
          metalness: 0.97,
          roughness: 0.11,
          envMapIntensity: style.envIntensity * 1.55,
        });
        const leadTipMat = new THREE.MeshStandardMaterial({
          name: 'Mat_Clipped_Lead_Tip',
          color: 0xdce4ee,
          metalness: 0.95,
          roughness: 0.18,
          envMapIntensity: style.envIntensity * 1.35,
        });

        const unitFilletGeo = createUnitConicalSolderFilletGeometry();
        const filletsInst = new THREE.InstancedMesh(unitFilletGeo, solderMat, padSpecs.length);
        filletsInst.name = 'PcbSolderFillets_Instanced';
        filletsInst.castShadow = false;
        filletsInst.receiveShadow = false;
        filletsInst.frustumCulled = false;

        const unitTipGeo = new THREE.CylinderGeometry(0.92, 0.72, 1.0, 8);
        const tipsInst = new THREE.InstancedMesh(unitTipGeo, leadTipMat, padSpecs.length);
        tipsInst.name = 'PcbClippedLeadTips_Instanced';
        tipsInst.castShadow = false;
        tipsInst.receiveShadow = false;
        tipsInst.frustumCulled = false;

        this.solderFilletsInstanced = filletsInst;
        this.solderTipsInstanced = tipsInst;
        this.solderRootGroup.add(filletsInst, tipsInst);
      }
    }

    // Apply current step state immediately (e.g. Step 0 = Bare Empty PCB!)
    this.applyAssemblyStepState(this.currentAssemblyStep, this.currentAssemblyStep);
    this.rebuildActiveHighlight();
    this.applyCopperXrayVisuals();

    if (resetCamera) {
      const { pos, target } = this.computePresetCamera(this.currentPreset);
      if (this.camera && this.controls) {
        this.camera.position.copy(pos);
        this.controls.target.copy(target);
        this.controls.update();
      }
      this.cameraAnim = null;
    }

    this.lastFootprintsSig = this.computeFootprintsSignature(doc);
    this.boardBuilt = true;

    if (this.footprintRigs.length > 0) {
      void this.loadAllFootprintModels(thicknessM, seq);
    }
    this.pulseUntilTime = this.pulseClock + 3.5;
    this.invalidateShadows();
  }

  /** Build physical 3D ENIG gold barrels for M3 corner holes, plated vias & exact shape-matched pad collars */
  private buildPhysicalCopperHardware(
    doc: PcbBoardDocument,
    thicknessM: number,
    envIntensity: number
  ): void {
    interface CollarInst {
      x: number;
      y: number;
      z: number;
      sx: number;
      sz: number;
      rotY: number;
      flip: boolean;
    }
    const circleCollars: CollarInst[] = [];
    const rectCollars: CollarInst[] = [];
    const smdRectPads: CollarInst[] = [];
    const topY = thicknessM * 0.5 + 0.000044;
    const botY = -thicknessM * 0.5 - 0.000044;

    for (const fp of doc.footprints) {
      const rotY = -THREE.MathUtils.degToRad(fp.rotationDeg);
      for (const pad of fp.pads) {
        const [bx, by] = getPadBoardMm(fp, pad);
        const [wx, wz] = pcbMmToWorldXZ(bx, by, doc.widthMm, doc.heightMm);
        if (isSmdPad(pad)) {
          // True SMD landing pad: SOLID top-only F.Cu ENIG gold pad (NO drill hole, NO B.Cu collar!)
          const [locW, locH] = getSmdPadLocalDimsMm(fp, pad);
          smdRectPads.push({
            x: wx,
            y: topY,
            z: wz,
            sx: locW * 0.5 * MM,
            sz: locH * 0.5 * MM,
            rotY,
            flip: false,
          });
          continue;
        }
        const r = Math.max(0.55, pad.diameterMm * 0.5) * MM;
        if (pad.shape === 'rect') {
          rectCollars.push({ x: wx, y: topY, z: wz, sx: r, sz: r, rotY, flip: false });
          rectCollars.push({ x: wx, y: botY, z: wz, sx: r, sz: r, rotY, flip: true });
        } else if (pad.shape === 'oval') {
          const sx = r * 1.24;
          const sz = r * 0.92;
          circleCollars.push({ x: wx, y: topY, z: wz, sx, sz, rotY, flip: false });
          circleCollars.push({ x: wx, y: botY, z: wz, sx, sz, rotY, flip: true });
        } else {
          circleCollars.push({ x: wx, y: topY, z: wz, sx: r, sz: r, rotY: 0, flip: false });
          circleCollars.push({ x: wx, y: botY, z: wz, sx: r, sz: r, rotY: 0, flip: true });
        }
      }
    }
    for (const via of doc.vias) {
      const [wx, wz] = pcbMmToWorldXZ(via.xMm, via.yMm, doc.widthMm, doc.heightMm);
      const r = Math.max(0.42, via.diameterMm * 0.5) * MM;
      circleCollars.push({ x: wx, y: topY, z: wz, sx: r, sz: r, rotY: 0, flip: false });
      circleCollars.push({ x: wx, y: botY, z: wz, sx: r, sz: r, rotY: 0, flip: true });
    }

    if (
      doc.mountingHolesMm.length === 0 &&
      circleCollars.length === 0 &&
      rectCollars.length === 0 &&
      smdRectPads.length === 0
    ) {
      return;
    }

    const finSpec = PCB_FINISH_SPECS[getPcbFabSpec(doc).surfaceFinish];
    const goldMat = new THREE.MeshStandardMaterial({
      name: 'Mat_PCB_SurfaceFinish_3D',
      color: new THREE.Color(finSpec.padHex),
      roughness: Math.max(0.14, finSpec.roughness - 0.03),
      metalness: Math.min(0.98, finSpec.metalness + 0.02),
      envMapIntensity: envIntensity * 1.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.finishHardwareMats.push(goldMat);

    const dummy = new THREE.Object3D();

    // Batch ALL M3 corner mounting barrels & top/bottom gold rings into 2 shared InstancedMeshes (-10 draws!)
    if (doc.mountingHolesMm.length > 0) {
      const mCount = doc.mountingHolesMm.length;
      const unitBarrelGeo = new THREE.CylinderGeometry(1, 1, thicknessM + 0.00006, 20, 1, true);
      const barrelMat = goldMat.clone();
      barrelMat.side = THREE.BackSide;
      this.finishHardwareMats.push(barrelMat);
      const barrelsInst = new THREE.InstancedMesh(unitBarrelGeo, barrelMat, mCount);
      barrelsInst.name = 'PCB_M3_MountingBarrels';

      const refInnerR = Math.max(0.4, doc.mountingHolesMm[0].drillMm * 0.5) * MM;
      const refOuterR = refInnerR + 0.00115;
      const unitRingGeo = new THREE.RingGeometry(refInnerR, refOuterR, 20);
      unitRingGeo.rotateX(-Math.PI / 2);
      const ringsInst = new THREE.InstancedMesh(unitRingGeo, goldMat, mCount * 2);
      ringsInst.name = 'PCB_M3_MountingRings';

      let rIdx = 0;
      for (let i = 0; i < mCount; i++) {
        const mh = doc.mountingHolesMm[i];
        const [wx, wz] = pcbMmToWorldXZ(mh.x, mh.y, doc.widthMm, doc.heightMm);
        const innerR = Math.max(0.4, mh.drillMm * 0.5) * MM;

        dummy.position.set(wx, 0, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(innerR, 1, innerR);
        dummy.updateMatrix();
        barrelsInst.setMatrixAt(i, dummy.matrix);

        const ringScale = innerR / refInnerR;
        dummy.position.set(wx, topY, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(ringScale, 1, ringScale);
        dummy.updateMatrix();
        ringsInst.setMatrixAt(rIdx++, dummy.matrix);

        dummy.position.set(wx, botY, wz);
        dummy.rotation.set(Math.PI, 0, 0);
        dummy.scale.set(ringScale, 1, ringScale);
        dummy.updateMatrix();
        ringsInst.setMatrixAt(rIdx++, dummy.matrix);
      }
      barrelsInst.instanceMatrix.needsUpdate = true;
      ringsInst.instanceMatrix.needsUpdate = true;
      this.boardSubstrateGroup.add(barrelsInst, ringsInst);
    }
    const populateInstancedCollars = (
      geo: THREE.BufferGeometry,
      items: CollarInst[],
      name: string
    ) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, goldMat, items.length);
      inst.name = name;
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.flip ? Math.PI : 0, p.rotY, 0);
        dummy.scale.set(p.sx, 1, p.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.boardSubstrateGroup.add(inst);
    };

    if (circleCollars.length > 0) {
      const unitRing = new THREE.RingGeometry(0.48, 1.0, 20);
      unitRing.rotateX(-Math.PI / 2);
      populateInstancedCollars(unitRing, circleCollars, 'PCB_ENIG_PadCollars');
    }

    if (rectCollars.length > 0) {
      // Crisp rounded-square Pin-1 ENIG collar with circular center drill hole punched out!
      const cr = 0.24;
      const sq = new THREE.Shape();
      sq.moveTo(-1 + cr, -1);
      sq.lineTo(1 - cr, -1);
      sq.quadraticCurveTo(1, -1, 1, -1 + cr);
      sq.lineTo(1, 1 - cr);
      sq.quadraticCurveTo(1, 1, 1 - cr, 1);
      sq.lineTo(-1 + cr, 1);
      sq.quadraticCurveTo(-1, 1, -1, 1 - cr);
      sq.lineTo(-1, -1 + cr);
      sq.quadraticCurveTo(-1, -1, -1 + cr, -1);
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.48, 0, Math.PI * 2, true);
      sq.holes.push(hole);
      const unitSqRing = new THREE.ShapeGeometry(sq, 10);
      unitSqRing.rotateX(-Math.PI / 2);
      populateInstancedCollars(unitSqRing, rectCollars, 'PCB_ENIG_SquarePadCollars');
    }

    if (smdRectPads.length > 0) {
      // Solid top-only ENIG gold SMD landing pad (NO drill hole punched out!)
      const cr = 0.22;
      const smdSq = new THREE.Shape();
      smdSq.moveTo(-1 + cr, -1);
      smdSq.lineTo(1 - cr, -1);
      smdSq.quadraticCurveTo(1, -1, 1, -1 + cr);
      smdSq.lineTo(1, 1 - cr);
      smdSq.quadraticCurveTo(1, 1, 1 - cr, 1);
      smdSq.lineTo(-1 + cr, 1);
      smdSq.quadraticCurveTo(-1, 1, -1, 1 - cr);
      smdSq.lineTo(-1, -1 + cr);
      smdSq.quadraticCurveTo(-1, -1, -1 + cr, -1);
      const unitSmdGeo = new THREE.ShapeGeometry(smdSq, 8);
      unitSmdGeo.rotateX(-Math.PI / 2);
      populateInstancedCollars(unitSmdGeo, smdRectPads, 'PCB_ENIG_SmdPads');
    }
  }

  /**
   * Build zero-z-fighting instanced 3D Copper X-Ray overlay (Top `F.Cu` red + Bottom `B.Cu` blue +
   * round 45° vertex miter caps + golden plated vias). Rendered solid inside the translucent FR-4
   * shell (`depthWrite: false` on substrate) with micro-Y stagger -> zero z-fighting & zero alpha blobs!
   */
  private buildCopperXrayOverlay(doc: PcbBoardDocument, thicknessM: number): void {
    const topY = thicknessM * 0.5 + 0.00011;
    const botY = -thicknessM * 0.5 - 0.00011;

    const topSegs: PcbTraceSegment[] = [];
    const botSegs: PcbTraceSegment[] = [];
    for (const seg of doc.traces) {
      if (seg.layer === 'F.Cu') topSegs.push(seg);
      else botSegs.push(seg);
    }

    const dummy = new THREE.Object3D();
    const buildLayerXray = (
      segs: PcbTraceSegment[],
      baseY: number,
      dirSign: 1 | -1,
      hexColor: number,
      name: string,
      renderOrder: number
    ) => {
      if (segs.length === 0) return;

      const mat = new THREE.MeshBasicMaterial({
        color: hexColor,
        transparent: false,
        depthWrite: true,
        depthTest: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });

      const ribbonGeo = new THREE.PlaneGeometry(1, 1);
      ribbonGeo.rotateX(-Math.PI / 2);
      const ribbonInst = new THREE.InstancedMesh(ribbonGeo, mat, segs.length);
      ribbonInst.name = name;
      ribbonInst.renderOrder = renderOrder;

      // Deduplicate trace vertices for crisp seamless round-mitered 45° corners!
      const jointMap = new Map<string, { x: number; z: number; r: number }>();
      let count = 0;

      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const [x1, z1] = pcbMmToWorldXZ(seg.x1, seg.y1, doc.widthMm, doc.heightMm);
        const [x2, z2] = pcbMmToWorldXZ(seg.x2, seg.y2, doc.widthMm, doc.heightMm);
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 1e-6) continue;
        const w = Math.max(0.32, seg.widthMm) * MM;

        // 2-micron deterministic micro-Y stagger guarantees zero coplanar z-fighting at 45° corners!
        const yStagger = baseY + dirSign * ((i % 13) * 0.0000022);
        dummy.position.set((x1 + x2) * 0.5, yStagger, (z1 + z2) * 0.5);
        dummy.rotation.set(0, -Math.atan2(dz, dx), 0);
        dummy.scale.set(len, 1, w);
        dummy.updateMatrix();
        ribbonInst.setMatrixAt(count++, dummy.matrix);

        const r = w * 0.5;
        const k1 = `${Math.round(seg.x1 * 100)},${Math.round(seg.y1 * 100)}`;
        const prev1 = jointMap.get(k1);
        if (!prev1 || r > prev1.r) jointMap.set(k1, { x: x1, z: z1, r });
        const k2 = `${Math.round(seg.x2 * 100)},${Math.round(seg.y2 * 100)}`;
        const prev2 = jointMap.get(k2);
        if (!prev2 || r > prev2.r) jointMap.set(k2, { x: x2, z: z2, r });
      }
      ribbonInst.count = count;
      ribbonInst.instanceMatrix.needsUpdate = true;
      this.xrayGroup.add(ribbonInst);

      if (jointMap.size > 0) {
        const discGeo = new THREE.CircleGeometry(1, 14);
        discGeo.rotateX(-Math.PI / 2);
        const discInst = new THREE.InstancedMesh(discGeo, mat, jointMap.size);
        discInst.name = `${name}_Joints`;
        discInst.renderOrder = renderOrder;
        const jointY = baseY - dirSign * 0.000004;
        let jIdx = 0;
        for (const j of jointMap.values()) {
          dummy.position.set(j.x, jointY, j.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(j.r, 1, j.r);
          dummy.updateMatrix();
          discInst.setMatrixAt(jIdx++, dummy.matrix);
        }
        discInst.instanceMatrix.needsUpdate = true;
        this.xrayGroup.add(discInst);
      }
    };

    // Crisp board perimeter outline in X-Ray so substrate boundary stays sharp on dark & light themes
    const outlinePts = createPcbBoardShape(
      Math.max(20, doc.widthMm || 80) * MM,
      Math.max(18, doc.heightMm || 55) * MM,
      Math.min(getPcbCornerRadiusMm(doc), Math.min(doc.widthMm, doc.heightMm) * 0.24) * MM,
      [],
      true
    ).getPoints(16);
    if (outlinePts.length >= 3) {
      const topOutlineVerts: number[] = [];
      const botOutlineVerts: number[] = [];
      for (const p of outlinePts) {
        topOutlineVerts.push(p.x, topY + 0.00004, -p.y);
        botOutlineVerts.push(p.x, botY - 0.00004, -p.y);
      }
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const topGeo = new THREE.BufferGeometry();
      topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topOutlineVerts, 3));
      const topLoop = new THREE.LineLoop(topGeo, lineMat);
      topLoop.name = 'PcbXray_OutlineTop';
      topLoop.renderOrder = 9;

      const botGeo = new THREE.BufferGeometry();
      botGeo.setAttribute('position', new THREE.Float32BufferAttribute(botOutlineVerts, 3));
      const botLoop = new THREE.LineLoop(botGeo, lineMat);
      botLoop.name = 'PcbXray_OutlineBot';
      botLoop.renderOrder = 9;
      this.xrayGroup.add(topLoop, botLoop);
    }

    buildLayerXray(botSegs, botY, -1, 0x38bdf8, 'PcbXray_BCu', 6);
    buildLayerXray(topSegs, topY, 1, 0xff4444, 'PcbXray_FCu', 7);

    // Instanced pad rings so every component landing pad remains razor-visible in X-Ray even on unrouted boards
    const padRingSpecs: Array<{ x: number; z: number; r: number }> = [];
    for (const fp of doc.footprints) {
      for (const pad of fp.pads) {
        const [bx, by] = getPadBoardMm(fp, pad);
        const [wx, wz] = pcbMmToWorldXZ(bx, by, doc.widthMm, doc.heightMm);
        padRingSpecs.push({ x: wx, z: wz, r: Math.max(0.65, pad.diameterMm * 0.5) * MM });
      }
    }
    if (padRingSpecs.length > 0) {
      const padRingGeo = new THREE.RingGeometry(0.45, 1.0, 16);
      padRingGeo.rotateX(-Math.PI / 2);
      const padRingMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        depthWrite: true,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const padInst = new THREE.InstancedMesh(padRingGeo, padRingMat, padRingSpecs.length);
      padInst.name = 'PcbXray_Pads';
      padInst.renderOrder = 8;
      for (let i = 0; i < padRingSpecs.length; i++) {
        const p = padRingSpecs[i];
        dummy.position.set(p.x, topY + 0.00003, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.r, 1, p.r);
        dummy.updateMatrix();
        padInst.setMatrixAt(i, dummy.matrix);
      }
      padInst.instanceMatrix.needsUpdate = true;
      this.xrayGroup.add(padInst);
    }

    const barrelSpecs: Array<{ x: number; z: number; r: number }> = [];
    for (const via of doc.vias) {
      const [wx, wz] = pcbMmToWorldXZ(via.xMm, via.yMm, doc.widthMm, doc.heightMm);
      barrelSpecs.push({ x: wx, z: wz, r: Math.max(0.45, via.diameterMm * 0.5) * MM });
    }
    for (const fp of doc.footprints) {
      for (const pad of fp.pads) {
        // SMD pads sit strictly on F.Cu and have no plated barrel piercing the FR-4 core
        if (isSmdPad(pad)) continue;
        const [bx, by] = getPadBoardMm(fp, pad);
        const [wx, wz] = pcbMmToWorldXZ(bx, by, doc.widthMm, doc.heightMm);
        barrelSpecs.push({ x: wx, z: wz, r: Math.max(0.42, pad.drillMm * 0.55) * MM });
      }
    }

    if (barrelSpecs.length > 0) {
      const cylGeo = new THREE.CylinderGeometry(1, 1, thicknessM + 0.00032, 14);
      const viaGoldMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: false,
        depthWrite: true,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const inst = new THREE.InstancedMesh(cylGeo, viaGoldMat, barrelSpecs.length);
      inst.name = 'PcbXray_Vias';
      inst.renderOrder = 8;
      for (let i = 0; i < barrelSpecs.length; i++) {
        const b = barrelSpecs[i];
        dummy.position.set(b.x, 0, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(b.r, 1, b.r);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.xrayGroup.add(inst);
    }

    this.xrayGroup.visible = this.copperXray;
  }

  private applyCopperXrayVisuals(): void {
    const xray = this.copperXray;
    this.xrayGroup.visible = xray;

    const palette = this.currentDoc
      ? PCB_SOLDERMASK_PALETTES[this.currentDoc.soldermask] ?? PCB_SOLDERMASK_PALETTES.green
      : PCB_SOLDERMASK_PALETTES.green;

    if (this.coreSlabMat) {
      this.coreSlabMat.transparent = xray;
      this.coreSlabMat.opacity = xray ? (this.theme === 'light' ? 0.36 : 0.28) : 1.0;
      this.coreSlabMat.depthWrite = !xray;
      this.coreSlabMat.side = xray ? THREE.DoubleSide : THREE.FrontSide;
      this.coreSlabMat.needsUpdate = true;
    }
    if (this.topFaceMat) {
      this.topFaceMat.transparent = xray;
      this.topFaceMat.opacity = xray ? (this.theme === 'light' ? 0.42 : 0.34) : 1.0;
      this.topFaceMat.depthWrite = !xray;
      this.topFaceMat.clearcoat = xray ? 0 : palette.clearcoat;
      this.topFaceMat.needsUpdate = true;
    }
    if (this.botFaceMat) {
      this.botFaceMat.transparent = xray;
      this.botFaceMat.opacity = xray ? (this.theme === 'light' ? 0.38 : 0.30) : 1.0;
      this.botFaceMat.depthWrite = !xray;
      this.botFaceMat.clearcoat = xray ? 0 : palette.clearcoat;
      this.botFaceMat.needsUpdate = true;
    }

    // Prevent transparent substrate meshes from casting solid opaque shadows & keep deterministic render order
    this.boardSubstrateGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === 'PCB_FR4_Core' || obj.name === 'PCB_Top_FCu' || obj.name === 'PCB_Bottom_BCu') {
        obj.renderOrder = xray ? 2 : 0;
        if (obj.name === 'PCB_FR4_Core') {
          obj.castShadow = !xray;
        }
      }
    });

    // Gently ghost component bodies during X-Ray so hidden under-IC copper traces remain cleanly visible
    this.componentsGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        if (xray) {
          if (m.userData.__xrayOrig === undefined) {
            m.userData.__xrayOrig = {
              transparent: m.transparent,
              opacity: m.opacity,
              depthWrite: m.depthWrite,
            };
          }
          m.transparent = true;
          m.opacity = Math.min(m.userData.__xrayOrig.opacity, 0.34);
          m.depthWrite = false;
          m.needsUpdate = true;
        } else if (m.userData.__xrayOrig) {
          const orig = m.userData.__xrayOrig as {
            transparent: boolean;
            opacity: number;
            depthWrite: boolean;
          };
          m.transparent = orig.transparent;
          m.opacity = orig.opacity;
          m.depthWrite = orig.depthWrite;
          delete m.userData.__xrayOrig;
          m.needsUpdate = true;
        }
      }
    });
  }

  /** Asynchronously load upgraded Blender GLBs for all footprints and attach leads/markings */
  private async loadAllFootprintModels(thicknessM: number, seq: number): Promise<void> {
    await AssetLoader.loadManifest();
    if (!this.mounted || seq !== this.buildSeq) return;

    const envIntensity = PCB_THEME_STYLE[this.theme].envIntensity;

    const tasks = this.footprintRigs.map(async (rig) => {
      const fp = rig.footprint;
      try {
        // Always load real commercial Blender GLBs whenever `fp.glbPath` is provided;
        // keep procedural pin header strictly as emergency fallback for empty/procedural paths!
        if (!fp.glbPath || fp.glbPath.startsWith('procedural:')) {
          const header = createProceduralPinHeader3D(fp, thicknessM, envIntensity, rig.ownedGeos);
          if (!this.mounted || seq !== this.buildSeq) {
            disposeObjectSubtree(header, { disposeGeometries: true });
            return;
          }
          rig.animGroup.add(header);
          rig.loaded = true;
          return;
        }

        const manifestEntry = AssetLoader.getManifestAssetByGlb(fp.glbPath);
        const model = await AssetLoader.loadSceneClone(fp.glbPath, {
          envIntensity,
          maxAnisotropy: this.maxAniso,
          crispReflections: true,
          castShadow: true,
          receiveShadow: true,
          cloneMaterials: true,
          castShadowFilter: (mesh) =>
            !/^Seg_|^LED_Internal|^LED_RGB_Internal|^Diode_Internal_Core|^Fuse_Filament|^VentScore|^Lead_|_Lead_|^Pin_|_Pin_|^Marking|_Marking$|TopFace|Face$/i.test(
              mesh.name
            ),
        });

        if (!this.mounted || seq !== this.buildSeq) {
          disposeObjectSubtree(model, { disposeGeometries: false });
          return;
        }

        this.configureLoadedFootprintModel(rig, model, manifestEntry, thicknessM, envIntensity);
        rig.loaded = true;
      } catch {
        if (!this.mounted || seq !== this.buildSeq) return;
        const fallback = createProceduralPinHeader3D(fp, thicknessM, envIntensity, rig.ownedGeos);
        rig.animGroup.add(fallback);
        rig.loaded = true;
      }
    });

    await Promise.all(tasks);
    if (!this.mounted || seq !== this.buildSeq) return;
    this.applyAssemblyStepState(this.currentAssemblyStep, this.currentAssemblyStep);
    this.invalidateShadows();
  }

  /** Seat a loaded GLB onto its PCB pads, auto-form bent axial leads & apply component details */
  private configureLoadedFootprintModel(
    rig: FootprintInstanceRig,
    model: THREE.Group,
    manifestEntry: AssetManifestEntry | null,
    thicknessM: number,
    envIntensity: number
  ): void {
    const fp = rig.footprint;

    // 1. Apply component-specific museum details (resistor color bands gated strictly by colorBandMeshName!)
    const catDevForBands = getCatalogDevice(fp.catalogId);
    if (
      Boolean(catDevForBands?.assetContract?.colorBandMeshName) &&
      (fp.glbPath.includes('resistor_1k') || fp.catalogId.startsWith('res-'))
    ) {
      const catDev = catDevForBands;
      const parsedOhms =
        parseResistanceInput(fp.value) ??
        catDev?.defaultNumericValue ??
        catDev?.defaultParams15?.nominalValue ??
        1000;
      const bandCount: 4 | 5 =
        catDev?.defaultBandCount ?? (fp.catalogId.includes('metal') ? 5 : 4);
      const tol =
        catDev?.defaultTolerancePercent ??
        catDev?.defaultParams15?.tolerancePercent ??
        (bandCount === 5 ? 1 : 5);
      applyResistorColorBandsToObject(model, parsedOhms, bandCount, tol, this.maxAniso, fp.catalogId);
    }

    if (fp.glbPath.includes('led_5mm')) {
      const ledColor = resolvePcbLedColor(fp);
      const pal = LED_COLOR_PALETTE[ledColor] ?? LED_COLOR_PALETTE.red;
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
          if (obj.material.name.startsWith('Mat_LED_Dome')) {
            obj.material.color.setHex(pal.domeHex);
            obj.material.emissive.setHex(0x000000);
            obj.material.emissiveIntensity = 0;
            if (obj.material.userData?.translucentLedAcrylic) {
              obj.material.roughness = 0.07;
              obj.material.opacity = 0.68;
            }
            obj.material.needsUpdate = true;
          }
        }
      });
    }

    if (fp.glbPath.includes('cap_electrolytic')) {
      const capLabel = (fp.value || fp.partNumber || '100 µF').trim();
      const sleeveTex = createElectrolyticSleeveTexture(capLabel, this.maxAniso);
      if (sleeveTex) {
        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (
              m instanceof THREE.MeshStandardMaterial &&
              (m.name.includes('Sleeve') || m.name.includes('Cap_Electrolytic') || obj.name.includes('Body'))
            ) {
              m.map = sleeveTex;
              m.color.setHex(0xffffff);
              m.roughness = 0.32;
              m.metalness = 0.08;
              m.needsUpdate = true;
            }
          }
        });
      }
    }

    const supportsLaserMarking =
      fp.glbPath.includes('ic_dip') ||
      fp.glbPath.includes('mosfet_to220') ||
      fp.glbPath.includes('reg_lm7805') ||
      fp.glbPath.includes('bjt_to92');
    if (supportsLaserMarking) {
      applyPhase14PreviewDetailsToObject(
        model,
        fp.catalogId,
        fp.partNumber || fp.value || fp.designator,
        fp.glbPath,
        this.maxAniso
      );
    }

    // 2. Axial 2-pin parts (resistors, 1N4007, Zener glass diode, glass fuse, axial inductor): auto-form bent metallic leads!
    if (fp.isTwoPinAxial && fp.pads.length >= 2) {
      const leadNames = new Set(
        manifestEntry?.leadNodeNames ?? ['Lead_Left', 'Lead_Right', 'Lead_1', 'Lead_2']
      );
      model.traverse((obj) => {
        if (leadNames.has(obj.name) || /^Lead_/i.test(obj.name) || /_Lead_/i.test(obj.name)) {
          obj.visible = false;
        }
      });

      // Ensure diode / Zener cathode band (+X in GLB) points strictly at the Cathode pad (`K` or square pad)!
      let pStart = fp.pads[0];
      let pEnd = fp.pads[1];
      if (fp.glbPath.includes('diode_')) {
        const p0IsCathode =
          looksLikeCathodePad(pStart) ||
          (!looksLikeAnodePad(pStart) && pStart.shape === 'rect' && pEnd.shape !== 'rect');
        const p1IsCathode =
          looksLikeCathodePad(pEnd) ||
          (!looksLikeAnodePad(pEnd) && pEnd.shape === 'rect' && pStart.shape !== 'rect');
        if (p0IsCathode && !p1IsCathode) {
          pStart = fp.pads[1];
          pEnd = fp.pads[0];
        }
      }

      const x0 = pStart.localXMm * MM;
      const z0 = pStart.localYMm * MM;
      const x1 = pEnd.localXMm * MM;
      const z1 = pEnd.localYMm * MM;
      const midX = (x0 + x1) * 0.5;
      const midZ = (z0 + z1) * 0.5;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const halfSpan = Math.max(0.0025, Math.hypot(dx, dz) * 0.5);
      const axisAngle = -Math.atan2(dz, dx);

      // Handle both origin-centered axial GLBs (resistor/diode/fuse: bodyMinY < 0, exitY = 0)
      // and elevated axial GLBs (inductor_axial: bodyMinY = +2.58 mm, exitY = +4.40 mm) cleanly!
      const rawBodyMinY = (manifestEntry as { bodyBoundingBox?: { min?: [number, number, number] } } | null)
        ?.bodyBoundingBox?.min?.[1];
      const rawExitY = manifestEntry?.pins?.[0]?.leadExitPos?.[1] ?? 0;

      let modelOffsetY: number;
      let leadExitY: number;
      if (rawBodyMinY !== undefined && rawBodyMinY > 0.0005) {
        modelOffsetY = 0.00055 - rawBodyMinY;
        leadExitY = Math.max(0.0014, rawExitY + modelOffsetY);
      } else {
        let seatY = manifestEntry?.recommendedSeatHeightY ?? 0.0019;
        if (fp.glbPath.includes('fuse_glass')) seatY = Math.max(seatY, 0.0023);
        else if (seatY <= 0.0004) seatY = 0.0019;
        modelOffsetY = seatY;
        leadExitY = seatY + rawExitY;
      }

      const axialGroup = new THREE.Group();
      axialGroup.position.set(midX, 0, midZ);
      axialGroup.rotation.y = axisAngle;

      model.position.set(0, modelOffsetY, 0);
      axialGroup.add(model);

      let exitAbsX = 0.00335;
      if (manifestEntry?.pins?.[0]?.leadExitPos) {
        exitAbsX = Math.abs(manifestEntry.pins[0].leadExitPos[0]);
      } else if (fp.glbPath.includes('diode_')) {
        exitAbsX = 0.00245;
      } else if (fp.glbPath.includes('fuse_glass')) {
        exitAbsX = 0.00485;
      }
      exitAbsX = Math.min(exitAbsX, Math.max(0.0014, halfSpan - 0.0005));

      const leadRadius = manifestEntry?.leadRadius ?? 0.000285;
      const leadMat = new THREE.MeshStandardMaterial({
        name: 'Mat_Pcb_Bent_Tinned_Lead',
        color: 0xe6edf5,
        roughness: 0.19,
        metalness: 0.94,
        envMapIntensity: envIntensity * 1.32,
      });

      const leadGeoA = buildPcbBentLeadGeometry(
        [-exitAbsX, leadExitY, 0],
        -halfSpan,
        true,
        leadRadius,
        thicknessM
      );
      const leadGeoB = buildPcbBentLeadGeometry(
        [exitAbsX, leadExitY, 0],
        halfSpan,
        true,
        leadRadius,
        thicknessM
      );
      const mergedLeadGeo = mergeGeometries([leadGeoA, leadGeoB], false);
      if (mergedLeadGeo) {
        leadGeoA.dispose();
        leadGeoB.dispose();
        rig.ownedGeos.push(mergedLeadGeo);
        const leadsMesh = new THREE.Mesh(mergedLeadGeo, leadMat);
        leadsMesh.castShadow = false;
        leadsMesh.receiveShadow = true;
        axialGroup.add(leadsMesh);
      } else {
        rig.ownedGeos.push(leadGeoA, leadGeoB);
        const leadMeshA = new THREE.Mesh(leadGeoA, leadMat);
        const leadMeshB = new THREE.Mesh(leadGeoB, leadMat);
        leadMeshA.castShadow = false;
        leadMeshB.castShadow = false;
        axialGroup.add(leadMeshA, leadMeshB);
      }

      rig.animGroup.add(axialGroup);
      return;
    }

    // 3. Radial & Multi-Pin Through-Hole Parts / Modules
    const holder = new THREE.Group();
    const alignment = computeGlbPinAlignment(fp, manifestEntry);
    const extraYaw = alignment.yawRad;

    // Align radial 2-pin leads cleanly if PCB pad pitch differs from GLB pin pitch (> 0.35 mm)
    // (handles cap_film_box 10.16->5.08mm, inductor_toroid 7.62->5.08mm, LDR/NTC 2.54->5.08mm)
    let formedRadialLeads = false;
    if (
      fp.pads.length === 2 &&
      manifestEntry?.pins?.length === 2 &&
      manifestEntry.leadNodeNames &&
      manifestEntry.leadNodeNames.length > 0
    ) {
      const x0 = fp.pads[0].localXMm * MM;
      const z0 = fp.pads[0].localYMm * MM;
      const x1 = fp.pads[1].localXMm * MM;
      const z1 = fp.pads[1].localYMm * MM;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const padSpanM = Math.hypot(dx, dz);
      const glbSpanM = Math.hypot(
        manifestEntry.pins[1].localTipPos[0] - manifestEntry.pins[0].localTipPos[0],
        manifestEntry.pins[1].localTipPos[2] - manifestEntry.pins[0].localTipPos[2]
      );
      if (Math.abs(padSpanM - glbSpanM) > 0.00035 && padSpanM > 0.001) {
        const leadNames = new Set(manifestEntry.leadNodeNames);
        model.traverse((obj) => {
          if (leadNames.has(obj.name) || /^Lead_/i.test(obj.name)) obj.visible = false;
        });
        const midX = (x0 + x1) * 0.5;
        const midZ = (z0 + z1) * 0.5;
        const axisAngle = -Math.atan2(dz, dx);
        const halfSpan = padSpanM * 0.5;
        const exitX = Math.min(glbSpanM * 0.5, halfSpan);
        const rawBodyMinY = (manifestEntry as { bodyBoundingBox?: { min?: [number, number, number] } } | null)
          ?.bodyBoundingBox?.min?.[1];
        const rawExitY = manifestEntry.pins[0].leadExitPos?.[1] ?? rawBodyMinY ?? 0.0038;
        // Anchor top of dynamically formed radial lead 0.35 mm inside body underside -> ZERO air gap!
        const exitY = Math.max(rawExitY, (rawBodyMinY ?? 0.0038) + 0.00035);
        const leadR = manifestEntry.leadRadius ?? 0.0003;
        const leadMat = new THREE.MeshStandardMaterial({
          name: 'Mat_Pcb_Radial_Tinned_Lead',
          color: 0xe6edf5,
          roughness: 0.19,
          metalness: 0.94,
          envMapIntensity: envIntensity * 1.32,
        });
        const radialLeadCarrier = new THREE.Group();
        radialLeadCarrier.position.set(midX, 0, midZ);
        radialLeadCarrier.rotation.y = axisAngle;

        const geoA = buildPcbBentLeadGeometry([-exitX, exitY, 0], -halfSpan, false, leadR, thicknessM);
        const geoB = buildPcbBentLeadGeometry([exitX, exitY, 0], halfSpan, false, leadR, thicknessM);
        const mergedRadialGeo = mergeGeometries([geoA, geoB], false);
        if (mergedRadialGeo) {
          geoA.dispose();
          geoB.dispose();
          rig.ownedGeos.push(mergedRadialGeo);
          const radialMesh = new THREE.Mesh(mergedRadialGeo, leadMat);
          radialMesh.castShadow = false;
          radialMesh.receiveShadow = true;
          radialLeadCarrier.add(radialMesh);
        } else {
          rig.ownedGeos.push(geoA, geoB);
          const lA = new THREE.Mesh(geoA, leadMat);
          const lB = new THREE.Mesh(geoB, leadMat);
          lA.castShadow = false;
          lB.castShadow = false;
          radialLeadCarrier.add(lA, lB);
        }
        holder.add(radialLeadCarrier);
        formedRadialLeads = true;
      }
    }

    model.rotation.y += extraYaw;

    // Seat SMD modules flush right onto the F.Cu ENIG gold pads (ZERO floating air gap!),
    // bench-resting models cleanly above `topY`, and through-hole models plunging pins through!
    const minY = manifestEntry?.boundingBox?.min?.[1] ?? -0.003;
    const allPadsSmd = fp.pads.length > 0 && fp.pads.every(isSmdPad);
    if (minY >= -0.0001 && allPadsSmd) {
      model.position.y = Math.max(0.00004, -minY + 0.00004);
    } else if (minY >= -0.0004) {
      model.position.y = Math.max(0.00015, -minY + 0.00015);
    } else {
      model.position.y = 0;
    }

    // Apply exact pin-centroid registration when GLB pins match PCB pads (0.000 mm pin-in-hole fit
    // across all DIP ICs, 7-seg displays, TO-92, TO-220, switches, LEDs, caps & off-center IoT headers!),
    // falling back to body-center alignment only for simplified breakout modules whose pad layout differs.
    if (alignment.pinAligned || formedRadialLeads) {
      model.position.x += alignment.offsetX;
      model.position.z += alignment.offsetZ;
    } else if (manifestEntry?.boundingBox && fp.pads.length > 0) {
      const bb = manifestEntry.boundingBox;
      const bbCenter: [number, number, number] = bb.center ?? [
        (bb.min[0] + bb.max[0]) * 0.5,
        (bb.min[1] + bb.max[1]) * 0.5,
        (bb.min[2] + bb.max[2]) * 0.5,
      ];
      const bbSize = bb.size;
      const isOffCenterModule =
        Math.hypot(bbCenter[0], bbCenter[2]) > 0.004 && Math.max(bbSize[0], bbSize[2]) > 0.024;
      if (isOffCenterModule) {
        const cosY = Math.cos(extraYaw);
        const sinY = Math.sin(extraYaw);
        const rx = bbCenter[0] * cosY + bbCenter[2] * sinY;
        const rz = -bbCenter[0] * sinY + bbCenter[2] * cosY;
        model.position.x -= rx;
        model.position.z -= rz;
      }
    }

    holder.add(model);
    rig.animGroup.add(holder);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Bare-PCB Guided Assembly State & Cyan Courtyard Highlight
  // ───────────────────────────────────────────────────────────────────────────

  private updateFootprintSolderInstances(rig: FootprintInstanceRig, scale: number): boolean {
    if (rig.solderCount <= 0 || !this.solderFilletsInstanced || !this.solderTipsInstanced) {
      return false;
    }
    const s = Math.max(0, scale);
    const endIdx = rig.solderStartIdx + rig.solderCount;
    for (let i = rig.solderStartIdx; i < endIdx; i++) {
      const spec = this.solderPadSpecs[i];
      if (!spec) continue;
      if (s <= 0.0001) {
        this.solderDummy.position.set(spec.wx, spec.botY, spec.wz);
        this.solderDummy.rotation.set(0, 0, 0);
        this.solderDummy.scale.set(0, 0, 0);
        this.solderDummy.updateMatrix();
        this.solderFilletsInstanced.setMatrixAt(i, this.solderDummy.matrix);
        this.solderTipsInstanced.setMatrixAt(i, this.solderDummy.matrix);
      } else {
        this.solderDummy.position.set(spec.wx, spec.botY, spec.wz);
        this.solderDummy.rotation.set(0, 0, 0);
        this.solderDummy.scale.set(spec.baseR * s, s, spec.baseR * s);
        this.solderDummy.updateMatrix();
        this.solderFilletsInstanced.setMatrixAt(i, this.solderDummy.matrix);

        this.solderDummy.position.set(spec.wx, spec.botY - 0.00108 * s, spec.wz);
        this.solderDummy.scale.set(spec.leadR * s, 0.00052 * s, spec.leadR * s);
        this.solderDummy.updateMatrix();
        this.solderTipsInstanced.setMatrixAt(i, this.solderDummy.matrix);
      }
    }
    return true;
  }

  private flushSolderInstanceMatrices(): void {
    if (this.solderFilletsInstanced) {
      this.solderFilletsInstanced.instanceMatrix.needsUpdate = true;
    }
    if (this.solderTipsInstanced) {
      this.solderTipsInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private applyAssemblyStepState(stepIndex: number, prevStep: number): void {
    if (this.fullBoardMode) {
      let solderDirty = false;
      for (const rig of this.footprintRigs) {
        rig.visible = true;
        rig.rootGroup.visible = true;
        rig.dropOffsetY = 0;
        rig.dropVelocityY = 0;
        rig.dropTargetY = 0;
        rig.animGroup.position.y = 0;
        rig.solderScale = 1;
        rig.solderTargetScale = 1;
        if (this.updateFootprintSolderInstances(rig, 1)) solderDirty = true;
      }
      if (solderDirty) {
        this.flushSolderInstanceMatrices();
      }
      return;
    }

    const steppedIntoNew = stepIndex > 0 && stepIndex !== prevStep;
    let solderDirty = false;

    for (const rig of this.footprintRigs) {
      if (stepIndex === 0 || rig.stepNumber > stepIndex) {
        rig.visible = false;
        rig.rootGroup.visible = false;
        rig.dropOffsetY = 0;
        rig.dropVelocityY = 0;
        rig.dropTargetY = 0;
        rig.solderScale = 0;
        rig.solderTargetScale = 0;
        rig.animGroup.position.y = 0;
        if (this.updateFootprintSolderInstances(rig, 0)) solderDirty = true;
      } else if (rig.stepNumber < stepIndex) {
        rig.visible = true;
        rig.rootGroup.visible = true;
        rig.dropOffsetY = 0;
        rig.dropVelocityY = 0;
        rig.dropTargetY = 0;
        rig.animGroup.position.y = 0;
        rig.solderScale = 1;
        rig.solderTargetScale = 1;
        if (this.updateFootprintSolderInstances(rig, 1)) solderDirty = true;
      } else {
        // Active Step k! Animate smooth damped vertical drop-in from +28 mm above board
        rig.visible = true;
        rig.rootGroup.visible = true;
        if (steppedIntoNew) {
          rig.dropOffsetY = 0.028;
          rig.dropVelocityY = 0;
          rig.dropTargetY = 0;
          rig.animGroup.position.y = 0.028;
          rig.solderScale = 0.001;
          rig.solderTargetScale = 1;
          if (this.updateFootprintSolderInstances(rig, 0.001)) solderDirty = true;
        } else {
          rig.dropOffsetY = 0;
          rig.dropVelocityY = 0;
          rig.dropTargetY = 0;
          rig.animGroup.position.y = 0;
          rig.solderScale = 1;
          rig.solderTargetScale = 1;
          if (this.updateFootprintSolderInstances(rig, 1)) solderDirty = true;
        }
      }
    }

    if (solderDirty) {
      this.flushSolderInstanceMatrices();
    }
  }

  /** Build glowing cyan corner-bracket highlight & pad rings for Step 1 (at Step 0) or Active Step k */
  private rebuildActiveHighlight(): void {
    this.clearHighlightGroup();
    if (this.fullBoardMode) return;
    const doc = this.currentDoc;
    if (!doc || doc.footprints.length === 0) return;

    const targetStepNum = this.currentAssemblyStep === 0 ? 1 : this.currentAssemblyStep;
    const targetStep = doc.assemblySteps.find((s) => s.stepNumber === targetStepNum);
    const targetRig =
      (targetStep?.footprintId ? this.rigByFootprintId.get(targetStep.footprintId) : undefined) ??
      this.footprintRigs.find((r) => r.stepNumber === targetStepNum);
    const targetFp = targetRig?.footprint ?? null;
    if (!targetFp) return;

    const thicknessM = Math.max(0.6, doc.thicknessMm || 1.6) * MM;
    const topY = thicknessM * 0.5 + 0.00014;
    const [wx, wz] = pcbMmToWorldXZ(targetFp.xMm, targetFp.yMm, doc.widthMm, doc.heightMm);
    const rotY = -THREE.MathUtils.degToRad(targetFp.rotationDeg);

    const frameGroup = new THREE.Group();
    frameGroup.position.set(wx, topY, wz);
    frameGroup.rotation.y = rotY;

    const hw = Math.max(2.6, targetFp.widthMm * 0.5 + 1.1) * MM;
    const hh = Math.max(2.2, targetFp.heightMm * 0.5 + 1.1) * MM;
    const barW = 0.00048;
    const cornerLen = Math.min(0.0032, hw * 0.55, hh * 0.55);

    const cyanMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.highlightPulseMats.push(cyanMat);

    const addBar = (x: number, z: number, w: number, d: number) => {
      const geo = new THREE.PlaneGeometry(w, d);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, cyanMat);
      m.position.set(x, 0, z);
      m.renderOrder = 4;
      frameGroup.add(m);
    };

    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sz] of corners) {
      addBar(sx * (hw - cornerLen * 0.5), sz * hh, cornerLen, barW);
      addBar(sx * hw, sz * (hh - cornerLen * 0.5), barW, cornerLen);
    }

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.highlightPulseMats.push(fillMat);
    const fillGeo = new THREE.PlaneGeometry(hw * 2, hh * 2);
    fillGeo.rotateX(-Math.PI / 2);
    const fillMesh = new THREE.Mesh(fillGeo, fillMat);
    fillMesh.position.y = -0.00003;
    fillMesh.renderOrder = 3;
    frameGroup.add(fillMesh);

    const padRingMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.highlightPulseMats.push(padRingMat);

    const guideVerts: number[] = [];
    for (const pad of targetFp.pads) {
      const px = pad.localXMm * MM;
      const pz = pad.localYMm * MM;
      const smd = isSmdPad(pad);
      const innerR = (smd ? Math.max(0.36, pad.diameterMm * 0.46) : Math.max(0.55, pad.diameterMm * 0.52)) * MM;
      const outerR = innerR + (smd ? 0.0002 : 0.00038);
      const ringGeo = new THREE.RingGeometry(innerR, outerR, 20);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, padRingMat);
      ring.position.set(px, 0.00005, pz);
      ring.renderOrder = 5;
      frameGroup.add(ring);

      guideVerts.push(px, 0.0002, pz, px, 0.028, pz);
    }

    if (guideVerts.length > 0 && this.currentAssemblyStep > 0) {
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(guideVerts, 3));
      const gMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const lines = new THREE.LineSegments(gGeo, gMat);
      lines.renderOrder = 5;
      frameGroup.add(lines);
      this.dropGuideLines = lines;
      this.dropGuideMat = gMat;
    }

    this.highlightGroup.add(frameGroup);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Camera Presets, Resize & Smart CAD Render-On-Demand Animation Loop
  // ───────────────────────────────────────────────────────────────────────────

  private computePresetCamera(preset: PcbCameraPreset): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const w = (this.currentDoc?.widthMm ?? 85) * MM;
    const h = (this.currentDoc?.heightMm ?? 58) * MM;
    const boardRadius = Math.max(0.024, Math.hypot(w, h) * 0.5);
    const fovRad = THREE.MathUtils.degToRad(this.camera?.fov ?? 36);
    const fitDist = (boardRadius / Math.sin(fovRad * 0.5)) * 1.16;

    switch (preset) {
      case 'top':
        return {
          pos: new THREE.Vector3(0, fitDist * 1.18, fitDist * 0.015),
          target: new THREE.Vector3(0, 0, 0),
        };
      case 'bottom':
        // Unrestricted flip cleanly underneath to inspect bottom B.Cu traces & silver solder fillets!
        return {
          pos: new THREE.Vector3(0, -fitDist * 1.16, fitDist * 0.08),
          target: new THREE.Vector3(0, 0, 0),
        };
      case 'side':
        return {
          pos: new THREE.Vector3(fitDist * 0.26, fitDist * 0.23, fitDist * 1.08),
          target: new THREE.Vector3(0, 0.0055, 0),
        };
      case 'hero':
      default:
        return {
          pos: new THREE.Vector3(fitDist * 0.44, fitDist * 0.72, fitDist * 0.78),
          target: new THREE.Vector3(0, 0.002, 0),
        };
    }
  }

  private readonly onWheelDrs = (): void => {
    this.enterDrsMode();
    this.scheduleDrsRestore(100);
  };

  private applyRendererPixelRatio(dpr: number): void {
    if (!this.renderer) return;
    const clamped = Number(Math.max(1.0, dpr).toFixed(2));
    if (Math.abs(clamped - this.activeDpr) < 0.005) return;
    this.activeDpr = clamped;
    this.renderer.setPixelRatio(clamped);
    if (this.container) {
      const w = Math.max(this.container.clientWidth, 120);
      const h = Math.max(this.container.clientHeight, 100);
      this.renderer.setSize(w, h);
    }
    this.needsRender = true;
  }

  /** Smooth active-orbit DRS on iGPU (0.78x DPR floor 1.0, crisp 100 ms restore after settle!) */
  private enterDrsMode(): void {
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    if (!this.isLowPowerGpu || this.stationaryDpr <= 1.05) return;
    const drsDpr = Math.max(1.0, Number((this.stationaryDpr * 0.78).toFixed(2)));
    if (drsDpr >= this.stationaryDpr - 0.01) return;
    this.drsActive = true;
    this.applyRendererPixelRatio(drsDpr);
  }

  private scheduleDrsRestore(delayMs = 100): void {
    if (!this.drsActive) return;
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
    }
    this.drsRestoreTimer = window.setTimeout(() => {
      this.drsRestoreTimer = null;
      if (!this.mounted || this.isOrbitDragging) return;
      this.drsActive = false;
      this.applyRendererPixelRatio(this.stationaryDpr);
    }, delayMs);
  }

  private handleResize(): void {
    if (!this.mounted || !this.container || !this.renderer || !this.camera) return;
    const w = Math.max(this.container.clientWidth, 120);
    const h = Math.max(this.container.clientHeight, 100);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.stationaryDpr = Number(Math.min(window.devicePixelRatio || 1, this.maxDpr).toFixed(2));
    const targetDpr = this.drsActive ? this.activeDpr : this.stationaryDpr;
    this.activeDpr = targetDpr;
    this.renderer.setPixelRatio(targetDpr);
    this.renderer.setSize(w, h);
    this.requestRender();
  }

  private invalidateShadows(): void {
    this.shadowDirty = true;
    this.needsRender = true;
  }

  private requestRender(): void {
    this.needsRender = true;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (!this.mounted) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTs) / 1000));
      this.lastFrameTs = now;
      this.pulseClock += dt;

      let active = false;

      // 1. Smooth spherical orbit camera preset animation (cleanly arcs around PCB edge to underside!)
      if (this.cameraAnim && this.camera && this.controls) {
        this.cameraAnim.elapsed += dt;
        const t = Math.min(1, this.cameraAnim.elapsed / this.cameraAnim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        this.tmpSph.radius = THREE.MathUtils.lerp(
          this.cameraAnim.startSph.radius,
          this.cameraAnim.endSph.radius,
          ease
        );
        this.tmpSph.phi = THREE.MathUtils.lerp(
          this.cameraAnim.startSph.phi,
          this.cameraAnim.endSph.phi,
          ease
        );
        this.tmpSph.theta = THREE.MathUtils.lerp(
          this.cameraAnim.startSph.theta,
          this.cameraAnim.endSph.theta,
          ease
        );
        this.controls.target.lerpVectors(
          this.cameraAnim.startTarget,
          this.cameraAnim.endTarget,
          ease
        );
        this.tmpVec.setFromSpherical(this.tmpSph).add(this.controls.target);
        this.camera.position.copy(this.tmpVec);
        this.controls.update();
        active = true;
        if (t >= 1) {
          this.cameraAnim = null;
        }
      } else if (this.controls && this.camera) {
        const prevPos = this.camera.position.clone();
        const prevTarget = this.controls.target.clone();
        this.controls.update();
        if (
          prevPos.distanceToSquared(this.camera.position) > 1e-11 ||
          prevTarget.distanceToSquared(this.controls.target) > 1e-11
        ) {
          active = true;
        }
      }

      // 2. Damped vertical drop-in spring physics (+28 mm -> 0) & instanced conical silver solder fillet bloom
      let activeDropOffset = 0;
      let anyDropping = false;
      let solderMatricesDirty = false;
      const stiffness = 250;
      const damping = 22;
      for (const rig of this.footprintRigs) {
        if (!rig.visible) continue;

        const disp = rig.dropOffsetY - rig.dropTargetY;
        if (Math.abs(disp) > 0.00004 || Math.abs(rig.dropVelocityY) > 0.0005) {
          const acc = -stiffness * disp - damping * rig.dropVelocityY;
          rig.dropVelocityY += acc * dt;
          rig.dropOffsetY += rig.dropVelocityY * dt;
          if (rig.dropOffsetY < 0) {
            rig.dropOffsetY = 0;
            rig.dropVelocityY = -rig.dropVelocityY * 0.14;
            if (Math.abs(rig.dropVelocityY) < 0.003) rig.dropVelocityY = 0;
          }
          rig.animGroup.position.y = rig.dropOffsetY;
          active = true;
          anyDropping = true;
          if (rig.stepNumber === this.currentAssemblyStep) {
            activeDropOffset = rig.dropOffsetY;
          }
        } else if (rig.dropOffsetY !== rig.dropTargetY) {
          rig.dropOffsetY = rig.dropTargetY;
          rig.dropVelocityY = 0;
          rig.animGroup.position.y = rig.dropTargetY;
          active = true;
          anyDropping = true;
        }

        // Bloom conical silver solder fillets smoothly on bottom B.Cu pads as leads seat into holes!
        if (rig.dropOffsetY < 0.0075 && rig.solderScale < rig.solderTargetScale) {
          rig.solderScale = Math.min(rig.solderTargetScale, rig.solderScale + dt * 5.2);
          const s = 1 - Math.pow(1 - rig.solderScale, 3);
          if (this.updateFootprintSolderInstances(rig, s)) {
            solderMatricesDirty = true;
          }
          active = true;
        }
      }

      if (solderMatricesDirty) {
        this.flushSolderInstanceMatrices();
      }

      if (anyDropping) {
        if (now - this.lastDropShadowMs >= 80) {
          this.lastDropShadowMs = now;
          this.shadowDirty = true;
        }
        this.wasDropping = true;
      } else if (this.wasDropping) {
        this.wasDropping = false;
        this.lastDropShadowMs = now;
        this.shadowDirty = true;
      }

      if (this.dropGuideMat && this.dropGuideLines) {
        const targetOp =
          activeDropOffset > 0.0008 ? Math.min(0.65, (activeDropOffset / 0.028) * 0.65) : 0;
        if (Math.abs(this.dropGuideMat.opacity - targetOp) > 0.005) {
          this.dropGuideMat.opacity = targetOp;
          this.dropGuideLines.visible = targetOp > 0.01;
          active = true;
        }
      }

      // 3. Gentle bounded cyan courtyard breathing pulse (sleeps cleanly after settling -> 0% idle GPU!)
      if (this.highlightPulseMats.length > 0 && this.pulseClock < this.pulseUntilTime) {
        const wave = 0.5 + 0.5 * Math.sin(this.pulseClock * 4.2);
        if (this.highlightPulseMats[0]) {
          this.highlightPulseMats[0].opacity = 0.72 + wave * 0.26;
        }
        if (this.highlightPulseMats[1]) {
          this.highlightPulseMats[1].opacity = 0.08 + wave * 0.1;
        }
        if (this.highlightPulseMats[2]) {
          this.highlightPulseMats[2].opacity = 0.68 + wave * 0.28;
        }
        active = true;
      }

      // Smart CAD Render-On-Demand: render ONLY when active or dirty (re-bake shadowMap ONLY when shadowDirty!)
      if ((active || this.needsRender || this.shadowDirty) && this.renderer && this.scene && this.camera) {
        if (this.shadowDirty) {
          this.renderer.shadowMap.needsUpdate = true;
          this.shadowDirty = false;
        }
        this.renderer.render(this.scene, this.camera);
        this.needsRender = false;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }
}
