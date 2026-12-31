/**
 * CircuitLoft — Phase 5/6 Embedded & IoT 3D Visuals, Displays, LEDs, Servos & Socket Picking
 *
 * Encapsulates:
 * - Razor-sharp NearestFilter binary-pixel CanvasTexture binding for LCD 16×4 & OLED 0.96"
 * - Per-mesh cloned SMD LED emissive drivers (so shared GLB materials like LED_TX/LED_RX glow independently)
 * - Smooth mechanical animation for Servo_Horn (SG90) & Pot_Trim_Screw (Soil Moisture)
 * - Clickable tactile board button binding & spring depress (Btn_Reset, Btn_EN, Btn_BOOT)
 * - Exact asset-manifest.json bench-socket world positioning, Box3-culled ray picking & framing bounds
 */

import * as THREE from 'three';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  isReal3dPcbBoardBlackBox,
} from '../../core/blackbox';
import { getCatalogDevice } from '../../core/catalog';
import { getBenchComponentLocalBounds } from '../../core/workbenchCollision';
import type { IotTelemetryState } from '../../core/contracts';
import {
  LCD_CANVAS_HEIGHT,
  LCD_CANVAS_WIDTH,
  OLED_CANVAS_HEIGHT,
  OLED_CANVAS_WIDTH,
  renderLcd16x4Canvas,
  renderOled096Canvas,
} from '../../core/simulation';
import type { PlacedComponent } from '../../core/types';
import { AssetLoader } from '../AssetLoader';
import type { AudioFoley } from '../AudioFoley';
import { BENCH_MAT_CENTER_Z, BENCH_MAT_DEPTH, BENCH_MAT_WIDTH } from '../WorkbenchEnvironment';
import {
  BENCH_COMP_FALLBACK_BOUNDS,
  IOT_BUTTON_CONFIG,
  IOT_LED_NODE_NAMES,
  IOT_ROTATABLE_NODES,
  type ComponentPinPick,
  type ManagedComponentEntry,
  type McuUsbCableHandle,
} from './types';

/**
 * Paint a crisp demo CanvasTexture onto Screen_Display for lcd_16x4_green.glb or oled_096_i2c.glb.
 * Used by PreviewRenderer so the Pick Devices 3D preview shows vivid live binary-pixel LCD / OLED graphics!
 * Returns the created CanvasTexture (caller disposes via tex.dispose()).
 */
export function applyIotPreviewScreenToObject(
  root: THREE.Object3D,
  glbPath: string,
  maxAnisotropy = 8
): THREE.CanvasTexture | null {
  const isLcd = glbPath.includes('lcd_16x4_green');
  const isOled = glbPath.includes('oled_096_i2c');
  if (!isLcd && !isOled) return null;

  let screenMesh: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.name === 'Screen_Display') {
      screenMesh = obj;
    }
  });
  if (!screenMesh) return null;

  const canvas = document.createElement('canvas');
  canvas.width = isLcd ? LCD_CANVAS_WIDTH : OLED_CANVAS_WIDTH;
  canvas.height = isLcd ? LCD_CANVAS_HEIGHT : OLED_CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;

  if (isLcd) {
    renderLcd16x4Canvas(
      ctx,
      {
        lines: [
          'CIRCUITLOFT 16x4  ',
          'ARDUINO UNO R3  ',
          'T:24.5C  RH:48% ',
          'STATUS: ONLINE  ',
        ],
        backlightOn: true,
        contrast: 0.94,
      },
      true
    );
  } else {
    renderOled096Canvas(
      ctx,
      {
        header: 'ESP32 WEATHER',
        statusBadge: 'WiFi OK',
        primaryText: '24.5°C   48% RH',
        footerText: 'DHT22 • I2C 0x3C',
        sparkline: [0.42, 0.48, 0.54, 0.51, 0.58, 0.64, 0.61, 0.57, 0.62, 0.68, 0.65, 0.59],
      },
      true
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    name: isLcd ? 'Mat_LCD_Screen_Preview' : 'Mat_OLED_Screen_Preview',
    color: 0xffffff,
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: isLcd ? 0.68 : 1.25,
    roughness: isLcd ? 0.28 : 0.14,
    metalness: 0.04,
  });
  mat.userData.skipFlirOverride = true;

  const mesh = screenMesh as THREE.Mesh;
  const oldMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const om of oldMats) om?.dispose();
  mesh.material = mat;
  mesh.userData.skipFlirOverride = true;
  return tex;
}

/** Bind rotatable IoT parts (Servo_Horn, Pot_Trim_Screw) and tactile buttons (Btn_Reset, Btn_EN, Btn_BOOT) */
export function bindIotObjectNodes(entry: ManagedComponentEntry, obj: THREE.Object3D): void {
  if (IOT_ROTATABLE_NODES.has(obj.name)) {
    entry.iotRotNodes.set(obj.name, {
      obj,
      curRad: obj.rotation.y,
      targetRad: obj.rotation.y,
    });
  }

  const btnCfg = IOT_BUTTON_CONFIG[obj.name];
  if (btnCfg) {
    if (!entry.iotButtons.some((b) => b.nodeName === obj.name)) {
      entry.iotButtons.push({
        nodeName: obj.name,
        action: btnCfg.action,
        obj,
        baseY: obj.position.y,
        curDepress: 0,
        holdTimer: 0,
        maxDepress: btnCfg.maxDepress,
      });
    }
    obj.userData.interactiveComponentControl = 'iot-button';
    obj.userData.iotButtonNode = obj.name;
    obj.userData.entityId = entry.id;
  }
}

/**
 * Bind a live NearestFilter Screen_Display CanvasTexture on LCD 16×4 or OLED 0.96".
 * Returns true if this mesh was handled as Screen_Display (caller skips FLIR material snapshotting).
 */
