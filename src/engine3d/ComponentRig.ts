/**
 * CircuitLoft — Dynamic 3D Component Rig Orchestrator
 *
 * Coordinates placed electronic & Embedded/IoT components on breadboards and the ESD mat:
 * - Blender GLB body loading & caching via AssetLoader + asset-manifest.json
 * - 2-Click Pin-to-Pin dynamic lead bending (componentRig/leadGeometry.ts)
 * - Live procedural 4/5-band IEC 60062 resistor color textures (componentRig/resistorColorTexture.ts)
 * - 3D pinout badges, floating V/I overlay pills & socket aiming reticles (componentRig/pinSprites.ts)
 * - Live IoT displays, cloned SMD LEDs, Servo/Trimpot motion & socket picking (componentRig/iotModuleVisuals.ts)
 * - Commercial DIP-14/DIP-16 laser markings, 7-seg 5161AS, RGB LED, FA-130 motor & Slide/DIP switches (componentRig/phase14Visuals.ts)
 * - Live MNA thermal FLIR Ironbow camera & burnout visual overrides
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getBreadboardConfig,
  getHoleWorldPosition,
  getPhysicalMaxPinSpanCols,
  getPhysicalMinPinSpanCols,
  resolveRigidPinHoles,
  validateTwoPinSpan,
} from '../core/breadboardGeometry';
import {
  checkBoardComponentWorldCollision,
  checkWorkbenchEntityCollision,
  computeBenchComponentWorldBox,
  computeBoardComponentWorldBox,
  getBenchComponentLocalBounds,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  isReal3dPcbBoardBlackBox,
} from '../core/blackbox';
import { getCatalogDevice, type CatalogDevice } from '../core/catalog';
import { computeFanMountElevationY } from '../core/thermalCoolingPhysics';
import type {
  ComponentSimTelemetry,
  LiveSimulationResult,
} from '../core/contracts';
import { AMBIENT_TEMP_C, flirIronbowRGB } from '../core/simulation';
import type {
  BenchModule,
  PlacedComponent,
  WireEndpoint,
} from '../core/types';
import { useStudioStore } from '../store/useStudioStore';
import {
  AssetLoader,
  createContactShadowPlane,
  disposeObjectSubtree,
  updateSubtreeEnvIntensity,
} from './AssetLoader';
import type { AudioFoley } from './AudioFoley';
import type { KnobSide } from './knobInteraction';
import type { Aabb3 } from './wireCollisionSolver';
import {
  createBlackBoxIcMesh,
  resolveBlackBoxLedState,
  updateBlackBoxStatusLedMaterial,
} from './componentRig/blackboxMesh';
import {
  applySavedPcbBoardVisuals,
  createRealPcbBoardGhostMesh,
  createRealPcbBoardMesh,
  disposeRealPcbBoardVisualRig,
  type RealPcbBoardVisualRig,
} from './componentRig/pcbBoardMesh';
import {
  McuUsbCableRig,
  advanceIotAnimations,
  applyIotPreviewScreenToObject,
  applyIotTelemetryToEntry,
  bindIotLedMesh,
  bindIotObjectNodes,
  bindIotScreenMesh,
  clearIotTelemetryOnEntry,
  expandBoxWithBenchEntries,
  getComponentPinWorldPositionForEntry,
  isUsbPoweredMcuCatalogId,
  paintStandbyIotScreen,
  pickComponentPinFromEntries,
} from './componentRig/iotModuleVisuals';
import {
  advancePhase14Animations,
  applyPhase14TelemetryToEntry,
  attachIcMarkingPlate,
  bindPhase14Node,
  readDipStates,
  syncPhase14SwitchTargets,
} from './componentRig/phase14Visuals';
import { buildBentLeadGeometry, getTwoPinLeadSpec } from './componentRig/leadGeometry';
import {
  clearLabelsGroup,
  createPinBadgeSprite,
  createPinReticleVisuals,
  paintSocketReticleLabel,
  updateEntryViBadgeSprite,
} from './componentRig/pinSprites';
import {
  applyResistorColorBandsToObject,
  getResistorColorBandTexture,
} from './componentRig/resistorColorTexture';
import {
  BENCH_COMP_FALLBACK_BOUNDS,
  IOT_BUTTON_CONFIG,
  LED_COLOR_PALETTE,
  getSharedLedHaloTexture,
  type ComponentInteractiveHit,
  type ComponentPinPick,
  type ManagedComponentEntry,
  type ThermalMaterialHook,
} from './componentRig/types';

// Re-export all public functions & types verbatim for 100% backwards compatibility
export {
  applyIotPreviewScreenToObject,
  applyResistorColorBandsToObject,
  getResistorColorBandTexture,
  type ComponentInteractiveHit,
  type ComponentPinPick,
  type ThermalMaterialHook,
};

const NON_SILHOUETTE_SHADOW_RE =
  /^Seg_|^IC_MarkingPlate|^LED_Internal|^LED_RGB_Internal|^Diode_Internal_Core|^Fuse_Filament|^VentScore|^Screen_|^LCD_Display|^OLED_Display|^LED_Display|TopFace|Face$|^Lead_|_Lead_|^Pin_|_Pin_|^Marking|_Marking$|^Band_|^Stripe|^ContactShadow/i;

function isNonSilhouetteShadowMesh(mesh: THREE.Mesh): boolean {
  if (mesh.name && NON_SILHOUETTE_SHADOW_RE.test(mesh.name)) return true;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m?.name) continue;
    if (
      m.name === 'Mat_Zener_Marking' ||
      m.name === 'Mat_LED_Internal' ||
      m.name === 'Mat_Uno_Header_Labels' ||
      m.name === 'Mat_Uno_ATmega_Top'
    ) {
      return true;
    }
  }
  return false;
}

export class ComponentRig {
  readonly group = new THREE.Group();

  private readonly placedGroup = new THREE.Group();
  private readonly managed = new Map<string, ManagedComponentEntry>();
  private readonly raycastTargets: THREE.Object3D[] = [];

  // Shared glossy tinned-copper chrome lead material
  private readonly tinnedLeadMat: THREE.MeshStandardMaterial;
  private readonly ghostLeadMat: THREE.MeshStandardMaterial;

  // Ghost preview state (shared for 2-click stretch, rigid multi-pin, bench IoT, and component moving)
  private readonly ghostRoot = new THREE.Group();
  private readonly ghostBodyWrapper = new THREE.Group();
  private readonly ghostLeadsGroup = new THREE.Group();
  private readonly ghostLabelsGroup = new THREE.Group();
  private ghostModel: THREE.Group | null = null;
  private ghostCatalogId: string | null = null;
  private ghostLoadingCatalogId: string | null = null;
  private ghostResistorKey = '';
  private ghostCurYaw = 0;
  private ghostTargetYaw = 0;

  // Phase 5: Pinpoint hovered/anchored IoT socket reticle (zero allocations on pointermove)
  private readonly pinReticleGroup: THREE.Group;
  private readonly pinReticleMat: THREE.MeshBasicMaterial;
  private readonly pinReticleLabelCanvas: HTMLCanvasElement;
  private readonly pinReticleLabelTex: THREE.CanvasTexture;
  private readonly pinReticleLabelSprite: THREE.Sprite;
  private lastPinReticleSig = '';
  private readonly pinAnchorReticleGroup: THREE.Group;
  private readonly pinAnchorMat: THREE.MeshBasicMaterial;

  // Scratch vectors for zero-GC pin picking
  private readonly scratchPinLocal = new THREE.Vector3();
  private readonly scratchPinWorld = new THREE.Vector3();
  private readonly scratchPinDelta = new THREE.Vector3();
  private readonly scratchPickBox = new THREE.Box3();
  private lastBenchGhostPose: {
    x: number;
    z: number;
    rotationDeg: 0 | 90 | 180 | 270;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null = null;

  private envIntensity = 0.92;
  private maxAnisotropy = 4;
  private hoveredComponentId: string | null = null;
  private selectedComponentId: string | null = null;
  private flirActive = false;
  private showViOverlay = false;
  private visualDirty = false;
  private pulseTime = 0;
  private disposed = false;

  // Direct 3D potentiometer DAW shaft drag + left/right half atomic click-step state
  private activePotDrag: {
    componentId: string;
    lastX: number;
    lastY: number;
    totalMove: number;
    detentAccum: number;
    clickSide: KnobSide;
  } | null = null;

  // Phase 7: Direct 3D MCU USB power plug hover state
  private hoveredUsbComponentId: string | null = null;
  private readonly scratchUsbBox = new THREE.Box3();
  private readonly flirScratchColor = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley,
    maxAnisotropy: number,
    private readonly onGeometryReady?: () => void
  ) {
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = 'ComponentRig';
    this.placedGroup.name = 'PlacedComponents';
    this.group.add(this.placedGroup);

    this.tinnedLeadMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Dynamic_Tinned_Lead',
      color: 0xe6edf5,
      metalness: 0.94,
      roughness: 0.19,
      envMapIntensity: 1.32,
    });
    this.tinnedLeadMat.userData.sharedMaterial = true;

    this.ghostLeadMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Ghost_Tinned_Lead',
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.4,
      metalness: 0.6,
      roughness: 0.3,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.ghostLeadMat.userData.sharedMaterial = true;

    this.ghostRoot.name = 'ComponentGhost';
    this.ghostRoot.visible = false;
    this.ghostRoot.add(this.ghostBodyWrapper, this.ghostLeadsGroup, this.ghostLabelsGroup);
    this.group.add(this.ghostRoot);

    const reticles = createPinReticleVisuals();
    this.pinReticleGroup = reticles.pinReticleGroup;
    this.pinReticleMat = reticles.pinReticleMat;
    this.pinReticleLabelCanvas = reticles.pinReticleLabelCanvas;
    this.pinReticleLabelTex = reticles.pinReticleLabelTex;
    this.pinReticleLabelSprite = reticles.pinReticleLabelSprite;
    this.pinAnchorReticleGroup = reticles.pinAnchorReticleGroup;
    this.pinAnchorMat = reticles.pinAnchorMat;
    this.group.add(this.pinReticleGroup, this.pinAnchorReticleGroup);

    scene.add(this.group);
  }

  setEnvIntensity(intensity: number): void {
    this.envIntensity = intensity;
    this.tinnedLeadMat.envMapIntensity = intensity;
    updateSubtreeEnvIntensity(this.placedGroup, intensity);
    for (const entry of this.managed.values()) {
      entry.usbCableRig?.setEnvIntensity(intensity);
    }
  }

  setHoveredComponentId(id: string | null): void {
    if (this.hoveredComponentId === id) return;
    this.hoveredComponentId = id;
    this.refreshLabelVisibility();
  }

  /** Fast O(1) selection ring & pin-label toggle (avoids full syncFromStore on component click!) */
  setSelectedComponentId(id: string | null): void {
    const prevId = this.selectedComponentId;
    if (prevId === id) return;
    this.selectedComponentId = id;
    const state = useStudioStore.getState();
    const showAll = state.showPins;
    const shortedIds = state.netlist.shortedComponentIds;

    const updateEntry = (targetId: string | null, selected: boolean) => {
      if (!targetId) return;
      const entry = this.managed.get(targetId);
      if (!entry) return;
      const isLifted =
        state.movingComponentId === targetId ||
        entry.animMode === 'extracting' ||
        entry.animMode === 'lifted';
      const isShorted = shortedIds.includes(targetId);
      entry.selectRing.visible = !isLifted && selected && !isShorted;
      const showLbl = showAll || selected || targetId === this.hoveredComponentId;
      entry.labelsGroup.visible = showLbl && !isLifted;
    };

    updateEntry(prevId, false);
    updateEntry(id, true);
    this.visualDirty = true;
  }

  getRaycastTargets(): THREE.Object3D[] {
    return this.raycastTargets;
  }

  /** Broadphase Box3-culled raycast for interactive 3D sub-parts (Pot_Shaft, Switch_Cap, IoT Reset/EN/BOOT buttons, MCU USB plug, SS12D00 Slide Switch, DS-04 DIP Levers) */
  raycastInteractiveControl(raycaster: THREE.Raycaster): ComponentInteractiveHit | null {
    if (this.managed.size === 0) return null;
    const candidates: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (entry.animMode === 'lifted' || entry.animMode === 'extracting') continue;
      if (
        (entry.potShaft ||
          entry.switchCap ||
          entry.slideSwitchKnob ||
          entry.toggleLeverObj ||
          entry.magneticClickObj ||
          entry.encoderShaftObj ||
          entry.antWhipObj ||
          entry.antHingeObj ||
          entry.dipLevers.length > 0 ||
          entry.iotButtons.length > 0) &&
        raycaster.ray.intersectsBox(entry.worldBox)
      ) {
        if (entry.potShaft) candidates.push(entry.potShaft);
        if (entry.switchCap) candidates.push(entry.switchCap);
        if (entry.slideSwitchKnob) candidates.push(entry.slideSwitchKnob);
        if (entry.toggleLeverObj) candidates.push(entry.toggleLeverObj);
        if (entry.magneticClickObj) candidates.push(entry.magneticClickObj);
        if (entry.encoderShaftObj) candidates.push(entry.encoderShaftObj);
        if (entry.antWhipObj) candidates.push(entry.antWhipObj);
        if (entry.antHingeObj) candidates.push(entry.antHingeObj);
        for (const lv of entry.dipLevers) candidates.push(lv.obj);
        for (const btn of entry.iotButtons) candidates.push(btn.obj);
      }
      if (entry.usbCableRig && entry.usbCableRig.getWorldHitBox(this.scratchUsbBox)) {
        if (raycaster.ray.intersectsBox(this.scratchUsbBox)) {
          for (const t of entry.usbCableRig.getRaycastTargets()) {
            candidates.push(t);
          }
        }
      }
    }
    if (candidates.length === 0) return null;
    const hits = raycaster.intersectObjects(candidates, true);
    if (hits.length === 0) return null;

    let obj: THREE.Object3D | null = hits[0].object;
    while (obj) {
      const kind = obj.userData.interactiveComponentControl as
        | 'pot-shaft'
        | 'switch-cap'
        | 'iot-button'
        | 'usb-plug'
        | 'slide-switch'
        | 'dip-lever'
        | 'encoder-shaft'
        | 'antenna-tune'
        | undefined;
      if (kind) {
        const compId = obj.userData.entityId as string;
        const entry = this.managed.get(compId);
        if (kind === 'usb-plug') {
          const plugged = entry?.usbCableRig?.isPlugged() ?? true;
          return {
            componentId: compId,
            designator: entry?.designator ?? compId,
            kind: 'usb-plug',
            usbPlugged: plugged,
            labelEn: plugged ? 'Unplug USB Cable' : 'Plug In USB Cable',
            labelFa: plugged ? 'قطع کابل USB' : 'اتصال کابل USB',
          };
        }
        if (kind === 'slide-switch') {
          const comp = useStudioStore.getState().components.find((c) => c.id === compId);
          const closed = Boolean(comp?.params15?.switchClosed);
          return {
            componentId: compId,
            designator: entry?.designator ?? compId,
            kind: 'slide-switch',
            slideClosed: closed,
            labelEn: `Slide Switch (${closed ? 'Pos 2' : 'Pos 1'})`,
            labelFa: `کلید کشویی (موقعیت ${closed ? '۲' : '۱'})`,
          };
        }
        if (kind === 'dip-lever') {
          const dipIndex = typeof obj.userData.dipIndex === 'number' ? obj.userData.dipIndex : 0;
          const comp = useStudioStore.getState().components.find((c) => c.id === compId);
          const states = comp ? readDipStates(comp) : [false, false, false, false];
          const dipOn = Boolean(states[dipIndex]);
          return {
            componentId: compId,
            designator: entry?.designator ?? compId,
            kind: 'dip-lever',
            dipIndex,
            dipOn,
            labelEn: `DIP Switch #${dipIndex + 1} (${dipOn ? 'ON' : 'OFF'})`,
            labelFa: `دیپ‌سوئیچ #${dipIndex + 1} (${dipOn ? 'روشن' : 'خاموش'})`,
          };
        }
        if (kind === 'encoder-shaft') {
          return {
            componentId: compId,
            designator: entry?.designator ?? compId,
            kind: 'encoder-shaft',
            labelEn: 'Step Rotary Encoder (+1 Detent)',
            labelFa: 'چرخش انکودر (+۱ پله کد گری)',
          };
        }
        if (kind === 'antenna-tune') {
          const isHinge = entry?.catalogId === 'ant-rubber-duck-sma';
          return {
            componentId: compId,
            designator: entry?.designator ?? compId,
            kind: 'antenna-tune',
            labelEn: isHinge ? 'Tilt Antenna Hinge (0°/45°/90°)' : 'Extend/Retract Whip Antenna',
            labelFa: isHinge ? 'تغییر زاویه آنتن (۰°/۴۵°/۹۰°)' : 'تنظیم طول آنتن تلسکوپی',
          };
        }
        const btnNodeName = obj.userData.iotButtonNode as string | undefined;
        const btnMeta = btnNodeName ? IOT_BUTTON_CONFIG[btnNodeName] : undefined;
        return {
          componentId: compId,
          designator: entry?.designator ?? compId,
          kind,
          buttonNodeName: btnNodeName,
          pulseAction: btnMeta?.action,
          labelEn: btnMeta?.labelEn,
          labelFa: btnMeta?.labelFa,
        };
      }
      obj = obj.parent;
    }
    return null;
  }

  /** Direct 3D click toggle for SS12D00 / MTS-102 Toggle / Reed / Hall magnetic test */
  clickSlideSwitch(componentId: string): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp) return;
    const nextClosed = !(comp.params15?.switchClosed ?? false);
    store.toggleSwitchState(componentId);
    this.audio.playSwitchClick(nextClosed);
    this.visualDirty = true;
  }

  /** Step EC11 Quadrature Rotary Encoder by +1 detent (24 PPR Gray-code) */
  clickEncoderShaft(componentId: string): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp) return;
    const cur = comp.params15?.wiperPosition ?? 0;
    const nextDetent = (Math.round(cur * 24) + 1) % 24;
    store.setPotentiometerWiper(componentId, nextDetent / 24);
    this.audio.playSwitchClick(true);
    this.visualDirty = true;
  }

  /** Cycle telescopic whip extension (0 -> 0.5 -> 1.0) or rubber duck hinge angle (0° -> 45° -> 90°) */
  clickAntennaTune(componentId: string): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp) return;
    const cur = comp.params15?.wiperPosition ?? 0;
    const next = cur < 0.25 ? 0.5 : cur < 0.75 ? 1.0 : 0.0;
    store.setPotentiometerWiper(componentId, next);
    this.audio.playSwitchClick(next > 0);
    this.visualDirty = true;
  }

  /** Direct 3D click toggle for an individual DS-04 4-Bit DIP Switch lever (0..3) */
  clickDipLever(componentId: string, dipIndex: number): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp || dipIndex < 0 || dipIndex > 3) return;
    const states = readDipStates(comp);
    const nextStates: [boolean, boolean, boolean, boolean] = [...states] as [
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    nextStates[dipIndex] = !nextStates[dipIndex];
    store.updateIotConfig(componentId, { dipStates: nextStates });
    this.audio.playSwitchClick(nextStates[dipIndex]);
    this.visualDirty = true;
  }

  /** Highlight the hovered 3D MCU USB power plug boot cleanly on hover */
  setHoveredUsbComponentId(componentId: string | null): void {
    if (this.hoveredUsbComponentId === componentId) return;
    this.hoveredUsbComponentId = componentId;
    for (const [id, entry] of this.managed.entries()) {
      if (entry.usbCableRig?.setHovered(id === componentId)) {
        this.visualDirty = true;
      }
    }
  }

  /** Plug or unplug the physical 3D USB power cable on Arduino Uno R3 / ESP32 DevKit V1 with tactile foley */
  toggleMcuUsbPower(componentId: string): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp || !isUsbPoweredMcuCatalogId(comp.catalogId)) return;

    const currentlyPlugged = comp.iotConfig?.usbPowered !== false;
    const nextPlugged = !currentlyPlugged;
    this.audio.playUsbPlug(nextPlugged);
    store.updateIotConfig(componentId, { usbPowered: nextPlugged });

    const entry = this.managed.get(componentId);
    if (entry?.usbCableRig) {
      const lifted = entry.animMode === 'lifted' || entry.animMode === 'extracting';
      entry.lastUsbStateSig = `${nextPlugged ? 1 : 0}|${lifted ? 1 : 0}|${entry.burnedOut ? 1 : 0}`;
      entry.usbCableRig.syncState(nextPlugged, lifted, entry.burnedOut);
    }
    this.visualDirty = true;
  }

  /** Click an onboard IoT tactile button (Btn_Reset, Btn_EN, Btn_BOOT) with micro-depress animation & foley */
  clickIotButton(componentId: string, buttonNodeName?: string): void {
    const entry = this.managed.get(componentId);
    if (!entry) return;
    const btn =
      entry.iotButtons.find((b) => !buttonNodeName || b.nodeName === buttonNodeName) ??
      entry.iotButtons[0];
    if (!btn) return;
    btn.holdTimer = 0.14;
    this.audio.playSwitchClick(true);
    useStudioStore.getState().triggerIotPulse(componentId, btn.action);
    this.visualDirty = true;
  }

  /** Resolve exact 3D world position (meters) of an addressable socket/pin on a placed component */
  getComponentPinWorldPosition(componentId: string, pinId: string): [number, number, number] | null {
    const entry = this.managed.get(componentId);
    if (!entry) return null;
    return getComponentPinWorldPositionForEntry(
      entry,
      pinId,
      this.scratchPinLocal,
      this.scratchPinWorld
    );
  }

  /** Sub-millimeter ray picker for direct socket/pin targeting on bench-placed IoT boards & screw terminals */
  pickComponentPinFromRay(ray: THREE.Ray, maxDistM = 0.0022): ComponentPinPick | null {
    return pickComponentPinFromEntries(
      this.managed,
      ray,
      maxDistM,
      this.scratchPinLocal,
      this.scratchPinWorld,
      this.scratchPinDelta,
      this.scratchPickBox
    );
  }

  /** Show or hide the pinpoint emerald/cyan aiming reticle + floating pin tag above a hovered IoT socket */
  setHoveredComponentPin(pick: ComponentPinPick | null, colorHex = 0x10b981): void {
    if (!pick) {
      if (this.pinReticleGroup.visible) {
        this.pinReticleGroup.visible = false;
        this.visualDirty = true;
      }
      return;
    }

    this.pinReticleGroup.position.set(pick.worldPos[0], pick.worldPos[1] + 0.0005, pick.worldPos[2]);
    this.pinReticleMat.color.setHex(colorHex);
    if (!this.pinReticleGroup.visible) {
      this.pinReticleGroup.visible = true;
      this.visualDirty = true;
    }

    const label = `${pick.designator}:${pick.pinId}`;
    const sig = `${label}|${colorHex.toString(16)}`;
    if (sig !== this.lastPinReticleSig) {
      this.lastPinReticleSig = sig;
      paintSocketReticleLabel(this.pinReticleLabelCanvas, label, colorHex);
      this.pinReticleLabelTex.needsUpdate = true;
      this.visualDirty = true;
    }
  }

  /** Show or hide the amber anchor ring when a wire draft starts on an IoT component socket */
  setAnchorComponentPin(worldPos: [number, number, number] | null): void {
    if (!worldPos) {
      if (this.pinAnchorReticleGroup.visible) {
        this.pinAnchorReticleGroup.visible = false;
        this.visualDirty = true;
      }
      return;
    }
    this.pinAnchorReticleGroup.position.set(worldPos[0], worldPos[1] + 0.00055, worldPos[2]);
    if (!this.pinAnchorReticleGroup.visible) {
      this.pinAnchorReticleGroup.visible = true;
      this.visualDirty = true;
    }
  }

  /** Expand a scene bounding box with all bench-placed IoT & commercial modules */
  expandBoxWithBenchComponents(box: THREE.Box3, components: PlacedComponent[]): void {
    expandBoxWithBenchEntries(box, components, this.managed);
  }

  /** Retrieve the 3D Pot_Shaft object for camera-projected left/right half click classification */
  getPotShaftObject(componentId: string): THREE.Object3D | null {
    return this.managed.get(componentId)?.potShaft ?? null;
  }

  /** Direct mouse-wheel adjustment (±1%) on a 3D rotary potentiometer shaft */
  handlePotWheel(componentId: string, deltaY: number): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp) return;
    const cur = comp.params15?.wiperPosition ?? 0.5;
    const step = deltaY < 0 ? 0.01 : -0.01;
    store.setPotentiometerWiper(componentId, Number((cur + step).toFixed(4)));
    this.audio.playDetentTick();
  }

  beginPotDrag(
    componentId: string,
    clientX: number,
    clientY: number,
    clickSide: KnobSide = 1
  ): void {
    this.activePotDrag = {
      componentId,
      lastX: clientX,
      lastY: clientY,
      totalMove: 0,
      detentAccum: 0,
      clickSide,
    };
  }

  movePotDrag(clientX: number, clientY: number): boolean {
    if (!this.activePotDrag) return false;
    const dx = clientX - this.activePotDrag.lastX;
    const dy = this.activePotDrag.lastY - clientY; // Drag UP increases wiper 0 -> 1
    this.activePotDrag.lastX = clientX;
    this.activePotDrag.lastY = clientY;
    this.activePotDrag.totalMove += Math.hypot(dx, dy);

    // Hold steady below 5 px so short left/right half click delivers an exact ±1% atomic step!
    if (this.activePotDrag.totalMove < 5) return true;

    const delta01 = dy * 0.0045;
    if (Math.abs(delta01) < 1e-5) return true;

    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === this.activePotDrag!.componentId);
    if (comp) {
      const cur = comp.params15?.wiperPosition ?? 0.5;
      store.setPotentiometerWiper(comp.id, cur + delta01);
      this.activePotDrag.detentAccum += Math.abs(delta01);
      if (this.activePotDrag.detentAccum >= 0.05) {
        this.activePotDrag.detentAccum = 0;
        this.audio.playDetentTick();
      }
    }
    return true;
  }

  endPotDrag(): boolean {
    if (!this.activePotDrag) return false;
    const { componentId, totalMove, clickSide } = this.activePotDrag;
    this.activePotDrag = null;

    // Short click (< 5 px drag): step wiper by exact ±1% (0.01) according to clicked half!
    if (totalMove < 5) {
      const store = useStudioStore.getState();
      const comp = store.components.find((c) => c.id === componentId);
      if (comp) {
        const cur = comp.params15?.wiperPosition ?? 0.5;
        store.setPotentiometerWiper(componentId, Number((cur + clickSide * 0.01).toFixed(4)));
        this.audio.playDetentTick();
      }
    }
    return true;
  }

  isDraggingPot(): boolean {
    return this.activePotDrag !== null;
  }

  /** Click tactile push-button cap to toggle its electrical closed/open state with click foley */
  clickTactileSwitch(componentId: string): void {
    const store = useStudioStore.getState();
    const comp = store.components.find((c) => c.id === componentId);
    if (!comp) return;
    const nextClosed = !(comp.params15?.switchClosed ?? false);
    store.toggleSwitchState(componentId);
    this.audio.playSwitchClick(nextClosed);
  }

  /** Broadphase Box3-culled component raycast (avoids testing triangles of distant GLBs) */
  raycastComponentId(raycaster: THREE.Raycaster): string | null {
    if (this.managed.size === 0) return null;
    const candidates: THREE.Object3D[] = [];
    for (const entry of this.managed.values()) {
      if (entry.animMode === 'lifted') continue;
      if (!raycaster.ray.intersectsBox(entry.worldBox)) continue;
      if (entry.bodyModel) candidates.push(entry.bodyModel);
      candidates.push(entry.leadsGroup);
    }
    if (candidates.length === 0) return null;
    const hits = raycaster.intersectObjects(candidates, true);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.entityId as string | undefined) ?? null;
  }

  private refreshEntryWorldBox(entry: ManagedComponentEntry): void {
    entry.root.updateMatrixWorld(true);
    entry.worldBox.makeEmpty();
    entry.physicalBodyBox.makeEmpty();
    if (entry.bodyModel) {
      entry.bodyModel.updateMatrixWorld(true);
      // Compute tight physicalBodyBox strictly over VISIBLE meshes so hidden static GLB leads on
      // two-pin-stretch resistors/diodes/caps/LEDs never create phantom 22 mm diagonal walls!
      const meshBox = new THREE.Box3();
      entry.bodyModel.traverse((obj) => {
        if (!obj.visible) return;
        if (obj instanceof THREE.Mesh && obj.geometry) {
          let vis = true;
          let cur: THREE.Object3D | null = obj.parent;
          while (cur && cur !== entry.bodyModel) {
            if (!cur.visible) {
              vis = false;
              break;
            }
            cur = cur.parent;
          }
          if (!vis) return;
          if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
          if (obj.geometry.boundingBox) {
            meshBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
            entry.physicalBodyBox.union(meshBox);
          }
        }
      });
      if (entry.physicalBodyBox.isEmpty()) {
        entry.physicalBodyBox.setFromObject(entry.bodyModel);
      }
      entry.worldBox.copy(entry.physicalBodyBox);
    }
    if (entry.leadsGroup.children.length > 0) {
      entry.worldBox.expandByObject(entry.leadsGroup);
    }
    if (entry.worldBox.isEmpty()) {
      const fb = BENCH_COMP_FALLBACK_BOUNDS[entry.catalogId];
      const sz = fb ? new THREE.Vector3(...fb.size) : new THREE.Vector3(0.018, 0.024, 0.018);
      entry.worldBox.setFromCenterAndSize(entry.worldCenter, sz);
      entry.physicalBodyBox.copy(entry.worldBox);
    } else {
      entry.worldBox.expandByScalar(0.002);
    }
    if (!entry.isBenchComponent && !entry.physicalBodyBox.isEmpty()) {
      // Trim below-board metal pin legs & DIP standoff air gap so flush 22 AWG flat wires beside pins never false-graze
      const bodyFloorY = getBreadboardConfig().topSurfaceY + 0.0022;
      if (entry.physicalBodyBox.max.y > bodyFloorY + 0.0005 && entry.physicalBodyBox.min.y < bodyFloorY) {
        entry.physicalBodyBox.min.y = bodyFloorY;
      }
    }
  }

  getComponentWorldCenter(id: string): THREE.Vector3 | null {
    const entry = this.managed.get(id);
    return entry ? entry.worldCenter.clone() : null;
  }

  /** Synchronize placed components with Zustand store state */
  syncFromStore(
    components: PlacedComponent[],
    modules: BenchModule[],
    playInsertSound = true
  ): void {
    const incomingIds = new Set(components.map((c) => c.id));
    const state = useStudioStore.getState();
    const shortedIds = new Set(state.netlist.shortedComponentIds);
    const selectedCompId = state.selection?.kind === 'component' ? state.selection.id : null;
    this.selectedComponentId = selectedCompId;

    // Remove deleted components
    let removedAny = false;
    for (const [id, entry] of this.managed.entries()) {
      if (!incomingIds.has(id)) {
        this.placedGroup.remove(entry.root);
        this.disposeManagedEntry(entry);
        this.managed.delete(id);
        removedAny = true;
      }
    }
    if (removedAny && playInsertSound) {
      this.audio.playUnplug();
    }

    // Add or update placed components
    for (const comp of components) {
      const device = getCatalogDevice(comp.catalogId);
      if (!device) continue;

      const pinSig = comp.pins.map((p) => `${p.pinId}@${p.boardId}:${p.holeId}`).join('|');
      const mountElev = comp.benchPos
        ? computeFanMountElevationY(comp.catalogId, comp.benchPos[0], comp.benchPos[1], components, comp.id)
        : 0;
      const benchSig = comp.benchPos
        ? `${comp.benchPos[0].toFixed(4)},${comp.benchPos[1].toFixed(4)}|${comp.rotationDeg}|${mountElev.toFixed(4)}`
        : '';
      const resKey = `${comp.numericValue ?? 0}:${comp.bandCount ?? 4}:${comp.tolerancePercent ?? 5}`;

      let entry = this.managed.get(comp.id);
      if (entry && entry.catalogId !== comp.catalogId) {
        this.placedGroup.remove(entry.root);
        this.disposeManagedEntry(entry);
        this.managed.delete(comp.id);
        entry = undefined;
      }

      if (!entry) {
        entry = this.createManagedShell(comp, device);
        this.managed.set(comp.id, entry);
        this.placedGroup.add(entry.root);
        this.layoutComponentTransform(entry, comp, device, modules);
        entry.pinSignature = pinSig;
        entry.benchPosSig = benchSig;
        entry.rotationDeg = comp.rotationDeg;
        entry.resistorVisualKey = resKey;
        entry.animMode = 'plunge';
        entry.animTime = 0;
        entry.liftY = entry.isBenchComponent ? 0.012 : 0.0068;
        entry.plungeSoundPlayed = !playInsertSound;
        void this.loadComponentModel(entry, comp, device);
      } else {
        if (
          entry.pinSignature !== pinSig ||
          entry.benchPosSig !== benchSig ||
          entry.rotationDeg !== comp.rotationDeg
        ) {
          this.layoutComponentTransform(entry, comp, device, modules);
          entry.pinSignature = pinSig;
          entry.benchPosSig = benchSig;
          entry.rotationDeg = comp.rotationDeg;
          entry.animMode = 'plunge';
          entry.animTime = 0;
          entry.liftY = entry.isBenchComponent ? 0.012 : 0.0068;
          entry.plungeSoundPlayed = !playInsertSound;
        }

        if (
          device.category === 'resistors' &&
          Boolean(device.assetContract.colorBandMeshName) &&
          entry.resistorVisualKey !== resKey
        ) {
          entry.resistorVisualKey = resKey;
          if (entry.bodyModel) {
            applyResistorColorBandsToObject(
              entry.bodyModel,
              comp.numericValue ?? device.defaultNumericValue ?? 1000,
              comp.bandCount ?? device.defaultBandCount ?? 4,
              comp.tolerancePercent ?? device.defaultTolerancePercent,
              this.maxAnisotropy,
              comp.catalogId
            );
            for (const sm of entry.savedMaterials) {
              if (sm.mat.name === 'Mat_Resistor_Body') {
                sm.map = sm.mat.map;
                sm.colorHex = 0xffffff;
              }
            }
            entry.lastVisualSig = '';
          }
        }

        if (state.movingComponentId === comp.id) {
          if (entry.animMode !== 'extracting' && entry.animMode !== 'lifted') {
            entry.animMode = 'extracting';
            entry.animTime = 0;
            this.audio.playUnplug();
          }
        } else if (entry.animMode === 'extracting' || entry.animMode === 'lifted') {
          entry.animMode = 'plunge';
          entry.animTime = 0;
          entry.plungeSoundPlayed = false;
          entry.bodyWrapper.visible = true;
          entry.leadsGroup.visible = true;
          if (entry.contactShadow) entry.contactShadow.visible = true;
        }
      }

      if (entry.physicalPreviewId === 'led-5mm') {
        const nextLedCol = comp.params15?.ledColor ?? device.defaultParams15.ledColor ?? 'red';
        if (entry.ledColor !== nextLedCol) {
          entry.ledColor = nextLedCol;
          entry.lastVisualSig = '';
        }
      }
      if (
        entry.physicalPreviewId === 'potentiometer-rotary' ||
        entry.physicalPreviewId === 'pot-trimpot-3296' ||
        entry.physicalPreviewId === 'cap-trimmer-rf'
      ) {
        const wiper = comp.params15?.wiperPosition ?? device.defaultParams15.wiperPosition ?? 0.5;
        entry.potTargetAngle = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(135, -135, wiper));
      }
      if (entry.physicalPreviewId === 'switch-tactile') {
        const closed = comp.params15?.switchClosed ?? false;
        entry.switchTargetDepress = closed ? 0.0009 : 0;
      }
      syncPhase14SwitchTargets(entry, comp);

      const isLifted =
        state.movingComponentId === comp.id ||
        entry.animMode === 'extracting' ||
        entry.animMode === 'lifted';
      const simTel = isLifted ? undefined : state.simResult.components[comp.id];
      const isBurned = Boolean(comp.burnedOut);
      entry.tempC = isBurned
        ? (simTel?.tempC ?? comp.temperatureC ?? AMBIENT_TEMP_C)
        : isLifted
          ? AMBIENT_TEMP_C
          : (comp.temperatureC ?? simTel?.tempC ?? AMBIENT_TEMP_C);
      entry.burnedOut = isBurned;
      entry.thermalStress = isBurned ? 1 : isLifted ? 0 : (simTel?.thermalStress ?? comp.burnoutFactor ?? 0);
      entry.ledBrightness = isBurned || isLifted ? 0 : (simTel?.ledBrightness ?? 0);
      entry.voltageV = isLifted ? 0 : (simTel?.voltageV ?? 0);
      entry.currentA = isBurned || isLifted ? 0 : (simTel?.currentA ?? 0);
      this.applyEntryVisualPhysics(entry);

      const iotTel = isLifted ? undefined : state.simResult.iotTelemetry?.[comp.id];
      if (iotTel) {
        if (
          applyIotTelemetryToEntry(entry, iotTel, {
            flirActive: this.flirActive,
            allowAudio: false,
            audio: this.audio,
          })
        ) {
          this.visualDirty = true;
        }
      } else if (clearIotTelemetryOnEntry(entry, this.flirActive)) {
        this.visualDirty = true;
      }
      if (applyPhase14TelemetryToEntry(entry, state.simResult, isLifted, this.flirActive, comp)) {
        this.visualDirty = true;
      }
      if (this.applyBlackBoxTelemetryToEntry(entry, state.simResult, isLifted)) {
        this.visualDirty = true;
      }
      if (isUsbPoweredMcuCatalogId(entry.catalogId)) {
        this.syncEntryUsbCable(entry, comp);
      }
      if (this.showViOverlay && updateEntryViBadgeSprite(entry, this.showViOverlay)) {
        this.visualDirty = true;
      }

      const isSelected = selectedCompId === comp.id;
      const isShorted = shortedIds.has(comp.id);
      entry.selectRing.visible = !isLifted && isSelected && !isShorted;
      entry.shortRing.visible = !isLifted && isShorted;
    }

    this.rebuildRaycastList();
    this.refreshLabelVisibility();
  }

  /** Toggle floating live V / I component overlay badges (completely hidden when false) */
  setShowViOverlay(visible: boolean): void {
    if (this.showViOverlay === visible) return;
    this.showViOverlay = visible;
    for (const entry of this.managed.values()) {
      updateEntryViBadgeSprite(entry, visible);
    }
    this.visualDirty = true;
  }

  /** Fast live telemetry push called by StudioEngine after each ~15-20 Hz MNA step or FLIR toggle */
  applySimulationTelemetry(simResult: LiveSimulationResult, flirView: boolean): void {
    const flirChanged = this.flirActive !== flirView;
    this.flirActive = flirView;
    const storeState = useStudioStore.getState();
    const movingId = storeState.movingComponentId;
    const compById = new Map(storeState.components.map((c) => [c.id, c]));

    for (const [id, entry] of this.managed.entries()) {
      const isLifted =
        id === movingId || entry.animMode === 'extracting' || entry.animMode === 'lifted';
      const tel: ComponentSimTelemetry | undefined = isLifted ? undefined : simResult.components[id];
      if (tel) {
        entry.tempC = tel.tempC;
        entry.burnedOut = tel.burnedOut;
        entry.thermalStress = tel.thermalStress;
        entry.ledBrightness = tel.burnedOut ? 0 : tel.ledBrightness;
        entry.voltageV = tel.voltageV;
        entry.currentA = tel.burnedOut ? 0 : tel.currentA;
      } else {
        entry.tempC = AMBIENT_TEMP_C;
        entry.thermalStress = entry.burnedOut ? 1 : 0;
        entry.ledBrightness = 0;
        entry.voltageV = 0;
        entry.currentA = 0;
      }
      if (flirChanged) {
        entry.lastVisualSig = '';
        entry.lastIotLedSig = '';
        entry.lastSevenSegSig = '';
        entry.lastRgbSig = '';
        entry.lastBbxLedSig = '';
      }
      this.applyEntryVisualPhysics(entry);

      const iotTel = isLifted ? undefined : simResult.iotTelemetry?.[id];
      if (iotTel) {
        if (
          applyIotTelemetryToEntry(entry, iotTel, {
            flirActive: this.flirActive,
            allowAudio: true,
            audio: this.audio,
          })
        ) {
          this.visualDirty = true;
        }
      } else if (clearIotTelemetryOnEntry(entry, this.flirActive)) {
        this.visualDirty = true;
      }
      if (applyPhase14TelemetryToEntry(entry, simResult, isLifted, this.flirActive, compById.get(id))) {
        this.visualDirty = true;
      }
      if (this.applyBlackBoxTelemetryToEntry(entry, simResult, isLifted)) {
        this.visualDirty = true;
      }
      if (entry.usbCableRig) {
        const usbSig = `${entry.usbCableRig.isPlugged() ? 1 : 0}|${isLifted ? 1 : 0}|${entry.burnedOut ? 1 : 0}`;
        if (usbSig !== entry.lastUsbStateSig) {
          entry.lastUsbStateSig = usbSig;
          if (entry.usbCableRig.syncState(entry.usbCableRig.isPlugged(), isLifted, entry.burnedOut)) {
            this.visualDirty = true;
          }
        }
      }

      if (this.showViOverlay && updateEntryViBadgeSprite(entry, this.showViOverlay)) {
        this.visualDirty = true;
      }
    }
  }

  /** Dirty-guarded live Black-Box DIP IC status LED (emerald running / amber HLT / off) & FLIR top-plate toggle */
  private applyBlackBoxTelemetryToEntry(
    entry: ManagedComponentEntry,
    simResult: LiveSimulationResult,
    isLifted: boolean
  ): boolean {
    if (!entry.bbxStatusLedMat && !entry.bbxTopPlateMesh && !entry.pcbBoardRig) return false;
    let dirty = false;

    if (entry.bbxTopPlateMesh) {
      const showPlate = !this.flirActive && !entry.burnedOut;
      if (entry.bbxTopPlateMesh.visible !== showPlate) {
        entry.bbxTopPlateMesh.visible = showPlate;
        dirty = true;
      }
    }

    const snap = simResult.blackboxStates?.[entry.id];
    const suppressGlow = isLifted || entry.burnedOut || this.flirActive;

    if (entry.bbxStatusLedMat) {
      const nextState = resolveBlackBoxLedState(snap, suppressGlow);
      if (nextState !== entry.lastBbxLedSig) {
        entry.lastBbxLedSig = nextState;
        updateBlackBoxStatusLedMaterial(entry.bbxStatusLedMat, nextState);
        dirty = true;
      }
    }

    if (entry.pcbBoardRig) {
      const visSig = suppressGlow
        ? 'OFF'
        : snap?.pcbVisuals
          ? JSON.stringify(snap.pcbVisuals)
          : 'IDLE';
      if (visSig !== entry.lastPcbVisualSig) {
        entry.lastPcbVisualSig = visSig;
        applySavedPcbBoardVisuals(entry.pcbBoardRig, snap, suppressGlow);
        dirty = true;
      }
    }

    return dirty;
  }

  /** Lazily create & synchronize the physical 3D pluggable USB power/data cable for Arduino Uno & ESP32 */
  private syncEntryUsbCable(entry: ManagedComponentEntry, comp: PlacedComponent): void {
    if (!isUsbPoweredMcuCatalogId(entry.catalogId)) return;
    if (!entry.usbCableRig) {
      const rig = new McuUsbCableRig(entry.id, entry.catalogId, this.envIntensity);
      entry.bodyWrapper.add(rig.plugGroup);
      this.placedGroup.add(rig.cableGroup);
      entry.usbCableRig = rig;
    }
    const plugged = comp.iotConfig?.usbPowered !== false;
    const lifted = entry.animMode === 'lifted' || entry.animMode === 'extracting';
    entry.lastUsbStateSig = `${plugged ? 1 : 0}|${lifted ? 1 : 0}|${entry.burnedOut ? 1 : 0}`;
    if (entry.usbCableRig.syncState(plugged, lifted, entry.burnedOut)) {
      this.visualDirty = true;
    }
  }

  /** Apply dirty-guarded FLIR Ironbow, burnout scorched char, fuse fog, thermal glow & 5mm LED visuals */
  private applyEntryVisualPhysics(entry: ManagedComponentEntry): void {
    if (!entry.bodyModel || entry.savedMaterials.length === 0) return;

    const sig = [
      this.flirActive ? 1 : 0,
      entry.burnedOut ? 1 : 0,
      entry.ledColor,
      Math.round(entry.ledBrightness * 40),
      Math.round(entry.tempC * 2),
      Math.round(entry.thermalStress * 25),
    ].join('|');
    if (sig === entry.lastVisualSig) return;
    entry.lastVisualSig = sig;
    entry.lastIotLedSig = '';
    this.visualDirty = true;

    if (entry.fuseFilament) {
      entry.fuseFilament.visible = !entry.burnedOut;
    }

    if (this.flirActive) {
      const [r, g, b] = flirIronbowRGB(entry.tempC);
      this.flirScratchColor.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
      const hotFactor = THREE.MathUtils.clamp((entry.tempC - AMBIENT_TEMP_C) / 145, 0, 1);

      for (const sm of entry.savedMaterials) {
        const needsRecompile = sm.mat.map !== null;
        if (needsRecompile) sm.mat.map = null;
        sm.mat.color.copy(this.flirScratchColor);
        sm.mat.emissive.copy(this.flirScratchColor);
        sm.mat.emissiveIntensity = 0.32 + hotFactor * 1.45;
        sm.mat.roughness = 0.7;
        sm.mat.metalness = 0.05;
        sm.mat.opacity = sm.opacity;
        sm.mat.transparent = sm.transparent;
        if (needsRecompile) sm.mat.needsUpdate = true;
      }
      if (entry.ledHalo) entry.ledHalo.visible = false;
      return;
    }

    if (entry.burnedOut) {
      const residualHeat = THREE.MathUtils.clamp((entry.tempC - 55) / 140, 0, 1);
      for (const sm of entry.savedMaterials) {
        if (entry.fuseGlassMat && sm.mat === entry.fuseGlassMat) {
          const needsRecompile = sm.mat.map !== null;
          if (needsRecompile) sm.mat.map = null;
          sm.mat.color.setHex(0x3a3632);
          sm.mat.emissive.setRGB(residualHeat * 0.3, residualHeat * 0.08, 0);
          sm.mat.emissiveIntensity = residualHeat * 0.6;
          sm.mat.roughness = 0.72;
          sm.mat.metalness = 0.05;
          sm.mat.transparent = true;
          sm.mat.opacity = 0.86;
          if (needsRecompile) sm.mat.needsUpdate = true;
          continue;
        }
        const needsRecompile = sm.mat.map !== null;
        if (needsRecompile) sm.mat.map = null;
        sm.mat.color.setHex(0x1e1b18);
        sm.mat.roughness = 0.92;
        sm.mat.metalness = 0.06;
        sm.mat.emissive.setRGB(residualHeat * 0.75, residualHeat * 0.16, 0.0);
        sm.mat.emissiveIntensity = residualHeat * 0.85;
        sm.mat.opacity = 1.0;
        sm.mat.transparent = false;
        if (needsRecompile) sm.mat.needsUpdate = true;
      }
      if (entry.ledHalo) entry.ledHalo.visible = false;
      return;
    }

    const heatGlow = THREE.MathUtils.clamp((entry.thermalStress - 0.32) / 0.68, 0, 1);
    for (const sm of entry.savedMaterials) {
      const needsRecompile = sm.mat.map !== sm.map;
      sm.mat.map = sm.map;
      sm.mat.color.setHex(sm.colorHex);
      sm.mat.roughness = sm.roughness;
      sm.mat.metalness = sm.metalness;
      sm.mat.opacity = sm.opacity;
      sm.mat.transparent = sm.transparent;

      if (entry.ledDomeMat && sm.mat === entry.ledDomeMat) {
        const pal = LED_COLOR_PALETTE[entry.ledColor] ?? LED_COLOR_PALETTE.red;
        const br = THREE.MathUtils.clamp(entry.ledBrightness, 0, 1);
        const isTranslucent = Boolean(sm.mat.userData?.translucentLedAcrylic);
        sm.mat.roughness = isTranslucent ? 0.07 : 0.14;
        sm.mat.metalness = isTranslucent ? 0.0 : 0.02;
        if (br > 0.04) {
          sm.mat.color.setHex(pal.domeHex);
          sm.mat.emissive.setHex(pal.glowHex);
          sm.mat.emissiveIntensity = 0.65 + br * 3.6;
          if (isTranslucent) {
            sm.mat.opacity = Math.min(0.92, sm.opacity + br * 0.24);
          }
        } else {
          // Deep dark optical resin when unpowered so OFF vs ON contrast is unmistakable!
          sm.mat.color.setHex(pal.offDomeHex);
          sm.mat.emissive.setHex(0x000000);
          sm.mat.emissiveIntensity = 0.0;
        }
      } else if (heatGlow > 0.02) {
        sm.mat.emissive.setRGB(heatGlow * 0.95, heatGlow * 0.26, 0.02);
        sm.mat.emissiveIntensity = heatGlow * 1.15;
      } else {
        sm.mat.emissive.setHex(sm.emissiveHex);
        sm.mat.emissiveIntensity = sm.emissiveIntensity;
      }

      if (needsRecompile) sm.mat.needsUpdate = true;
    }

    if (entry.ledHalo && !entry.rgbDomeMat) {
      const br = THREE.MathUtils.clamp(entry.ledBrightness, 0, 1);
      if (br > 0.04) {
        const pal = LED_COLOR_PALETTE[entry.ledColor] ?? LED_COLOR_PALETTE.red;
        entry.ledHalo.visible = true;
        entry.ledHalo.material.color.setHex(pal.glowHex);
        entry.ledHalo.material.opacity = 0.34 + br * 0.66;
        const size = 0.015 + br * 0.02;
        entry.ledHalo.scale.set(size, size, 1);
      } else {
        entry.ledHalo.visible = false;
      }
    }
  }

  private createManagedShell(comp: PlacedComponent, device: CatalogDevice): ManagedComponentEntry {
    const root = new THREE.Group();
    root.name = `PlacedComp_${comp.designator}_${comp.id}`;
    root.userData = { entityKind: 'component', entityId: comp.id };

    const bodyWrapper = new THREE.Group();
    bodyWrapper.name = 'BodyWrapper';
    const leadsGroup = new THREE.Group();
    leadsGroup.name = 'DynamicLeads';
    const labelsGroup = new THREE.Group();
    labelsGroup.name = 'PinLabels';
    labelsGroup.visible = false;

    const ringGeo = new THREE.RingGeometry(0.0046, 0.0058, 28);
    ringGeo.rotateX(-Math.PI / 2);

    const selectRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    selectRing.name = 'SelectRing';
    selectRing.position.y = 0.00045;
    selectRing.visible = false;
    selectRing.renderOrder = 11;
    selectRing.userData.skipWireframe = true;
    selectRing.userData.skipFlirOverride = true;

    const shortRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff2e43,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    shortRing.name = 'ShortRing';
    shortRing.position.y = 0.0005;
    shortRing.visible = false;
    shortRing.renderOrder = 12;
    shortRing.userData.skipWireframe = true;
    shortRing.userData.skipFlirOverride = true;

    root.add(bodyWrapper, leadsGroup, labelsGroup, selectRing, shortRing);

    const initialWiper = comp.params15?.wiperPosition ?? device.defaultParams15.wiperPosition ?? 0.5;
    const initialPotAngle = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(135, -135, initialWiper));
    const initialSwitchClosed = comp.params15?.switchClosed ?? false;
    const initialLedColor = comp.params15?.ledColor ?? device.defaultParams15.ledColor ?? 'red';
    const isBenchComponent = device.placementMode === 'bench-component' || Boolean(comp.benchPos);
    const screenKind: 'lcd-16x4' | 'oled-096' | null =
      device.physicalPreviewId === 'lcd-16x4'
        ? 'lcd-16x4'
        : device.physicalPreviewId === 'oled-096'
          ? 'oled-096'
          : null;

    const entry: ManagedComponentEntry = {
      id: comp.id,
      catalogId: comp.catalogId,
      designator: comp.designator,
      physicalPreviewId: device.physicalPreviewId,
      isBenchComponent,
      benchPosSig: '',
      seatY: 0,
      bodyCenterLocal: new THREE.Vector3(),
      contactShadow: null,
      root,
      bodyWrapper,
      bodyModel: null,
      leadsGroup,
      labelsGroup,
      shortRing,
      selectRing,
      thermalHook: {
        setThermalState: (tempC, burnout) => {
          entry.tempC = tempC;
          entry.burnedOut = burnout >= 0.99;
          entry.thermalStress = THREE.MathUtils.clamp(burnout, 0, 1);
          this.applyEntryVisualPhysics(entry);
        },
      },
      savedMaterials: [],
      ledDomeMat: null,
      ledHalo: null,
      ledColor: initialLedColor,
      ledBrightness: 0,
      fuseFilament: null,
      fuseGlassMat: null,
      potShaft: null,
      potCurAngle: initialPotAngle,
      potTargetAngle: initialPotAngle,
      switchCap: null,
      switchBaseCapY: 0,
      switchCurDepress: initialSwitchClosed ? 0.0009 : 0,
      switchTargetDepress: initialSwitchClosed ? 0.0009 : 0,
      screenKind,
      screenMesh: null,
      screenMat: null,
      screenCanvas: null,
      screenTex: null,
      lastScreenSig: '',
      iotLedMats: new Map(),
      lastIotLedSig: '',
      iotRotNodes: new Map(),
      iotButtons: [],
      prevRelayClosed: null,
      prevBuzzerActive: false,
      buzzerFreqHz: 2400,
      buzzerChirpTimer: 0,
      usbCableRig: null,
      lastUsbStateSig: '',
      icMarkingMesh: null,
      sevenSegMats: new Map(),
      lastSevenSegSig: '',
      rgbDomeMat: null,
      lastRgbSig: '',
      motorShaftObj: null,
      motorRpm: 0,
      motorNominalRpm: 12000,
      motorDir: 0,
      motorCurAngleRad: 0,
      motorTargetAngleRad: null,
      motorAxis: 'Z',
      fanAirflowGroup: null,
      fanAirflowPhase: 0,
      slideSwitchKnob: null,
      slideSwitchBaseX: 0,
      slideSwitchCurOffset: 0,
      slideSwitchTargetOffset: 0,
      dipLevers: [],
      barGraphMats: new Map(),
      lastBarGraphSig: '',
      speakerConeObj: null,
      speakerConeBaseZ: 0,
      speakerExcursionNorm: 0,
      speakerPhase: 0,
      peltierColdMat: null,
      peltierHotMat: null,
      lastPeltierSig: '',
      toggleLeverObj: null,
      toggleLeverCurRad: -0.38,
      toggleLeverTargetRad: -0.38,
      encoderShaftObj: null,
      encoderCurRad: 0,
      encoderTargetRad: 0,
      antWhipObj: null,
      antWhipBaseY: 0,
      antWhipCurY: 0,
      antWhipTargetY: 0,
      antHingeObj: null,
      antHingeCurRad: 0,
      antHingeTargetRad: 0,
      magneticClickObj: null,
      bbxStatusLedMat: null,
      bbxTopPlateMesh: null,
      lastBbxLedSig: '',
      pcbBoardRig: null,
      lastPcbVisualSig: '',
      lastVisualSig: '',
      tempC: comp.temperatureC ?? AMBIENT_TEMP_C,
      thermalStress: comp.burnoutFactor ?? 0,
      burnedOut: Boolean(comp.burnedOut),
      voltageV: 0,
      currentA: 0,
      viBadgeSprite: null,
      viBadgeCanvas: null,
      viBadgeTex: null,
      viBadgeHeightY: 0.015,
      lastViBadgeSig: '',
      animMode: 'plunge',
      animTime: 0,
      liftY: isBenchComponent ? 0.012 : 0.0068,
      baseBodyY: 0,
      plungeSoundPlayed: false,
      pinSignature: '',
      rotationDeg: comp.rotationDeg,
      resistorVisualKey: '',
      worldCenter: new THREE.Vector3(),
      worldBox: new THREE.Box3(),
      physicalBodyBox: new THREE.Box3(),
      loading: true,
    };

    return entry;
  }

  private async loadComponentModel(
    entry: ManagedComponentEntry,
    comp: PlacedComponent,
    device: CatalogDevice
  ): Promise<void> {
    try {
      const isBlackBox =
        isBlackBoxCatalogId(comp.catalogId) ||
        device.category === 'blackbox' ||
        device.physicalPreviewId === 'blackbox-dip';

      let model: THREE.Group;
      if (isBlackBox) {
        const def = getBlackBoxDefinition(comp.catalogId);
        if (!def) {
          entry.loading = false;
          return;
        }
        if (isReal3dPcbBoardBlackBox(def)) {
          model = await createRealPcbBoardMesh(def, {
            envIntensity: this.envIntensity,
            maxAnisotropy: this.maxAnisotropy,
            castShadow: true,
            receiveShadow: true,
          });
          entry.pcbBoardRig =
            (model.userData.pcbBoardVisualRig as RealPcbBoardVisualRig | undefined) ?? null;
          entry.lastPcbVisualSig = '';
        } else {
          model = createBlackBoxIcMesh(def, {
            envIntensity: this.envIntensity,
            maxAnisotropy: this.maxAnisotropy,
            castShadow: true,
            receiveShadow: true,
          });
        }
      } else {
        if (!device.glbPath) {
          entry.loading = false;
          return;
        }
        model = await AssetLoader.loadSceneClone(device.glbPath, {
          envIntensity: this.envIntensity,
          maxAnisotropy: this.maxAnisotropy,
          cloneMaterials: true,
          castShadowFilter: (mesh) => !isNonSilhouetteShadowMesh(mesh),
        });
      }

      if (this.disposed || this.managed.get(entry.id) !== entry) {
        disposeObjectSubtree(model);
        return;
      }

      const manifestEntry = device.glbPath ? AssetLoader.getManifestAssetByGlb(device.glbPath) : null;

      if (device.placementMode === 'two-pin-stretch') {
        const leadSet = new Set(
          manifestEntry?.leadNodeNames?.length
            ? manifestEntry.leadNodeNames
            : device.assetContract.leadNodes
        );
        model.traverse((obj) => {
          if (leadSet.has(obj.name)) {
            obj.visible = false;
          }
        });
      }

      if (device.category === 'resistors' && Boolean(device.assetContract.colorBandMeshName)) {
        applyResistorColorBandsToObject(
          model,
          comp.numericValue ?? device.defaultNumericValue ?? 1000,
          comp.bandCount ?? device.defaultBandCount ?? 4,
          comp.tolerancePercent ?? device.defaultTolerancePercent,
          this.maxAnisotropy,
          comp.catalogId
        );
      }

      const isRotaryTrimmer =
        device.physicalPreviewId === 'potentiometer-rotary' ||
        device.physicalPreviewId === 'pot-trimpot-3296' ||
        device.physicalPreviewId === 'cap-trimmer-rf';
      const seenMats = new Set<THREE.MeshStandardMaterial>();
      model.traverse((obj) => {
        if (isRotaryTrimmer && obj.name === 'Pot_Shaft') {
          entry.potShaft = obj;
          obj.rotation.y = entry.potCurAngle;
          obj.userData.interactiveComponentControl = 'pot-shaft';
          obj.userData.entityId = entry.id;
        }
        if (device.physicalPreviewId === 'switch-tactile' && obj.name === 'Switch_Cap') {
          entry.switchCap = obj;
          entry.switchBaseCapY = obj.position.y;
          obj.position.y = entry.switchBaseCapY - entry.switchCurDepress;
          obj.userData.interactiveComponentControl = 'switch-cap';
          obj.userData.entityId = entry.id;
        }
        if (device.physicalPreviewId === 'fuse-glass' && obj.name === 'Fuse_Filament') {
          entry.fuseFilament = obj;
        }

        bindIotObjectNodes(entry, obj);
        const handledByPhase14 = bindPhase14Node(entry, obj, comp);

        if (!(obj instanceof THREE.Mesh)) return;
        obj.userData.entityKind = 'component';
        obj.userData.entityId = entry.id;

        if (obj.userData.bbxStatusLed && obj.material instanceof THREE.MeshStandardMaterial) {
          entry.bbxStatusLedMat = obj.material;
          return;
        }
        if (obj.name === 'BlackBox_TopPlate') {
          entry.bbxTopPlateMesh = obj;
          return;
        }

        if (isRotaryTrimmer && obj.name === 'Pot_Shaft') {
          obj.userData.interactiveComponentControl = 'pot-shaft';
        }
        if (device.physicalPreviewId === 'switch-tactile' && obj.name === 'Switch_Cap') {
          obj.userData.interactiveComponentControl = 'switch-cap';
        }

        if (handledByPhase14) {
          return;
        }
        if (bindIotScreenMesh(entry, obj, this.maxAnisotropy)) {
          return;
        }
        bindIotLedMesh(entry, obj);

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;

          if (device.physicalPreviewId === 'led-5mm' && obj.name === 'LED_Dome') {
            entry.ledDomeMat = m;
          }
          if (device.physicalPreviewId === 'fuse-glass' && obj.name === 'Fuse_Glass') {
            entry.fuseGlassMat = m;
          }

          if (!seenMats.has(m)) {
            seenMats.add(m);
            entry.savedMaterials.push({
              mat: m,
              colorHex: m.color.getHex(),
              emissiveHex: m.emissive.getHex(),
              emissiveIntensity: m.emissiveIntensity,
              roughness: m.roughness,
              metalness: m.metalness,
              opacity: m.opacity,
              transparent: m.transparent,
              map: m.map,
            });
          }
        }
      });

      attachIcMarkingPlate(entry, model, device, this.maxAnisotropy);
      if (entry.icMarkingMesh) {
        entry.icMarkingMesh.castShadow = false;
      }

      if (device.physicalPreviewId === 'led-5mm' || device.physicalPreviewId === 'led-rgb') {
        const haloMat = new THREE.SpriteMaterial({
          map: getSharedLedHaloTexture(),
          color:
            device.physicalPreviewId === 'led-rgb'
              ? 0xffffff
              : (LED_COLOR_PALETTE[entry.ledColor]?.glowHex ?? 0xff2222),
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.position.set(0, device.physicalPreviewId === 'led-rgb' ? 0.0095 : 0.0085, 0);
        halo.scale.set(0.014, 0.014, 1);
        halo.visible = false;
        halo.renderOrder = 19;
        halo.userData.skipFlirOverride = true;
        halo.userData.skipEnvUpdate = true;
        entry.bodyWrapper.add(halo);
        entry.ledHalo = halo;
      }

      entry.bodyWrapper.add(model);
      entry.bodyModel = model;
      entry.loading = false;
      entry.lastVisualSig = '';
      entry.lastIotLedSig = '';
      entry.lastScreenSig = '';
      entry.lastSevenSegSig = '';
      entry.lastRgbSig = '';
      entry.lastBbxLedSig = '';
      this.applyEntryVisualPhysics(entry);

      const curState = useStudioStore.getState();
      const isLifted =
        curState.movingComponentId === entry.id ||
        entry.animMode === 'lifted' ||
        entry.animMode === 'extracting';
      const iotTel = isLifted ? undefined : curState.simResult.iotTelemetry?.[entry.id];
      if (iotTel) {
        applyIotTelemetryToEntry(entry, iotTel, {
          flirActive: this.flirActive,
          allowAudio: false,
          audio: this.audio,
        });
      } else {
        paintStandbyIotScreen(entry);
        clearIotTelemetryOnEntry(entry, this.flirActive);
      }
      const curComp = curState.components.find((c) => c.id === entry.id);
      applyPhase14TelemetryToEntry(entry, curState.simResult, isLifted, this.flirActive, curComp);
      this.applyBlackBoxTelemetryToEntry(entry, curState.simResult, isLifted);

      entry.usbCableRig?.syncPose();
      this.refreshEntryWorldBox(entry);
      this.rebuildRaycastList();
      this.onGeometryReady?.();
    } catch (err) {
      console.error(`[ComponentRig] Failed loading ${device.glbPath}:`, err);
    }
  }

  /** Position component body, regenerate dynamic bent leads (if 2-pin), and rebuild 3D pin labels */
  private layoutComponentTransform(
    entry: ManagedComponentEntry,
    comp: PlacedComponent,
    device: CatalogDevice,
    modules: BenchModule[]
  ): void {
    const modById = new Map(modules.map((m) => [m.id, m]));
    const cfg = getBreadboardConfig();
    const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);

    this.clearLeadsGroup(entry.leadsGroup);
    clearLabelsGroup(entry.labelsGroup);
    if (entry.contactShadow) {
      entry.root.remove(entry.contactShadow);
      entry.contactShadow.geometry.dispose();
      (entry.contactShadow.material as THREE.Material).dispose();
      entry.contactShadow = null;
    }

    if (entry.isBenchComponent && comp.benchPos) {
      const [bx, bz] = comp.benchPos;
      const realPcbDef = isBlackBoxCatalogId(comp.catalogId)
        ? getBlackBoxDefinition(comp.catalogId)
        : undefined;
      const isRealPcb = isReal3dPcbBoardBlackBox(realPcbDef);
      const dynBounds = isRealPcb ? getBenchComponentLocalBounds(comp.catalogId) : null;
      const fb = dynBounds
        ? {
            size: [
              dynBounds.maxX - dynBounds.minX,
              dynBounds.maxY - dynBounds.minY,
              dynBounds.maxZ - dynBounds.minZ,
            ] as [number, number, number],
            center: [
              (dynBounds.minX + dynBounds.maxX) * 0.5,
              (dynBounds.minY + dynBounds.maxY) * 0.5,
              (dynBounds.minZ + dynBounds.maxZ) * 0.5,
            ] as [number, number, number],
            minY: dynBounds.minY,
          }
        : (BENCH_COMP_FALLBACK_BOUNDS[comp.catalogId] ?? {
            size: [0.06, 0.02, 0.045] as [number, number, number],
            center: [0, 0.01, 0] as [number, number, number],
            minY: 0,
          });
      const bbSize = (!isRealPcb ? manifestEntry?.boundingBox?.size : undefined) ?? fb.size;
      const bbCenter = (!isRealPcb ? manifestEntry?.boundingBox?.center : undefined) ?? fb.center;
      const minY = (!isRealPcb ? manifestEntry?.boundingBox?.min?.[1] : undefined) ?? fb.minY;
      const maxY = (!isRealPcb ? manifestEntry?.boundingBox?.max?.[1] : undefined) ?? bbSize[1];
      const mountElev = computeFanMountElevationY(
        comp.catalogId,
        bx,
        bz,
        useStudioStore.getState().components,
        comp.id
      );
      const seatY = Math.max(0, -minY) + mountElev;
      const rotRad = (comp.rotationDeg * Math.PI) / 180;

      entry.seatY = seatY;
      entry.bodyCenterLocal.set(bbCenter[0], bbCenter[1], bbCenter[2]);
      entry.root.position.set(bx, seatY, bz);
      entry.root.rotation.set(0, rotRad, 0);
      entry.baseBodyY = 0;
      entry.bodyWrapper.position.set(0, 0, 0);
      entry.bodyWrapper.rotation.set(0, 0, 0);

      const cos = Math.cos(rotRad);
      const sin = Math.sin(rotRad);
      entry.worldCenter.set(
        bx + bbCenter[0] * cos + bbCenter[2] * sin,
        seatY + bbCenter[1],
        bz - bbCenter[0] * sin + bbCenter[2] * cos
      );

      const shadow = createContactShadowPlane(
        bbSize[0] * 1.18,
        bbSize[2] * 1.18,
        bbCenter[0],
        bbCenter[2],
        0.68
      );
      shadow.position.y = 0.00022 - seatY;
      entry.root.add(shadow);
      entry.contactShadow = shadow;

      const ringRadiusScale = Math.max(2.2, Math.max(bbSize[0], bbSize[2]) / 0.0092);
      entry.selectRing.position.set(bbCenter[0], 0.0006 - seatY, bbCenter[2]);
      entry.selectRing.scale.set(ringRadiusScale, 1, ringRadiusScale);
      entry.shortRing.position.set(bbCenter[0], 0.00065 - seatY, bbCenter[2]);
      entry.shortRing.scale.set(ringRadiusScale, 1, ringRadiusScale);

      const topH = Math.max(0.018, maxY + 0.0075);
      const desSprite = createPinBadgeSprite(
        `${comp.designator} · ${device.partNumber}`,
        '#0f172a',
        '#38bdf8',
        '#f8fafc',
        0.0042
      );
      desSprite.position.set(bbCenter[0], topH, bbCenter[2]);
      entry.labelsGroup.add(desSprite);
      entry.viBadgeHeightY = topH + 0.0062;

      const manifestPins = isRealPcb
        ? (realPcbDef?.pcbModuleSpec?.boardPinPositions ?? []).map((bp) => ({
            id: bp.pinName || bp.pinId,
            localTipPos: bp.localPosM,
          }))
        : (manifestEntry?.pins ?? []);
      const keyUnoPins = new Set([
        '5V', '3V3', 'GND1', 'VIN', 'A0', 'A5', 'D0', 'D2', 'D7', 'D8', 'D9', 'D13', 'SDA', 'SCL',
      ]);
      const showSubset = manifestPins.length > 16;
      for (const mp of manifestPins) {
        if (showSubset && !keyUnoPins.has(mp.id)) continue;
        const [lx, ly, lz] = mp.localTipPos;
        const pinY = (ly < 0 ? 0.0024 : ly) + 0.0052;
        const isPower =
          mp.id.includes('5V') || mp.id.includes('3V3') || mp.id === 'VCC' || mp.id === 'VDD' || mp.id === 'VIN';
        const isGnd = mp.id.startsWith('GND') || mp.id === 'VSS';
        const badge = createPinBadgeSprite(
          mp.id,
          isPower ? '#7f1d1d' : isGnd ? '#1e293b' : '#0f172a',
          isPower ? '#f87171' : isGnd ? '#94a3b8' : '#22d3ee',
          '#f8fafc',
          0.00185
        );
        badge.position.set(lx, pinY, lz);
        entry.labelsGroup.add(badge);
      }
    } else if (device.placementMode === 'two-pin-stretch' && comp.pins.length >= 2) {
      const m1 = modById.get(comp.pins[0].boardId);
      const m2 = modById.get(comp.pins[1].boardId);
      if (!m1 || !m2) return;
      const p1 = getHoleWorldPosition(m1, comp.pins[0].holeId);
      const p2 = getHoleWorldPosition(m2, comp.pins[1].holeId);
      if (!p1 || !p2) return;

      const midX = (p1[0] + p2[0]) * 0.5;
      const midZ = (p1[2] + p2[2]) * 0.5;
      const topY = Math.max(p1[1], p2[1]);
      const dx = p2[0] - p1[0];
      const dz = p2[2] - p1[2];
      const dist = Math.hypot(dx, dz);
      const halfDist = dist * 0.5;
      const yaw = Math.atan2(-dz, dx);

      entry.root.position.set(midX, topY, midZ);
      entry.root.rotation.set(0, yaw, 0);
      entry.worldCenter.set(midX, topY + 0.008, midZ);

      const spec = getTwoPinLeadSpec(device, manifestEntry);
      let extraLiftY = 0;
      if (spec.axial && dist < Math.abs(spec.exit1[0]) * 2 + 0.0014) {
        extraLiftY = 0.0016;
      } else if (!spec.axial && dist > (manifestEntry?.defaultPitchHoles ?? 2) * cfg.pitchM + 0.0025) {
        extraLiftY = 0.0011;
      }

      entry.baseBodyY = spec.seatY + extraLiftY;
      entry.bodyWrapper.position.set(0, entry.baseBodyY, 0);
      entry.bodyWrapper.rotation.set(0, spec.flipPolarity180 ? Math.PI : 0, 0);

      const leadGeo1 = buildBentLeadGeometry(spec.exit1, -halfDist, spec.axial, spec.leadRadius, extraLiftY);
      const leadGeo2 = buildBentLeadGeometry(spec.exit2, halfDist, spec.axial, spec.leadRadius, extraLiftY);

      // Merge both 0.5 mm axial/radial legs into 1 single draw call & geometry per 2-pin component!
      const mergedLeadsGeo = mergeGeometries([leadGeo1, leadGeo2], false);
      if (mergedLeadsGeo) {
        leadGeo1.dispose();
        leadGeo2.dispose();
        const leadsMesh = new THREE.Mesh(mergedLeadsGeo, this.tinnedLeadMat);
        leadsMesh.castShadow = false;
        leadsMesh.receiveShadow = true;
        leadsMesh.userData = { entityKind: 'component', entityId: comp.id };
        entry.leadsGroup.add(leadsMesh);
      } else {
        const lead1 = new THREE.Mesh(leadGeo1, this.tinnedLeadMat);
        const lead2 = new THREE.Mesh(leadGeo2, this.tinnedLeadMat);
        lead1.castShadow = false;
        lead1.receiveShadow = true;
        lead2.castShadow = false;
        lead2.receiveShadow = true;
        lead1.userData = { entityKind: 'component', entityId: comp.id };
        lead2.userData = { entityKind: 'component', entityId: comp.id };
        entry.leadsGroup.add(lead1, lead2);
      }

      const ringScale = Math.max(1.0, (dist * 0.5 + 0.004) / 0.0052);
      entry.selectRing.scale.set(ringScale, 1, 1);
      entry.shortRing.scale.set(ringScale, 1, 1);

      const labelHeight =
        device.physicalPreviewId === 'led-5mm' ? 0.017 : spec.axial ? 0.0085 : 0.022;
      const desSprite = createPinBadgeSprite(comp.designator, '#0f172a', '#38bdf8', '#f8fafc', 0.0032);
      desSprite.position.set(0, labelHeight + extraLiftY, 0);
      entry.labelsGroup.add(desSprite);
      entry.viBadgeHeightY = labelHeight + extraLiftY + 0.0054;

      const pin1Label = device.pins[0]?.shortLabel ?? '1';
      const pin2Label = device.pins[1]?.shortLabel ?? '2';
      const s1 = createPinBadgeSprite(
        pin1Label,
        pin1Label === '+' || pin1Label === 'A' ? '#7f1d1d' : '#1e293b',
        pin1Label === '+' || pin1Label === 'A' ? '#f87171' : '#94a3b8',
        '#ffffff',
        0.002
      );
      s1.position.set(-halfDist, 0.0052, 0);
      const s2 = createPinBadgeSprite(
        pin2Label,
        pin2Label === '-' || pin2Label === 'K' ? '#1e3a5f' : '#1e293b',
        pin2Label === '-' || pin2Label === 'K' ? '#60a5fa' : '#94a3b8',
        '#ffffff',
        0.002
      );
      s2.position.set(halfDist, 0.0052, 0);
      entry.labelsGroup.add(s1, s2);
    } else if (comp.pins.length > 0) {
      const pinPositions: Array<{ pinId: string; pos: [number, number, number] }> = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let topY = -Infinity;
      let refMod: BenchModule | null = null;

      for (const pin of comp.pins) {
        const m = modById.get(pin.boardId);
        if (!m) continue;
        if (!refMod) refMod = m;
        const p = getHoleWorldPosition(m, pin.holeId);
        if (!p) continue;
        pinPositions.push({ pinId: pin.pinId, pos: p });
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[2] < minZ) minZ = p[2];
        if (p[2] > maxZ) maxZ = p[2];
        if (p[1] > topY) topY = p[1];
      }
      if (!refMod || pinPositions.length === 0) return;

      const centerX = (minX + maxX) * 0.5;
      const centerZ = (minZ + maxZ) * 0.5;
      const rotRad = refMod.rotationY + (comp.rotationDeg * Math.PI) / 180;
      entry.root.position.set(centerX, topY, centerZ);
      entry.root.rotation.set(0, rotRad, 0);
      entry.baseBodyY = 0;
      entry.bodyWrapper.position.set(0, 0, 0);
      entry.bodyWrapper.rotation.set(0, 0, 0);
      entry.worldCenter.set(centerX, topY + 0.01, centerZ);

      const spanX = Math.max(0.008, maxX - minX + 0.005);
      const spanZ = Math.max(0.008, maxZ - minZ + 0.005);
      const ringRadiusScale = Math.max(1.25, Math.max(spanX, spanZ) / 0.0095);
      entry.selectRing.scale.set(ringRadiusScale, 1, ringRadiusScale);
      entry.shortRing.scale.set(ringRadiusScale, 1, ringRadiusScale);

      const topHByPkg: Partial<Record<CatalogDevice['physicalPreviewId'], number>> = {
        'mosfet-to220': 0.0265,
        'potentiometer-rotary': 0.0235,
        'transformer-ei': 0.0175,
        'bjt-to92': 0.0165,
        'switch-tactile': 0.011,
        'ic-dip8': 0.0095,
        'blackbox-dip': 0.0112,
        'esp32-devkit': 0.0145,
        dht22: 0.033,
        hcsr04: 0.0285,
        'pir-hcsr501': 0.023,
        'oled-096': 0.013,
        'soil-moisture': 0.0165,
        'buzzer-5v': 0.02,
      };
      const manifestMaxY = manifestEntry?.boundingBox?.max?.[1] ?? 0;
      const topH = Math.max(topHByPkg[device.physicalPreviewId] ?? 0.0165, manifestMaxY + 0.0055);
      entry.bodyCenterLocal.set(0, topH * 0.5, 0);
      const desSprite = createPinBadgeSprite(
        `${comp.designator} · ${device.partNumber}`,
        '#0f172a',
        '#38bdf8',
        '#f8fafc',
        0.0036
      );
      desSprite.position.set(0, topH, 0);
      entry.labelsGroup.add(desSprite);
      entry.viBadgeHeightY = topH + 0.0056;

      entry.root.updateMatrixWorld(true);
      const pinSpecById = new Map(device.pins.map((ps) => [ps.id, ps]));
      const isBlackBoxPkg = device.physicalPreviewId === 'blackbox-dip' || device.category === 'blackbox';
      const isMcuDevBoard = device.id === 'esp32-devkit-v1' || device.id === 'arduino-uno-r3';
      const densePinSet =
        isMcuDevBoard && pinPositions.length > 16
          ? new Set(['3V3', 'GND_B', 'GND_T', 'VIN', 'EN', 'D2', 'D4', 'D5', 'D13', 'D18', 'D21', 'D22', 'D23'])
          : null;
      const pinSpriteScale = pinPositions.length > 16 ? 0.00145 : 0.0019;
      for (const pp of pinPositions) {
        if (densePinSet && !densePinSet.has(pp.pinId)) continue;
        const ps = pinSpecById.get(pp.pinId);
        const lbl = ps?.shortLabel ?? pp.pinId;
        if (isBlackBoxPkg && (lbl === 'NC' || pp.pinId.startsWith('NC'))) continue;
        const localPt = entry.root.worldToLocal(new THREE.Vector3(pp.pos[0], pp.pos[1], pp.pos[2]));
        const isPowerPin = lbl === 'VCC' || lbl === 'VDD' || lbl === '5V';
        const isGndPin = lbl === 'GND' || lbl === 'VSS';
        const isCtrlPin =
          lbl === 'B' ||
          lbl === 'G' ||
          lbl === 'W' ||
          lbl === 'CT' ||
          lbl === 'CLK' ||
          lbl === 'RST' ||
          lbl === 'HLT' ||
          lbl === 'OI';
        const badge = createPinBadgeSprite(
          lbl,
          isPowerPin ? '#7f1d1d' : isGndPin ? '#1e293b' : '#0f172a',
          isPowerPin ? '#f87171' : isGndPin ? '#94a3b8' : isCtrlPin ? '#f59e0b' : '#22d3ee',
          '#f8fafc',
          pinSpriteScale
        );
        badge.position.set(localPt.x, 0.0062, localPt.z);
        entry.labelsGroup.add(badge);
      }
    }

    this.refreshEntryWorldBox(entry);
    if (entry.usbCableRig && entry.usbCableRig.syncPose()) {
      this.visualDirty = true;
    }
    if (this.showViOverlay) {
      updateEntryViBadgeSprite(entry, this.showViOverlay);
    }
  }

  /** Export tight physical 3D body AABBs of ALL placed components (with synchronous fallback before async GLBs finish loading!) */
  getObstacleAabbs(): Aabb3[] {
    const out: Aabb3[] = [];
    const state = useStudioStore.getState();
    const compById = new Map(state.components.map((c) => [c.id, c]));
    const bodyFloorY = getBreadboardConfig().topSurfaceY + 0.0022;
    const emittedIds = new Set<string>();

    for (const entry of this.managed.values()) {
      if (entry.animMode === 'lifted') continue;
      if (!entry.physicalBodyBox.isEmpty()) {
        emittedIds.add(entry.id);
        out.push({
          id: entry.id,
          kind: 'component',
          minX: entry.physicalBodyBox.min.x,
          minY: entry.physicalBodyBox.min.y,
          minZ: entry.physicalBodyBox.min.z,
          maxX: entry.physicalBodyBox.max.x,
          maxY: entry.physicalBodyBox.max.y,
          maxZ: entry.physicalBodyBox.max.z,
        });
        continue;
      }
      const comp = compById.get(entry.id);
      if (comp) {
        const fbBox = comp.benchPos
          ? computeBenchComponentWorldBox(comp.catalogId, comp.benchPos[0], comp.benchPos[1], comp.rotationDeg)
          : computeBoardComponentWorldBox(comp.catalogId, comp.pins, state.modules, comp.rotationDeg);
        if (fbBox) {
          emittedIds.add(entry.id);
          out.push({
            id: entry.id,
            kind: 'component',
            minX: fbBox.minX,
            minY: comp.benchPos ? fbBox.minY : Math.min(fbBox.maxY - 0.0005, Math.max(fbBox.minY, bodyFloorY)),
            minZ: fbBox.minZ,
            maxX: fbBox.maxX,
            maxY: fbBox.maxY,
            maxZ: fbBox.maxZ,
          });
        }
      }
    }

    // Also include any store component whose managed entry has not yet mounted
    for (const comp of state.components) {
      if (emittedIds.has(comp.id) || comp.id === state.movingComponentId) continue;
      const fbBox = comp.benchPos
        ? computeBenchComponentWorldBox(comp.catalogId, comp.benchPos[0], comp.benchPos[1], comp.rotationDeg)
        : computeBoardComponentWorldBox(comp.catalogId, comp.pins, state.modules, comp.rotationDeg);
      if (!fbBox) continue;
      out.push({
        id: comp.id,
        kind: 'component',
        minX: fbBox.minX,
        minY: comp.benchPos ? fbBox.minY : Math.min(fbBox.maxY - 0.0005, Math.max(fbBox.minY, bodyFloorY)),
        minZ: fbBox.minZ,
        maxX: fbBox.maxX,
        maxY: fbBox.maxY,
        maxZ: fbBox.maxZ,
      });
    }

    // Emit slim lead-corridor boxes for axis-aligned 2-pin stretched breadboard components so flat routed
    // 22 AWG wires detour cleanly around exposed resistor/LED/NTC/cap metal legs instead of slicing through them!
    const topSurfaceY = getBreadboardConfig().topSurfaceY;
    const modById = new Map(state.modules.map((m) => [m.id, m]));
    for (const comp of state.components) {
      if (comp.benchPos || comp.id === state.movingComponentId || comp.pins.length !== 2) continue;
      const m1 = modById.get(comp.pins[0].boardId);
      const m2 = modById.get(comp.pins[1].boardId);
      const p1 = m1 ? getHoleWorldPosition(m1, comp.pins[0].holeId) : null;
      const p2 = m2 ? getHoleWorldPosition(m2, comp.pins[1].holeId) : null;
      if (!p1 || !p2) continue;
      const dx = Math.abs(p2[0] - p1[0]);
      const dz = Math.abs(p2[2] - p1[2]);
      const span = Math.hypot(dx, dz);
      if (span < 0.002) continue;
      const leadHalfW = 0.00042;
      const endInset = Math.min(0.0007, span * 0.2);
      if (dz < 0.0004) {
        const minX = Math.min(p1[0], p2[0]) + endInset;
        const maxX = Math.max(p1[0], p2[0]) - endInset;
        if (maxX > minX + 0.0004) {
          out.push({
            id: `${comp.id}:leads`,
            kind: 'component',
            minX,
            maxX,
            minY: topSurfaceY + 0.0005,
            maxY: topSurfaceY + 0.0032,
            minZ: (p1[2] + p2[2]) * 0.5 - leadHalfW,
            maxZ: (p1[2] + p2[2]) * 0.5 + leadHalfW,
          });
        }
      } else if (dx < 0.0004) {
        const minZ = Math.min(p1[2], p2[2]) + endInset;
        const maxZ = Math.max(p1[2], p2[2]) - endInset;
        if (maxZ > minZ + 0.0004) {
          out.push({
            id: `${comp.id}:leads`,
            kind: 'component',
            minX: (p1[0] + p2[0]) * 0.5 - leadHalfW,
            maxX: (p1[0] + p2[0]) * 0.5 + leadHalfW,
            minY: topSurfaceY + 0.0005,
            maxY: topSurfaceY + 0.0032,
            minZ,
            maxZ,
          });
        }
      }
    }

    return out;
  }

  /** Update interactive ghost preview during 2-click placement, rigid placement, or component moving (with full 3D collision boxes!) */
  updatePlacementGhost(
    catalogId: string | null,
    hoveredHole: WireEndpoint | null,
    options: {
      pin1?: WireEndpoint | null;
      rotationDeg?: 0 | 90 | 180 | 270;
      overrideOhms?: number;
      overrideBandCount?: 4 | 5;
      overrideTolerance?: number;
      excludeComponentId?: string | null;
    } = {}
  ): {
    valid: boolean;
    sameStripShort: boolean;
    overlapsFootprint: boolean;
    collision: WorkbenchCollisionResult | null;
    previewHoles: Array<{ boardId: string; holeId: string; status: 'ok' | 'anchor' | 'short' }>;
  } {
    const emptyRes = {
      valid: false,
      sameStripShort: false,
      overlapsFootprint: false,
      collision: null as WorkbenchCollisionResult | null,
      previewHoles: [],
    };
    if (!catalogId) {
      this.hideGhost();
      return emptyRes;
    }

    const device = getCatalogDevice(catalogId);
    if (!device || (device.placementMode !== 'two-pin-stretch' && device.placementMode !== 'multi-pin-rigid')) {
      this.hideGhost();
      return emptyRes;
    }

    const storeState = useStudioStore.getState();
    const modules = storeState.modules;
    const collisionScene = {
      modules: storeState.modules,
      components: storeState.components,
      instruments: storeState.instruments,
      sceneObjects: storeState.sceneObjects,
    };
    const excludeId = options.excludeComponentId ?? undefined;
    if (modules.length === 0) {
      this.hideGhost();
      return emptyRes;
    }

    const nextResKey =
      device.category === 'resistors'
        ? `${catalogId}:${options.overrideOhms ?? device.defaultNumericValue ?? 1000}:${options.overrideBandCount ?? device.defaultBandCount ?? 4}:${options.overrideTolerance ?? device.defaultTolerancePercent ?? ''}`
        : '';
    if (this.ghostCatalogId !== catalogId && this.ghostLoadingCatalogId !== catalogId) {
      this.ghostResistorKey = nextResKey;
      void this.ensureGhostModel(device, options.overrideOhms, options.overrideBandCount, options.overrideTolerance);
    } else if (
      device.category === 'resistors' &&
      Boolean(device.assetContract.colorBandMeshName) &&
      this.ghostModel &&
      nextResKey !== this.ghostResistorKey
    ) {
      this.ghostResistorKey = nextResKey;
      applyResistorColorBandsToObject(
        this.ghostModel,
        options.overrideOhms ?? device.defaultNumericValue ?? 1000,
        options.overrideBandCount ?? device.defaultBandCount ?? 4,
        options.overrideTolerance ?? device.defaultTolerancePercent,
        this.maxAnisotropy,
        catalogId
      );
    }

    const cfg = getBreadboardConfig();
    const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);
    const modById = new Map(modules.map((m) => [m.id, m]));
    this.clearLeadsGroup(this.ghostLeadsGroup);

    if (device.placementMode === 'two-pin-stretch') {
      const pin1 = options.pin1 ?? null;
      const spec = getTwoPinLeadSpec(device, manifestEntry);

      if (!pin1) {
        if (!hoveredHole) {
          this.ghostRoot.visible = false;
          return emptyRes;
        }
        const mod = modById.get(hoveredHole.boardId);
        const p1 = mod ? getHoleWorldPosition(mod, hoveredHole.holeId) : null;
        if (!mod || !p1) {
          this.ghostRoot.visible = false;
          return emptyRes;
        }

        const defaultCols = device.defaultPinSpanCols ?? 4;
        const halfSpan = defaultCols * cfg.pitchM * 0.5;
        const hoverYaw = mod.rotationY + ((options.rotationDeg ?? 0) * Math.PI) / 180;
        const cos = Math.cos(hoverYaw);
        const sin = Math.sin(hoverYaw);

        const pin1Col = checkBoardComponentWorldCollision({
          catalogId,
          pins: [{ boardId: hoveredHole.boardId, holeId: hoveredHole.holeId }],
          rotationDeg: options.rotationDeg ?? 0,
          excludeId,
          scene: collisionScene,
        });

        this.ghostRoot.visible = true;
        this.ghostRoot.position.set(p1[0] + halfSpan * cos, p1[1] + 0.006, p1[2] - halfSpan * sin);
        this.ghostTargetYaw = hoverYaw;
        this.ghostCurYaw = hoverYaw;
        this.ghostRoot.rotation.set(0, hoverYaw, 0);
        this.ghostBodyWrapper.position.set(0, spec.seatY, 0);
        this.ghostBodyWrapper.rotation.set(0, spec.flipPolarity180 ? Math.PI : 0, 0);

        const isPin1Blocked = pin1Col.blocked;
        this.setGhostLeadColor(isPin1Blocked ? 0xff2e43 : 0x38bdf8, isPin1Blocked ? 0.88 : 0.78);
        const g1 = buildBentLeadGeometry(spec.exit1, -halfSpan, spec.axial, spec.leadRadius, 0);
        const g2 = buildBentLeadGeometry(spec.exit2, halfSpan, spec.axial, spec.leadRadius, 0);
        this.ghostLeadsGroup.add(new THREE.Mesh(g1, this.ghostLeadMat), new THREE.Mesh(g2, this.ghostLeadMat));
        this.setGhostBodyTint(isPin1Blocked ? 0xff3b4e : 0xffffff, isPin1Blocked ? 0.68 : 0.72);

        return {
          valid: !isPin1Blocked,
          sameStripShort: false,
          overlapsFootprint: isPin1Blocked,
          collision: pin1Col,
          previewHoles: [
            { boardId: hoveredHole.boardId, holeId: hoveredHole.holeId, status: isPin1Blocked ? 'short' : 'ok' },
          ],
        };
      }

      const m1 = modById.get(pin1.boardId);
      const p1 = m1 ? getHoleWorldPosition(m1, pin1.holeId) : null;
      const targetHole = hoveredHole ?? pin1;
      const m2 = modById.get(targetHole.boardId);
      const p2 = m2 ? getHoleWorldPosition(m2, targetHole.holeId) : null;
      if (!p1 || !p2) {
        this.ghostRoot.visible = false;
        return emptyRes;
      }

      const minSpanCols = Math.max(device.minPinSpanCols ?? 1, getPhysicalMinPinSpanCols(device.id));
      const maxSpanCols = getPhysicalMaxPinSpanCols(device.id, device.maxPinSpanCols);
      const validation = validateTwoPinSpan(
        modules,
        pin1,
        targetHole,
        minSpanCols,
        maxSpanCols
      );
      const boardCol = checkBoardComponentWorldCollision({
        catalogId,
        pins: [
          { boardId: pin1.boardId, holeId: pin1.holeId },
          { boardId: targetHole.boardId, holeId: targetHole.holeId },
        ],
        rotationDeg: options.rotationDeg ?? 0,
        excludeId,
        scene: collisionScene,
      });
      const effectiveCollision: WorkbenchCollisionResult =
        boardCol.blocked || validation.valid
          ? boardCol
          : validation.reason === 'too-short'
            ? {
                ...boardCol,
                blocked: true,
                reasonFa: `فاصله پایه‌ها خیلی کم است (پایه‌ها داخل بدنه ${device.partNumber} می‌روند) — حداقل ${minSpanCols} سوراخ (${(minSpanCols * 2.54).toFixed(1)} mm)`,
                reasonEn: `Pin span too narrow (leads clip inside ${device.partNumber} body) — min ${minSpanCols} holes (${(minSpanCols * 2.54).toFixed(1)} mm)`,
              }
            : validation.reason === 'too-long'
              ? {
                  ...boardCol,
                  blocked: true,
                  reasonFa: `فاصله پایه‌ها از حداکثر طول پایه‌های ${device.partNumber} (${maxSpanCols} سوراخ) بیشتر است`,
                  reasonEn: `Pin span exceeds ${device.partNumber} lead span (max ${maxSpanCols} holes)`,
                }
              : boardCol;

      const dx = p2[0] - p1[0];
      const dz = p2[2] - p1[2];
      const rawDist = Math.hypot(dx, dz);
      const dist = Math.max(rawDist, cfg.pitchM);
      const halfDist = dist * 0.5;
      const yaw = rawDist > 1e-5 ? Math.atan2(-dz, dx) : m1!.rotationY;
      const midX = rawDist > 1e-5 ? (p1[0] + p2[0]) * 0.5 : p1[0] + halfDist;
      const midZ = rawDist > 1e-5 ? (p1[2] + p2[2]) * 0.5 : p1[2];

      let extraLiftY = 0;
      if (spec.axial && dist < Math.abs(spec.exit1[0]) * 2 + 0.0014) {
        extraLiftY = 0.0016;
      } else if (!spec.axial && dist > (manifestEntry?.defaultPitchHoles ?? 2) * cfg.pitchM + 0.0025) {
        extraLiftY = 0.0011;
      }

      this.ghostRoot.visible = true;
      this.ghostRoot.position.set(midX, Math.max(p1[1], p2[1]) + 0.0022, midZ);
      this.ghostTargetYaw = yaw;
      this.ghostCurYaw = yaw;
      this.ghostRoot.rotation.set(0, yaw, 0);
      this.ghostBodyWrapper.position.set(0, spec.seatY + extraLiftY, 0);
      this.ghostBodyWrapper.rotation.set(0, spec.flipPolarity180 ? Math.PI : 0, 0);

      const finalValid = validation.valid && !boardCol.blocked;
      const isDanger = !finalValid || validation.sameStripShort;
      this.setGhostLeadColor(isDanger ? 0xff2e43 : 0xdbeafe, isDanger ? 0.9 : 0.92);
      this.setGhostBodyTint(isDanger ? 0xff3b4e : 0xffffff, isDanger ? 0.68 : 0.86);

      const g1 = buildBentLeadGeometry(spec.exit1, -halfDist, spec.axial, spec.leadRadius, extraLiftY);
      const g2 = buildBentLeadGeometry(spec.exit2, halfDist, spec.axial, spec.leadRadius, extraLiftY);
      this.ghostLeadsGroup.add(new THREE.Mesh(g1, this.ghostLeadMat), new THREE.Mesh(g2, this.ghostLeadMat));

      return {
        valid: finalValid,
        sameStripShort: validation.sameStripShort,
        overlapsFootprint: boardCol.blocked,
        collision: effectiveCollision,
        previewHoles: [
          {
            boardId: pin1.boardId,
            holeId: pin1.holeId,
            status: boardCol.blocked || validation.sameStripShort ? 'short' : 'anchor',
          },
          {
            boardId: targetHole.boardId,
            holeId: targetHole.holeId,
            status: isDanger ? 'short' : 'ok',
          },
        ],
      };
    }

    if (!hoveredHole) {
      this.ghostRoot.visible = false;
      return emptyRes;
    }
    const mod = modById.get(hoveredHole.boardId);
    const anchorPos = mod ? getHoleWorldPosition(mod, hoveredHole.holeId) : null;
    if (!mod || !anchorPos) {
      this.ghostRoot.visible = false;
      return emptyRes;
    }

    const rotDeg = options.rotationDeg ?? 0;
    const resolved = resolveRigidPinHoles(mod, hoveredHole.holeId, device.pins, rotDeg);
    const rigidCol = resolved.valid
      ? checkBoardComponentWorldCollision({
          catalogId,
          pins: resolved.mappedPins,
          rotationDeg: rotDeg,
          excludeId,
          scene: collisionScene,
        })
      : null;

    let gx = anchorPos[0];
    let gy = anchorPos[1];
    let gz = anchorPos[2];
    if (resolved.valid && resolved.mappedPins.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const mp of resolved.mappedPins) {
        const p = getHoleWorldPosition(mod, mp.holeId);
        if (!p) continue;
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[2] < minZ) minZ = p[2];
        if (p[2] > maxZ) maxZ = p[2];
        if (p[1] > gy) gy = p[1];
      }
      if (Number.isFinite(minX)) {
        gx = (minX + maxX) * 0.5;
        gz = (minZ + maxZ) * 0.5;
      }
    }

    this.ghostRoot.visible = true;
    this.ghostRoot.position.set(gx, gy + 0.0055, gz);
    this.ghostTargetYaw = mod.rotationY + (rotDeg * Math.PI) / 180;
    this.ghostBodyWrapper.position.set(0, 0, 0);
    this.ghostBodyWrapper.rotation.set(0, 0, 0);

    const overlapsFootprint = Boolean(rigidCol?.blocked);
    const finalValid = resolved.valid && !overlapsFootprint;
    const isDanger = !finalValid || resolved.sameStripShort;
    this.setGhostBodyTint(isDanger ? 0xff3b4e : 0xffffff, isDanger ? 0.68 : 0.8);

    if (this.ghostLabelsGroup.children.length === 0) {
      let minC = Infinity;
      let maxC = -Infinity;
      let minR = Infinity;
      let maxR = -Infinity;
      for (const ps of device.pins) {
        const c = ps.pinOffsetCols ?? 0;
        const r = ps.pinOffsetRows ?? 0;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      const midC = (minC + maxC) * 0.5;
      const midR = (minR + maxR) * 0.5;
      for (const pinSpec of device.pins) {
        const dc = (pinSpec.pinOffsetCols ?? 0) - midC;
        const dr = (pinSpec.pinOffsetRows ?? 0) - midR;
        const badge = createPinBadgeSprite(pinSpec.shortLabel, '#0f172a', '#22d3ee', '#ffffff', 0.002);
        badge.position.set(dc * cfg.pitchM, 0.008, dr * cfg.pitchM);
        this.ghostLabelsGroup.add(badge);
      }
    }
    this.ghostLabelsGroup.visible = true;

    return {
      valid: finalValid,
      sameStripShort: resolved.sameStripShort,
      overlapsFootprint,
      collision: rigidCol,
      previewHoles: resolved.mappedPins.map((mp) => ({
        boardId: mp.boardId,
        holeId: mp.holeId,
        status: isDanger ? 'short' : 'ok',
      })),
    };
  }

  /** Update translucent hologram ghost preview when placing or moving a bench-mounted IoT module on the ESD mat */
  updateBenchPlacementGhost(
    catalogId: string | null,
    worldPt: THREE.Vector3 | null,
    rotationDeg: 0 | 90 | 180 | 270 = 0,
    excludeCompId?: string | null
  ): {
    x: number;
    z: number;
    rotationDeg: 0 | 90 | 180 | 270;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    if (!catalogId || !worldPt) {
      this.hideGhost();
      this.lastBenchGhostPose = null;
      return null;
    }
    const device = getCatalogDevice(catalogId);
    if (!device || device.placementMode !== 'bench-component') {
      this.hideGhost();
      this.lastBenchGhostPose = null;
      return null;
    }

    if (this.ghostCatalogId !== catalogId && this.ghostLoadingCatalogId !== catalogId) {
      void this.ensureGhostModel(device);
    }

    const gx = THREE.MathUtils.clamp(Math.round(worldPt.x / 0.005) * 0.005, -0.52, 0.52);
    const gz = THREE.MathUtils.clamp(Math.round(worldPt.z / 0.005) * 0.005, -0.26, 0.26);

    const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);
    const fb = BENCH_COMP_FALLBACK_BOUNDS[catalogId] ?? {
      size: [0.06, 0.02, 0.045] as [number, number, number],
      center: [0, 0.01, 0] as [number, number, number],
      minY: 0,
    };
    const minY = manifestEntry?.boundingBox?.min?.[1] ?? fb.minY;
    const state = useStudioStore.getState();
    const mountElev = computeFanMountElevationY(
      catalogId,
      gx,
      gz,
      state.components,
      excludeCompId ?? undefined
    );
    const seatY = Math.max(0, -minY) + mountElev;
    const rotRad = (rotationDeg * Math.PI) / 180;

    const collision = checkWorkbenchEntityCollision(
      {
        kind: 'bench-component',
        catalogId,
        x: gx,
        z: gz,
        rotationDeg,
        excludeId: excludeCompId ?? undefined,
      },
      {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      }
    );
    const valid = !collision.blocked;

    this.clearLeadsGroup(this.ghostLeadsGroup);
    this.ghostLabelsGroup.visible = false;
    this.ghostRoot.visible = true;
    this.ghostRoot.position.set(gx, seatY + 0.004, gz);
    this.ghostTargetYaw = rotRad;
    this.ghostBodyWrapper.position.set(0, 0, 0);
    this.ghostBodyWrapper.rotation.set(0, 0, 0);
    this.setGhostBodyTint(valid ? 0x38bdf8 : 0xff3b4e, valid ? 0.84 : 0.68);

    const pose = { x: gx, z: gz, rotationDeg, valid, collision };
    this.lastBenchGhostPose = pose;
    return pose;
  }

  getLastBenchGhostPose(): {
    x: number;
    z: number;
    rotationDeg: 0 | 90 | 180 | 270;
    valid: boolean;
    collision: WorkbenchCollisionResult;
  } | null {
    return this.lastBenchGhostPose;
  }

  hideGhost(): void {
    this.ghostRoot.visible = false;
    this.ghostLabelsGroup.visible = false;
    this.lastBenchGhostPose = null;
    this.clearLeadsGroup(this.ghostLeadsGroup);
  }

  private async ensureGhostModel(
    device: CatalogDevice,
    overrideOhms?: number,
    overrideBandCount?: 4 | 5,
    overrideTolerance?: number
  ): Promise<void> {
    // Immediately clear any stale ghost model (e.g. a saved 3D PCB board) before loading the next part
    if (this.ghostModel && this.ghostCatalogId !== device.id) {
      this.ghostBodyWrapper.remove(this.ghostModel);
      disposeObjectSubtree(this.ghostModel);
      this.ghostModel = null;
      this.ghostCatalogId = null;
      clearLabelsGroup(this.ghostLabelsGroup);
    }
    this.ghostLoadingCatalogId = device.id;
    try {
      const isBlackBox =
        isBlackBoxCatalogId(device.id) ||
        device.category === 'blackbox' ||
        device.physicalPreviewId === 'blackbox-dip';

      let model: THREE.Group;
      if (isBlackBox) {
        const def = getBlackBoxDefinition(device.id);
        if (!def) return;
        model = isReal3dPcbBoardBlackBox(def)
          ? createRealPcbBoardGhostMesh(def, {
              envIntensity: this.envIntensity,
              maxAnisotropy: this.maxAnisotropy,
              castShadow: false,
              receiveShadow: false,
            })
          : createBlackBoxIcMesh(def, {
              envIntensity: this.envIntensity,
              maxAnisotropy: this.maxAnisotropy,
              castShadow: false,
              receiveShadow: false,
            });
      } else {
        if (!device.glbPath) return;
        model = await AssetLoader.loadSceneClone(device.glbPath, {
          envIntensity: this.envIntensity,
          maxAnisotropy: this.maxAnisotropy,
          cloneMaterials: true,
          castShadow: false,
          receiveShadow: false,
        });
      }

      if (this.disposed || this.ghostLoadingCatalogId !== device.id) {
        disposeObjectSubtree(model);
        return;
      }

      if (device.placementMode === 'two-pin-stretch') {
        const manifestEntry = AssetLoader.getManifestAssetByGlb(device.glbPath);
        const leadSet = new Set(
          manifestEntry?.leadNodeNames?.length
            ? manifestEntry.leadNodeNames
            : device.assetContract.leadNodes
        );
        model.traverse((obj) => {
          if (leadSet.has(obj.name)) obj.visible = false;
        });
      }

      if (device.category === 'resistors' && Boolean(device.assetContract.colorBandMeshName)) {
        applyResistorColorBandsToObject(
          model,
          overrideOhms ?? device.defaultNumericValue ?? 1000,
          overrideBandCount ?? device.defaultBandCount ?? 4,
          overrideTolerance ?? device.defaultTolerancePercent,
          this.maxAnisotropy,
          device.id
        );
      }

      if (device.physicalPreviewId === 'led-5mm') {
        const ledColor = device.defaultParams15.ledColor ?? 'red';
        const pal = LED_COLOR_PALETTE[ledColor] ?? LED_COLOR_PALETTE.red;
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name === 'LED_Dome' && obj.material instanceof THREE.MeshStandardMaterial) {
            obj.material.color.setHex(pal.domeHex);
          }
        });
      }

      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            m.transparent = true;
            m.opacity = 0.82;
          }
        }
      });

      if (this.ghostModel) {
        this.ghostBodyWrapper.remove(this.ghostModel);
        disposeObjectSubtree(this.ghostModel);
      }
      clearLabelsGroup(this.ghostLabelsGroup);
      this.ghostBodyWrapper.add(model);
      this.ghostModel = model;
      this.ghostCatalogId = device.id;
      this.ghostLoadingCatalogId = null;
    } catch {
      if (this.ghostLoadingCatalogId === device.id) {
        this.ghostLoadingCatalogId = null;
      }
    }
  }

  private setGhostBodyTint(hex: number, opacity: number): void {
    if (!this.ghostModel) return;
    this.ghostModel.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.opacity = opacity;
          if (hex !== 0xffffff) {
            m.emissive.setHex(hex);
            m.emissiveIntensity = 0.35;
          } else {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
        }
      }
    });
  }

  private setGhostLeadColor(hex: number, opacity: number): void {
    this.ghostLeadMat.color.setHex(hex);
    this.ghostLeadMat.emissive.setHex(hex);
    this.ghostLeadMat.opacity = opacity;
  }

  refreshLabelVisibility(): void {
    const state = useStudioStore.getState();
    const showAll = state.showPins;
    const selectedCompId = state.selection?.kind === 'component' ? state.selection.id : null;

    for (const entry of this.managed.values()) {
      const notLifted = entry.animMode !== 'lifted' && entry.animMode !== 'extracting';
      const visible = showAll || entry.id === selectedCompId || entry.id === this.hoveredComponentId;
      entry.labelsGroup.visible = visible && notLifted;
      if (entry.viBadgeSprite) {
        entry.viBadgeSprite.visible = this.showViOverlay && notLifted;
      }
    }
  }

  /**
   * Screen-space de-overlapping, camera-distance culling & hover/selected priority scaling for
   * 3D floating V/I badges so dense circuits never stack illegible overlapping pills.
   */
  updateViBadgeDeoverlap(camera: THREE.Camera, viewportW: number, viewportH: number): void {
    if (!this.showViOverlay || this.managed.size === 0 || viewportW < 2 || viewportH < 2) return;

    const selectedId = this.selectedComponentId;
    const hoveredId = this.hoveredComponentId;
    const worldPos = new THREE.Vector3();
    const proj = new THREE.Vector3();
    const camPos = camera.position;

    interface ViCandidate {
      entry: ManagedComponentEntry;
      sprite: THREE.Sprite;
      sx: number;
      sy: number;
      dist: number;
      priority: number;
      isFocused: boolean;
    }

    const candidates: ViCandidate[] = [];
    for (const entry of this.managed.values()) {
      const sprite = entry.viBadgeSprite;
      if (!sprite) continue;
      const notLifted = entry.animMode !== 'lifted' && entry.animMode !== 'extracting';
      if (!notLifted) {
        sprite.visible = false;
        continue;
      }
      sprite.getWorldPosition(worldPos);
      const dist = worldPos.distanceTo(camPos);
      proj.copy(worldPos).project(camera);
      // Behind camera or far outside frustum
      if (proj.z < -1 || proj.z > 1 || Math.abs(proj.x) > 1.15 || Math.abs(proj.y) > 1.15) {
        sprite.visible = false;
        continue;
      }
      const sx = (proj.x * 0.5 + 0.5) * viewportW;
      const sy = (-proj.y * 0.5 + 0.5) * viewportH;
      const isHovered = entry.id === hoveredId;
      const isSelected = entry.id === selectedId;
      const isFocused = isHovered || isSelected;
      const priority = isHovered ? 4000 : isSelected ? 3000 : entry.burnedOut ? 2000 : 1000 - dist * 100;
      candidates.push({ entry, sprite, sx, sy, dist, priority, isFocused });
    }

    if (candidates.length === 0) return;
    candidates.sort((a, b) => b.priority - a.priority);

    const accepted: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    const baseScaleH = 0.0056;
    const farCullDist = candidates.length > 10 ? 0.58 : 0.85;

    for (const c of candidates) {
      const mat = c.sprite.material as THREE.SpriteMaterial;
      if (typeof c.sprite.userData.__viAspect !== 'number') {
        c.sprite.userData.__viAspect =
          c.sprite.scale.y > 1e-6 ? c.sprite.scale.x / c.sprite.scale.y : 3.4;
      }
      const aspect = c.sprite.userData.__viAspect as number;

      // Distance cull non-focused badges when zoomed far out on dense circuits
      if (!c.isFocused && !c.entry.burnedOut && c.dist > farCullDist) {
        c.sprite.visible = false;
        continue;
      }

      // Approximate screen-space pill footprint (tightly padded for crisp legibility)
      const distScale = THREE.MathUtils.clamp(0.28 / Math.max(c.dist, 0.08), 0.72, 1.35);
      const halfW = (c.isFocused ? 54 : 44) * distScale;
      const halfH = (c.isFocused ? 15 : 13) * distScale;
      const x0 = c.sx - halfW;
      const x1 = c.sx + halfW;
      const y0 = c.sy - halfH;
      const y1 = c.sy + halfH;

      let overlaps = false;
      if (!c.isFocused) {
        for (let i = 0; i < accepted.length; i++) {
          const b = accepted[i];
          if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) {
            overlaps = true;
            break;
          }
        }
      }

      if (overlaps) {
        c.sprite.visible = false;
        continue;
      }

      c.sprite.visible = true;
      const scaleH = c.isFocused ? baseScaleH * 1.18 : baseScaleH * (c.dist > 0.42 ? 0.92 : 1.0);
      c.sprite.scale.set(scaleH * aspect, scaleH, 1);
      c.sprite.renderOrder = c.isFocused ? 34 : 28;
      if (mat) {
        mat.opacity = c.isFocused ? 1.0 : 0.9;
      }
      accepted.push({ x0, y0, x1, y1 });
    }
  }

  private rebuildRaycastList(): void {
    this.raycastTargets.length = 0;
    for (const entry of this.managed.values()) {
      if (entry.bodyModel) this.raycastTargets.push(entry.bodyModel);
      this.raycastTargets.push(entry.leadsGroup);
    }
  }

  private clearLeadsGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  }

  private disposeManagedEntry(entry: ManagedComponentEntry): void {
    if (entry.usbCableRig) {
      if (this.hoveredUsbComponentId === entry.id) {
        this.hoveredUsbComponentId = null;
      }
      entry.usbCableRig.dispose();
      entry.usbCableRig = null;
    }
    if (entry.icMarkingMesh) {
      (entry.icMarkingMesh.material as THREE.Material).dispose();
      entry.icMarkingMesh.parent?.remove(entry.icMarkingMesh);
      entry.icMarkingMesh = null;
    }
    for (const segMat of entry.sevenSegMats.values()) {
      segMat.dispose();
    }
    entry.sevenSegMats.clear();
    if (entry.rgbDomeMat) {
      entry.rgbDomeMat.dispose();
      entry.rgbDomeMat = null;
    }
    entry.motorShaftObj = null;
    entry.slideSwitchKnob = null;
    entry.dipLevers.length = 0;
    entry.bbxStatusLedMat = null;
    entry.bbxTopPlateMesh = null;
    disposeRealPcbBoardVisualRig(entry.pcbBoardRig);
    entry.pcbBoardRig = null;
    if (entry.contactShadow) {
      entry.contactShadow.geometry.dispose();
      (entry.contactShadow.material as THREE.Material).dispose();
      entry.contactShadow.parent?.remove(entry.contactShadow);
      entry.contactShadow = null;
    }
    if (entry.screenTex) {
      entry.screenTex.dispose();
      entry.screenTex = null;
      entry.screenCanvas = null;
    }
    if (entry.screenMat) {
      entry.screenMat.dispose();
      entry.screenMat = null;
    }
    entry.screenMesh = null;
    entry.iotLedMats.clear();
    entry.iotRotNodes.clear();
    entry.iotButtons.length = 0;

    if (entry.bodyModel) {
      disposeObjectSubtree(entry.bodyModel, { disposeGeometries: false, disposeTextures: false });
    }
    if (entry.ledHalo) {
      entry.ledHalo.material.dispose();
      entry.ledHalo.parent?.remove(entry.ledHalo);
      entry.ledHalo = null;
    }
    if (entry.viBadgeSprite) {
      entry.viBadgeTex?.dispose();
      entry.viBadgeSprite.material.dispose();
      entry.viBadgeSprite.parent?.remove(entry.viBadgeSprite);
      entry.viBadgeSprite = null;
      entry.viBadgeCanvas = null;
      entry.viBadgeTex = null;
    }
    this.clearLeadsGroup(entry.leadsGroup);
    clearLabelsGroup(entry.labelsGroup);
    entry.selectRing.geometry.dispose();
    (entry.selectRing.material as THREE.Material).dispose();
    (entry.shortRing.material as THREE.Material).dispose();
  }

  /** Advance 60fps spring plunge, lift-out, Servo/Trimpot motion & IoT buttons; returns true if shadow casters moved */
  update(dt: number): boolean {
    this.pulseTime += dt;
    let moved = false;

    if (this.ghostRoot.visible) {
      let diff = this.ghostTargetYaw - this.ghostCurYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.001) {
        this.ghostCurYaw += diff * Math.min(1, dt * 18);
        this.ghostRoot.rotation.y = this.ghostCurYaw;
        this.visualDirty = true;
      } else if (this.ghostCurYaw !== this.ghostTargetYaw) {
        this.ghostCurYaw = this.ghostTargetYaw;
        this.ghostRoot.rotation.y = this.ghostTargetYaw;
        this.visualDirty = true;
      }
    }

    for (const entry of this.managed.values()) {
      if (entry.animMode === 'plunge') {
        moved = true;
        entry.animTime += dt;
        const startDrop = entry.isBenchComponent ? 0.012 : 0.0068;
        if (entry.animTime < 0.09) {
          const u = entry.animTime / 0.09;
          entry.liftY = THREE.MathUtils.lerp(startDrop, 0.0022, 1 - Math.pow(1 - u, 2));
        } else {
          if (!entry.plungeSoundPlayed) {
            entry.plungeSoundPlayed = true;
            if (entry.isBenchComponent) {
              this.audio.playDovetailSnap();
            } else {
              this.audio.playPinPlunge();
            }
          }
          const t2 = Math.min(1, (entry.animTime - 0.09) / 0.23);
          const damped = Math.exp(-t2 * 7.5) * Math.cos(t2 * Math.PI * 2.1);
          entry.liftY = t2 >= 1 ? 0 : 0.0022 * damped;
          if (t2 >= 1) {
            entry.liftY = 0;
            entry.animMode = 'idle';
          }
        }
        entry.bodyWrapper.visible = true;
        entry.leadsGroup.visible = true;
        if (entry.contactShadow) entry.contactShadow.visible = true;
        if (entry.viBadgeSprite) entry.viBadgeSprite.visible = this.showViOverlay;
        entry.bodyWrapper.position.y = entry.baseBodyY + entry.liftY;
        entry.leadsGroup.position.y = entry.liftY;
        entry.usbCableRig?.syncPose();
        if (entry.animMode === 'idle') {
          this.refreshEntryWorldBox(entry);
          // Notify StudioEngine once a newly placed/moved component settles to its true final height
          // so nearby arched/flat wires immediately re-solve against its exact seated GLB AABB!
          this.onGeometryReady?.();
        }
      } else if (entry.animMode === 'extracting') {
        moved = true;
        entry.animTime += dt;
        const u = Math.min(1, entry.animTime / 0.18);
        const ease = 1 - Math.pow(1 - u, 3);
        entry.liftY = ease * 0.0085;
        entry.bodyWrapper.position.y = entry.baseBodyY + entry.liftY;
        entry.leadsGroup.position.y = entry.liftY;
        entry.usbCableRig?.syncState(entry.usbCableRig.isPlugged(), true, entry.burnedOut);
        if (u >= 1) {
          entry.animMode = 'lifted';
          entry.bodyWrapper.visible = false;
          entry.leadsGroup.visible = false;
          entry.labelsGroup.visible = false;
          if (entry.contactShadow) entry.contactShadow.visible = false;
          if (entry.viBadgeSprite) entry.viBadgeSprite.visible = false;
        }
      }

      if (entry.potShaft) {
        const diff = entry.potTargetAngle - entry.potCurAngle;
        if (Math.abs(diff) > 0.001) {
          entry.potCurAngle += diff * Math.min(1, dt * 18);
          entry.potShaft.rotation.y = entry.potCurAngle;
          this.visualDirty = true;
        } else if (entry.potCurAngle !== entry.potTargetAngle) {
          entry.potCurAngle = entry.potTargetAngle;
          entry.potShaft.rotation.y = entry.potTargetAngle;
          this.visualDirty = true;
        }
      }

      if (entry.switchCap) {
        const diff = entry.switchTargetDepress - entry.switchCurDepress;
        if (Math.abs(diff) > 0.00002) {
          entry.switchCurDepress += diff * Math.min(1, dt * 24);
          entry.switchCap.position.y = entry.switchBaseCapY - entry.switchCurDepress;
          this.visualDirty = true;
        } else if (entry.switchCurDepress !== entry.switchTargetDepress) {
          entry.switchCurDepress = entry.switchTargetDepress;
          entry.switchCap.position.y = entry.switchBaseCapY - entry.switchTargetDepress;
          this.visualDirty = true;
        }
      }

      if (advanceIotAnimations(entry, dt, this.audio)) {
        this.visualDirty = true;
      }
      if (advancePhase14Animations(entry, dt)) {
        this.visualDirty = true;
      }

      if (entry.shortRing.visible) {
        const mat = entry.shortRing.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.55 + 0.42 * Math.sin(this.pulseTime * 7.5);
        this.visualDirty = true;
      }
    }

    return moved;
  }

  consumeVisualDirty(): boolean {
    const dirty = this.visualDirty;
    this.visualDirty = false;
    return dirty;
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.managed.values()) {
      this.disposeManagedEntry(entry);
    }
    this.managed.clear();
    if (this.ghostModel) {
      disposeObjectSubtree(this.ghostModel);
      this.ghostModel = null;
    }
    this.clearLeadsGroup(this.ghostLeadsGroup);
    clearLabelsGroup(this.ghostLabelsGroup);
    this.pinReticleGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.pinAnchorReticleGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.pinReticleLabelSprite.material.dispose();
    this.pinReticleLabelTex.dispose();
    this.pinReticleMat.dispose();
    this.pinAnchorMat.dispose();
    this.tinnedLeadMat.dispose();
    this.ghostLeadMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
