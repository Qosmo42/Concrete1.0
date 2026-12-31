/**
 * CircuitLoft — GLB Asset Cache, Manifest Loader & Fast Cycles-Matched PBR Calibration
 *
 * Performance-tuned for integrated GPUs (e.g. Intel UHD 620) while preserving AgX PBR fidelity:
 * - Downgrades heavy MeshPhysicalMaterial (clearcoat/anisotropy/specular) to crisp MeshStandardMaterial
 * - Enforces FrontSide backface culling on opaque meshes
 * - Caps texture anisotropy at 4x (minimal visual difference, huge GPU bandwidth savings)
 * - Supports selective castShadow filtering to avoid shadow-casting hidden cavities/foam bases
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetManifest, AssetManifestEntry } from '../core/contracts';
import { useStudioStore } from '../store/useStudioStore';

interface MetalPbrOverride {
  colorHex?: number;
  roughness: number;
  metalness: number;
  envBoost: number;
}

/** Cycles-matched metallic & dielectric PBR calibration (photorealistic hardware under AgX studio softboxes!) */
export const METAL_PBR_OVERRIDES: Record<string, MetalPbrOverride> = {
  Mat_BNC_Chrome: { roughness: 0.18, metalness: 0.96, envBoost: 1.08 },
  Mat_BNC_Steel: { roughness: 0.25, metalness: 0.94, envBoost: 1.04 },
  Mat_BNC_GoldPin: { roughness: 0.18, metalness: 0.98, envBoost: 1.28 },
  Mat_Tinned_Lead: { colorHex: 0xe6edf5, roughness: 0.19, metalness: 0.94, envBoost: 1.32 },
  Mat_Aluminum_Can: { roughness: 0.18, metalness: 0.96, envBoost: 1.35 },
  Mat_TO220_Heatsink: { roughness: 0.2, metalness: 0.95, envBoost: 1.24 },
  Mat_Breadboard_SpringClip: { roughness: 0.24, metalness: 0.94, envBoost: 1.08 },
  Mat_Copper_Core: { roughness: 0.2, metalness: 0.96, envBoost: 1.12 },
  Mat_Transformer_Steel: { roughness: 0.28, metalness: 0.9, envBoost: 1.04 },
  Mat_Jack_Metal: { roughness: 0.2, metalness: 0.95, envBoost: 1.08 },
  Mat_Enameled_Copper: {
    colorHex: 0xd85a1a,
    roughness: 0.16,
    metalness: 0.94,
    envBoost: 1.42,
  },
  // Phase 27 — Stamped silver-steel internal LED cathode anvil & anode lead-frame hardware
  Mat_LED_Internal: { colorHex: 0xe2e8f0, roughness: 0.16, metalness: 0.96, envBoost: 1.45 },
  // Phase 33 — Photorealistic Red-Orange Glass Zener Diode internal metallic core & cathode ring
  Mat_Zener_CopperSlug: { roughness: 0.16, metalness: 0.95, envBoost: 1.45 },
  Mat_Zener_SiliconDie: { roughness: 0.22, metalness: 0.86, envBoost: 1.25 },
  Mat_Zener_CathodeBand: { roughness: 0.24, metalness: 0.02, envBoost: 0.95 },
  // Phase 33 — Frosted PIR Fresnel dome & museum-grade soldermask PCBs / Uno v2 textures (preserves baked maps!)
  Mat_PIR_Fresnel: { roughness: 0.32, metalness: 0.0, envBoost: 1.05 },
  Mat_Uno_PCB_Top: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_ESP32_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_Relay_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_HCSR04_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_LCD_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_OLED_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_RC522_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_PIR_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_Soil_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_Buzzer_PCB: { roughness: 0.26, metalness: 0.04, envBoost: 1.15 },
  Mat_Uno_ATmega_Top: { roughness: 0.58, metalness: 0.03, envBoost: 0.85 },
  Mat_Uno_SMDCap_Top: { roughness: 0.22, metalness: 0.92, envBoost: 1.3 },
  Mat_Uno_Header_Labels: { roughness: 0.52, metalness: 0.02, envBoost: 0.82 },
  // Phase 5 — Embedded & IoT Modules metallic materials
  Mat_Metal_Steel: { roughness: 0.2, metalness: 0.94, envBoost: 1.24 },
  Mat_Gold_Pin: { roughness: 0.18, metalness: 0.98, envBoost: 1.35 },
  Mat_Alum_Can: { roughness: 0.18, metalness: 0.96, envBoost: 1.32 },
  Mat_Button_Silver: { roughness: 0.22, metalness: 0.94, envBoost: 1.12 },
  Mat_Brass_Screw: { roughness: 0.24, metalness: 0.94, envBoost: 1.12 },
  Mat_Piezo_Brass: { roughness: 0.24, metalness: 0.94, envBoost: 1.12 },
  // Phase 20/27 — Authentic tactile dielectric hardware surfaces (breadboard ABS, IC epoxy, dipped ceramic, glossy PVC, acrylic LED)
  Mat_Breadboard_ABS: { colorHex: 0xd8d4ca, roughness: 0.8, metalness: 0.0, envBoost: 0.65 },
  Mat_Breadboard_Top: { colorHex: 0xd8d4ca, roughness: 0.8, metalness: 0.0, envBoost: 0.65 },
  Mat_Breadboard_SocketWall: { colorHex: 0x1a1f28, roughness: 0.88, metalness: 0.0, envBoost: 0.5 },
  Mat_IC_Epoxy: { colorHex: 0x181c22, roughness: 0.62, metalness: 0.03, envBoost: 0.78 },
  Mat_Epoxy_Black: { colorHex: 0x181c22, roughness: 0.62, metalness: 0.03, envBoost: 0.78 },
  Mat_7Seg_Face: { colorHex: 0x111419, roughness: 0.48, metalness: 0.02, envBoost: 0.65 },
  Mat_BCD4_Face: { colorHex: 0x111419, roughness: 0.48, metalness: 0.02, envBoost: 0.65 },
  Mat_7Seg_Housing: { colorHex: 0xc4c2bc, roughness: 0.68, metalness: 0.0, envBoost: 0.72 },
  Mat_BCD4_Case: { colorHex: 0xc4c2bc, roughness: 0.68, metalness: 0.0, envBoost: 0.72 },
  Mat_Resistor_Body: { roughness: 0.56, metalness: 0.02, envBoost: 0.8 },
  Mat_Cap_Ceramic_Body: { roughness: 0.18, metalness: 0.0, envBoost: 1.35 },
  Mat_Cap_Ceramic_Face: { roughness: 0.18, metalness: 0.0, envBoost: 1.35 },
  Mat_Cap_Film_WIMA_Red: { roughness: 0.32, metalness: 0.02, envBoost: 1.05 },
  Mat_Cap_Electrolytic_Sleeve: { roughness: 0.2, metalness: 0.04, envBoost: 1.25 },
  Mat_LED_Dome: { roughness: 0.14, metalness: 0.02, envBoost: 1.35 },
  Mat_RGB_LED_Dome: { roughness: 0.14, metalness: 0.02, envBoost: 1.35 },
  // Phase 51 — Authentic matte porcelain ceramic, flameproof resistors, manganin shunts & 4-motor PBR calibration
  Mat_Cement_Ceramic: { roughness: 0.78, metalness: 0.0, envBoost: 0.72 },
  Mat_Cement_Print: { roughness: 0.72, metalness: 0.0, envBoost: 0.74 },
  Mat_Cement_Potting: { roughness: 0.86, metalness: 0.0, envBoost: 0.62 },
  Mat_Fusible_Body: { roughness: 0.62, metalness: 0.0, envBoost: 0.78 },
  Mat_Manganin_Alloy: { roughness: 0.22, metalness: 0.94, envBoost: 1.32 },
  Mat_IC_Notch: { colorHex: 0x101318, roughness: 0.72, metalness: 0.01, envBoost: 0.62 },
  Mat_Aluminum_Score: { roughness: 0.34, metalness: 0.9, envBoost: 1.05 },
  Mat_Rubber_Bung: { roughness: 0.84, metalness: 0.0, envBoost: 0.55 },
  Mat_Motor_Copper_Lug: { roughness: 0.18, metalness: 0.96, envBoost: 1.38 },
  Mat_TT_Yellow_ABS: { roughness: 0.32, metalness: 0.02, envBoost: 1.06 },
  Mat_Stepper_Blue_ABS: { roughness: 0.34, metalness: 0.02, envBoost: 1.02 },
  Mat_Fan_Frame_PBT: { roughness: 0.48, metalness: 0.02, envBoost: 0.84 },
  Mat_Fan_Blade_PBT: { roughness: 0.34, metalness: 0.04, envBoost: 0.98 },
};

