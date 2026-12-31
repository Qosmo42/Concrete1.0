/**
 * CircuitLoft — Real 3D PCB Board Mesh & Live Mounted-Component Telemetry Rig
 *
 * Self-contained workbench builder (ZERO dependency on lazy-only `PcbEngine3D.ts`) that renders
 * a user's saved PCB design (`pcbModuleSpec.renderMode === 'board-3d'`) directly on the 3D ESD
 * workbench mat with:
 * - Chamfered rounded-corner FR-4 substrate + brass/rubber corner standoffs + M3 gold rings
 * - Baked Top (`F.Cu`) & Bottom (`B.Cu`) CanvasTextures with soldermask, copper pour, routed traces,
 *   ENIG gold pads, vias, footprint courtyards & crisp white silkscreen designators
 * - All real 3D Blender GLB components mounted at their exact `(xMm, yMm, rotationDeg)` positions
 *   (resistors with IEC color bands, ICs with markings, capacitors, terminal blocks, LEDs, RGB LEDs,
 *   and 7-Segment displays!)
 * - Live interactive handles (`RealPcbBoardVisualRig`) so 7-Segment digits (`Seg_A..Seg_DP`),
 *   5mm LEDs (`LED_Dome`), RGB LEDs (`RGB_LED_Dome`), and the onboard PWR LED glow live during MNA!
 */

import * as THREE from 'three';
import type {
  BlackBoxDefinition,
  BlackBoxRuntimeSnapshot,
  SavedPcbFootprintSnapshot,
  SavedPcbMaskId,
  SavedPcbModuleSpec,
} from '../../core/blackbox/types';
import { getCatalogDevice } from '../../core/catalog';
import { parseResistanceInput } from '../../core/colorCodes';
import {
  resolveSevenSegColor,
  type LedColorId,
  type SevenSegColorId,
} from '../../core/contracts';
import { AssetLoader } from '../AssetLoader';
import {
  applyPhase14PreviewDetailsToObject,
  SEVEN_SEG_LIT_PALETTE,
} from './phase14Visuals';
import { applyResistorColorBandsToObject } from './resistorColorTexture';
import { LED_COLOR_PALETTE, type SevenSegKey } from './types';

const MM = 0.001;
const STANDOFF_MM = 1.4;
const SEVEN_SEG_UNLIT_HEX = 0x252932;

const SEG_NODE_TO_KEY: Record<string, SevenSegKey> = {
  Seg_A: 'a',
  Seg_B: 'b',
  Seg_C: 'c',
  Seg_D: 'd',
  Seg_E: 'e',
  Seg_F: 'f',
  Seg_G: 'g',
  Seg_DP: 'dp',
};

const MASK_PALETTES: Record<
  SavedPcbMaskId,
  { base: string; pour: string; trace: string; silk: string; edgeHex: number }
> = {
  green: { base: '#0d3b1b', pour: '#1c6330', trace: '#49b450', silk: '#f8fafc', edgeHex: 0xc2ab74 },
  teal: { base: '#084750', pour: '#127380', trace: '#2dc1cf', silk: '#f4fafb', edgeHex: 0xc2ab74 },
  blue: { base: '#0a275c', pour: '#154ba8', trace: '#3b82f6', silk: '#f5f8fd', edgeHex: 0xc2ab74 },
  black: { base: '#12161f', pour: '#1f2836', trace: '#42536b', silk: '#f8fafc', edgeHex: 0x3b4252 },
  red: { base: '#6e0e16', pour: '#a51c27', trace: '#ef4444', silk: '#fdf4f4', edgeHex: 0xc2ab74 },
  purple: { base: '#36135e', pour: '#5b2496', trace: '#9352dc', silk: '#fef5d8', edgeHex: 0xc2ab74 },
};

export interface RealPcbMountedLed {
  fpId: string;
  mat: THREE.MeshStandardMaterial;
  colorId: LedColorId;
}

export interface RealPcbMountedRgbLed {
  fpId: string;
  mat: THREE.MeshStandardMaterial;
}

export interface RealPcbMountedSevenSeg {
  fpId: string;
  colorId: SevenSegColorId;
  segMats: Partial<Record<SevenSegKey, THREE.MeshStandardMaterial>>;
}

export interface RealPcbBoardVisualRig {
  leds: RealPcbMountedLed[];
  rgbLeds: RealPcbMountedRgbLed[];
  sevenSegs: RealPcbMountedSevenSeg[];
  ownedTextures: THREE.CanvasTexture[];
}

export interface RealPcbBoardMeshOptions {
  envIntensity?: number;
  maxAnisotropy?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Preview mode lights up PWR LED & demo digits on 7-seg displays for turntable previews */
  previewMode?: boolean;
}

