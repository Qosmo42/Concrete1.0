/**
 * CircuitLoft — Dynamic IEC 60062 4-Band & 5-Band Resistor Color Texture Cache
 *
 * Pure helper module decoupled from ComponentRig so LearningEngine3D and PreviewRenderer
 * can apply live resistor color bands without pulling workbench rig code into lazy chunks!
 */

import * as THREE from 'three';
import {
  RESISTOR_COLOR_META,
  resistanceToColorBands,
  type ColorBandName,
} from '../../core/colorCodes';
import { AssetLoader } from '../AssetLoader';

/** Default fallback resistor UV ranges matching public/models/asset-manifest.json */
const FALLBACK_BAND4_U: Array<[number, number]> = [
  [0.186, 0.268],
  [0.332, 0.406],
  [0.47, 0.544],
  [0.723, 0.803],
];

const FALLBACK_BAND5_U: Array<[number, number]> = [
  [0.165, 0.23],
  [0.28, 0.34],
  [0.39, 0.45],
  [0.5, 0.56],
  [0.735, 0.805],
];

const resistorTextureCache = new Map<string, THREE.CanvasTexture>();

export type ResistorBodyStyle = 'carbon' | 'metal' | 'oxide';

export function inferResistorBodyStyle(catalogId?: string, bandCount: 4 | 5 = 4): ResistorBodyStyle {
  if (catalogId?.includes('oxide')) return 'oxide';
  if (catalogId?.includes('metal') || bandCount === 5) return 'metal';
  return 'carbon';
}

/**
 * Generate a cached high-DPI CanvasTexture for Resistor_Body UV layout matching asset-manifest.json.
 * Updates live whenever the user changes resistance value or switches 4-band / 5-band mode!
 */
export function getResistorColorBandTexture(
  ohms: number,
  bandCount: 4 | 5 = 4,
  tolerancePercent?: number,
  maxAnisotropy = 8,
  bodyStyle?: ResistorBodyStyle
): THREE.CanvasTexture {
  const decoded = resistanceToColorBands(ohms, bandCount, tolerancePercent);
  const style: ResistorBodyStyle = bodyStyle ?? (decoded.bandCount === 5 ? 'metal' : 'carbon');
  const key = `${style}:${decoded.bandCount}:${decoded.bands.join('-')}`;
  const cached = resistorTextureCache.get(key);
  if (cached) return cached;

  const manifestEntry = AssetLoader.getManifestAssetByGlb('/models/resistor_1k.glb');
  const uvMeta = manifestEntry?.resistorUV;
  const bandRanges =
    decoded.bandCount === 5
      ? uvMeta?.band5URanges ?? FALLBACK_BAND5_U
      : uvMeta?.band4URanges ?? FALLBACK_BAND4_U;

  const W = 512;
  const H = 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Authentic matte ceramic body coat: carbon-film tan, precision metal-film sky blue, or 2W power oxide slate-blue
  const baseGrad = ctx.createLinearGradient(0, 0, W, 0);
  if (style === 'oxide') {
    baseGrad.addColorStop(0.0, '#6c7e8e');
    baseGrad.addColorStop(0.15, '#8094a6');
    baseGrad.addColorStop(0.5, '#8ca0b2');
    baseGrad.addColorStop(0.85, '#8094a6');
    baseGrad.addColorStop(1.0, '#6c7e8e');
  } else if (style === 'metal') {
    baseGrad.addColorStop(0.0, '#4684b0');
    baseGrad.addColorStop(0.15, '#599dc9');
    baseGrad.addColorStop(0.5, '#62a9d4');
    baseGrad.addColorStop(0.85, '#599dc9');
    baseGrad.addColorStop(1.0, '#4684b0');
  } else {
    baseGrad.addColorStop(0.0, '#ba915c');
    baseGrad.addColorStop(0.15, '#d4af7a');
    baseGrad.addColorStop(0.5, '#dcb986');
    baseGrad.addColorStop(0.85, '#d4af7a');
    baseGrad.addColorStop(1.0, '#ba915c');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical ceramic shading across circumference (gives organic depth)
  const vGrad = ctx.createLinearGradient(0, 0, 0, H);
  vGrad.addColorStop(0.0, 'rgba(255,255,255,0.06)');
  vGrad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
  vGrad.addColorStop(1.0, 'rgba(0,0,0,0.07)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle end-cap shoulder darkening
  const capL = uvMeta?.capLeftURange ?? [0.13, 0.197];
  const capR = uvMeta?.capRightURange ?? [0.803, 0.87];
  ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
  ctx.fillRect(0, 0, capL[0] * W, H);
  ctx.fillRect(capR[1] * W, 0, W - capR[1] * W, H);

  // Paint crisp IEC 60062 color bands at exact manifest U coordinates
  for (let i = 0; i < decoded.bands.length && i < bandRanges.length; i++) {
    const bandName: ColorBandName = decoded.bands[i];
    const meta = RESISTOR_COLOR_META[bandName];
    const [u0, u1] = bandRanges[i];
    const x0 = Math.round(u0 * W);
    const bw = Math.max(4, Math.round((u1 - u0) * W));

    if (meta.metallic) {
      // Metallic sheen gradient for Gold / Silver tolerance or multiplier bands
      const mg = ctx.createLinearGradient(0, 0, 0, H);
      if (bandName === 'gold') {
        mg.addColorStop(0.0, '#b58922');
        mg.addColorStop(0.28, '#f5d76e');
        mg.addColorStop(0.52, '#d4af37');
        mg.addColorStop(0.78, '#f0cc59');
        mg.addColorStop(1.0, '#9c7319');
      } else {
        mg.addColorStop(0.0, '#9aa2ac');
        mg.addColorStop(0.3, '#eef2f6');
        mg.addColorStop(0.55, '#c0c6cc');
        mg.addColorStop(0.8, '#e3e8ee');
        mg.addColorStop(1.0, '#8d96a0');
      }
      ctx.fillStyle = mg;
      ctx.fillRect(x0, 0, bw, H);
    } else {
      ctx.fillStyle = meta.hex;
      ctx.fillRect(x0, 0, bw, H);
      // Slight glossy enamel micro-edge
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x0 + 1, 0, 2, H);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x0 + bw - 2, 0, 2, H);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = uvMeta?.canvasFlipY ?? false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;

  resistorTextureCache.set(key, tex);
  return tex;
}

/** Apply dynamic color bands to a resistor GLB subtree (also usable by PreviewRenderer & LearningEngine3D!) */
export function applyResistorColorBandsToObject(
  root: THREE.Object3D,
  ohms: number,
  bandCount: 4 | 5 = 4,
  tolerancePercent?: number,
  maxAnisotropy = 8,
  catalogId?: string
): void {
  const style = inferResistorBodyStyle(catalogId, bandCount);
  const tex = getResistorColorBandTexture(ohms, bandCount, tolerancePercent, maxAnisotropy, style);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.name !== 'Resistor_Body' && !obj.name.toLowerCase().includes('resistor_body')) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.map = tex;
        m.color.setHex(0xffffff);
        m.roughness = 0.56;
        m.metalness = 0.02;
        m.needsUpdate = true;
      }
    }
  });
}