let sharedContactShadowTex: THREE.CanvasTexture | null = null;

/** Shared soft rounded-rect grounded contact shadow texture for Cycles-grade bench occlusion */
export function getSharedContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Layered soft blurred dark core -> feathered edges for realistic table crevice AO
  const layers: Array<{ inset: number; radius: number; alpha: number }> = [
    { inset: 12, radius: 38, alpha: 0.1 },
    { inset: 22, radius: 32, alpha: 0.16 },
    { inset: 32, radius: 26, alpha: 0.22 },
    { inset: 42, radius: 20, alpha: 0.28 },
    { inset: 52, radius: 14, alpha: 0.34 },
  ];
  for (const l of layers) {
    const x = l.inset;
    const y = l.inset;
    const w = size - l.inset * 2;
    const h = size - l.inset * 2;
    const r = l.radius;
    ctx.fillStyle = `rgba(3, 6, 12, ${l.alpha})`;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;
  sharedContactShadowTex = tex;
  return tex;
}

/** Build a lightweight grounded contact-shadow quad sitting flush at y = 0.00022 on the ESD mat */
export function createContactShadowPlane(
  widthX: number,
  depthZ: number,
  centerX = 0,
  centerZ = 0,
  opacity = 0.72
): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(widthX, depthZ);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getSharedContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  mat.userData.skipFlirOverride = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(centerX, 0.00022, centerZ);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.skipEnvUpdate = true;
  mesh.userData.skipFlirOverride = true;
  mesh.name = 'ContactShadow';
  return mesh;
}