export function bindIotScreenMesh(
  entry: ManagedComponentEntry,
  mesh: THREE.Mesh,
  maxAnisotropy: number
): boolean {
  if (!entry.screenKind || mesh.name !== 'Screen_Display') return false;

  const isLcd = entry.screenKind === 'lcd-16x4';
  const canvas = document.createElement('canvas');
  canvas.width = isLcd ? LCD_CANVAS_WIDTH : OLED_CANVAS_WIDTH;
  canvas.height = isLcd ? LCD_CANVAS_HEIGHT : OLED_CANVAS_HEIGHT;

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

  const screenMat = new THREE.MeshStandardMaterial({
    name: isLcd ? 'Mat_LCD_Screen_Live' : 'Mat_OLED_Screen_Live',
    color: 0xffffff,
    map: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: 0.02,
    roughness: isLcd ? 0.28 : 0.14,
    metalness: 0.04,
  });
  screenMat.userData.skipFlirOverride = true;
  screenMat.userData.skipEnvUpdate = true;

  const oldMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const om of oldMats) om?.dispose();
  mesh.material = screenMat;
  mesh.userData.skipFlirOverride = true;

  entry.screenMesh = mesh;
  entry.screenMat = screenMat;
  entry.screenCanvas = canvas;
  entry.screenTex = tex;
  entry.lastScreenSig = '';
  return true;
}

/** Clone onboard SMD LED materials per mesh so shared GLB materials (e.g. Arduino LED_TX & LED_RX) glow independently */
export function bindIotLedMesh(entry: ManagedComponentEntry, mesh: THREE.Mesh): void {
  if (!IOT_LED_NODE_NAMES.has(mesh.name)) return;
  if (!(mesh.material instanceof THREE.MeshStandardMaterial)) return;

  const clonedLedMat = mesh.material.clone();
  clonedLedMat.name = `${mesh.material.name}_${mesh.name}`;
  mesh.material = clonedLedMat;
  entry.iotLedMats.set(mesh.name, {
    mat: clonedLedMat,
    baseColorHex: clonedLedMat.color.getHex(),
    baseEmissiveHex: clonedLedMat.emissive.getHex(),
    baseEmissiveIntensity: clonedLedMat.emissiveIntensity,
  });
}

const BLANK_LCD_LINES: [string, string, string, string] = [
  '                ',
  '                ',
  '                ',
  '                ',
];

const BLANK_OLED_DATA = {
  header: '',
  statusBadge: '',
  primaryText: '',
  footerText: '',
  sparkline: [] as number[],
};

/** Paint strictly OFF / dark / blank unpowered glass onto Screen_Display until real wired power arrives */
export function paintStandbyIotScreen(entry: ManagedComponentEntry): void {
  if (!entry.screenKind || !entry.screenCanvas || !entry.screenTex) return;
  const ctx = entry.screenCanvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;

  if (entry.screenKind === 'lcd-16x4') {
    renderLcd16x4Canvas(
      ctx,
      {
        lines: BLANK_LCD_LINES,
        backlightOn: false,
        contrast: 0.94,
      },
      false
    );
    entry.lastScreenSig = `lcd|0|0|${BLANK_LCD_LINES.join('\n')}`;
  } else {
    renderOled096Canvas(ctx, BLANK_OLED_DATA, false);
    entry.lastScreenSig = 'oled|0|||||';
  }
  if (entry.screenMat) {
    entry.screenMat.emissiveIntensity = 0.02;
  }
  entry.screenTex.needsUpdate = true;
}

/**
 * Extinguish all live IoT visuals on a component entry (LCD/OLED -> strictly dark/blank glass,
 * all cloned onboard LEDs -> unlit base, buzzer -> silent) when unpowered, lifted, or missing from telemetry.
 */
export function clearIotTelemetryOnEntry(
  entry: ManagedComponentEntry,
  flirActive = false
): boolean {
  let dirty = false;

  if (entry.screenKind && entry.screenCanvas && entry.screenTex && entry.screenMat) {
    const offSig =
      entry.screenKind === 'lcd-16x4'
        ? `lcd|0|0|${BLANK_LCD_LINES.join('\n')}`
        : 'oled|0|||||';
    if (entry.lastScreenSig !== offSig || entry.screenMat.emissiveIntensity !== 0.02) {
      paintStandbyIotScreen(entry);
      dirty = true;
    }
  }

  if (entry.iotLedMats.size > 0 && !flirActive && !entry.burnedOut) {
    if (entry.lastIotLedSig !== '__OFF__') {
      entry.lastIotLedSig = '__OFF__';
      for (const bind of entry.iotLedMats.values()) {
        bind.mat.color.setHex(bind.baseColorHex);
        bind.mat.emissive.setHex(bind.baseEmissiveHex);
        bind.mat.emissiveIntensity = Math.min(0.05, bind.baseEmissiveIntensity);
      }
      dirty = true;
    }
  }

  entry.prevBuzzerActive = false;
  entry.buzzerChirpTimer = 0;
  return dirty;
}

/**
 * Apply dirty-guarded Phase 5/6/8 Embedded & IoT telemetry:
 * - Live 3D LCD 16×4 & OLED 0.96" binary-pixel CanvasTexture updates (strictly OFF/blank when unpowered; 0 GPU uploads/sec when unchanged!)
 * - Target angles for Servo_Horn (SG90) & Pot_Trim_Screw (Soil Moisture)
 * - Independent per-LED emissive glow on Arduino/ESP32/Sensors/Relay/Buzzer
 * - Rate-limited Songle relay click & 2.4 kHz piezo buzzer acoustic transitions
 * Returns true if any visual state changed (for Smart CAD Render-On-Demand).
 */
