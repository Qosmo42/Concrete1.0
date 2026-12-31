/**
 * CircuitLoft — Phase 14 Commercial Digital Logic, 7-Segment, RGB LED, DC Motor & Switch 3D Drivers
 *
 * Encapsulates:
 * - Cached laser-etched top CanvasTexture marking plates on DIP-14 / DIP-16 logic & MSI ICs
 *   (`SN74HC08N`, `SN74HC04N`, `CD4511BE`, `CD4026BE`, etc.)
 * - Per-instance cloned 8-segment emissive LED drivers for `display_7seg_5161as.glb` (`Seg_A`..`Seg_DP`)
 *   powering Lab #30's live ticking 6-digit `HH:MM:SS` Digital Clock!
 * - Per-instance cloned `RGB_LED_Dome` driver for `led_rgb_5mm.glb` with blended R+G+B emissive + halo
 * - Smooth Z-axis shaft rotation for `motor_dc_fa130.glb` (`Motor_Shaft`) — 0 overhead when stopped
 * - Interactive 3D sliding & clicking for `switch_slide_ss12d00.glb` (`Switch_Slide_Knob`)
 *   and `switch_dip_4.glb` (`DIP_Lever_1`..`DIP_Lever_4`)
 */

import * as THREE from 'three';
import type { CatalogDevice } from '../../core/catalog';
import {
  SEVEN_SEG_COLOR_HEX,
  resolveSevenSegColor,
  type LiveSimulationResult,
  type SevenSegColorId,
} from '../../core/contracts';
import { isDigitalLogicCatalogId } from '../../core/phase14Catalog';
import { COOLING_FAN_SPECS, isCoolingFanCatalogId } from '../../core/thermalCoolingPhysics';
import type { PlacedComponent } from '../../core/types';
import {
  LED_COLOR_PALETTE,
  type ManagedComponentEntry,
  type SevenSegKey,
} from './types';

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

/**
 * Calibrated for THREE.AgXToneMapping: pure-chroma RGB channels + controlled emissive intensity
 * prevent AgX highlight rolloff from desaturating cyan/green/amber LEDs toward pale white!
 */
export const SEVEN_SEG_LIT_PALETTE: Record<
  SevenSegColorId,
  { albedoHex: number; emissiveHex: number; baseIntensity: number; peakIntensity: number }
> = {
  red: { albedoHex: 0xdc1e1e, emissiveHex: 0xff1010, baseIntensity: 0.6, peakIntensity: 1.92 },
  green: { albedoHex: 0x0ab230, emissiveHex: 0x00ee42, baseIntensity: 0.52, peakIntensity: 1.58 },
  blue: { albedoHex: 0x1d58ea, emissiveHex: 0x0e68ff, baseIntensity: 0.62, peakIntensity: 2.02 },
  amber: { albedoHex: 0xd96e00, emissiveHex: 0xff9200, baseIntensity: 0.56, peakIntensity: 1.76 },
  cyan: { albedoHex: 0x009ec2, emissiveHex: 0x00d8ff, baseIntensity: 0.5, peakIntensity: 1.52 },
  white: { albedoHex: 0xe6f0ff, emissiveHex: 0xf4f9ff, baseIntensity: 0.66, peakIntensity: 2.05 },
};

const SEVEN_SEG_UNLIT_HEX = 0x252932;

const SEVEN_SEG_LIT_HEX: Record<SevenSegColorId, number> = {
  red: new THREE.Color(SEVEN_SEG_COLOR_HEX.red).getHex(),
  green: new THREE.Color(SEVEN_SEG_COLOR_HEX.green).getHex(),
  blue: new THREE.Color(SEVEN_SEG_COLOR_HEX.blue).getHex(),
  amber: new THREE.Color(SEVEN_SEG_COLOR_HEX.amber).getHex(),
  cyan: new THREE.Color(SEVEN_SEG_COLOR_HEX.cyan).getHex(),
  white: new THREE.Color(SEVEN_SEG_COLOR_HEX.white).getHex(),
};
void SEVEN_SEG_LIT_HEX;

const IC_SUBTITLE_BY_CATALOG: Record<string, string> = {
  // Digital Logic DIP-14 / DIP-16
  'ic-74hc04': 'HEX INVERTER',
  'ic-74hc08': 'QUAD 2-IN AND',
  'ic-74hc32': 'QUAD 2-IN OR',
  'ic-74hc00': 'QUAD 2-IN NAND',
  'ic-74hc02': 'QUAD 2-IN NOR',
  'ic-74hc86': 'QUAD 2-IN XOR',
  'ic-74hc266': 'QUAD 2-IN XNOR',
  'ic-74hc74': 'DUAL D FLIP-FLOP',
  'ic-74hc90': 'BCD DECADE CTR',
  'ic-cd4511': 'BCD -> 7-SEG',
  'ic-cd4026': 'DECADE 7-SEG CTR',
  // Iconic Analog DIP-8 / DIP-14 Op-Amps, Comparators & Timer
  'ic-ne555': 'TIMER',
  'ic-lm741': 'OP-AMP',
  'ic-lm358': 'DUAL OP-AMP',
  'ic-lm324': 'QUAD OP-AMP',
  'ic-tl072': 'JFET DUAL',
  'ic-tl081': 'JFET OP-AMP',
  'ic-ne5532': 'LOW-NOISE',
  'ic-op07': 'PRECISION DC',
  'ic-mcp6002': 'RRIO 1MHz',
  'ic-ad8051': '110MHz HS',
  'ic-opa2134': 'HI-FI AUDIO',
  'ic-lm393': 'DUAL COMP',
  'ic-ina128': 'INST AMP',
  // Regulators, MOSFETs & Transistors
  'reg-lm7805': '+5V 1.5A',
  'reg-lm7812': '+12V 1.5A',
  'reg-lm317t': 'ADJ 1.25-37V',
  'mosfet-irfz44n': '55V 49A N-CH',
  'mosfet-irf540n': '100V 33A N-CH',
  'mosfet-irf640n': '200V 18A N-CH',
  'mosfet-irlz44n': 'LOGIC 5V N-CH',
  'mosfet-irf9540n': '-100V P-CH',
  'mosfet-bs250': '-45V P-MOS',
  'bjt-bd139': 'NPN 80V 1.5A',
  'bjt-bd140': 'PNP -80V 1.5A',
  'bjt-tip120': 'DARLINGTON 5A',
  'bjt-2n2222a': 'NPN 40V',
  'bjt-bc547b': 'NPN 45V',
  'bjt-2n3904': 'NPN 40V',
  'bjt-2n3906': 'PNP 40V',
  'bjt-bc557b': 'PNP 45V',
  'bjt-bf199': 'RF 550MHz NPN',
  'mosfet-2n7000': 'N-MOS 60V',
  // Phase 52 Specialty Digital, Power, RF & Analog ICs
  'ic-74hc595': '8-BIT SIPO',
  'ic-74hc151': '8:1 MUX',
  'ic-74hc244': 'OCTAL 3-STATE',
  'ic-l293d': 'DUAL H-BRIDGE',
  'ic-sa612': 'RF MIXER',
  'diode-tl431': '2.5V SHUNT REF',
};