export interface ClearcoatSpec {
  clearcoat: number;
  clearcoatRoughness: number;
}

/**
 * Phase 26/27 Selective Glossy Dielectric & Lacquer Clearcoat Calibration:
 * Applies crisp studio specular clearcoat ONLY to glossy hardware (LED domes, WIMA film caps,
 * electrolytic PVC sleeves, dipped ceramic caps, enameled copper wire, epoxy IC packages, 7-seg faces,
 * pot housings/knobs, switches, OLED/LCD glass) while keeping matte breadboard ABS & housings fast MeshStandardMaterial!
 */
export const CRISP_CLEARCOAT_SPECS: Record<string, ClearcoatSpec> = {
  Mat_LED_Dome: { clearcoat: 0.85, clearcoatRoughness: 0.12 },
  Mat_RGB_LED_Dome: { clearcoat: 0.85, clearcoatRoughness: 0.12 },
  Mat_Cap_Film_WIMA_Red: { clearcoat: 0.65, clearcoatRoughness: 0.16 },
  Mat_Cap_Electrolytic_Sleeve: { clearcoat: 0.84, clearcoatRoughness: 0.11 },
  Mat_Cap_Ceramic_Body: { clearcoat: 0.9, clearcoatRoughness: 0.09 },
  Mat_Cap_Ceramic_Face: { clearcoat: 0.9, clearcoatRoughness: 0.09 },
  Mat_Enameled_Copper: { clearcoat: 0.72, clearcoatRoughness: 0.1 },
  Mat_IC_Epoxy: { clearcoat: 0.38, clearcoatRoughness: 0.26 },
  Mat_Epoxy_Black: { clearcoat: 0.38, clearcoatRoughness: 0.26 },
  Mat_7Seg_Face: { clearcoat: 0.62, clearcoatRoughness: 0.16 },
  Mat_BCD4_Face: { clearcoat: 0.62, clearcoatRoughness: 0.16 },
  Mat_Pot_Blue: { clearcoat: 0.48, clearcoatRoughness: 0.22 },
  Mat_Pot_Knob: { clearcoat: 0.42, clearcoatRoughness: 0.24 },
  Mat_Switch_Cap: { clearcoat: 0.45, clearcoatRoughness: 0.22 },
  Mat_OLED_Glass: { clearcoat: 0.82, clearcoatRoughness: 0.12 },
  Mat_LCD_Glass: { clearcoat: 0.78, clearcoatRoughness: 0.14 },
  Mat_Glass_Body: { clearcoat: 0.85, clearcoatRoughness: 0.12 },
  Mat_Resistor_Body: { clearcoat: 0.36, clearcoatRoughness: 0.28 },
  // Phase 33 — Zener cathode ring, frosted PIR Fresnel, glossy-satin soldermask PCBs & Uno v2 accents
  Mat_Zener_CathodeBand: { clearcoat: 0.45, clearcoatRoughness: 0.2 },
  Mat_PIR_Fresnel: { clearcoat: 0.35, clearcoatRoughness: 0.22 },
  Mat_Uno_PCB_Top: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_ESP32_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_Relay_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_HCSR04_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_LCD_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_OLED_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_RC522_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_PIR_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_Soil_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_Buzzer_PCB: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  Mat_Uno_ATmega_Top: { clearcoat: 0.28, clearcoatRoughness: 0.32 },
  Mat_Uno_ResetBtn: { clearcoat: 0.45, clearcoatRoughness: 0.22 },
  // Phase 51 — Glossy motor rotor/housing highlights
  Mat_TT_Yellow_ABS: { clearcoat: 0.42, clearcoatRoughness: 0.24 },
  Mat_Stepper_Blue_ABS: { clearcoat: 0.38, clearcoatRoughness: 0.26 },
  Mat_Motor_Spinner_Red: { clearcoat: 0.55, clearcoatRoughness: 0.18 },
  // Phase 52 — Specialty SIP-9 amber coat, RF trimmer & Bourns trimpot blue resin, varactor lacquer
  Mat_SIP9_Amber: { clearcoat: 0.58, clearcoatRoughness: 0.18 },
  Mat_Trimmer_Blue: { clearcoat: 0.48, clearcoatRoughness: 0.2 },
  Mat_Bourns_Blue: { clearcoat: 0.42, clearcoatRoughness: 0.22 },
  Mat_Varactor_Body: { clearcoat: 0.72, clearcoatRoughness: 0.14 },
  Mat_Motor_Spinner_White: { clearcoat: 0.48, clearcoatRoughness: 0.2 },
};

