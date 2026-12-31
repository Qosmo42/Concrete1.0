/**
 * CircuitLoft 4.0 — Procedural Studio-Grade Black-Box DIP IC Mesh Generator
 *
 * Generates photorealistic DIP-8 / DIP-14 / DIP-16 / DIP-20 / DIP-24 Black-Box IC packages
 * matching CircuitLoft's Blender Cycles GLB visual standard & exact 2.54 mm breadboard geometry:
 * - Matte obsidian-charcoal epoxy body (#141821) with chamfered upper bezel & semicircular Pin-1 notch
 * - Brushed metallic colored accent trim bars along both side walls & Pin-1 edge
 * - Single merged cached BufferGeometry for all bent tin-plated DIP pins plunging cleanly to y = -3.4 mm
 * - High-resolution cached 512×256 laser-etched CanvasTexture top plate with partCode, BBX micro-mark,
 *   Pin-1 dot/triangle, and aligned per-pin edge silkscreen labels
 * - Live per-instance Status LED dome (`userData.bbxStatusLed = true`) glowing emerald (running),
 *   amber (HLT), or dark slate (unpowered)
 */

import * as THREE from 'three';
import {
  BLACKBOX_ACCENT_HEX,
  BLACKBOX_PACKAGE_PIN_COUNT,
  type BlackBoxAccentId,
  type BlackBoxDefinition,
  type BlackBoxPinDef,
  type BlackBoxPinDir,
  type BlackBoxRuntimeSnapshot,
} from '../../core/blackbox/types';

export interface BlackBoxMeshOptions {
  envIntensity?: number;
  maxAnisotropy?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Preview mode illuminates status LED gently with emerald glow */
  previewLedOn?: boolean;
}

export type BlackBoxStatusLedState = 'off' | 'running' | 'halted';

const PITCH_M = 0.00254;
const ROW_HALF_Z = 0.00381; // Straddles breadboard ravine (row e = +3.81 mm, row f = -3.81 mm)
const BODY_WIDTH_Z = 0.0064;
const BODY_BOTTOM_Y = 0.00078;
const BODY_HEIGHT_Y = 0.0036;
const BODY_TOP_Y = BODY_BOTTOM_Y + BODY_HEIGHT_Y; // 0.00438 m — exact match to ic_dip8/14/16 GLBs!
const PIN_TIP_Y = -0.0034; // Exact match to breadboard socketDepth = 3.4 mm

const ACCENT_HEX_MAP: Record<BlackBoxAccentId, number> = {
  emerald: 0x10b981,
  indigo: 0x6366f1,
  amber: 0xf59e0b,
  cyan: 0x06b6d4,
  rose: 0xf43f5e,
  violet: 0x8b5cf6,
};

interface CachedPackageGeometries {
  bodyLen: number;
  bodyGeo: THREE.BufferGeometry;
  bevelGeo: THREE.BufferGeometry;
  notchGeo: THREE.BufferGeometry;
  accentTrimGeo: THREE.BufferGeometry;
  pinsGeo: THREE.BufferGeometry;
  topPlateGeo: THREE.PlaneGeometry;
}

const packageGeoCache = new Map<number, CachedPackageGeometries>();
const topPlateTexCache = new Map<string, THREE.CanvasTexture>();
const MAX_TOP_TEX_CACHE = 64;

let sharedLedBezelGeo: THREE.CylinderGeometry | null = null;
let sharedLedDomeGeo: THREE.SphereGeometry | null = null;

export function getBlackBoxAccentHex(accent: BlackBoxAccentId): number {
  return ACCENT_HEX_MAP[accent] ?? ACCENT_HEX_MAP.indigo;
}

export function resolveBlackBoxPinsPerSide(
  def: Pick<BlackBoxDefinition, 'packageKind' | 'pins'>
): number {
  const pkgTotal = BLACKBOX_PACKAGE_PIN_COUNT[def.packageKind];
  if (pkgTotal && pkgTotal >= 8 && pkgTotal % 2 === 0) {
    return pkgTotal / 2;
  }
  return Math.max(4, Math.ceil(def.pins.length / 2));
}