/**
 * Phase 51: Smooth, stroboscope-free perceptual angular velocity curve (rad/s) for 3D motor animation.
 *
 * Prevents high-RPM motors (like FA-130 @ 12,000 RPM) from saturating at 0.2 V while keeping
 * every voltage step (1.5V -> 3V -> 6V -> 9V -> 12V) visually distinct, smooth & polarity-faithful
 * well below 60 FPS Nyquist aliasing!
 */
export function computeVisualMotorOmegaRadPerSec(rpm: number, nominalRpm = 12000): number {
  if (!Number.isFinite(rpm) || Math.abs(rpm) < 1) return 0;
  const sign = rpm >= 0 ? 1 : -1;
  const absRpm = Math.abs(rpm);

  // Slow geared motors (e.g. Yellow TT 1:48 @ 200 RPM): use true physical speed softly capped below Nyquist
  if (nominalRpm <= 400) {
    const rawRadS = (absRpm / 60) * Math.PI * 2;
    return sign * (26.0 * Math.tanh(rawRadS / 26.0));
  }

  // High-speed motors (FA-130 12,000 RPM, BLDC Fan 6,000 RPM): smooth non-linear ratio curve
  // 1.5V (r=0.25) -> ~8.7 rad/s (~1.4 rev/s), 3V (r=0.5) -> ~14.4 rad/s, 6V (r=1.0) -> ~22.8 rad/s, 9V (r=1.5) -> ~28.5 rad/s
  const ratio = absRpm / Math.max(500, nominalRpm);
  const mag = 1.8 + 34.0 * Math.tanh(0.72 * Math.pow(ratio, 0.9));
  return sign * mag;
}

/** Convenience helper for Learning Studio / Mini-Breadboard voltage-slider previews */
export function computeVisualMotorOmegaFromVoltage(
  voltageV: number,
  nominalV = 6,
  nominalRpm = 12000,
  breakawayV = 0.4
): number {
  if (!Number.isFinite(voltageV) || Math.abs(voltageV) < breakawayV) return 0;
  const rpm = (voltageV / Math.max(0.5, nominalV)) * nominalRpm;
  return computeVisualMotorOmegaRadPerSec(rpm, nominalRpm);
}

type MarkingPackageKind = 'dip8' | 'dip14' | 'dip16' | 'dip20' | 'to220-mosfet' | 'to220-reg' | 'to92';

const icMarkingTexCache = new Map<string, THREE.CanvasTexture>();
const sharedMarkingGeos: Partial<Record<MarkingPackageKind, THREE.PlaneGeometry>> = {};

function detectMarkingPackage(glbPath: string): MarkingPackageKind | null {
  if (glbPath.includes('ic_dip20')) return 'dip20';
  if (glbPath.includes('ic_dip16')) return 'dip16';
  if (glbPath.includes('ic_dip14')) return 'dip14';
  if (glbPath.includes('ic_dip8')) return 'dip8';
  if (glbPath.includes('mosfet_to220')) return 'to220-mosfet';
  if (glbPath.includes('reg_lm7805')) return 'to220-reg';
  if (glbPath.includes('bjt_to92')) return 'to92';
  return null;
}

function getSharedMarkingPlateGeometry(pkg: MarkingPackageKind): THREE.PlaneGeometry {
  const existing = sharedMarkingGeos[pkg];
  if (existing) return existing;
  let geo: THREE.PlaneGeometry;
  switch (pkg) {
    case 'dip20':
      geo = new THREE.PlaneGeometry(0.022, 0.0053);
      geo.rotateX(-Math.PI / 2);
      break;
    case 'dip16':
      geo = new THREE.PlaneGeometry(0.0178, 0.0053);
      geo.rotateX(-Math.PI / 2);
      break;
    case 'dip14':
      geo = new THREE.PlaneGeometry(0.0154, 0.0053);
      geo.rotateX(-Math.PI / 2);
      break;
    case 'dip8':
      geo = new THREE.PlaneGeometry(0.0086, 0.0052);
      geo.rotateX(-Math.PI / 2);
      break;
    case 'to220-mosfet':
    case 'to220-reg':
      geo = new THREE.PlaneGeometry(0.009, 0.0068);
      break;
    case 'to92':
      geo = new THREE.PlaneGeometry(0.0042, 0.0038);
      break;
  }
  sharedMarkingGeos[pkg] = geo;
  return geo;
}

function getMarkingPlatePosition(pkg: MarkingPackageKind): [number, number, number] {
  switch (pkg) {
    case 'dip8':
    case 'dip14':
    case 'dip16':
      return [0, 0.00443, 0];
    case 'dip20':
      return [0, 0.00412, 0];
    case 'to220-mosfet':
      return [0, 0.0114, 0.00237];
    case 'to220-reg':
      return [0, 0.0092, 0.00234];
    case 'to92':
      return [0, 0.0101, 0.0016];
  }
}