/** Phase 27 CRUMB-inspired translucent optical PMMA acrylic spec for 5mm LEDs with internal lead-frame hardware */
export const TRANSLUCENT_LED_ACRYLIC_SPEC = {
  roughness: 0.07,
  metalness: 0.0,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
  ior: 1.5,
  specularIntensity: 1.0,
  envBoost: 1.55,
  opacity: 0.68,
} as const;

export interface TranslucentOpticalSpec {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  specularIntensity: number;
  envBoost: number;
  opacity: number;
  depthWrite: boolean;
  renderOrder: number;
  receiveShadow: boolean;
}

/**
 * Phase 33 Real-Time WebGL2 Translucent Optical Glass & Polycarbonate Calibration:
 * Matches Cycles AgX glass/polycarbonate refraction clarity with clean depth-sorting over internal hardware!
 */
export const TRANSLUCENT_OPTICAL_SPECS: Record<string, TranslucentOpticalSpec> = {
  Mat_Zener_Glass: {
    roughness: 0.06,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.52,
    specularIntensity: 1.0,
    envBoost: 1.55,
    opacity: 0.62,
    depthWrite: false,
    renderOrder: 2,
    receiveShadow: false,
  },
  Mat_Fuse_Glass: {
    roughness: 0.04,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.5,
    specularIntensity: 1.0,
    envBoost: 1.55,
    opacity: 0.34,
    depthWrite: false,
    renderOrder: 2,
    receiveShadow: false,
  },
  Mat_Servo_Blue_Translucent: {
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    ior: 1.52,
    specularIntensity: 1.0,
    envBoost: 1.35,
    opacity: 0.78,
    depthWrite: false,
    renderOrder: 2,
    receiveShadow: false,
  },
};

const INTERNAL_LED_NODE_RE = /led_rgb_internal|led_internal|internal_frame|led_anvil|anvil|reflector_cup|led_die/i;
const INTERNAL_LED_MAT_RE = /^Mat_LED_Internal|^Mat_LED_Anvil|^Mat_LED_Die/i;
const OPAQUE_INTERNAL_NODE_RE =
  /led_rgb_internal|led_internal|internal_frame|diode_internal_core|fuse_filament|led_anvil|anvil|reflector_cup|led_die|servo_internal|servo_gear/i;
const SOLDERMASK_PCB_MAT_RE = /^Mat_[A-Za-z0-9]+_PCB(_Top)?$/;

/** Detect whether an LED GLB graph contains internal metallic lead-frame / cathode anvil hardware */
export function hasInternalLedHardware(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name && INTERNAL_LED_NODE_RE.test(obj.name)) {
      found = true;
      return;
    }
    if (obj instanceof THREE.Mesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m?.name && INTERNAL_LED_MAT_RE.test(m.name)) {
          found = true;
          return;
        }
      }
    }
  });
  return found;
}

function isLedDomeMaterialName(name: string): boolean {
  return (
    name === 'Mat_LED_Dome' ||
    name === 'Mat_RGB_LED_Dome' ||
    name.startsWith('Mat_LED_Dome_') ||
    name.startsWith('Mat_RGB_LED_Dome_')
  );
}