export function applyIotTelemetryToEntry(
  entry: ManagedComponentEntry,
  iot: IotTelemetryState,
  opts: {
    flirActive: boolean;
    allowAudio: boolean;
    audio: AudioFoley;
  }
): boolean {
  let dirty = false;

  // 1. Rotatable mechanical parts (Servo_Horn, Pot_Trim_Screw)
  if (iot.rotationsRad) {
    for (const [nodeName, targetRad] of Object.entries(iot.rotationsRad)) {
      const binding = entry.iotRotNodes.get(nodeName);
      if (binding && Number.isFinite(targetRad)) {
        binding.targetRad = targetRad;
      }
    }
  }

  // 2. Live 3D Screen_Display CanvasTexture (strictly OFF/blank when unpowered; dirty-guarded by content signature!)
  if (entry.screenKind && entry.screenCanvas && entry.screenTex && entry.screenMat) {
    if (entry.screenKind === 'lcd-16x4') {
      const powered = Boolean(iot.powered);
      const lines: [string, string, string, string] =
        powered && iot.lcdLines ? iot.lcdLines : BLANK_LCD_LINES;
      const blOn = powered && Boolean(iot.lcdBacklightOn);
      const sig = `lcd|${powered ? 1 : 0}|${blOn ? 1 : 0}|${lines.join('\n')}`;
      if (sig !== entry.lastScreenSig) {
        entry.lastScreenSig = sig;
        const ctx = entry.screenCanvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          renderLcd16x4Canvas(ctx, { lines, backlightOn: blOn, contrast: 0.94 }, powered);
        }
        entry.screenMat.emissiveIntensity = !powered ? 0.02 : blOn ? 0.68 : 0.16;
        entry.screenTex.needsUpdate = true;
        dirty = true;
      }
    } else if (entry.screenKind === 'oled-096') {
      const powered = Boolean(iot.powered);
      const data = powered && iot.oledData ? iot.oledData : BLANK_OLED_DATA;
      const sparkSig = data.sparkline.map((v) => Math.round(v * 50)).join(',');
      const sig = `oled|${powered ? 1 : 0}|${data.header}|${data.statusBadge}|${data.primaryText}|${data.footerText}|${sparkSig}`;
      if (sig !== entry.lastScreenSig) {
        entry.lastScreenSig = sig;
        const ctx = entry.screenCanvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          renderOled096Canvas(ctx, data, powered);
        }
        entry.screenMat.emissiveIntensity = powered ? 1.25 : 0.02;
        entry.screenTex.needsUpdate = true;
        dirty = true;
      }
    }
  }

  // 3. Onboard SMD / Backlight LEDs (independent per-mesh cloned materials!)
  if (entry.iotLedMats.size > 0 && !opts.flirActive && !entry.burnedOut) {
    const sigParts: string[] = [];
    for (const led of iot.leds) {
      sigParts.push(`${led.nodeName}:${led.on ? 1 : 0}:${Math.round(led.brightness * 20)}:${led.colorHex}`);
    }
    const ledSig = sigParts.join('|');
    if (ledSig !== entry.lastIotLedSig) {
      entry.lastIotLedSig = ledSig;
      for (const led of iot.leds) {
        const bind = entry.iotLedMats.get(led.nodeName);
        if (!bind) continue;
        const br = led.on ? THREE.MathUtils.clamp(led.brightness, 0, 1) : 0;
        if (br > 0.02) {
          bind.mat.color.set(led.colorHex);
          bind.mat.emissive.set(led.colorHex);
          const boost = led.nodeName === 'LED_Backlight' ? 1.35 : 2.6;
          bind.mat.emissiveIntensity = 0.25 + br * boost;
        } else {
          bind.mat.color.setHex(bind.baseColorHex);
          bind.mat.emissive.setHex(bind.baseEmissiveHex);
          bind.mat.emissiveIntensity = Math.min(0.05, bind.baseEmissiveIntensity);
        }
      }
      dirty = true;
    }
  }

  // 4. Relay mechanical click foley on energized state transition
  if (typeof iot.relayClosed === 'boolean') {
    if (opts.allowAudio && entry.prevRelayClosed !== null && entry.prevRelayClosed !== iot.relayClosed) {
      opts.audio.playRelayClick(iot.relayClosed);
    }
    entry.prevRelayClosed = iot.relayClosed;
  }

  // 5. Active 5V piezo buzzer soft acoustic pulse
  if (typeof iot.buzzerActive === 'boolean') {
    entry.buzzerFreqHz = iot.buzzerFreqHz ?? 2400;
    if (opts.allowAudio && iot.buzzerActive && !entry.prevBuzzerActive) {
      opts.audio.playBuzzerPulse(entry.buzzerFreqHz, 0.032);
      entry.buzzerChirpTimer = 0;
    }
    entry.prevBuzzerActive = iot.buzzerActive;
  }

  return dirty;
}

/** Advance smooth Servo_Horn / Pot_Trim_Screw rotation, tactile button spring-return & periodic buzzer chirp */
export function advanceIotAnimations(
  entry: ManagedComponentEntry,
  dt: number,
  audio: AudioFoley
): boolean {
  let dirty = false;

  if (entry.iotRotNodes.size > 0) {
    for (const rot of entry.iotRotNodes.values()) {
      const diff = rot.targetRad - rot.curRad;
      if (Math.abs(diff) > 0.001) {
        rot.curRad += diff * Math.min(1, dt * 14);
        rot.obj.rotation.y = rot.curRad;
        dirty = true;
      } else if (rot.curRad !== rot.targetRad) {
        rot.curRad = rot.targetRad;
        rot.obj.rotation.y = rot.targetRad;
        dirty = true;
      }
    }
  }

  if (entry.iotButtons.length > 0) {
    for (const btn of entry.iotButtons) {
      if (btn.holdTimer > 0) {
        btn.holdTimer = Math.max(0, btn.holdTimer - dt);
      }
      const targetDep = btn.holdTimer > 0 ? btn.maxDepress : 0;
      const diff = targetDep - btn.curDepress;
      if (Math.abs(diff) > 0.000015) {
        btn.curDepress += diff * Math.min(1, dt * 28);
        btn.obj.position.y = btn.baseY - btn.curDepress;
        dirty = true;
      } else if (btn.curDepress !== targetDep) {
        btn.curDepress = targetDep;
        btn.obj.position.y = btn.baseY - targetDep;
        dirty = true;
      }
    }
  }

  if (entry.prevBuzzerActive) {
    entry.buzzerChirpTimer += dt;
    if (entry.buzzerChirpTimer >= 1.1) {
      entry.buzzerChirpTimer = 0;
      audio.playBuzzerPulse(entry.buzzerFreqHz, 0.026);
    }
  }

  return dirty;
}