/** Merge multiple positioned BoxGeometries into a single indexed BufferGeometry (1 draw call!) */
function mergeBoxSpecs(
  specs: Array<{ w: number; h: number; d: number; x: number; y: number; z: number }>
): THREE.BufferGeometry {
  const unitGeos: THREE.BoxGeometry[] = [];
  let totalVerts = 0;
  let totalIdx = 0;
  for (const s of specs) {
    const g = new THREE.BoxGeometry(s.w, s.h, s.d);
    g.translate(s.x, s.y, s.z);
    unitGeos.push(g);
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of unitGeos) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, vOffset * 3);
    normals.set(norm.array as Float32Array, vOffset * 3);
    uvs.set(uv.array as Float32Array, vOffset * 2);

    if (g.index) {
      const idxArr = g.index.array;
      for (let k = 0; k < idxArr.length; k++) {
        indices[iOffset + k] = idxArr[k] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let k = 0; k < pos.count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += pos.count;
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Build & cache shared per-package geometries (1 merged pin mesh + 1 merged accent trim per package!) */
function getCachedPackageGeometries(pinsPerSide: number): CachedPackageGeometries {
  const existing = packageGeoCache.get(pinsPerSide);
  if (existing) return existing;

  const bodyLen = pinsPerSide * PITCH_M + 0.0014;
  const lowerH = BODY_HEIGHT_Y - 0.00055;
  const bevelH = 0.00055;

  // 1. Main matte epoxy body block
  const bodyGeo = new THREE.BoxGeometry(bodyLen, lowerH, BODY_WIDTH_Z);
  bodyGeo.translate(0, BODY_BOTTOM_Y + lowerH * 0.5, 0);

  // 2. Subtle chamfered top cap sitting flush up to BODY_TOP_Y = 0.00438 m
  const bevelGeo = new THREE.BoxGeometry(bodyLen - 0.00048, bevelH, BODY_WIDTH_Z - 0.00048);
  bevelGeo.translate(0, BODY_BOTTOM_Y + lowerH + bevelH * 0.5, 0);

  // 3. Semicircular Pin-1 orientation notch recessed on -X left edge
  const notchGeo = new THREE.CylinderGeometry(0.00085, 0.00085, 0.00072, 16, 1, false, 0, Math.PI);
  notchGeo.translate(-bodyLen * 0.5 + 0.00018, BODY_TOP_Y - 0.00033, 0);

  // 4. Brushed metallic colored accent trim bars along both side walls + Pin-1 left edge
  const trimY = BODY_BOTTOM_Y + 0.0021;
  const trimH = 0.00072;
  const trimT = 0.00012;
  const accentTrimGeo = mergeBoxSpecs([
    { w: bodyLen - 0.0006, h: trimH, d: trimT, x: 0, y: trimY, z: BODY_WIDTH_Z * 0.5 + trimT * 0.35 },
    { w: bodyLen - 0.0006, h: trimH, d: trimT, x: 0, y: trimY, z: -(BODY_WIDTH_Z * 0.5 + trimT * 0.35) },
    { w: trimT, h: trimH, d: BODY_WIDTH_Z - 0.0012, x: -bodyLen * 0.5 - trimT * 0.3, y: trimY, z: 0 },
  ]);

  // 5. All 2*pinsPerSide bent tin-plated metallic DIP pins merged into 1 single BufferGeometry!
  const pinSpecs: Array<{ w: number; h: number; d: number; x: number; y: number; z: number }> = [];
  const halfSpanX = (pinsPerSide - 1) * PITCH_M * 0.5;
  const shoulderY = 0.00192;
  const shoulderD = ROW_HALF_Z - BODY_WIDTH_Z * 0.5 + 0.00022;
  const kneeH = 0.00145;
  const legTopY = shoulderY - kneeH + 0.00015;
  const legH = legTopY - PIN_TIP_Y;

  for (let i = 0; i < pinsPerSide; i++) {
    const px = -halfSpanX + i * PITCH_M;
    for (const zSign of [1, -1] as const) {
      const pinZ = zSign * ROW_HALF_Z;
      const shoulderMidZ = zSign * (BODY_WIDTH_Z * 0.5 + (ROW_HALF_Z - BODY_WIDTH_Z * 0.5) * 0.5);

      // Horizontal shoulder exiting body side wall
      pinSpecs.push({
        w: 0.0009,
        h: 0.00028,
        d: shoulderD,
        x: px,
        y: shoulderY,
        z: shoulderMidZ,
      });
      // Wide upper DIP knee dropping from shoulder to breadboard standoff
      pinSpecs.push({
        w: 0.00094,
        h: kneeH,
        d: 0.00028,
        x: px,
        y: shoulderY - kneeH * 0.5,
        z: pinZ,
      });
      // Narrower breadboard leg plunging straight into socket to y = -0.0034 m
      pinSpecs.push({
        w: 0.00048,
        h: legH,
        d: 0.00026,
        x: px,
        y: PIN_TIP_Y + legH * 0.5,
        z: pinZ,
      });
    }
  }
  const pinsGeo = mergeBoxSpecs(pinSpecs);

  // 6. Top laser-etched marking plate geometry (flush onto chamfered cap)
  const topPlateGeo = new THREE.PlaneGeometry(bodyLen - 0.00075, BODY_WIDTH_Z - 0.00075);
  topPlateGeo.rotateX(-Math.PI / 2);

  const bundle: CachedPackageGeometries = {
    bodyLen,
    bodyGeo,
    bevelGeo,
    notchGeo,
    accentTrimGeo,
    pinsGeo,
    topPlateGeo,
  };
  packageGeoCache.set(pinsPerSide, bundle);
  return bundle;
}

function getSharedLedGeometries(): { bezelGeo: THREE.CylinderGeometry; domeGeo: THREE.SphereGeometry } {
  if (!sharedLedBezelGeo) {
    sharedLedBezelGeo = new THREE.CylinderGeometry(0.00052, 0.00058, 0.00022, 14);
  }
  if (!sharedLedDomeGeo) {
    sharedLedDomeGeo = new THREE.SphereGeometry(0.00042, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6);
  }
  return { bezelGeo: sharedLedBezelGeo, domeGeo: sharedLedDomeGeo };
}

function pinDirColor(dir: BlackBoxPinDir): string {
  switch (dir) {
    case 'vcc':
      return '#fca5a5';
    case 'gnd':
      return '#94a3b8';
    case 'out':
      return '#6ee7b7';
    case 'bidir':
      return '#fde68a';
    default:
      return '#7dd3fc';
  }
}

/** Generate & cache a crisp 512×256 laser-etched CanvasTexture top plate for a Black-Box IC */
function getBlackBoxTopPlateTexture(
  def: BlackBoxDefinition,
  pinsPerSide: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const pinSig = def.pins.map((p) => `${p.pinNumber}:${p.label}:${p.dir}`).join(',');
  const cacheKey = `${def.id}|${def.partCode}|${def.nameEn}|${def.accent}|${pinsPerSide}|${pinSig}`;
  const cached = topPlateTexCache.get(cacheKey);
  if (cached) return cached;

  if (topPlateTexCache.size >= MAX_TOP_TEX_CACHE) {
    const oldestKey = topPlateTexCache.keys().next().value;
    if (oldestKey) {
      topPlateTexCache.get(oldestKey)?.dispose();
      topPlateTexCache.delete(oldestKey);
    }
  }

  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);

  const accentCss = BLACKBOX_ACCENT_HEX[def.accent] ?? '#6366f1';
  const bodyLen = pinsPerSide * PITCH_M + 0.0014;
  const plateW = bodyLen - 0.00075;
  const halfSpanX = (pinsPerSide - 1) * PITCH_M * 0.5;

  // Subtle etched perimeter framing inset line
  ctx.strokeStyle = `${accentCss}99`;
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  // Subtle left Pin-1 accent stripe + semicircular notch cue on -X edge
  ctx.fillStyle = accentCss;
  ctx.fillRect(10, 10, 8, H - 20);
  ctx.fillStyle = '#070a10';
  ctx.beginPath();
  ctx.arc(8, H * 0.5, 22, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.fill();
  ctx.strokeStyle = `${accentCss}aa`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Laser-etched Pin-1 circular dot + micro triangle in bottom-left (-X, +Z = Pin 1!)
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(36, H - 58, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = accentCss;
  ctx.beginPath();
  ctx.moveTo(28, H - 40);
  ctx.lineTo(44, H - 40);
  ctx.lineTo(36, H - 49);
  ctx.closePath();
  ctx.fill();

  // Micro badge: "PCB 50×50mm" for Saved PCB Modules OR "BBX · DIP-XX" for Black-Box ICs
  if (def.pcbModuleSpec) {
    // Crisp golden ENIG frame & 4 corner eyelets + copper trace micro-lines on top of Saved PCB Module
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, W - 20, H - 20);
    for (const [cx, cy] of [
      [22, 22],
      [W - 22, 22],
      [22, H - 22],
      [W - 22, H - 22],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#eab308';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#071410';
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.font = '800 17px Consolas, "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `PCB · ${Math.round(def.pcbModuleSpec.widthMm)}×${Math.round(def.pcbModuleSpec.heightMm)}mm`,
      36,
      58
    );
  } else {
    ctx.fillStyle = `${accentCss}ee`;
    ctx.font = '700 17px Consolas, "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`BBX · ${def.packageKind.toUpperCase()}`, 28, 66);
  }

  // Main bold crisp white monospace Part Code
  const partText = (def.partCode || def.id).toUpperCase().slice(0, 16);
  const codeFontSize = partText.length > 11 ? 38 : partText.length > 8 ? 44 : 50;
  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 ${codeFontSize}px Consolas, "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(partText, W * 0.53, H * 0.48);

  // Subtle English title subtitle
  const subText = (def.nameEn || 'CUSTOM IC').slice(0, 26);
  ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
  ctx.font = '600 17px "Segoe UI", Consolas, sans-serif';
  ctx.fillText(subText, W * 0.53, H * 0.67);

  // Pin silkscreen labels: bottom row e = 1..pinsPerSide (L->R), top row f = N..pinsPerSide+1 (L->R)
  const pinByNum = new Map<number, BlackBoxPinDef>();
  for (let idx = 0; idx < def.pins.length; idx++) {
    const p = def.pins[idx];
    pinByNum.set(p.pinNumber || idx + 1, p);
  }

  const pinFontSize = pinsPerSide >= 12 ? 12 : pinsPerSide >= 10 ? 13 : pinsPerSide >= 8 ? 14 : 16;
  ctx.font = `700 ${pinFontSize}px Consolas, "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let col = 0; col < pinsPerSide; col++) {
    const localX = -halfSpanX + col * PITCH_M;
    const u = localX / plateW + 0.5;
    const px = THREE.MathUtils.clamp(u * W, 22, W - 22);

    // Bottom edge (row e, +Z): pinNumber = col + 1
    const botPin = pinByNum.get(col + 1);
    if (botPin) {
      ctx.fillStyle = pinDirColor(botPin.dir);
      ctx.fillText(botPin.label.slice(0, pinsPerSide >= 10 ? 4 : 5), px, H - 23);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.fillRect(px - 2, H - 14, 4, 6);
    }

    // Top edge (row f, -Z): pinNumber = 2 * pinsPerSide - col
    const topPin = pinByNum.get(pinsPerSide * 2 - col);
    if (topPin) {
      ctx.fillStyle = pinDirColor(topPin.dir);
      ctx.fillText(topPin.label.slice(0, pinsPerSide >= 10 ? 4 : 5), px, 25);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.fillRect(px - 2, 8, 4, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;

  topPlateTexCache.set(cacheKey, tex);
  return tex;
}

/** Resolve live Black-Box LED state from runtime simulation snapshot */
export function resolveBlackBoxLedState(
  snap: BlackBoxRuntimeSnapshot | undefined,
  disabled: boolean
): BlackBoxStatusLedState {
  if (disabled || !snap || !snap.powered) return 'off';
  if (snap.meta?.halted === true || snap.pinLevels?.HLT === 1) return 'halted';
  return 'running';
}

/** Update the live Black-Box status LED dome material (emerald = running, amber = HLT, dark = off) */
export function updateBlackBoxStatusLedMaterial(
  mat: THREE.MeshStandardMaterial,
  state: BlackBoxStatusLedState
): void {
  if (state === 'running') {
    mat.color.setHex(0x34d399);
    mat.emissive.setHex(0x10b981);
    mat.emissiveIntensity = 1.65;
  } else if (state === 'halted') {
    mat.color.setHex(0xfbbf24);
    mat.emissive.setHex(0xf59e0b);
    mat.emissiveIntensity = 1.75;
  } else {
    mat.color.setHex(0x1e293b);
    mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0.02;
  }
}

/**
 * Create a photorealistic procedural 3D DIP IC Group for any BlackBoxDefinition.
 * Local origin `(0, 0, 0)` sits at the exact pin footprint center on the breadboard top surface (`y = 0`),
 * matching `ic_dip8.glb`, `ic_dip14.glb`, and `ic_dip16.glb` 1:1.
 */
export function createBlackBoxIcMesh(
  def: BlackBoxDefinition,
  options: BlackBoxMeshOptions = {}
): THREE.Group {
  const envIntensity = options.envIntensity ?? 0.96;
  const maxAnisotropy = options.maxAnisotropy ?? 4;
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;

  const pinsPerSide = resolveBlackBoxPinsPerSide(def);
  const geos = getCachedPackageGeometries(pinsPerSide);
  const accentHex = getBlackBoxAccentHex(def.accent);

  const root = new THREE.Group();
  root.name = `BlackBoxIC_${def.partCode}_${def.packageKind}`;

  const isPcbModule = Boolean(def.pcbModuleSpec);
  const pcbMaskHex: Record<string, number> = {
    green: 0x0e5e38,
    teal: 0x0c6673,
    blue: 0x15408f,
    black: 0x1b222e,
    red: 0x911927,
    purple: 0x542287,
  };
  const bodyColorHex = isPcbModule
    ? pcbMaskHex[def.pcbModuleSpec!.soldermask] ?? 0x0e5e38
    : 0x141821;

  // 1. Matte obsidian-charcoal epoxy body (or Colored FR-4 Soldermask substrate for Saved 3D PCB Modules!)
  const bodyMat = new THREE.MeshStandardMaterial({
    name: `Mat_BBX_Body_${def.id}`,
    color: bodyColorHex,
    roughness: isPcbModule ? 0.36 : 0.52,
    metalness: isPcbModule ? 0.12 : 0.06,
    envMapIntensity: envIntensity,
  });

  const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
  bodyMesh.name = 'BlackBox_Body';
  bodyMesh.castShadow = castShadow;
  bodyMesh.receiveShadow = receiveShadow;
  bodyMesh.userData.sharedGeometry = true;

  const bevelMesh = new THREE.Mesh(geos.bevelGeo, bodyMat);
  bevelMesh.name = 'BlackBox_BevelCap';
  bevelMesh.castShadow = castShadow;
  bevelMesh.receiveShadow = receiveShadow;
  bevelMesh.userData.sharedGeometry = true;

  const notchMat = new THREE.MeshStandardMaterial({
    name: `Mat_BBX_Notch_${def.id}`,
    color: isPcbModule ? 0x081c14 : 0x090c12,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: envIntensity * 0.7,
  });
  const notchMesh = new THREE.Mesh(geos.notchGeo, notchMat);
  notchMesh.name = 'BlackBox_Pin1Notch';
  notchMesh.userData.sharedGeometry = true;

  // 2. Metallic colored accent trim bars along side walls (ENIG Gold trim for Saved PCB Modules!)
  const trimColor = isPcbModule ? 0xd4a32c : accentHex;
  const accentMat = new THREE.MeshStandardMaterial({
    name: `Mat_BBX_Accent_${def.id}`,
    color: trimColor,
    emissive: new THREE.Color(trimColor),
    emissiveIntensity: isPcbModule ? 0.08 : 0.14,
    roughness: 0.24,
    metalness: isPcbModule ? 0.86 : 0.72,
    envMapIntensity: envIntensity * 1.15,
  });
  const accentMesh = new THREE.Mesh(geos.accentTrimGeo, accentMat);
  accentMesh.name = 'BlackBox_AccentTrim';
  accentMesh.castShadow = castShadow;
  accentMesh.receiveShadow = receiveShadow;
  accentMesh.userData.sharedGeometry = true;

  // 3. Bent tin-plated metallic DIP pins (single merged BufferGeometry!)
  const pinMat = new THREE.MeshStandardMaterial({
    name: `Mat_BBX_Pins_${def.id}`,
    color: 0xd4dae4,
    roughness: 0.25,
    metalness: 0.85,
    envMapIntensity: envIntensity * 1.15,
  });
  const pinsMesh = new THREE.Mesh(geos.pinsGeo, pinMat);
  pinsMesh.name = 'BlackBox_Pins';
  pinsMesh.castShadow = castShadow;
  pinsMesh.receiveShadow = receiveShadow;
  pinsMesh.userData.sharedGeometry = true;

  // 4. High-res laser-etched CanvasTexture top plate
  const topTex = getBlackBoxTopPlateTexture(def, pinsPerSide, maxAnisotropy);
  const topPlateMat = new THREE.MeshBasicMaterial({
    name: `Mat_BBX_TopPlate_${def.id}`,
    map: topTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  topPlateMat.userData.skipFlirOverride = true;
  topPlateMat.userData.skipEnvUpdate = true;

  const topPlateMesh = new THREE.Mesh(geos.topPlateGeo, topPlateMat);
  topPlateMesh.name = 'BlackBox_TopPlate';
  topPlateMesh.position.set(0, BODY_TOP_Y + 0.00005, 0);
  topPlateMesh.renderOrder = 6;
  topPlateMesh.userData.sharedGeometry = true;
  topPlateMesh.userData.skipFlirOverride = true;
  topPlateMesh.userData.skipEnvUpdate = true;

  // 5. Tiny live status LED dome + chrome bezel near top-right corner (+X, -Z)
  const { bezelGeo, domeGeo } = getSharedLedGeometries();
  const ledX = geos.bodyLen * 0.5 - 0.00145;
  const ledZ = -(BODY_WIDTH_Z * 0.5 - 0.00115);

  const bezelMesh = new THREE.Mesh(bezelGeo, pinMat);
  bezelMesh.name = 'BlackBox_StatusLedBezel';
  bezelMesh.position.set(ledX, BODY_TOP_Y + 0.00009, ledZ);
  bezelMesh.userData.sharedGeometry = true;

  const ledMat = new THREE.MeshStandardMaterial({
    name: `Mat_BBX_StatusLed_${def.id}`,
    color: 0x1e293b,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0.02,
    roughness: 0.16,
    metalness: 0.08,
    envMapIntensity: envIntensity,
  });
  ledMat.userData.bbxStatusLed = true;
  ledMat.userData.skipFlirOverride = true;
  if (options.previewLedOn) {
    updateBlackBoxStatusLedMaterial(ledMat, 'running');
  }

  const ledMesh = new THREE.Mesh(domeGeo, ledMat);
  ledMesh.name = 'BlackBox_StatusLed';
  ledMesh.position.set(ledX, BODY_TOP_Y + 0.00018, ledZ);
  ledMesh.userData.sharedGeometry = true;
  ledMesh.userData.bbxStatusLed = true;
  ledMesh.userData.skipFlirOverride = true;

  root.add(bodyMesh, bevelMesh, notchMesh, accentMesh, pinsMesh, topPlateMesh, bezelMesh, ledMesh);
  return root;
}