/** Resolve selective crisp clearcoat spec by exact material name or glossy dielectric prefix */
export function getCrispClearcoatSpec(materialName: string): ClearcoatSpec | null {
  if (!materialName) return null;
  const exact = CRISP_CLEARCOAT_SPECS[materialName];
  if (exact) return exact;
  // Never add glossy clearcoat to matte breadboard ABS, fiberglass PCB edges, internal metal frames, or matte housings
  if (
    materialName.startsWith('Mat_Breadboard_') ||
    materialName.startsWith('Mat_7Seg_Housing') ||
    materialName.startsWith('Mat_BCD4_Case') ||
    materialName.startsWith('Mat_LED_Internal') ||
    materialName.endsWith('_PCB_Edge') ||
    materialName === 'Mat_Zener_CopperSlug' ||
    materialName === 'Mat_Zener_SiliconDie' ||
    materialName === 'Mat_Zener_Marking'
  ) {
    return null;
  }
  if (SOLDERMASK_PCB_MAT_RE.test(materialName)) {
    return { clearcoat: 0.55, clearcoatRoughness: 0.18 };
  }
  if (materialName.startsWith('Mat_LED_') || materialName.startsWith('Mat_RGB_LED_')) {
    return { clearcoat: 0.85, clearcoatRoughness: 0.12 };
  }
  if (materialName.startsWith('Mat_Cap_Ceramic_')) {
    return { clearcoat: 0.9, clearcoatRoughness: 0.09 };
  }
  if (materialName.startsWith('Mat_Cap_Film_')) {
    return { clearcoat: 0.65, clearcoatRoughness: 0.16 };
  }
  if (materialName.startsWith('Mat_Cap_Elec')) {
    return { clearcoat: 0.84, clearcoatRoughness: 0.11 };
  }
  if (materialName.startsWith('Mat_IC_Epoxy') || materialName.startsWith('Mat_Epoxy_')) {
    return { clearcoat: 0.38, clearcoatRoughness: 0.26 };
  }
  if (materialName.startsWith('Mat_Pot_Blue') || materialName.startsWith('Mat_Pot_Knob')) {
    return { clearcoat: 0.45, clearcoatRoughness: 0.22 };
  }
  if (materialName.startsWith('Mat_Switch_Cap') || materialName.startsWith('Mat_Switch_Knob')) {
    return { clearcoat: 0.45, clearcoatRoughness: 0.22 };
  }
  return null;
}

export interface CalibrateOptions {
  envIntensity?: number;
  maxAnisotropy?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  castShadowFilter?: (mesh: THREE.Mesh) => boolean;
  /** Enable selective glossy dielectric clearcoat reflections (default: true) */
  crispReflections?: boolean;
}

/** Upgrade a MeshStandardMaterial to a crisp clearcoated MeshPhysicalMaterial for glossy dielectric hardware */
function toCrispPhysicalMaterial(
  mat: THREE.MeshStandardMaterial,
  spec: ClearcoatSpec
): THREE.MeshPhysicalMaterial {
  if (mat instanceof THREE.MeshPhysicalMaterial) {
    mat.clearcoat = spec.clearcoat;
    mat.clearcoatRoughness = spec.clearcoatRoughness;
    mat.reflectivity = 0.68;
    mat.userData = { ...mat.userData, crispClearcoat: spec };
    return mat;
  }
  const phys = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color.clone(),
    roughness: mat.roughness,
    metalness: mat.metalness,
    map: mat.map,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: mat.roughnessMap,
    metalnessMap: mat.metalnessMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity,
    emissive: mat.emissive.clone(),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity,
    alphaMap: mat.alphaMap,
    alphaTest: mat.alphaTest,
    transparent: mat.transparent,
    opacity: mat.opacity,
    depthWrite: mat.depthWrite,
    side: mat.transparent ? mat.side : THREE.FrontSide,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    reflectivity: 0.68,
  });
  phys.userData = { ...mat.userData, crispClearcoat: spec };
  if (!mat.userData?.sharedMaterial) {
    mat.dispose();
  }
  return phys;
}

/** Downgrade a heavy MeshPhysicalMaterial (clearcoat/anisotropy/specular) into fast MeshStandardMaterial */
function toFastStandardMaterial(mat: THREE.MeshPhysicalMaterial): THREE.MeshStandardMaterial {
  const std = new THREE.MeshStandardMaterial({
    name: mat.name,
    color: mat.color.clone(),
    roughness: mat.roughness,
    metalness: mat.metalness,
    map: mat.map,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: mat.roughnessMap,
    metalnessMap: mat.metalnessMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity,
    emissive: mat.emissive.clone(),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity,
    alphaMap: mat.alphaMap,
    alphaTest: mat.alphaTest,
    transparent: mat.transparent,
    opacity: mat.opacity,
    depthWrite: mat.depthWrite,
    side: mat.transparent ? mat.side : THREE.FrontSide,
  });
  std.userData = { ...mat.userData };
  mat.dispose();
  return std;
}