/** Resolve exact 3D world position (meters) of an addressable socket/pin on a managed component entry */
export function getComponentPinWorldPositionForEntry(
  entry: ManagedComponentEntry,
  pinId: string,
  scratchLocal: THREE.Vector3,
  scratchWorld: THREE.Vector3
): [number, number, number] | null {
  const device = getCatalogDevice(entry.catalogId);
  if (!device) return null;

  let localTip: readonly [number, number, number] | null = null;
  if (isBlackBoxCatalogId(entry.catalogId)) {
    const def = getBlackBoxDefinition(entry.catalogId);
    const bp = def?.pcbModuleSpec?.boardPinPositions?.find((p) => p.pinId === pinId);
    if (bp) {
      localTip = bp.localPosM;
    }
  }
  if (!localTip) {
    const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);
    const mp = manifestEntry?.pins?.find((p) => p.id === pinId);
    if (mp) {
      localTip = mp.localTipPos;
    }
  }
  if (!localTip) return null;

  const [lx, ly, lz] = localTip;
  const localY = entry.isBenchComponent && ly < 0 ? 0.0024 : ly;
  entry.root.updateMatrixWorld(false);
  scratchLocal.set(lx, localY, lz);
  scratchWorld.copy(scratchLocal).applyMatrix4(entry.root.matrixWorld);
  return [scratchWorld.x, scratchWorld.y, scratchWorld.z];
}

/** Sub-millimeter Box3-culled ray picker for direct socket/pin targeting on bench-placed IoT & Real 3D PCB boards */
export function pickComponentPinFromEntries(
  managed: Map<string, ManagedComponentEntry>,
  ray: THREE.Ray,
  maxDistM: number,
  scratchLocal: THREE.Vector3,
  scratchWorld: THREE.Vector3,
  scratchDelta: THREE.Vector3,
  scratchBox: THREE.Box3
): ComponentPinPick | null {
  if (managed.size === 0) return null;
  let bestPick: ComponentPinPick | null = null;
  let bestDistSq = maxDistM * maxDistM;
  let bestDepth = Infinity;

  for (const entry of managed.values()) {
    if (entry.animMode === 'lifted') continue;
    if (!entry.isBenchComponent) continue;

    const device = getCatalogDevice(entry.catalogId);
    if (!device) continue;

    let pinList: ReadonlyArray<{ id: string; name: string; localTipPos: readonly [number, number, number] }> = [];
    if (isBlackBoxCatalogId(entry.catalogId)) {
      const def = getBlackBoxDefinition(entry.catalogId);
      const bps = def?.pcbModuleSpec?.boardPinPositions;
      if (bps && bps.length > 0) {
        pinList = bps.map((bp) => ({ id: bp.pinId, name: bp.pinName, localTipPos: bp.localPosM }));
      }
    }
    if (pinList.length === 0) {
      const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);
      if (manifestEntry?.pins && manifestEntry.pins.length > 0) {
        pinList = manifestEntry.pins;
      }
    }
    if (pinList.length === 0) continue;

    scratchBox.copy(entry.worldBox).expandByScalar(0.006);
    if (!ray.intersectsBox(scratchBox)) continue;

    entry.root.updateMatrixWorld(false);
    for (const mp of pinList) {
      const [lx, ly, lz] = mp.localTipPos;
      const localY = ly < 0 ? 0.0024 : ly;
      scratchLocal.set(lx, localY, lz);
      scratchWorld.copy(scratchLocal).applyMatrix4(entry.root.matrixWorld);

      const distSq = ray.distanceSqToPoint(scratchWorld);
      if (distSq > bestDistSq) continue;

      scratchDelta.subVectors(scratchWorld, ray.origin);
      const depth = scratchDelta.dot(ray.direction);
      if (depth <= 0) continue;

      if (
        distSq < bestDistSq - 1e-8 ||
        (Math.abs(distSq - bestDistSq) <= 1e-8 && depth < bestDepth)
      ) {
        bestDistSq = distSq;
        bestDepth = depth;
        bestPick = {
          componentId: entry.id,
          designator: entry.designator,
          pinId: mp.id,
          pinName: mp.name,
          worldPos: [scratchWorld.x, scratchWorld.y, scratchWorld.z],
        };
      }
    }
  }

  return bestPick;
}