function getIcLaserMarkingTexture(
  partNumber: string,
  subtitle: string,
  pkg: MarkingPackageKind,
  opaqueEpoxyBack: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const key = `${pkg}|${opaqueEpoxyBack ? 1 : 0}|${partNumber}|${subtitle}`;
  const existing = icMarkingTexCache.get(key);
  if (existing) return existing;

  // Phase 51: 2x crisp macro-sharp laser-etched semiconductor marking textures (512x192 DIP / 384x288 TO-220/TO-92!)
  const isVerticalFace = pkg === 'to220-mosfet' || pkg === 'to220-reg' || pkg === 'to92';
  const isCompact = pkg === 'dip8' || pkg === 'to92';
  const W = isVerticalFace ? 384 : isCompact ? 384 : 512;
  const H = isVerticalFace ? 288 : 192;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  if (opaqueEpoxyBack) {
    // Opaque matte charcoal epoxy backing (#181c22) cleanly masks base GLB stencil when reusing shared DIP-8/TO-220/TO-92 meshes!
    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
  }

  // Pin-1 laser-etched corner dot on DIP packages (bottom-left matching pin 1 at -X, +Z)
  if (!isVerticalFace) {
    ctx.fillStyle = 'rgba(218, 226, 238, 0.82)';
    ctx.beginPath();
    ctx.arc(isCompact ? 30 : 36, H - 34, isCompact ? 11 : 13, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp 2x semiconductor laser-etched part number
  const maxChars = Math.max(partNumber.length, 4);
  const baseFontPx = isVerticalFace
    ? pkg === 'to92'
      ? Math.min(68, Math.floor(480 / maxChars))
      : Math.min(60, Math.floor(470 / maxChars))
    : isCompact
      ? Math.min(56, Math.floor(410 / maxChars))
      : Math.min(60, Math.floor(530 / maxChars));

  ctx.fillStyle = 'rgba(232, 238, 246, 0.94)';
  ctx.font = `700 ${baseFontPx}px Consolas, "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(partNumber, isVerticalFace ? W * 0.5 : W * 0.53, subtitle ? H * 0.38 : H * 0.5);

  if (subtitle) {
    ctx.fillStyle = 'rgba(178, 192, 210, 0.82)';
    ctx.font = `600 ${isVerticalFace ? (pkg === 'to92' ? 36 : 32) : isCompact ? 28 : 30}px Consolas, "JetBrains Mono", monospace`;
    ctx.fillText(subtitle, isVerticalFace ? W * 0.5 : W * 0.53, H * 0.72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  tex.userData.sharedTexture = true;
  tex.needsUpdate = true;
  icMarkingTexCache.set(key, tex);
  return tex;
}

function buildLaserMarkingMesh(
  catalogId: string,
  partNumber: string,
  glbPath: string,
  maxAnisotropy: number,
  meshName: string
): THREE.Mesh | null {
  const pkg = detectMarkingPackage(glbPath);
  if (!pkg) return null;
  const isLogic = isDigitalLogicCatalogId(catalogId);
  const hasExplicitSubtitle = catalogId in IC_SUBTITLE_BY_CATALOG;
  const isRealSemiconductorVariant =
    pkg === 'dip8' || pkg === 'dip14' || pkg === 'dip16' || pkg === 'dip20' || hasExplicitSubtitle;
  if (!isLogic && !isRealSemiconductorVariant) return null;

  // Mask base GLB baked stencil with matching matte charcoal epoxy on shared DIP-8 / TO-220 / TO-92 packages
  const opaqueBack =
    pkg === 'dip8' || pkg === 'to220-mosfet' || pkg === 'to220-reg' || pkg === 'to92';
  const subtitle = IC_SUBTITLE_BY_CATALOG[catalogId] ?? '';
  const tex = getIcLaserMarkingTexture(partNumber, subtitle, pkg, opaqueBack, maxAnisotropy);
  const geo = getSharedMarkingPlateGeometry(pkg);

  const mat = opaqueBack
    ? new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.62,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
  mat.userData.skipFlirOverride = true;
  mat.userData.skipEnvUpdate = !opaqueBack;
  if (opaqueBack) {
    mat.userData.envBoost = 0.78;
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = meshName;
  const [px, py, pz] = getMarkingPlatePosition(pkg);
  mesh.position.set(px, py, pz);
  mesh.renderOrder = 6;
  return mesh;
}

/** Attach a crisp cached laser-etched commercial part marking flush onto DIP-8/14/16 ICs, TO-220 & TO-92 devices */
export function attachIcMarkingPlate(
  entry: ManagedComponentEntry,
  model: THREE.Object3D,
  device: CatalogDevice,
  maxAnisotropy: number
): void {
  if (!device.glbPath || !device.partNumber) return;
  const mesh = buildLaserMarkingMesh(
    device.id,
    device.partNumber,
    device.glbPath,
    maxAnisotropy,
    'IC_LaserMarking'
  );
  if (!mesh) return;
  mesh.userData = {
    entityKind: 'component',
    entityId: entry.id,
    skipFlirOverride: true,
    skipEnvUpdate: !(mesh.material instanceof THREE.MeshStandardMaterial),
  };
  model.add(mesh);
  entry.icMarkingMesh = mesh;
}

/** Add laser-etched IC/transistor markings, 7-seg demo glow & RGB dome tint inside PickDevicesModal's 3D preview */
export function applyPhase14PreviewDetailsToObject(
  model: THREE.Object3D,
  catalogId: string | undefined,
  partNumber: string | undefined,
  glbPath: string,
  maxAnisotropy: number
): void {
  if (catalogId && partNumber) {
    const mesh = buildLaserMarkingMesh(
      catalogId,
      partNumber,
      glbPath,
      maxAnisotropy,
      'IC_LaserMarking_Preview'
    );
    if (mesh) {
      model.add(mesh);
    }
  }

  if (glbPath.includes('display_7seg')) {
    const litDemo = new Set(['Seg_A', 'Seg_B', 'Seg_C', 'Seg_D', 'Seg_E', 'Seg_F', 'Seg_G', 'Seg_DP']);
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh && litDemo.has(obj.name) && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material.color.setHex(0xdc1e1e);
        obj.material.emissive.setHex(0xff1414);
        obj.material.emissiveIntensity = 1.9;
      }
    });
  }

  if (glbPath.includes('led_rgb_5mm')) {
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name === 'RGB_LED_Dome' && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material.color.setHex(0x67e8f9);
        obj.material.emissive.setHex(0x22d3ee);
        obj.material.emissiveIntensity = 0.72;
        obj.material.roughness = 0.14;
      }
    });
  }
}

/** Read 4-bit DIP switch boolean array cleanly from `iotConfig` (matches mnaEngine.ts 1:1) */
export function readDipStates(comp: PlacedComponent): [boolean, boolean, boolean, boolean] {
  const cfg = comp.iotConfig;
  const arr = cfg?.dipStates;
  if (Array.isArray(arr) && arr.length >= 4) {
    return [Boolean(arr[0]), Boolean(arr[1]), Boolean(arr[2]), Boolean(arr[3])];
  }
  return [
    Boolean(cfg?.dip1),
    Boolean(cfg?.dip2),
    Boolean(cfg?.dip3),
    Boolean(cfg?.dip4),
  ];
}

/**
 * Bind Phase 14 separable GLB meshes on model load:
 * - `Seg_A`..`Seg_G`, `Seg_DP` on `display_7seg_5161as.glb`
 * - `RGB_LED_Dome` on `led_rgb_5mm.glb`
 * - `Motor_Shaft` on `motor_dc_fa130.glb`
 * - `Switch_Slide_Knob` on `switch_slide_ss12d00.glb`
 * - `DIP_Lever_1`..`DIP_Lever_4` on `switch_dip_4.glb`
 *
 * Returns true if this mesh's material is exclusively driven by Phase 14 emissive logic
 * (caller should skip snapshotting it into `savedMaterials` so FLIR/thermal updates don't clobber it).
 */
export function bindPhase14Node(
  entry: ManagedComponentEntry,
  obj: THREE.Object3D,
  comp: PlacedComponent
): boolean {
  // 1. 5161AS & BCD-4 7-Segment LED separable segment meshes (clearly dimmed unlit grey #252932!)
  const segKey = SEG_NODE_TO_KEY[obj.name];
  if (segKey && obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
    const cloned = obj.material.clone();
    cloned.name = `${obj.material.name}_${entry.id}`;
    cloned.color.setHex(SEVEN_SEG_UNLIT_HEX);
    cloned.emissive.setHex(0x000000);
    cloned.emissiveIntensity = 0.0;
    cloned.roughness = 0.42;
    cloned.metalness = 0.02;
    obj.material = cloned;
    entry.sevenSegMats.set(segKey, cloned);
    return true;
  }

  // 2. 5mm RGB LED dome (preserves crystal-clear translucent optical acrylic over 3-die internal hardware,
  //    or glossy diffused resin on legacy meshes, while glowing vibrantly when energized!)
  if (
    obj.name === 'RGB_LED_Dome' &&
    obj instanceof THREE.Mesh &&
    obj.material instanceof THREE.MeshStandardMaterial
  ) {
    const cloned = obj.material.clone();
    cloned.name = `Mat_RGB_LED_Dome_${entry.id}`;
    const isTranslucentAcrylic = Boolean(obj.material.userData?.translucentLedAcrylic);
    if (isTranslucentAcrylic) {
      cloned.roughness = 0.07;
      cloned.metalness = 0.0;
      cloned.transparent = true;
      cloned.opacity = 0.68;
      cloned.depthWrite = false;
      cloned.userData = { ...obj.material.userData, envBoost: 1.55, translucentLedAcrylic: true };
      obj.renderOrder = Math.max(obj.renderOrder, 2);
      obj.receiveShadow = false;
    } else {
      cloned.roughness = 0.14;
      cloned.metalness = 0.02;
      cloned.transparent = true;
      cloned.opacity = 0.9;
      cloned.userData = { ...obj.material.userData, envBoost: 1.35 };
    }
    obj.material = cloned;
    entry.rgbDomeMat = cloned;
    return true;
  }

  // 3. FA-130, TT Gearbox, 28BYJ-48 Stepper & BLDC Cooling Fans (20mm/30mm/40mm) separable rotating shaft / impeller
  if (obj.name === 'Motor_Shaft') {
    entry.motorShaftObj = obj;
    entry.motorAxis = comp.catalogId === 'motor-stepper-28byj48' ? 'Y' : 'Z';
    entry.motorNominalRpm = isCoolingFanCatalogId(comp.catalogId)
      ? COOLING_FAN_SPECS[comp.catalogId].ratedRpm
      : comp.catalogId === 'motor-dc-tt-gearbox'
        ? 200
        : comp.catalogId === 'motor-stepper-28byj48'
          ? 15
          : 12000;
    entry.motorTargetAngleRad = comp.catalogId === 'motor-stepper-28byj48' ? 0 : null;

    // Attach lightweight translucent directional airflow streaks along +Z local for BLDC cooling fans (hidden when off!)
    if (isCoolingFanCatalogId(comp.catalogId) && !entry.fanAirflowGroup) {
      const fSpec = COOLING_FAN_SPECS[comp.catalogId];
      const airGroup = new THREE.Group();
      airGroup.name = 'Fan_Airflow_Streaks';
      airGroup.position.set(0, fSpec.hubCenterY, 0.008);
      airGroup.visible = false;
      airGroup.userData.skipFlirOverride = true;
      airGroup.userData.skipEnvUpdate = true;
      const rOff = fSpec.impellerRadiusM * 0.56;
      const streakOffsets: Array<[number, number, number]> = [
        [0, rOff * 0.55, 0],
        [-rOff * 0.65, -rOff * 0.35, 0.33],
        [rOff * 0.65, -rOff * 0.35, 0.66],
      ];
      const streakLen = Math.min(0.036, Math.max(0.016, fSpec.impellerRadiusM * 1.9));
      const streakGeo = new THREE.CylinderGeometry(0.00045, 0.00018, streakLen, 6);
      streakGeo.rotateX(Math.PI / 2);
      streakOffsets.forEach(([ox, oy, phaseOff], idx) => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        mat.userData.skipFlirOverride = true;
        const m = new THREE.Mesh(streakGeo, mat);
        m.position.set(ox, oy, 0.01);
        m.userData.airBaseX = ox;
        m.userData.airBaseY = oy;
        m.userData.airPhase = phaseOff;
        m.userData.airIdx = idx;
        m.userData.skipFlirOverride = true;
        m.renderOrder = 18;
        airGroup.add(m);
      });
      entry.bodyWrapper.add(airGroup);
      entry.fanAirflowGroup = airGroup;
    }
    return false;
  }

  // 4. SS12D00 SPDT Slide Switch sliding actuator knob (X travel ±0.0014 m)
  if (obj.name === 'Switch_Slide_Knob') {
    const closed = Boolean(comp.params15?.switchClosed);
    const travel = 0.0014;
    entry.slideSwitchKnob = obj;
    entry.slideSwitchBaseX = obj.position.x;
    entry.slideSwitchCurOffset = closed ? travel : -travel;
    entry.slideSwitchTargetOffset = entry.slideSwitchCurOffset;
    obj.position.x = entry.slideSwitchBaseX + entry.slideSwitchCurOffset;
    obj.userData.interactiveComponentControl = 'slide-switch';
    obj.userData.entityId = entry.id;
    return false;
  }

  // 5. DS-04 4-Bit DIP Switch individual sliding white levers (Z travel: ON = -0.0012 m, OFF = +0.0012 m)
  const dipMatch = /^DIP_Lever_([1-4])$/.exec(obj.name);
  if (dipMatch) {
    const dipIndex = Number(dipMatch[1]) - 1;
    const states = readDipStates(comp);
    const isOn = states[dipIndex];
    const travel = 0.0012;
    const initialOffset = isOn ? -travel : travel;
    if (!entry.dipLevers.some((l) => l.index === dipIndex)) {
      entry.dipLevers.push({
        index: dipIndex,
        obj,
        baseZ: obj.position.z,
        curOffset: initialOffset,
        targetOffset: initialOffset,
      });
    }
    obj.position.z = obj.position.z + initialOffset;
    obj.userData.interactiveComponentControl = 'dip-lever';
    obj.userData.dipIndex = dipIndex;
    obj.userData.entityId = entry.id;
    return false;
  }

  // 6. Phase 53: 10-Segment LED Bar Graph individual glowing LED bars (`LED_Seg_0`..`LED_Seg_9`)
  const bgMatch = /^LED_Seg_([0-9])$/.exec(obj.name);
  if (bgMatch && obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
    const segIdx = Number(bgMatch[1]);
    const cloned = obj.material.clone();
    cloned.name = `Mat_BarGraph_Seg_${segIdx}_${entry.id}`;
    cloned.emissive.setHex(0x000000);
    cloned.emissiveIntensity = 0;
    obj.material = cloned;
    entry.barGraphMats.set(segIdx, cloned);
    return true;
  }

  // 7. Phase 53: Miniature 8Ω Speaker vibrating cone
  if (obj.name === 'Speaker_Cone') {
    entry.speakerConeObj = obj;
    entry.speakerConeBaseZ = obj.position.z;
    return false;
  }

  // 8. Phase 53: TEC1-12706 Peltier ColdPlate & HotPlate live thermal tinting
  if (
    (obj.name === 'Peltier_ColdPlate' || obj.name === 'Peltier_HotPlate') &&
    obj instanceof THREE.Mesh &&
    obj.material instanceof THREE.MeshStandardMaterial
  ) {
    const cloned = obj.material.clone();
    cloned.name = `Mat_${obj.name}_${entry.id}`;
    obj.material = cloned;
    if (obj.name === 'Peltier_ColdPlate') entry.peltierColdMat = cloned;
    else entry.peltierHotMat = cloned;
    return false;
  }

  // 9. Phase 53: MTS-102 SPDT Metal Toggle Switch clickable lever
  if (obj.name === 'Toggle_Lever') {
    const closed = Boolean(comp.params15?.switchClosed);
    const angle = closed ? 0.38 : -0.38;
    entry.toggleLeverObj = obj;
    entry.toggleLeverCurRad = angle;
    entry.toggleLeverTargetRad = angle;
    obj.rotation.z = angle;
    obj.userData.interactiveComponentControl = 'slide-switch';
    obj.userData.entityId = entry.id;
    return false;
  }

  // 10. Phase 53: Glass Reed Switch & Hall A3144 clickable magnetic test body
  if (obj.name === 'Reed_Glass_Capsule' || obj.name === 'Hall_A3144_Body') {
    entry.magneticClickObj = obj;
    obj.userData.interactiveComponentControl = 'slide-switch';
    obj.userData.entityId = entry.id;
    return false;
  }

  // 11. Phase 53: EC11 Rotary Encoder rotating shaft (24 detents)
  if (obj.name === 'Encoder_Shaft') {
    const wp = comp.params15?.wiperPosition ?? 0;
    const rad = wp * Math.PI * 2;
    entry.encoderShaftObj = obj;
    entry.encoderCurRad = rad;
    entry.encoderTargetRad = rad;
    obj.rotation.y = -rad;
    obj.userData.interactiveComponentControl = 'encoder-shaft';
    obj.userData.entityId = entry.id;
    return false;
  }

  // 12. Phase 54: Telescopic Chrome Whip sliding extension (`Antenna_Whip_Extend`)
  if (obj.name === 'Antenna_Whip_Extend') {
    const ext = Math.max(0, Math.min(1, comp.params15?.wiperPosition ?? 0.75));
    const offset = (ext - 0.75) * 0.018;
    entry.antWhipObj = obj;
    entry.antWhipBaseY = obj.position.y;
    entry.antWhipCurY = offset;
    entry.antWhipTargetY = offset;
    obj.position.y = entry.antWhipBaseY + offset;
    obj.userData.interactiveComponentControl = 'antenna-tune';
    obj.userData.entityId = entry.id;
    return false;
  }

  // 13. Phase 54: Articulated Hinged SMA Rubber Duck (`Antenna_Hinge_Mast`, 0° / 45° / 90° polarization tilt)
  if (obj.name === 'Antenna_Hinge_Mast') {
    const pos = Math.max(0, Math.min(1, comp.params15?.wiperPosition ?? 0));
    const rad = pos >= 0.75 ? Math.PI / 2 : pos >= 0.25 ? Math.PI / 4 : 0;
    entry.antHingeObj = obj;
    entry.antHingeCurRad = rad;
    entry.antHingeTargetRad = rad;
    obj.rotation.z = -rad;
    obj.userData.interactiveComponentControl = 'antenna-tune';
    obj.userData.entityId = entry.id;
    return false;
  }

  return false;
}

/** Sync target slider offsets for SS12D00, DS-04, MTS-102, EC11 & tunable RF Antennas when store state changes */
export function syncPhase14SwitchTargets(
  entry: ManagedComponentEntry,
  comp: PlacedComponent
): void {
  if (entry.slideSwitchKnob) {
    const closed = Boolean(comp.params15?.switchClosed);
    entry.slideSwitchTargetOffset = closed ? 0.0014 : -0.0014;
  }
  if (entry.toggleLeverObj) {
    const closed = Boolean(comp.params15?.switchClosed);
    entry.toggleLeverTargetRad = closed ? 0.38 : -0.38;
  }
  if (entry.encoderShaftObj) {
    const wp = comp.params15?.wiperPosition ?? 0;
    entry.encoderTargetRad = wp * Math.PI * 2;
  }
  if (entry.antWhipObj) {
    const ext = Math.max(0, Math.min(1, comp.params15?.wiperPosition ?? 0.75));
    entry.antWhipTargetY = (ext - 0.75) * 0.018;
  }
  if (entry.antHingeObj) {
    const pos = Math.max(0, Math.min(1, comp.params15?.wiperPosition ?? 0));
    entry.antHingeTargetRad = pos >= 0.75 ? Math.PI / 2 : pos >= 0.25 ? Math.PI / 4 : 0;
  }
  if (entry.dipLevers.length > 0) {
    const states = readDipStates(comp);
    for (const lv of entry.dipLevers) {
      lv.targetOffset = states[lv.index] ? -0.0012 : 0.0012;
    }
  }
}

/**
 * Apply dirty-guarded Phase 14 live visuals (7-Segment, RGB LED, DC Motor RPM) from `simResult`.
 * Returns true if any GPU visual changed (for Smart CAD Render-On-Demand).
 */
export function applyPhase14TelemetryToEntry(
  entry: ManagedComponentEntry,
  simResult: LiveSimulationResult,
  isLifted: boolean,
  flirActive: boolean,
  comp?: PlacedComponent
): boolean {
  let dirty = false;

  // 1. Live 5161AS & 4-Pin BCD-4 7-Segment LED Display (8 independent multi-color emissive segments!)
  if (entry.sevenSegMats.size > 0) {
    const st = !isLifted && !entry.burnedOut && !flirActive ? simResult.sevenSegStates?.[entry.id] : undefined;
    const vals: Record<SevenSegKey, number> = st
      ? { a: st.a, b: st.b, c: st.c, d: st.d, e: st.e, f: st.f, g: st.g, dp: st.dp }
      : { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0, g: 0, dp: 0 };
    const colorId = resolveSevenSegColor(
      comp?.params15?.sevenSegColor ?? st?.ledColor,
      comp?.params15?.ledColor
    );
    const sig = `${colorId}|${Math.round(vals.a * 20)}|${Math.round(vals.b * 20)}|${Math.round(vals.c * 20)}|${Math.round(vals.d * 20)}|${Math.round(vals.e * 20)}|${Math.round(vals.f * 20)}|${Math.round(vals.g * 20)}|${Math.round(vals.dp * 20)}`;
    if (sig !== entry.lastSevenSegSig) {
      entry.lastSevenSegSig = sig;
      const pal = SEVEN_SEG_LIT_PALETTE[colorId] ?? SEVEN_SEG_LIT_PALETTE.red;
      for (const [key, mat] of entry.sevenSegMats.entries()) {
        const br = THREE.MathUtils.clamp(vals[key], 0, 1);
        if (br > 0.04) {
          mat.color.setHex(pal.albedoHex);
          mat.emissive.setHex(pal.emissiveHex);
          mat.emissiveIntensity = pal.baseIntensity + br * (pal.peakIntensity - pal.baseIntensity);
        } else {
          mat.color.setHex(SEVEN_SEG_UNLIT_HEX);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0.0;
        }
      }
      dirty = true;
    }
  }

  // 2. Live 5mm Diffused RGB LED (glossy optical resin + blended R+G+B emissive core + luminous additive halo)
  if (entry.rgbDomeMat) {
    const rgb = !isLifted && !entry.burnedOut && !flirActive ? simResult.rgbLedStates?.[entry.id] : undefined;
    const r = rgb ? THREE.MathUtils.clamp(rgb.r, 0, 1) : 0;
    const g = rgb ? THREE.MathUtils.clamp(rgb.g, 0, 1) : 0;
    const b = rgb ? THREE.MathUtils.clamp(rgb.b, 0, 1) : 0;
    const sig = `${Math.round(r * 25)}|${Math.round(g * 25)}|${Math.round(b * 25)}|${entry.burnedOut ? 1 : 0}|${flirActive ? 1 : 0}`;
    if (sig !== entry.lastRgbSig) {
      entry.lastRgbSig = sig;
      const maxBr = Math.max(r, g, b);
      const isTranslucentAcrylic = Boolean(entry.rgbDomeMat.userData?.translucentLedAcrylic);
      if (entry.burnedOut) {
        entry.rgbDomeMat.color.setHex(0x26211e);
        entry.rgbDomeMat.emissive.setHex(0x000000);
        entry.rgbDomeMat.emissiveIntensity = 0;
        if (isTranslucentAcrylic) entry.rgbDomeMat.opacity = 0.92;
        if (entry.ledHalo) entry.ledHalo.visible = false;
      } else if (maxBr > 0.04) {
        const nr = r / maxBr;
        const ng = g / maxBr;
        const nb = b / maxBr;
        entry.rgbDomeMat.color.setRGB(
          THREE.MathUtils.lerp(0.22, 1.0, nr),
          THREE.MathUtils.lerp(0.22, 1.0, ng),
          THREE.MathUtils.lerp(0.22, 1.0, nb),
          THREE.SRGBColorSpace
        );
        entry.rgbDomeMat.emissive.setRGB(nr, ng, nb, THREE.SRGBColorSpace);
        entry.rgbDomeMat.emissiveIntensity = 0.65 + maxBr * 3.5;
        if (isTranslucentAcrylic) {
          entry.rgbDomeMat.opacity = Math.min(0.92, 0.68 + maxBr * 0.24);
        }
        if (entry.ledHalo) {
          entry.ledHalo.visible = true;
          entry.ledHalo.material.color.setRGB(nr, ng, nb, THREE.SRGBColorSpace);
          entry.ledHalo.material.opacity = 0.34 + maxBr * 0.66;
          const sz = 0.015 + maxBr * 0.02;
          entry.ledHalo.scale.set(sz, sz, 1);
        }
      } else {
        entry.rgbDomeMat.color.setHex(isTranslucentAcrylic ? 0xd8e4f2 : LED_COLOR_PALETTE.white.offDomeHex);
        entry.rgbDomeMat.emissive.setHex(0x000000);
        entry.rgbDomeMat.emissiveIntensity = 0.0;
        if (isTranslucentAcrylic) entry.rgbDomeMat.opacity = 0.68;
        if (entry.ledHalo) entry.ledHalo.visible = false;
      }
      dirty = true;
    }
  }

  // 3. Live Motor / Gearbox / Stepper / BLDC Fan state
  if (entry.motorShaftObj) {
    const m = !isLifted && !entry.burnedOut ? simResult.motorStates?.[entry.id] : undefined;
    entry.motorRpm = m && Number.isFinite(m.rpm) ? m.rpm : 0;
    if (m?.nominalRpm && m.nominalRpm > 0) {
      entry.motorNominalRpm = m.nominalRpm;
    }
    entry.motorDir = m ? m.direction : 0;
    if (m?.motorKind === 'stepper-unipolar') {
      entry.motorTargetAngleRad = typeof m.targetAngleRad === 'number' ? m.targetAngleRad : 0;
    } else if (entry.catalogId !== 'motor-stepper-28byj48') {
      entry.motorTargetAngleRad = null;
    }
  }

  // 4. Phase 53: Live 10-Segment LED Bar Graph (6 green / 2 amber / 2 red)
  if (entry.barGraphMats.size > 0) {
    const bg = !isLifted && !entry.burnedOut && !flirActive ? simResult.barGraphStates?.[entry.id] : undefined;
    const segs = bg?.segments ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const sig = segs.map((v) => Math.round(v * 20)).join('|');
    if (sig !== entry.lastBarGraphSig) {
      entry.lastBarGraphSig = sig;
      for (const [idx, mat] of entry.barGraphMats.entries()) {
        const br = THREE.MathUtils.clamp(segs[idx] ?? 0, 0, 1);
        const litHex = idx <= 5 ? 0x22ff66 : idx <= 7 ? 0xffbb00 : 0xff2b2b;
        const offHex = idx <= 5 ? 0x1a3022 : idx <= 7 ? 0x352c16 : 0x381919;
        if (br > 0.04) {
          mat.color.setHex(litHex);
          mat.emissive.setHex(litHex);
          mat.emissiveIntensity = 0.7 + br * 2.8;
        } else {
          mat.color.setHex(offHex);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
      dirty = true;
    }
  }

  // 5. Phase 53: Live Miniature Speaker cone excursion amplitude
  if (entry.speakerConeObj) {
    const sp = !isLifted && !entry.burnedOut ? simResult.speakerStates?.[entry.id] : undefined;
    entry.speakerExcursionNorm = sp ? sp.excursionNorm : 0;
  }

  // 6. Phase 53: Live TEC1-12706 Peltier ColdPlate (icy frost cyan) & HotPlate (warm amber-red)
  if (entry.peltierColdMat || entry.peltierHotMat) {
    const pt = !isLifted && !entry.burnedOut && !flirActive ? simResult.peltierStates?.[entry.id] : undefined;
    const cTemp = pt ? pt.coldTempC : 25;
    const hTemp = pt ? pt.hotTempC : 25;
    const sig = `${Math.round(cTemp)}|${Math.round(hTemp)}|${flirActive ? 1 : 0}`;
    if (sig !== entry.lastPeltierSig) {
      entry.lastPeltierSig = sig;
      const paintPlate = (mat: THREE.MeshStandardMaterial | null, tempC: number) => {
        if (!mat) return;
        if (tempC < 20) {
          const chill = Math.min(1, (20 - tempC) / 25);
          mat.color.setRGB(
            THREE.MathUtils.lerp(0.92, 0.58, chill),
            THREE.MathUtils.lerp(0.92, 0.88, chill),
            THREE.MathUtils.lerp(0.92, 1.0, chill),
            THREE.SRGBColorSpace
          );
          mat.emissive.setHex(0x0ea5e9);
          mat.emissiveIntensity = chill * 0.28;
        } else if (tempC > 38) {
          const heat = Math.min(1, (tempC - 38) / 55);
          mat.color.setRGB(
            THREE.MathUtils.lerp(0.92, 1.0, heat),
            THREE.MathUtils.lerp(0.92, 0.52, heat),
            THREE.MathUtils.lerp(0.92, 0.34, heat),
            THREE.SRGBColorSpace
          );
          mat.emissive.setHex(0xf97316);
          mat.emissiveIntensity = heat * 0.42;
        } else {
          mat.color.setHex(0xebedf0);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      };
      paintPlate(entry.peltierColdMat, cTemp);
      paintPlate(entry.peltierHotMat, hTemp);
      dirty = true;
    }
  }

  // Hide laser marking plane in FLIR mode so thermal palette stays crisp
  if (entry.icMarkingMesh) {
    const showMarking = !flirActive && !entry.burnedOut;
    if (entry.icMarkingMesh.visible !== showMarking) {
      entry.icMarkingMesh.visible = showMarking;
      dirty = true;
    }
  }

  return dirty;
}

/** Advance smooth slide-switch / DIP-lever slides & live FA-130 DC Motor shaft spin (0 work when idle!) */
export function advancePhase14Animations(entry: ManagedComponentEntry, dt: number): boolean {
  let dirty = false;

  if (entry.slideSwitchKnob) {
    const diff = entry.slideSwitchTargetOffset - entry.slideSwitchCurOffset;
    if (Math.abs(diff) > 0.00002) {
      entry.slideSwitchCurOffset += diff * Math.min(1, dt * 26);
      entry.slideSwitchKnob.position.x = entry.slideSwitchBaseX + entry.slideSwitchCurOffset;
      dirty = true;
    } else if (entry.slideSwitchCurOffset !== entry.slideSwitchTargetOffset) {
      entry.slideSwitchCurOffset = entry.slideSwitchTargetOffset;
      entry.slideSwitchKnob.position.x = entry.slideSwitchBaseX + entry.slideSwitchCurOffset;
      dirty = true;
    }
  }

  if (entry.dipLevers.length > 0) {
    for (const lv of entry.dipLevers) {
      const diff = lv.targetOffset - lv.curOffset;
      if (Math.abs(diff) > 0.00002) {
        lv.curOffset += diff * Math.min(1, dt * 26);
        lv.obj.position.z = lv.baseZ + lv.curOffset;
        dirty = true;
      } else if (lv.curOffset !== lv.targetOffset) {
        lv.curOffset = lv.targetOffset;
        lv.obj.position.z = lv.baseZ + lv.curOffset;
        dirty = true;
      }
    }
  }

  // Spin continuous motors (FA-130, TT Gearbox, BLDC Fan) with smooth non-linear speed curve,
  // OR slew discrete 28BYJ-48 stepper angle pointer to exact step target! (0 overhead when idle!)
  if (entry.motorShaftObj && !entry.burnedOut && entry.animMode === 'idle') {
    if (entry.motorTargetAngleRad !== null) {
      const diff = entry.motorTargetAngleRad - entry.motorCurAngleRad;
      if (Math.abs(diff) > 0.001) {
        entry.motorCurAngleRad += diff * Math.min(1, dt * 22);
        if (entry.motorAxis === 'Y') entry.motorShaftObj.rotation.y = -entry.motorCurAngleRad;
        else if (entry.motorAxis === 'X') entry.motorShaftObj.rotation.x = entry.motorCurAngleRad;
        else entry.motorShaftObj.rotation.z = entry.motorCurAngleRad;
        dirty = true;
      } else if (entry.motorCurAngleRad !== entry.motorTargetAngleRad) {
        entry.motorCurAngleRad = entry.motorTargetAngleRad;
        if (entry.motorAxis === 'Y') entry.motorShaftObj.rotation.y = -entry.motorCurAngleRad;
        else if (entry.motorAxis === 'X') entry.motorShaftObj.rotation.x = entry.motorCurAngleRad;
        else entry.motorShaftObj.rotation.z = entry.motorCurAngleRad;
        dirty = true;
      }
    } else if (Math.abs(entry.motorRpm) > 1) {
      const visualOmega = computeVisualMotorOmegaRadPerSec(entry.motorRpm, entry.motorNominalRpm);
      entry.motorCurAngleRad = (entry.motorCurAngleRad + visualOmega * dt) % (Math.PI * 2);
      if (entry.motorAxis === 'Y') entry.motorShaftObj.rotation.y = -entry.motorCurAngleRad;
      else if (entry.motorAxis === 'X') entry.motorShaftObj.rotation.x = entry.motorCurAngleRad;
      else entry.motorShaftObj.rotation.z = entry.motorCurAngleRad;
      dirty = true;
    }
  }

  // Animate subtle translucent airflow streamlines in front of spinning cooling fans (0 work when stopped!)
  if (entry.fanAirflowGroup) {
    const spinning = !entry.burnedOut && entry.animMode === 'idle' && Math.abs(entry.motorRpm) > 60;
    if (!spinning) {
      if (entry.fanAirflowGroup.visible) {
        entry.fanAirflowGroup.visible = false;
        dirty = true;
      }
    } else {
      entry.fanAirflowGroup.visible = true;
      const flowFrac = Math.min(1.4, Math.abs(entry.motorRpm) / Math.max(1000, entry.motorNominalRpm));
      entry.fanAirflowPhase = (entry.fanAirflowPhase + dt * (1.8 + flowFrac * 2.6)) % 1.0;
      const reachM = isCoolingFanCatalogId(entry.catalogId)
        ? Math.min(0.11, COOLING_FAN_SPECS[entry.catalogId].jetRangeM * 0.28)
        : 0.065;
      for (const child of entry.fanAirflowGroup.children) {
        if (!(child instanceof THREE.Mesh)) continue;
        const p = (entry.fanAirflowPhase + (child.userData.airPhase as number)) % 1.0;
        const bx = child.userData.airBaseX as number;
        const by = child.userData.airBaseY as number;
        const spread = 1.0 + p * 0.65;
        child.position.set(bx * spread, by * spread, 0.008 + p * reachM);
        const fade = Math.sin(p * Math.PI);
        const mat = child.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.min(0.45, fade * (0.16 + flowFrac * 0.26));
      }
      dirty = true;
    }
  }

  if (entry.toggleLeverObj) {
    const diff = entry.toggleLeverTargetRad - entry.toggleLeverCurRad;
    if (Math.abs(diff) > 0.002) {
      entry.toggleLeverCurRad += diff * Math.min(1, dt * 24);
      entry.toggleLeverObj.rotation.z = entry.toggleLeverCurRad;
      dirty = true;
    } else if (entry.toggleLeverCurRad !== entry.toggleLeverTargetRad) {
      entry.toggleLeverCurRad = entry.toggleLeverTargetRad;
      entry.toggleLeverObj.rotation.z = entry.toggleLeverCurRad;
      dirty = true;
    }
  }

  if (entry.encoderShaftObj) {
    const diff = entry.encoderTargetRad - entry.encoderCurRad;
    if (Math.abs(diff) > 0.002) {
      entry.encoderCurRad += diff * Math.min(1, dt * 22);
      entry.encoderShaftObj.rotation.y = -entry.encoderCurRad;
      dirty = true;
    } else if (entry.encoderCurRad !== entry.encoderTargetRad) {
      entry.encoderCurRad = entry.encoderTargetRad;
      entry.encoderShaftObj.rotation.y = -entry.encoderCurRad;
      dirty = true;
    }
  }

  if (entry.antWhipObj) {
    const diff = entry.antWhipTargetY - entry.antWhipCurY;
    if (Math.abs(diff) > 0.00005) {
      entry.antWhipCurY += diff * Math.min(1, dt * 18);
      entry.antWhipObj.position.y = entry.antWhipBaseY + entry.antWhipCurY;
      dirty = true;
    } else if (entry.antWhipCurY !== entry.antWhipTargetY) {
      entry.antWhipCurY = entry.antWhipTargetY;
      entry.antWhipObj.position.y = entry.antWhipBaseY + entry.antWhipCurY;
      dirty = true;
    }
  }

  if (entry.antHingeObj) {
    const diff = entry.antHingeTargetRad - entry.antHingeCurRad;
    if (Math.abs(diff) > 0.002) {
      entry.antHingeCurRad += diff * Math.min(1, dt * 18);
      entry.antHingeObj.rotation.z = -entry.antHingeCurRad;
      dirty = true;
    } else if (entry.antHingeCurRad !== entry.antHingeTargetRad) {
      entry.antHingeCurRad = entry.antHingeTargetRad;
      entry.antHingeObj.rotation.z = -entry.antHingeCurRad;
      dirty = true;
    }
  }

  if (entry.speakerConeObj && !entry.burnedOut && entry.animMode === 'idle') {
    if (entry.speakerExcursionNorm > 0.02) {
      entry.speakerPhase = (entry.speakerPhase + dt * 55) % (Math.PI * 2);
      const disp = Math.sin(entry.speakerPhase) * 0.00055 * entry.speakerExcursionNorm;
      entry.speakerConeObj.position.z = entry.speakerConeBaseZ + disp;
      dirty = true;
    } else if (Math.abs(entry.speakerConeObj.position.z - entry.speakerConeBaseZ) > 1e-6) {
      entry.speakerConeObj.position.z = entry.speakerConeBaseZ;
      dirty = true;
    }
  }

  return dirty;
}