/**
 * Apply Cycles-matched AgX metallic PBR overrides, selective clearcoat / translucent LED acrylic,
 * fast shader downgrade for matte parts, backface culling, bounded texture anisotropy, and selective shadow flags.
 */
export function calibrateGlbMaterials(
  root: THREE.Object3D,
  options: CalibrateOptions = {}
): void {
  const envIntensity = options.envIntensity ?? 1.0;
  const targetAniso = Math.max(1, options.maxAnisotropy ?? 16);
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  const castFilter = options.castShadowFilter;
  const crispReflections = options.crispReflections ?? true;
  const sceneHasInternalLed = hasInternalLedHardware(root);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = castShadow && (!castFilter || castFilter(obj));
    obj.receiveShadow = receiveShadow;
    if (obj.name && OPAQUE_INTERNAL_NODE_RE.test(obj.name)) {
      // Ensure opaque internal hardware (LED anvil/dies, Zener copper slugs, fuse filament, servo gears)
      // renders cleanly at renderOrder = 0 BEFORE translucent outer glass/acrylic/polycarbonate shells!
      obj.renderOrder = 0;
    }

    let meshTargetRenderOrder = obj.renderOrder;
    let meshDisableReceiveShadow = false;
    const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const fixed = rawMats.map((mat) => {
      if (!mat) return mat;
      let active: THREE.Material = mat;
      const isLedDome = isLedDomeMaterialName(mat.name);
      const isOriginallyTranslucent =
        mat.transparent === true || (typeof mat.opacity === 'number' && mat.opacity < 0.99);
      const useTranslucentLed = isLedDome && (sceneHasInternalLed || isOriginallyTranslucent);
      const opticalSpec: TranslucentOpticalSpec | undefined = useTranslucentLed
        ? {
            ...TRANSLUCENT_LED_ACRYLIC_SPEC,
            depthWrite: false,
            renderOrder: 2,
            receiveShadow: false,
          }
        : TRANSLUCENT_OPTICAL_SPECS[mat.name];
      const isZenerMarking = mat.name === 'Mat_Zener_Marking';

      const coatSpec: ClearcoatSpec | null = opticalSpec
        ? {
            clearcoat: opticalSpec.clearcoat,
            clearcoatRoughness: opticalSpec.clearcoatRoughness,
          }
        : getCrispClearcoatSpec(mat.name);

      if (opticalSpec && mat instanceof THREE.MeshStandardMaterial) {
        active = toCrispPhysicalMaterial(mat, {
          clearcoat: crispReflections ? opticalSpec.clearcoat : 0,
          clearcoatRoughness: opticalSpec.clearcoatRoughness,
        });
        if (opticalSpec.renderOrder > meshTargetRenderOrder) {
          meshTargetRenderOrder = opticalSpec.renderOrder;
        }
        if (!opticalSpec.receiveShadow) {
          meshDisableReceiveShadow = true;
        }
      } else if (crispReflections && coatSpec && mat instanceof THREE.MeshStandardMaterial) {
        active = toCrispPhysicalMaterial(mat, coatSpec);
      } else if (mat instanceof THREE.MeshPhysicalMaterial) {
        // Keep matte & non-glossy parts on fast MeshStandardMaterial for iGPU speed
        active = toFastStandardMaterial(mat);
      }

      if (active instanceof THREE.MeshStandardMaterial) {
        if (opticalSpec) {
          active.roughness = opticalSpec.roughness;
          active.metalness = opticalSpec.metalness;
          active.transparent = true;
          active.opacity = opticalSpec.opacity;
          active.depthWrite = opticalSpec.depthWrite;
          active.side = THREE.FrontSide;
          if (active instanceof THREE.MeshPhysicalMaterial) {
            active.clearcoat = crispReflections ? opticalSpec.clearcoat : 0;
            active.clearcoatRoughness = opticalSpec.clearcoatRoughness;
            active.ior = opticalSpec.ior;
            active.specularIntensity = opticalSpec.specularIntensity;
          }
          active.userData.envBoost = opticalSpec.envBoost;
          active.userData.translucentOptical = true;
          if (useTranslucentLed) {
            active.userData.translucentLedAcrylic = true;
          }
          active.userData.crispClearcoat = {
            clearcoat: opticalSpec.clearcoat,
            clearcoatRoughness: opticalSpec.clearcoatRoughness,
          };
        } else if (isZenerMarking) {
          // Crisp alpha-cutout ink pad-print over glass barrel (zero transparent blend haze!)
          active.alphaTest = 0.5;
          active.transparent = false;
          active.depthWrite = true;
          active.side = THREE.FrontSide;
          active.roughness = 0.42;
          active.metalness = 0.0;
          if (3 > meshTargetRenderOrder) {
            meshTargetRenderOrder = 3;
          }
        } else {
          // Enable backface culling on all opaque surfaces (Blender exports doubleSided: true by default)
          if (!active.transparent) {
            active.side = THREE.FrontSide;
          }

          const override = METAL_PBR_OVERRIDES[active.name];
          if (override) {
            if (override.colorHex !== undefined && !active.map) {
              active.color.setHex(override.colorHex);
            }
            if (!active.roughnessMap || active.name.startsWith('Mat_Breadboard_')) {
              active.roughness = override.roughness;
              active.metalness = override.metalness;
            }
            active.userData.envBoost = override.envBoost;
          }
          if (coatSpec) {
            active.userData.crispClearcoat = coatSpec;
          }
        }

        const boost = (active.userData.envBoost as number | undefined) ?? 1.0;
        active.envMapIntensity = envIntensity * boost;

        const colorTextures = [active.map, active.emissiveMap];
        for (const tex of colorTextures) {
          if (tex) {
            if (tex.anisotropy !== targetAniso) {
              tex.anisotropy = targetAniso;
            }
            if (!tex.generateMipmaps) {
              tex.generateMipmaps = true;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
            }
            tex.needsUpdate = true;
          }
        }
        // Discrete GPUs (targetAniso >= 8) get crisp 8x PBR data-map filtering; iGPUs stay bounded at 4x!
        const pbrDataAniso = targetAniso >= 8 ? Math.min(8, targetAniso) : Math.min(4, targetAniso);
        const pbrDataTextures = [
          active.roughnessMap,
          active.metalnessMap,
          active.normalMap,
          active.aoMap,
        ];
        for (const tex of pbrDataTextures) {
          if (tex) {
            if (tex.anisotropy !== pbrDataAniso) {
              tex.anisotropy = pbrDataAniso;
            }
            if (!tex.generateMipmaps) {
              tex.generateMipmaps = true;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
            }
            tex.needsUpdate = true;
          }
        }
        active.needsUpdate = true;
      }

      return active;
    });

    if (meshTargetRenderOrder > obj.renderOrder) {
      obj.renderOrder = meshTargetRenderOrder;
    }
    if (meshDisableReceiveShadow) {
      // Avoid dark internal hardware shadow projection onto translucent outer glass/acrylic/polycarbonate shells
      obj.receiveShadow = false;
    }

    obj.material = Array.isArray(obj.material) ? fixed : fixed[0];
  });
}