/** Expand a scene bounding box with all bench-placed IoT, commercial & Real 3D PCB modules */
export function expandBoxWithBenchEntries(
  box: THREE.Box3,
  components: PlacedComponent[],
  _managed?: Map<string, ManagedComponentEntry>
): void {
  for (const comp of components) {
    if (!comp.benchPos) continue;
    const [bx, bz] = comp.benchPos;
    const device = getCatalogDevice(comp.catalogId);
    const isRealPcb =
      isBlackBoxCatalogId(comp.catalogId) &&
      isReal3dPcbBoardBlackBox(getBlackBoxDefinition(comp.catalogId));
    const manifest = !isRealPcb && device ? AssetLoader.getManifestAssetByGlb(device.glbPath) : null;
    const dynBox = isRealPcb ? getBenchComponentLocalBounds(comp.catalogId) : null;
    const fb = dynBox
      ? {
          size: [dynBox.maxX - dynBox.minX, dynBox.maxY - dynBox.minY, dynBox.maxZ - dynBox.minZ] as [
            number,
            number,
            number,
          ],
          center: [
            (dynBox.minX + dynBox.maxX) * 0.5,
            (dynBox.minY + dynBox.maxY) * 0.5,
            (dynBox.minZ + dynBox.maxZ) * 0.5,
          ] as [number, number, number],
          minY: dynBox.minY,
        }
      : (BENCH_COMP_FALLBACK_BOUNDS[comp.catalogId] ?? {
          size: [0.07, 0.02, 0.05] as [number, number, number],
          center: [0, 0.01, 0] as [number, number, number],
          minY: 0,
        });
    const size = manifest?.boundingBox?.size ?? fb.size;
    const center = manifest?.boundingBox?.center ?? fb.center;
    const seatY = Math.max(0, -(manifest?.boundingBox?.min?.[1] ?? fb.minY));
    const rotRad = (comp.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rotRad);
    const sin = Math.sin(rotRad);
    const hx = size[0] * 0.5;
    const hz = size[2] * 0.5;
    const topY = seatY + (manifest?.boundingBox?.max?.[1] ?? size[1]);

    for (const [lx, lz] of [
      [center[0] - hx, center[2] - hz],
      [center[0] - hx, center[2] + hz],
      [center[0] + hx, center[2] - hz],
      [center[0] + hx, center[2] + hz],
    ] as const) {
      const wx = bx + lx * cos + lz * sin;
      const wz = bz - lx * sin + lz * cos;
      box.expandByPoint(new THREE.Vector3(wx, 0, wz));
      box.expandByPoint(new THREE.Vector3(wx, Math.max(0.014, topY), wz));
    }
  }
}

// ---------------------------------------------------------------------------
// Phase 7: Physical Pluggable 3D USB Power / Data Cable (Arduino Uno & ESP32)
// ---------------------------------------------------------------------------

export interface McuUsbPortSpec {
  readonly portType: 'usb-b' | 'micro-usb';
  /** Center of the USB receptacle mouth in component GLB local coordinates (glTF Y-up meters) */
  readonly portLocalPos: readonly [number, number, number];
  /** Y rotation (rad) orienting plugGroup local +X outward away from the USB receptacle */
  readonly plugRotY: number;
  readonly collarInsertM: number;
  readonly collarExposedM: number;
  readonly collarHeight: number;
  readonly collarWidth: number;
  readonly bootLen: number;
  readonly bootHeight: number;
  readonly bootWidth: number;
  readonly strainLen: number;
  readonly strainRadFront: number;
  readonly strainRadBack: number;
  readonly cableRadius: number;
  readonly ledRadius: number;
  readonly socketProxyCenter: readonly [number, number, number];
  readonly socketProxySize: readonly [number, number, number];
}

export const MCU_USB_PORT_SPECS: Record<'arduino-uno-r3' | 'esp32-devkit-v1', McuUsbPortSpec> = {
  'arduino-uno-r3': {
    // Matches asset-manifest.json interactiveParts.usbPort:
    // mouth [-0.0369, 0.0083, -0.0105], normal [-1, 0, 0], opening 9.3×8.3 mm, depth 11.4 mm
    portType: 'usb-b',
    portLocalPos: [-0.0369, 0.0083, -0.0105],
    plugRotY: Math.PI,
    collarInsertM: 0.0042,
    collarExposedM: 0.0022,
    collarHeight: 0.0079,
    collarWidth: 0.0089,
    bootLen: 0.0168,
    bootHeight: 0.0102,
    bootWidth: 0.0116,
    strainLen: 0.0095,
    strainRadFront: 0.0033,
    strainRadBack: 0.00215,
    cableRadius: 0.0019,
    ledRadius: 0.00085,
    socketProxyCenter: [-0.0055, 0, 0],
    socketProxySize: [0.014, 0.0115, 0.013],
  },
  'esp32-devkit-v1': {
    // Matches asset-manifest.json interactiveParts.usbPort:
    // mouth [0.0253, 0.0058, 0.0], normal [1, 0, 0], opening 7.6×2.1 mm, depth 5.6 mm
    // Low-profile compact Micro-USB plug so breadboard-mounted ESP32 clears adjacent columns cleanly
    portType: 'micro-usb',
    portLocalPos: [0.0253, 0.0058, 0.0],
    plugRotY: 0,
    collarInsertM: 0.003,
    collarExposedM: 0.0012,
    collarHeight: 0.00185,
    collarWidth: 0.0072,
    bootLen: 0.0085,
    bootHeight: 0.0052,
    bootWidth: 0.0092,
    strainLen: 0.0045,
    strainRadFront: 0.0022,
    strainRadBack: 0.0016,
    cableRadius: 0.00145,
    ledRadius: 0.0006,
    socketProxyCenter: [-0.0032, 0, 0],
    socketProxySize: [0.009, 0.0052, 0.0104],
  },
};

export function isUsbPoweredMcuCatalogId(
  catalogId: string
): catalogId is 'arduino-uno-r3' | 'esp32-devkit-v1' {
  return catalogId === 'arduino-uno-r3' || catalogId === 'esp32-devkit-v1';
}

export class McuUsbCableRig implements McuUsbCableHandle {
  /** Mounted inside entry.bodyWrapper at exact USB receptacle mouth; local +X extends outward */
  readonly plugGroup = new THREE.Group();
  /** Mounted inside placedGroup (world space) for ESD-mat draped flexible PVC cable */
  readonly cableGroup = new THREE.Group();

  private readonly spec: McuUsbPortSpec;
  private readonly plugVisualGroup = new THREE.Group();
  private readonly bootHitProxy: THREE.Mesh;
  private readonly socketHitProxy: THREE.Mesh;
  private readonly cableMesh: THREE.Mesh;

  private readonly metalMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly ribMat: THREE.MeshStandardMaterial;
  private readonly strainMat: THREE.MeshStandardMaterial;
  private readonly ledMat: THREE.MeshStandardMaterial;
  private readonly cableMat: THREE.MeshStandardMaterial;