function rotatePadMm(lx: number, ly: number, rotDeg: 0 | 90 | 180 | 270): [number, number] {
  switch (rotDeg) {
    case 90:
      return [-ly, lx];
    case 180:
      return [-lx, -ly];
    case 270:
      return [ly, -lx];
    default:
      return [lx, ly];
  }
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/** Bake high-contrast 2D copper + soldermask + pads + silkscreen CanvasTexture for top/bottom PCB face */
function bakeSavedPcbSurfaceTexture(
  def: BlackBoxDefinition,
  spec: SavedPcbModuleSpec,
  layer: 'F.Cu' | 'B.Cu',
  maxAnisotropy: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const maxSide = 1024;
  const wMm = Math.max(20, spec.widthMm);
  const hMm = Math.max(20, spec.heightMm);
  const pxPerMm = Math.min(maxSide / Math.max(wMm, hMm), 16);
  const cw = Math.max(256, Math.round(wMm * pxPerMm));
  const ch = Math.max(256, Math.round(hMm * pxPerMm));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pal = MASK_PALETTES[spec.soldermask] ?? MASK_PALETTES.green;
  const sx = cw / wMm;
  const sy = ch / hMm;
  const isBottom = layer === 'B.Cu';
  const toX = (xMm: number) => (isBottom ? (wMm - xMm) * sx : xMm * sx);
  const toY = (yMm: number) => yMm * sy;

  // 1. Soldermask base
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, cw, ch);

  // 2. Optional GND Copper Pour plane
  if (spec.copperPour) {
    const inset = 1.4;
    ctx.fillStyle = pal.pour;
    ctx.fillRect(inset * sx, inset * sy, (wMm - inset * 2) * sx, (hMm - inset * 2) * sy);
  }

  // 3. Routed copper traces on this layer
  const traces = (spec.traces ?? []).filter((t) => t.layer === layer);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const tr of traces) {
    const wPx = Math.max(2.2, tr.widthMm * sx * 1.15);
    // Subtle dark clearance halo when copperPour is enabled
    if (spec.copperPour) {
      ctx.strokeStyle = pal.base;
      ctx.lineWidth = wPx + Math.max(2.2, 0.35 * sx);
      ctx.beginPath();
      ctx.moveTo(toX(tr.x1), toY(tr.y1));
      ctx.lineTo(toX(tr.x2), toY(tr.y2));
      ctx.stroke();
    }
    ctx.strokeStyle = pal.trace;
    ctx.lineWidth = wPx;
    ctx.beginPath();
    ctx.moveTo(toX(tr.x1), toY(tr.y1));
    ctx.lineTo(toX(tr.x2), toY(tr.y2));
    ctx.stroke();
  }

  // 4. Vias
  for (const v of spec.vias ?? []) {
    const vx = toX(v.xMm);
    const vy = toY(v.yMm);
    const rOut = Math.max(2.6, v.outerDiameterMm * 0.5 * sx);
    const rDrill = Math.max(1.2, v.drillMm * 0.5 * sx);
    ctx.fillStyle = '#e5c158';
    ctx.beginPath();
    ctx.arc(vx, vy, rOut, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090d14';
    ctx.beginPath();
    ctx.arc(vx, vy, rDrill, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Footprint ENIG gold pads & top silkscreen outlines/designators
  const fps = spec.footprints ?? [];
  for (const fp of fps) {
    // Silkscreen courtyard box on F.Cu
    if (!isBottom) {
      ctx.save();
      ctx.translate(toX(fp.xMm), toY(fp.yMm));
      ctx.rotate((fp.rotationDeg * Math.PI) / 180);
      const bw = Math.max(3, fp.bodyWidthMm) * sx;
      const bh = Math.max(2.2, fp.bodyHeightMm) * sy;
      ctx.strokeStyle = pal.silk;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = Math.max(1.2, 0.16 * sx);
      ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
      ctx.restore();
    }

    for (const pad of fp.pads) {
      const [rx, ry] = rotatePadMm(pad.localXMm, pad.localYMm, fp.rotationDeg);
      const px = toX(fp.xMm + rx);
      const py = toY(fp.yMm + ry);
      const rPad = Math.max(3, (pad.diameterMm || 1.6) * 0.5 * sx);
      const rHole = pad.drillMm > 0.05 ? Math.max(1.4, pad.drillMm * 0.5 * sx) : 0;

      if (spec.copperPour) {
        ctx.fillStyle = pal.base;
        ctx.beginPath();
        ctx.arc(px, py, rPad + Math.max(1.4, 0.25 * sx), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#e5c158';
      ctx.beginPath();
      ctx.arc(px, py, rPad, 0, Math.PI * 2);
      ctx.fill();
      if (rHole > 0) {
        ctx.fillStyle = '#0a0f18';
        ctx.beginPath();
        ctx.arc(px, py, rHole, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp silkscreen designator label on top side
    if (!isBottom) {
      const fontPx = Math.max(9, Math.min(18, Math.round(1.65 * sx)));
      ctx.font = `700 ${fontPx}px ui-monospace, Consolas, monospace`;
      ctx.fillStyle = pal.silk;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const labelY = Math.max(fontPx + 2, toY(fp.yMm - fp.bodyHeightMm * 0.5 - 0.8));
      ctx.fillText(fp.designator, toX(fp.xMm), labelY);
    }
  }

  // 6. Auto-added edge header silkscreen labels + pads
  for (const bp of spec.boardPinPositions ?? []) {
    const xMm = bp.localPosM[0] / MM + wMm * 0.5;
    const yMm = bp.localPosM[2] / MM + hMm * 0.5;
    const px = toX(xMm);
    const py = toY(yMm);
    if (bp.isEdgeHeader) {
      ctx.fillStyle = '#e5c158';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(3.5, 0.9 * sx), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0a0f18';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.6, 0.45 * sx), 0, Math.PI * 2);
      ctx.fill();
    }
    if (!isBottom) {
      const lblFont = Math.max(8, Math.min(14, Math.round(1.35 * sx)));
      ctx.font = `800 ${lblFont}px ui-monospace, Consolas, monospace`;
      ctx.fillStyle = bp.pinId === 'VCC' ? '#fca5a5' : bp.pinId === 'GND' ? '#cbd5e1' : '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(bp.pinName, px, Math.max(lblFont + 2, py - Math.max(5, 1.45 * sx)));
    }
  }

  // 7. Board silkscreen perimeter & title footer on top side
  if (!isBottom) {
    ctx.strokeStyle = pal.silk;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = Math.max(1.5, 0.22 * sx);
    const bInset = Math.max(4, 0.85 * sx);
    ctx.strokeRect(bInset, bInset, cw - bInset * 2, ch - bInset * 2);
    ctx.globalAlpha = 0.85;

    const titlePx = Math.max(10, Math.min(18, Math.round(1.7 * sx)));
    ctx.font = `800 ${titlePx}px ui-monospace, Consolas, monospace`;
    ctx.fillStyle = pal.silk;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${def.partCode} · ${Math.round(wMm)}×${Math.round(hMm)}mm`, bInset + 5, bInset + 4);
  }

  // 8. Corner M3 mounting holes (gold ring + dark drill)
  const holeInsetMm = Math.min(3.6, Math.min(wMm, hMm) * 0.14);
  const corners: Array<[number, number]> = [
    [holeInsetMm, holeInsetMm],
    [wMm - holeInsetMm, holeInsetMm],
    [holeInsetMm, hMm - holeInsetMm],
    [wMm - holeInsetMm, hMm - holeInsetMm],
  ];
  for (const [cxMm, cyMm] of corners) {
    const cx = toX(cxMm);
    const cy = toY(cyMm);
    ctx.fillStyle = '#e5c158';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(5, 2.3 * sx), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090d14';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, 1.45 * sx), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function buildCoreBoardStructure(
  def: BlackBoxDefinition,
  spec: SavedPcbModuleSpec,
  options: RealPcbBoardMeshOptions,
  ownedTextures: THREE.CanvasTexture[]
): { group: THREE.Group; topY: number; boardW: number; boardH: number } {
  const envIntensity = options.envIntensity ?? 0.92;
  const maxAniso = options.maxAnisotropy ?? 4;
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;

  const boardW = Math.max(20, spec.widthMm) * MM;
  const boardH = Math.max(20, spec.heightMm) * MM;
  const thickM = Math.max(0.8, spec.thicknessMm ?? 1.6) * MM;
  const standM = STANDOFF_MM * MM;
  const topY = standM + thickM;
  const pal = MASK_PALETTES[spec.soldermask] ?? MASK_PALETTES.green;

  const group = new THREE.Group();
  group.name = `RealPcbBoard_Core_${def.partCode}`;

  // 1. Chamfered FR-4 core slab seated atop 4 corner standoffs
  const cornerR = Math.min(0.0022, Math.min(boardW, boardH) * 0.08);
  const shape = makeRoundedRectShape(boardW, boardH, cornerR);
  const coreGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickM,
    bevelEnabled: true,
    bevelThickness: 0.00012,
    bevelSize: 0.00012,
    bevelSegments: 2,
    curveSegments: 8,
  });
  coreGeo.rotateX(Math.PI / 2);
  coreGeo.translate(0, topY, 0);

  const coreMat = new THREE.MeshStandardMaterial({
    name: `Mat_RealPcb_Core_${def.id}`,
    color: pal.edgeHex,
    roughness: 0.62,
    metalness: 0.04,
    envMapIntensity: envIntensity * 0.85,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.name = 'RealPcbBoard_CoreSlab';
  coreMesh.castShadow = castShadow;
  coreMesh.receiveShadow = receiveShadow;
  group.add(coreMesh);

  // 2. Top (F.Cu) and Bottom (B.Cu) baked copper+soldermask+silkscreen faces
  const topTex = bakeSavedPcbSurfaceTexture(def, spec, 'F.Cu', maxAniso);
  const botTex = bakeSavedPcbSurfaceTexture(def, spec, 'B.Cu', maxAniso);
  if (topTex) ownedTextures.push(topTex);
  if (botTex) ownedTextures.push(botTex);

  const faceW = Math.max(0.005, boardW - 0.0003);
  const faceH = Math.max(0.005, boardH - 0.0003);
  const faceGeo = new THREE.PlaneGeometry(faceW, faceH);
  faceGeo.rotateX(-Math.PI / 2);

  const topMat = new THREE.MeshStandardMaterial({
    name: `Mat_RealPcb_Top_${def.id}`,
    color: topTex ? 0xffffff : pal.base,
    map: topTex ?? null,
    roughness: 0.28,
    metalness: 0.14,
    envMapIntensity: envIntensity * 1.05,
  });
  topMat.userData.skipFlirOverride = false;
  const topFace = new THREE.Mesh(faceGeo, topMat);
  topFace.name = 'RealPcbBoard_TopFace';
  topFace.position.y = topY + 0.00015;
  topFace.receiveShadow = receiveShadow;
  group.add(topFace);

  const botGeo = new THREE.PlaneGeometry(faceW, faceH);
  botGeo.rotateX(Math.PI / 2);
  const botMat = new THREE.MeshStandardMaterial({
    name: `Mat_RealPcb_Bot_${def.id}`,
    color: botTex ? 0xffffff : pal.base,
    map: botTex ?? null,
    roughness: 0.32,
    metalness: 0.14,
    envMapIntensity: envIntensity,
  });
  const botFace = new THREE.Mesh(botGeo, botMat);
  botFace.name = 'RealPcbBoard_BotFace';
  botFace.position.y = standM - 0.00014;
  group.add(botFace);

  // 3. Four brass/dark rubber corner standoffs resting cleanly on y = 0 (ESD mat)
  const footMat = new THREE.MeshStandardMaterial({
    name: `Mat_RealPcb_Standoff_${def.id}`,
    color: 0xc9a23f,
    roughness: 0.34,
    metalness: 0.78,
    envMapIntensity: envIntensity,
  });
  const holeInsetM = Math.min(0.0036, Math.min(boardW, boardH) * 0.14);
  const footGeo = new THREE.CylinderGeometry(0.00175, 0.0019, standM, 14);
  for (const [fx, fz] of [
    [-boardW * 0.5 + holeInsetM, -boardH * 0.5 + holeInsetM],
    [boardW * 0.5 - holeInsetM, -boardH * 0.5 + holeInsetM],
    [-boardW * 0.5 + holeInsetM, boardH * 0.5 - holeInsetM],
    [boardW * 0.5 - holeInsetM, boardH * 0.5 - holeInsetM],
  ] as const) {
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(fx, standM * 0.5, fz);
    foot.castShadow = castShadow;
    group.add(foot);
  }

  // 4. Physical 2.54mm Pin Header Posts for any auto-added external edge header pins
  const edgePins = (spec.boardPinPositions ?? []).filter((p) => p.isEdgeHeader);
  if (edgePins.length > 0) {
    const headersGroup = new THREE.Group();
    headersGroup.name = 'RealPcbBoard_Headers';
    const shroudMat = new THREE.MeshStandardMaterial({
      name: `Mat_RealPcb_HdrPlastic_${def.id}`,
      color: 0x161b22,
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: envIntensity,
    });
    const pinGoldMat = new THREE.MeshStandardMaterial({
      name: `Mat_RealPcb_HdrGold_${def.id}`,
      color: 0xe6c35a,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: envIntensity * 1.15,
    });
    const postGeo = new THREE.BoxGeometry(0.00064, 0.0062, 0.00064);
    const shroudGeo = new THREE.BoxGeometry(0.00248, 0.0025, 0.00248);

    for (const ep of edgePins) {
      const [lx, , lz] = ep.localPosM;
      const shroud = new THREE.Mesh(shroudGeo, shroudMat);
      shroud.position.set(lx, topY + 0.00125, lz);
      shroud.castShadow = castShadow;
      headersGroup.add(shroud);

      const post = new THREE.Mesh(postGeo, pinGoldMat);
      post.position.set(lx, topY + 0.0031, lz);
      post.castShadow = castShadow;
      headersGroup.add(post);
    }
    group.add(headersGroup);
  }

  // 5. Tiny onboard SMD PWR status LED near top-right corner
  const pwrLedMat = new THREE.MeshStandardMaterial({
    name: `Mat_RealPcb_PwrLed_${def.id}`,
    color: 0x1e293b,
    emissive: new THREE.Color(options.previewMode ? 0x10b981 : 0x000000),
    emissiveIntensity: options.previewMode ? 1.2 : 0.02,
    roughness: 0.18,
    metalness: 0.08,
    envMapIntensity: envIntensity,
  });
  pwrLedMat.userData.bbxStatusLed = true;
  pwrLedMat.userData.skipFlirOverride = true;
  const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.0008, 0.0011), pwrLedMat);
  pwrLed.name = 'RealPcbBoard_PwrLed';
  pwrLed.position.set(boardW * 0.5 - 0.0075, topY + 0.0005, -boardH * 0.5 + 0.0042);
  pwrLed.userData.bbxStatusLed = true;
  pwrLed.userData.skipFlirOverride = true;
  group.add(pwrLed);

  return { group, topY, boardW, boardH };
}

/** Build sleek bent tinned-copper leads connecting an axial component's ends down into its 2 PCB pads */
function addAxialLeadsToPads(
  parent: THREE.Group,
  padA: [number, number],
  padB: [number, number],
  bodyCenterY: number,
  topY: number,
  envIntensity: number
): void {
  const leadMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee9,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: envIntensity * 1.1,
  });
  const r = 0.00028;
  const ax = padA[0];
  const az = padA[1];
  const bx = padB[0];
  const bz = padB[1];
  const span = Math.hypot(bx - ax, bz - az);
  if (span < 0.001) return;

  // Horizontal bridge bar at body height
  const hGeo = new THREE.CylinderGeometry(r, r, span, 8);
  hGeo.rotateZ(Math.PI / 2);
  const hMesh = new THREE.Mesh(hGeo, leadMat);
  hMesh.position.set((ax + bx) * 0.5, bodyCenterY, (az + bz) * 0.5);
  hMesh.rotation.y = Math.atan2(-(bz - az), bx - ax);
  parent.add(hMesh);

  // Two vertical legs plunging into pads
  const legH = Math.max(0.0015, bodyCenterY - topY + 0.001);
  const legGeo = new THREE.CylinderGeometry(r, r, legH, 8);
  const legA = new THREE.Mesh(legGeo, leadMat);
  legA.position.set(ax, bodyCenterY - legH * 0.5, az);
  const legB = new THREE.Mesh(legGeo, leadMat);
  legB.position.set(bx, bodyCenterY - legH * 0.5, bz);
  parent.add(legA, legB);
}

/**
 * Asynchronously build a full photorealistic Real 3D PCB Board (`THREE.Group`) with every mounted
 * 3D component (resistors, capacitors, ICs, terminal blocks, LEDs, RGB LEDs & live 7-segment displays!).
 */
export async function createRealPcbBoardMesh(
  def: BlackBoxDefinition,
  options: RealPcbBoardMeshOptions = {}
): Promise<THREE.Group> {
  const spec = def.pcbModuleSpec;
  const root = new THREE.Group();
  root.name = `RealPcbBoard_Root_${def.partCode}`;

  const rig: RealPcbBoardVisualRig = {
    leds: [],
    rgbLeds: [],
    sevenSegs: [],
    ownedTextures: [],
  };
  root.userData.pcbBoardVisualRig = rig;

  if (!spec) return root;

  const envIntensity = options.envIntensity ?? 0.92;
  const maxAniso = options.maxAnisotropy ?? 4;
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;

  const { group: coreGroup, topY } = buildCoreBoardStructure(def, spec, options, rig.ownedTextures);
  root.add(coreGroup);

  const wMm = Math.max(20, spec.widthMm);
  const hMm = Math.max(20, spec.heightMm);
  const fps = spec.footprints ?? [];

  const mountPromises = fps.map(async (fp: SavedPcbFootprintSnapshot) => {
    const dev = getCatalogDevice(fp.catalogId);
    const glbPath = fp.glbPath || dev?.glbPath || '';
    const wx = (fp.xMm - wMm * 0.5) * MM;
    const wz = (fp.yMm - hMm * 0.5) * MM;
    const yawRad = -THREE.MathUtils.degToRad(fp.rotationDeg);

    const fpGroup = new THREE.Group();
    fpGroup.name = `RealPcbPart_${fp.designator}`;
    root.add(fpGroup);

    if (!glbPath) {
      // Clean fallback silhouette for parts without a GLB path
      const bw = Math.max(0.003, fp.bodyWidthMm * MM);
      const bh = Math.max(0.003, fp.bodyHeightMm * MM);
      const boxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bw, 0.004, bh),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.12 })
      );
      boxMesh.position.set(wx, topY + 0.002, wz);
      boxMesh.rotation.y = yawRad;
      boxMesh.castShadow = castShadow;
      fpGroup.add(boxMesh);
      return;
    }

    try {
      const model = await AssetLoader.loadSceneClone(glbPath, {
        envIntensity,
        maxAnisotropy: maxAniso,
        cloneMaterials: true,
        castShadow,
        receiveShadow,
      });

      const manifestEntry = AssetLoader.getManifestAssetByGlb(glbPath);

      // Paint resistor color bands if applicable
      if (dev?.category === 'resistors' && Boolean(dev.assetContract.colorBandMeshName)) {
        const ohms = parseResistanceInput(fp.value) ?? dev.defaultNumericValue ?? 1000;
        applyResistorColorBandsToObject(
          model,
          ohms,
          fp.bandCount ?? dev.defaultBandCount ?? 4,
          dev.defaultTolerancePercent,
          maxAniso,
          fp.catalogId
        );
      }

      // Stamp laser-etched commercial IC markings & 7-seg/RGB preview details
      applyPhase14PreviewDetailsToObject(model, fp.catalogId, fp.partNumber, glbPath, maxAniso);

      // Bind live 7-Segment, 5mm LED & RGB LED handles for real-time MNA glow on the workbench!
      const isSevenSeg = fp.catalogId.startsWith('display-7seg');
      const isRgbLed = fp.catalogId === 'led-rgb-5mm';
      const isSingleLed = fp.catalogId.startsWith('led-') && !isRgbLed;

      const sevenSegMats: Partial<Record<SevenSegKey, THREE.MeshStandardMaterial>> = {};
      const sevenSegColorId = resolveSevenSegColor(fp.sevenSegColor);
      const ledColorId: LedColorId =
        (fp.ledColor as LedColorId) ??
        dev?.defaultParams15.ledColor ??
        (fp.catalogId.includes('green')
          ? 'green'
          : fp.catalogId.includes('blue')
            ? 'blue'
            : fp.catalogId.includes('yellow')
              ? 'yellow'
              : fp.catalogId.includes('white')
                ? 'white'
                : 'red');

      // Hide oversized breadboard-length vertical leads on 2-pin axial parts & replace with clean PCB leads
      const leadNodeSet = new Set(
        manifestEntry?.leadNodeNames?.length
          ? manifestEntry.leadNodeNames
          : (dev?.assetContract.leadNodes ?? [])
      );

      model.traverse((obj) => {
        if (fp.isTwoPinAxial && leadNodeSet.has(obj.name)) {
          obj.visible = false;
          return;
        }
        if (!(obj instanceof THREE.Mesh)) return;

        if (isSevenSeg) {
          const segKey = SEG_NODE_TO_KEY[obj.name];
          if (segKey && obj.material instanceof THREE.MeshStandardMaterial) {
            const cloned = obj.material.clone();
            cloned.userData.skipFlirOverride = true;
            obj.material = cloned;
            sevenSegMats[segKey] = cloned;
          }
        } else if (isSingleLed && obj.name === 'LED_Dome' && obj.material instanceof THREE.MeshStandardMaterial) {
          const pal = LED_COLOR_PALETTE[ledColorId] ?? LED_COLOR_PALETTE.red;
          const cloned = obj.material.clone();
          cloned.color.setHex(options.previewMode ? pal.domeHex : pal.offDomeHex);
          cloned.emissive.setHex(pal.glowHex);
          cloned.emissiveIntensity = options.previewMode ? 0.55 : 0.02;
          cloned.roughness = 0.14;
          cloned.metalness = 0.02;
          cloned.userData.skipFlirOverride = true;
          obj.material = cloned;
          rig.leds.push({ fpId: fp.id, mat: cloned, colorId: ledColorId });
        } else if (isRgbLed && obj.name === 'RGB_LED_Dome' && obj.material instanceof THREE.MeshStandardMaterial) {
          const cloned = obj.material.clone();
          cloned.color.setHex(0xd8e0ea);
          cloned.emissive.setHex(options.previewMode ? 0x38bdf8 : 0x000000);
          cloned.emissiveIntensity = options.previewMode ? 0.55 : 0.02;
          cloned.roughness = 0.14;
          cloned.userData.skipFlirOverride = true;
          obj.material = cloned;
          rig.rgbLeds.push({ fpId: fp.id, mat: cloned });
        }
      });

      if (isSevenSeg && Object.keys(sevenSegMats).length > 0) {
        const segBinding: RealPcbMountedSevenSeg = {
          fpId: fp.id,
          colorId: sevenSegColorId,
          segMats: sevenSegMats,
        };
        rig.sevenSegs.push(segBinding);
        // Initialize dark/unlit (or faint demo "8" in turntable preview)
        applySingleSevenSegState(segBinding, options.previewMode
          ? { a: true, b: true, c: true, d: true, e: true, f: true, g: true, dp: true, brightness: 0.72 }
          : null);
      }

      // Compute tight visible body bounding box to seat component cleanly flush onto topY
      model.updateMatrixWorld(true);
      const bodyBox = new THREE.Box3();
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        if (!fp.isTwoPinAxial && leadNodeSet.has(obj.name)) return;
        bodyBox.expandByObject(obj);
      });
      if (bodyBox.isEmpty()) {
        bodyBox.setFromObject(model);
      }

      const center = bodyBox.getCenter(new THREE.Vector3());
      const minY = Number.isFinite(bodyBox.min.y) ? bodyBox.min.y : 0;

      if (fp.isTwoPinAxial && fp.pads.length >= 2) {
        const [r1x, r1y] = rotatePadMm(fp.pads[0].localXMm, fp.pads[0].localYMm, fp.rotationDeg);
        const [r2x, r2y] = rotatePadMm(fp.pads[1].localXMm, fp.pads[1].localYMm, fp.rotationDeg);
        const p1: [number, number] = [(fp.xMm + r1x - wMm * 0.5) * MM, (fp.yMm + r1y - hMm * 0.5) * MM];
        const p2: [number, number] = [(fp.xMm + r2x - wMm * 0.5) * MM, (fp.yMm + r2y - hMm * 0.5) * MM];
        const midX = (p1[0] + p2[0]) * 0.5;
        const midZ = (p1[1] + p2[1]) * 0.5;
        const bodyH = Math.max(0.0018, bodyBox.max.y - minY);
        const seatBodyY = topY + 0.0004 - minY;
        const axialYaw = Math.atan2(-(p2[1] - p1[1]), p2[0] - p1[0]);

        const holder = new THREE.Group();
        holder.position.set(midX, seatBodyY, midZ);
        holder.rotation.y = axialYaw;
        model.position.set(-center.x, 0, -center.z);
        holder.add(model);
        fpGroup.add(holder);

        addAxialLeadsToPads(fpGroup, p1, p2, topY + 0.0004 + bodyH * 0.5, topY, envIntensity);
      } else {
        // Multi-pin ICs, 7-Segment displays, LEDs, capacitors, terminal blocks, switches, transistors
        const liftClear = isSevenSeg || fp.pcbConnectorKind ? 0.0002 : 0.0003;
        const holder = new THREE.Group();
        holder.position.set(wx, topY + liftClear - minY, wz);
        holder.rotation.y = yawRad;
        model.position.set(-center.x, 0, -center.z);
        holder.add(model);
        fpGroup.add(holder);
      }
    } catch {
      // Fallback block if a specific GLB fails to load
      const bw = Math.max(0.003, fp.bodyWidthMm * MM);
      const bh = Math.max(0.003, fp.bodyHeightMm * MM);
      const boxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(bw, 0.004, bh),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.1 })
      );
      boxMesh.position.set(wx, topY + 0.002, wz);
      boxMesh.rotation.y = yawRad;
      fpGroup.add(boxMesh);
    }
  });

  await Promise.all(mountPromises);
  return root;
}

/** Fast synchronous ghost mesh for smooth placement & 90° rotation of Real 3D PCB Boards on the ESD mat */
export function createRealPcbBoardGhostMesh(
  def: BlackBoxDefinition,
  options: RealPcbBoardMeshOptions = {}
): THREE.Group {
  const spec = def.pcbModuleSpec;
  const root = new THREE.Group();
  root.name = `RealPcbBoard_Ghost_${def.partCode}`;
  if (!spec) return root;

  const ownedTextures: THREE.CanvasTexture[] = [];
  const { group: coreGroup, topY } = buildCoreBoardStructure(
    def,
    spec,
    { ...options, castShadow: false, receiveShadow: false },
    ownedTextures
  );
  root.add(coreGroup);

  const wMm = Math.max(20, spec.widthMm);
  const hMm = Math.max(20, spec.heightMm);
  const partGhostMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.45,
    metalness: 0.1,
    transparent: true,
    opacity: 0.58,
  });

  for (const fp of spec.footprints ?? []) {
    const bw = Math.max(0.003, fp.bodyWidthMm * MM);
    const bh = Math.max(0.003, fp.bodyHeightMm * MM);
    const tall = fp.catalogId.startsWith('display-7seg')
      ? 0.008
      : fp.pcbConnectorKind
        ? 0.01
        : 0.0045;
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, tall, bh), partGhostMat);
    m.position.set((fp.xMm - wMm * 0.5) * MM, topY + tall * 0.5, (fp.yMm - hMm * 0.5) * MM);
    m.rotation.y = -THREE.MathUtils.degToRad(fp.rotationDeg);
    root.add(m);
  }

  return root;
}

function applySingleSevenSegState(
  seg: RealPcbMountedSevenSeg,
  state: {
    a: boolean;
    b: boolean;
    c: boolean;
    d: boolean;
    e: boolean;
    f: boolean;
    g: boolean;
    dp: boolean;
    brightness: number;
  } | null
): void {
  const pal = SEVEN_SEG_LIT_PALETTE[seg.colorId] ?? SEVEN_SEG_LIT_PALETTE.red;
  const keys: SevenSegKey[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
  for (const k of keys) {
    const mat = seg.segMats[k];
    if (!mat) continue;
    const lit = Boolean(state && state[k] && state.brightness > 0.02);
    if (lit && state) {
      const b = Math.min(1, Math.max(0.15, state.brightness));
      mat.color.setHex(pal.albedoHex);
      mat.emissive.setHex(pal.emissiveHex);
      mat.emissiveIntensity = pal.baseIntensity + b * (pal.peakIntensity - pal.baseIntensity);
    } else {
      mat.color.setHex(SEVEN_SEG_UNLIT_HEX);
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0.02;
    }
  }
}

/** Update live 7-Segment displays, LEDs & RGB LEDs mounted on a Real 3D PCB Board during MNA simulation */
export function applySavedPcbBoardVisuals(
  rig: RealPcbBoardVisualRig,
  snap: BlackBoxRuntimeSnapshot | undefined,
  suppressGlow: boolean
): void {
  const visuals = suppressGlow ? undefined : snap?.pcbVisuals;

  // 1. 7-Segment Displays
  for (const seg of rig.sevenSegs) {
    const st = visuals?.sevenSegs?.[seg.fpId] ?? null;
    applySingleSevenSegState(seg, st);
  }

  // 2. Single-Color 5mm LEDs
  for (const led of rig.leds) {
    const pal = LED_COLOR_PALETTE[led.colorId] ?? LED_COLOR_PALETTE.red;
    const b = visuals?.leds?.[led.fpId] ?? 0;
    if (b > 0.02) {
      led.mat.color.setHex(pal.domeHex);
      led.mat.emissive.setHex(pal.glowHex);
      led.mat.emissiveIntensity = 0.38 + Math.min(1, b) * 1.45;
    } else {
      led.mat.color.setHex(pal.offDomeHex);
      led.mat.emissive.setHex(pal.glowHex);
      led.mat.emissiveIntensity = 0.02;
    }
  }

  // 3. RGB LEDs
  for (const rgb of rig.rgbLeds) {
    const ch = visuals?.rgbLeds?.[rgb.fpId];
    if (ch && (ch.r > 0.02 || ch.g > 0.02 || ch.b > 0.02)) {
      rgb.mat.color.setRGB(
        0.22 + ch.r * 0.78,
        0.22 + ch.g * 0.78,
        0.22 + ch.b * 0.78
      );
      rgb.mat.emissive.setRGB(ch.r, ch.g, ch.b);
      rgb.mat.emissiveIntensity = 1.45;
    } else {
      rgb.mat.color.setHex(0xd8e0ea);
      rgb.mat.emissive.setHex(0x000000);
      rgb.mat.emissiveIntensity = 0.02;
    }
  }
}

export function disposeRealPcbBoardVisualRig(rig: RealPcbBoardVisualRig | null | undefined): void {
  if (!rig) return;
  for (const tex of rig.ownedTextures) {
    tex.dispose();
  }
  rig.ownedTextures.length = 0;
  rig.leds.length = 0;
  rig.rgbLeds.length = 0;
  rig.sevenSegs.length = 0;
}