/** Toggle live crisp clearcoat & specular intensity across an already-loaded 3D subtree */
export function setSubtreeCrispReflections(
  root: THREE.Object3D,
  enabled: boolean,
  envIntensity?: number
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.material) return;
    if (obj.userData.skipEnvUpdate) return;
    const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let swapped = false;
    const nextMats = rawMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const spec =
        (m.userData?.crispClearcoat as ClearcoatSpec | undefined) ??
        getCrispClearcoatSpec(m.name);
      let cur: THREE.MeshStandardMaterial = m;
      if (spec) {
        if (enabled && !(cur instanceof THREE.MeshPhysicalMaterial)) {
          cur = toCrispPhysicalMaterial(cur, spec);
          swapped = true;
        } else if (cur instanceof THREE.MeshPhysicalMaterial) {
          cur.clearcoat = enabled ? spec.clearcoat : 0;
          cur.clearcoatRoughness = spec.clearcoatRoughness;
          cur.needsUpdate = true;
        }
      }
      if (envIntensity !== undefined) {
        const boost = (cur.userData.envBoost as number | undefined) ?? 1.0;
        cur.envMapIntensity = envIntensity * boost;
      }
      return cur;
    });
    if (swapped) {
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    }
  });
}

/** Update environment map intensity across an already calibrated scene subtree on theme change */
export function updateSubtreeEnvIntensity(root: THREE.Object3D, envIntensity: number): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.material) return;
    if (obj.userData.skipEnvUpdate) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial) {
        const boost = (m.userData.envBoost as number | undefined) ?? 1.0;
        m.envMapIntensity = envIntensity * boost;
      }
    }
  });
}

/** Deep-clone a GLB scene so each instance has independent transform & optional independent materials */
export function cloneGlbScene(template: THREE.Group, cloneMaterials = true): THREE.Group {
  const clone = template.clone(true);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.material) return;
    if (cloneMaterials) {
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => {
          const cm = m.clone();
          cm.userData = { ...cm.userData, sharedMaterial: false };
          return cm;
        });
      } else {
        const cm = obj.material.clone();
        cm.userData = { ...cm.userData, sharedMaterial: false };
        obj.material = cm;
      }
    } else {
      // Uncloned materials are shared with the AssetLoader template cache — never dispose on instance removal!
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) m.userData.sharedMaterial = true;
      }
    }
  });
  return clone;
}