  private plugged = true;
  private lifted = false;
  private burnedOut = false;
  private hovered = false;
  private lastPoseSig = '';

  private readonly tailLocalPos: THREE.Vector3;
  private readonly scratchOrigin = new THREE.Vector3();
  private readonly scratchTail = new THREE.Vector3();
  private readonly scratchDir = new THREE.Vector3();
  private readonly scratchBox = new THREE.Box3();

  constructor(
    readonly componentId: string,
    readonly catalogId: 'arduino-uno-r3' | 'esp32-devkit-v1',
    envIntensity = 0.92
  ) {
    this.spec = MCU_USB_PORT_SPECS[catalogId];
    const s = this.spec;

    this.plugGroup.name = `MCU_USB_Plug_${componentId}`;
    this.plugGroup.position.set(s.portLocalPos[0], s.portLocalPos[1], s.portLocalPos[2]);
    this.plugGroup.rotation.set(0, s.plugRotY, 0);
    this.plugGroup.userData.skipFlirOverride = true;

    this.cableGroup.name = `MCU_USB_Cable_${componentId}`;
    this.cableGroup.userData.skipFlirOverride = true;

    this.plugVisualGroup.name = 'USB_PlugVisuals';
    this.plugGroup.add(this.plugVisualGroup);

    // 1. Cycles-matched PBR materials (zero clearcoat / specular / doubleSided)
    this.metalMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_Plug_Steel',
      color: 0xd9e0e8,
      metalness: 0.94,
      roughness: 0.2,
      envMapIntensity: envIntensity * 1.05,
    });
    this.metalMat.userData.skipFlirOverride = true;

    this.bootMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_Boot_PVC',
      color: 0x171b23,
      metalness: 0.08,
      roughness: 0.44,
      envMapIntensity: envIntensity,
    });
    this.bootMat.userData.skipFlirOverride = true;

    this.ribMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_Boot_Ribs',
      color: 0x252c38,
      metalness: 0.1,
      roughness: 0.38,
      envMapIntensity: envIntensity,
    });
    this.ribMat.userData.skipFlirOverride = true;

    this.strainMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_StrainRelief',
      color: 0x1d222c,
      metalness: 0.05,
      roughness: 0.52,
      envMapIntensity: envIntensity * 0.9,
    });
    this.strainMat.userData.skipFlirOverride = true;

    this.ledMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_PowerLED',
      color: 0x10b981,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 1.55,
      roughness: 0.24,
      metalness: 0.05,
    });
    this.ledMat.userData.skipFlirOverride = true;
    this.ledMat.userData.skipEnvUpdate = true;

    this.cableMat = new THREE.MeshStandardMaterial({
      name: 'Mat_USB_Cable_PVC',
      color: 0x181c24,
      metalness: 0.06,
      roughness: 0.46,
      envMapIntensity: envIntensity * 0.85,
    });
    this.cableMat.userData.skipFlirOverride = true;

    // 2. Brushed stainless USB collar entering the board's hollow USB shroud
    const collarLen = s.collarInsertM + s.collarExposedM;
    const collarMesh = new THREE.Mesh(
      new THREE.BoxGeometry(collarLen, s.collarHeight, s.collarWidth),
      this.metalMat
    );
    collarMesh.position.x = (s.collarExposedM - s.collarInsertM) * 0.5;
    collarMesh.castShadow = true;
    collarMesh.receiveShadow = true;
    this.plugVisualGroup.add(collarMesh);

    // 3. Matte-black molded PVC grip boot with stepped shoulder & tactile grip ribs
    const bootStart = s.collarExposedM;
    const bootEnd = bootStart + s.bootLen;
    const bootBody = new THREE.Mesh(
      new THREE.BoxGeometry(s.bootLen, s.bootHeight, s.bootWidth),
      this.bootMat
    );
    bootBody.position.x = bootStart + s.bootLen * 0.5;
    bootBody.castShadow = true;
    bootBody.receiveShadow = true;
    this.plugVisualGroup.add(bootBody);

    // Sleek chamfer-like molded rear cap stepping down cleanly into the strain relief
    const capLen = Math.min(0.0024, s.bootLen * 0.22);
    const rearCap = new THREE.Mesh(
      new THREE.BoxGeometry(capLen, s.bootHeight * 0.8, s.bootWidth * 0.84),
      this.bootMat
    );
    rearCap.position.x = bootEnd + capLen * 0.35;
    rearCap.castShadow = true;
    this.plugVisualGroup.add(rearCap);

    // 3 subtle grip ribs molded along the rear half of the plug housing
    const ribSpacing = s.bootLen * 0.145;
    const ribWidthX = Math.min(0.001, ribSpacing * 0.55);
    const ribStartX = bootStart + s.bootLen * 0.56;
    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(ribWidthX, s.bootHeight + 0.0005, s.bootWidth + 0.0005),
        this.ribMat
      );
      rib.position.x = ribStartX + i * ribSpacing;
      this.plugVisualGroup.add(rib);
    }

    // Tiny recessed emerald USB 5V power indicator LED dot on top of the plug boot
    const ledDot = new THREE.Mesh(
      new THREE.CylinderGeometry(s.ledRadius, s.ledRadius, 0.00045, 14),
      this.ledMat
    );
    ledDot.position.set(bootStart + s.bootLen * 0.28, s.bootHeight * 0.5 + 0.00018, 0);
    this.plugVisualGroup.add(ledDot);

    // 4. Tapered ribbed flexible strain-relief sleeve
    const strainStart = bootEnd + capLen * 0.7;
    const strainGeo = new THREE.CylinderGeometry(s.strainRadBack, s.strainRadFront, s.strainLen, 14);
    strainGeo.rotateZ(-Math.PI / 2);
    const strainMesh = new THREE.Mesh(strainGeo, this.strainMat);
    strainMesh.position.x = strainStart + s.strainLen * 0.5;
    strainMesh.castShadow = true;
    strainMesh.receiveShadow = true;
    this.plugVisualGroup.add(strainMesh);

    const ringWidthX = Math.min(0.0009, s.strainLen * 0.16);
    for (let i = 0; i < 2; i++) {
      const frac = 0.3 + i * 0.36;
      const rRing = THREE.MathUtils.lerp(s.strainRadFront, s.strainRadBack, frac) + 0.00025;
      const ringGeo = new THREE.CylinderGeometry(rRing, rRing, ringWidthX, 14);
      ringGeo.rotateZ(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(ringGeo, this.ribMat);
      ringMesh.position.x = strainStart + s.strainLen * frac;
      this.plugVisualGroup.add(ringMesh);
    }

    // Tag all visible plug parts as clickable 'usb-plug' interactive control
    this.plugVisualGroup.traverse((obj) => {
      obj.userData.interactiveComponentControl = 'usb-plug';
      obj.userData.entityId = componentId;
      obj.userData.skipFlirOverride = true;
    });

    const tailX = strainStart + s.strainLen - 0.0008;
    this.tailLocalPos = new THREE.Vector3(tailX, 0, 0);

    // 5. Forgiving invisible hit proxy wrapping the plugged USB boot (active when plugged)
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const bootProxyLen = s.collarExposedM + s.bootLen + s.strainLen + 0.005;
    this.bootHitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(bootProxyLen, s.bootHeight + 0.005, s.bootWidth + 0.006),
      proxyMat
    );
    this.bootHitProxy.position.x = bootProxyLen * 0.5 - 0.001;
    this.bootHitProxy.userData = {
      interactiveComponentControl: 'usb-plug',
      entityId: componentId,
      skipFlirOverride: true,
    };
    this.plugGroup.add(this.bootHitProxy);

    // 6. Tight invisible hit proxy over the empty USB port mouth (active ONLY when unplugged!)
    this.socketHitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(s.socketProxySize[0], s.socketProxySize[1], s.socketProxySize[2]),
      proxyMat.clone()
    );
    this.socketHitProxy.position.set(
      s.socketProxyCenter[0],
      s.socketProxyCenter[1],
      s.socketProxyCenter[2]
    );
    this.socketHitProxy.visible = false;
    this.socketHitProxy.userData = {
      interactiveComponentControl: 'usb-plug',
      entityId: componentId,
      skipFlirOverride: true,
    };
    this.plugGroup.add(this.socketHitProxy);

    // 7. World-space flexible dark PVC USB cable mesh (geometry generated lazily on first syncPose)
    this.cableMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.cableMat);
    this.cableMesh.name = `USB_CableTube_${componentId}`;
    this.cableMesh.castShadow = true;
    this.cableMesh.receiveShadow = true;
    this.cableMesh.userData.skipFlirOverride = true;
    this.cableGroup.add(this.cableMesh);
  }

  isPlugged(): boolean {
    return this.plugged;
  }

  setEnvIntensity(intensity: number): void {
    this.metalMat.envMapIntensity = intensity * 1.05;
    this.bootMat.envMapIntensity = intensity;
    this.ribMat.envMapIntensity = intensity;
    this.strainMat.envMapIntensity = intensity * 0.9;
    this.cableMat.envMapIntensity = intensity * 0.85;
  }

  setHovered(hovered: boolean): boolean {
    if (this.hovered === hovered) return false;
    this.hovered = hovered;
    if (hovered) {
      this.bootMat.emissive.setHex(0x0ea5e9);
      this.bootMat.emissiveIntensity = 0.24;
      this.ribMat.emissive.setHex(0x38bdf8);
      this.ribMat.emissiveIntensity = 0.34;
    } else {
      this.bootMat.emissive.setHex(0x000000);
      this.bootMat.emissiveIntensity = 0;
      this.ribMat.emissive.setHex(0x000000);
      this.ribMat.emissiveIntensity = 0;
    }
    return true;
  }

  syncState(plugged: boolean, lifted: boolean, burnedOut: boolean): boolean {
    const showPlug = plugged && !lifted;
    const showSocketProxy = !plugged && !lifted;
    const ledIntensity = plugged && !burnedOut ? 1.55 : 0.04;

    const changed =
      this.plugged !== plugged ||
      this.lifted !== lifted ||
      this.burnedOut !== burnedOut ||
      this.plugVisualGroup.visible !== showPlug ||
      this.cableGroup.visible !== showPlug;

    this.plugged = plugged;
    this.lifted = lifted;
    this.burnedOut = burnedOut;

    this.plugVisualGroup.visible = showPlug;
    this.bootHitProxy.visible = showPlug;
    this.socketHitProxy.visible = showSocketProxy;
    this.cableGroup.visible = showPlug;

    this.ledMat.emissiveIntensity = ledIntensity;
    this.ledMat.color.setHex(plugged && !burnedOut ? 0x10b981 : 0x1f2937);

    if (showPlug) {
      if (this.syncPose()) return true;
    }
    return changed;
  }

  /** Rebuild world-space ESD-mat cable TubeGeometry ONLY when the MCU's world pose changes */
  syncPose(): boolean {
    if (!this.plugGroup.parent || !this.cableGroup.visible) return false;
    this.plugGroup.updateWorldMatrix(true, false);

    this.scratchOrigin.set(0, 0, 0).applyMatrix4(this.plugGroup.matrixWorld);
    this.scratchTail.copy(this.tailLocalPos).applyMatrix4(this.plugGroup.matrixWorld);
    this.scratchDir.subVectors(this.scratchTail, this.scratchOrigin);
    this.scratchDir.y = 0;
    if (this.scratchDir.lengthSq() < 1e-10) {
      this.scratchDir.set(-1, 0, 0);
    } else {
      this.scratchDir.normalize();
    }

    const sig =
      `${Math.round(this.scratchTail.x * 10000)}|${Math.round(this.scratchTail.y * 10000)}|` +
      `${Math.round(this.scratchTail.z * 10000)}|${Math.round(this.scratchDir.x * 1000)}|` +
      `${Math.round(this.scratchDir.z * 1000)}`;
    if (sig === this.lastPoseSig) return false;
    this.lastPoseSig = sig;

    const matY = this.spec.cableRadius + 0.00025;
    const rearExitZ = BENCH_MAT_CENTER_Z - BENCH_MAT_DEPTH * 0.496;
    const maxAbsX = BENCH_MAT_WIDTH * 0.47;
    const clampX = (x: number) => THREE.MathUtils.clamp(x, -maxAbsX, maxAbsX);

    const tx = this.scratchTail.x;
    const ty = this.scratchTail.y;
    const tz = this.scratchTail.z;
    const dx = this.scratchDir.x;
    const dz = this.scratchDir.z;

    const pts: THREE.Vector3[] = [];
    // P0: seamlessly inside the tapered strain-relief collar
    pts.push(new THREE.Vector3(tx, ty, tz));

    // Phase 9: When ESP32 sits elevated on a breadboard with its Micro-USB facing inward across
    // neighboring columns, sweep the flexible cable IMMEDIATELY rearward (-Z) over the rear rail
    // within <= 10 mm horizontally so it NEVER crosses breadboard components or pierces HC-SR04!
    const isInwardBreadboardEsp32 =
      this.catalogId === 'esp32-devkit-v1' &&
      ty > 0.01 &&
      Math.abs(dx) > 0.5 &&
      tx * dx < 0.045;

    if (isInwardBreadboardEsp32) {
      pts.push(new THREE.Vector3(clampX(tx + dx * 0.0055), ty + 0.0024, tz - 0.0065));
      pts.push(new THREE.Vector3(clampX(tx + dx * 0.0085), ty + 0.0052, tz - 0.022));
      pts.push(
        new THREE.Vector3(
          clampX(tx + dx * 0.006),
          Math.max(matY + 0.0035, ty - 0.004),
          tz - 0.042
        )
      );
      pts.push(
        new THREE.Vector3(
          clampX(tx + dx * 0.003),
          matY,
          Math.min(tz - 0.082, (tz - 0.042 + rearExitZ) * 0.52)
        )
      );
      pts.push(new THREE.Vector3(clampX(tx), matY * 0.72, rearExitZ));
    } else {
      // P1: short straight axial exit from the strain relief with natural soft droop
      pts.push(
        new THREE.Vector3(
          clampX(tx + dx * 0.018),
          Math.max(matY + 0.0008, ty * 0.72 + matY * 0.28),
          tz + dz * 0.018
        )
      );

      if (dz > 0.35) {
        // Board rotated so USB faces forward (+Z): loop smoothly around nearer side clear of PCB!
        const sideSign = tx >= 0 ? 1 : -1;
        const sideX = clampX(tx + sideSign * 0.064);
        pts.push(new THREE.Vector3(clampX(tx + sideSign * 0.032), matY, tz + 0.032));
        pts.push(new THREE.Vector3(sideX, matY, tz - 0.024));
        pts.push(
          new THREE.Vector3(
            clampX(sideX - sideSign * 0.008),
            matY,
            Math.min(tz - 0.095, (tz + rearExitZ) * 0.54)
          )
        );
        pts.push(new THREE.Vector3(clampX(sideX - sideSign * 0.012), matY * 0.72, rearExitZ));
      } else {
        // Standard outward sideways (-X Arduino / outward ESP32) or rear-facing (-Z) USB port
        const clearDist = this.catalogId === 'arduino-uno-r3' ? 0.056 : 0.048;
        const p2x = clampX(tx + dx * clearDist);
        const p2z = tz + dz * clearDist - 0.022;
        pts.push(new THREE.Vector3(p2x, matY, p2z));

        const p3x = clampX(p2x + dx * 0.018);
        const p3z = Math.min(p2z - 0.072, (p2z + rearExitZ) * 0.52);
        pts.push(new THREE.Vector3(p3x, matY, p3z));

        pts.push(new THREE.Vector3(clampX(p3x - dx * 0.008), matY * 0.72, rearExitZ));
      }
    }

    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const nextGeo = new THREE.TubeGeometry(curve, 36, this.spec.cableRadius, 10, false);
    this.cableMesh.geometry.dispose();
    this.cableMesh.geometry = nextGeo;
    return true;
  }

  getWorldHitBox(outBox: THREE.Box3): boolean {
    if (this.lifted) return false;
    const proxy = this.plugged ? this.bootHitProxy : this.socketHitProxy;
    if (!proxy.visible) return false;
    this.plugGroup.updateWorldMatrix(true, false);
    this.scratchBox.setFromObject(proxy);
    if (this.scratchBox.isEmpty()) return false;
    outBox.copy(this.scratchBox);
    return true;
  }

  getRaycastTargets(): THREE.Object3D[] {
    if (this.lifted) return [];
    return this.plugged ? [this.bootHitProxy, this.plugVisualGroup] : [this.socketHitProxy];
  }

  dispose(): void {
    this.plugGroup.parent?.remove(this.plugGroup);
    this.cableGroup.parent?.remove(this.cableGroup);

    this.plugVisualGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    this.bootHitProxy.geometry.dispose();
    (this.bootHitProxy.material as THREE.Material).dispose();
    this.socketHitProxy.geometry.dispose();
    (this.socketHitProxy.material as THREE.Material).dispose();
    this.cableMesh.geometry.dispose();

    this.metalMat.dispose();
    this.bootMat.dispose();
    this.ribMat.dispose();
    this.strainMat.dispose();
    this.ledMat.dispose();
    this.cableMat.dispose();
  }
}