/** Dispose all cloned materials (and optionally geometries) under an Object3D */
export function disposeObjectSubtree(
  root: THREE.Object3D,
  options: { disposeGeometries?: boolean; disposeTextures?: boolean } = {}
): void {
  const disposeGeos = options.disposeGeometries ?? false;
  const disposeTex = options.disposeTextures ?? false;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) && !(obj instanceof THREE.Sprite)) return;
    if (disposeGeos && obj instanceof THREE.Mesh && obj.geometry && !obj.userData.sharedGeometry) {
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || m.userData?.sharedMaterial) continue;
      if (disposeTex) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && !std.map.userData?.sharedTexture) std.map.dispose();
        if (std.emissiveMap && !std.emissiveMap.userData?.sharedTexture) std.emissiveMap.dispose();
      }
      m.dispose();
    }
  });
}

/** Build a translucent hologram/ghost clone from a GLB template for placement previews */
export function createGhostFromTemplate(
  template: THREE.Group,
  colorHex = 0x38bdf8,
  opacity = 0.52
): THREE.Group {
  const ghost = template.clone(true);
  const ghostMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 0.32,
    roughness: 0.35,
    metalness: 0.15,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  ghost.userData.ghostMaterial = ghostMat;
  ghost.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.material = ghostMat;
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.userData.skipEnvUpdate = true;
    }
  });
  return ghost;
}

/** Update tint of a ghost created by createGhostFromTemplate */
export function setGhostTint(ghost: THREE.Group, colorHex: number, opacity = 0.52): void {
  const mat = ghost.userData.ghostMaterial as THREE.MeshStandardMaterial | undefined;
  if (!mat) return;
  mat.color.setHex(colorHex);
  mat.emissive.setHex(colorHex);
  mat.opacity = opacity;
}

function resolveModelUrl(url: string): string {
  return url.startsWith('/models/') ? `${import.meta.env.BASE_URL}${url.slice(1)}` : url;
}

class SharedAssetLoader {
  private readonly gltfLoader = new GLTFLoader();
  private readonly glbCache = new Map<string, Promise<GLTF>>();
  private manifestPromise: Promise<AssetManifest | null> | null = null;
  private manifestData: AssetManifest | null = null;

  /** Fetch & cache /models/asset-manifest.json and sync into Zustand store */
  async loadManifest(url = '/models/asset-manifest.json'): Promise<AssetManifest | null> {
    if (this.manifestData) return this.manifestData;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch(resolveModelUrl(url))
        .then(async (res) => {
          if (!res.ok) throw new Error(`Failed to fetch manifest (${res.status})`);
          const data = (await res.json()) as AssetManifest;
          this.manifestData = data;
          useStudioStore.getState().setAssetManifest(data);
          return data;
        })
        .catch((err) => {
          console.warn('[CircuitLoft AssetLoader] Could not load asset-manifest.json:', err);
          this.manifestPromise = null;
          return null;
        });
    }
    return this.manifestPromise;
  }

  getManifestSync(): AssetManifest | null {
    return this.manifestData ?? useStudioStore.getState().assetManifest;
  }

  getManifestAssetByGlb(glbPath: string): AssetManifestEntry | null {
    if (!glbPath) return null;
    const manifest = this.getManifestSync();
    if (!manifest) return null;
    for (const entry of Object.values(manifest.assets)) {
      if (entry.path === glbPath || glbPath.endsWith(`/${entry.filename}`)) {
        return entry;
      }
    }
    return null;
  }

  /** Load and cache a GLTF asset by URL path */
  loadGltf(glbPath: string): Promise<GLTF> {
    let promise = this.glbCache.get(glbPath);
    if (!promise) {
      promise = new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          resolveModelUrl(glbPath),
          (gltf) => resolve(gltf),
          undefined,
          (err) => {
            this.glbCache.delete(glbPath);
            reject(err);
          }
        );
      });
      this.glbCache.set(glbPath, promise);
    }
    return promise;
  }

  /** Load a fresh calibrated scene clone from cache */
  async loadSceneClone(
    glbPath: string,
    options: CalibrateOptions & { cloneMaterials?: boolean } = {}
  ): Promise<THREE.Group> {
    const gltf = await this.loadGltf(glbPath);
    const cloned = cloneGlbScene(gltf.scene, options.cloneMaterials ?? true);
    calibrateGlbMaterials(cloned, options);
    return cloned;
  }
}

export const AssetLoader = new SharedAssetLoader();
