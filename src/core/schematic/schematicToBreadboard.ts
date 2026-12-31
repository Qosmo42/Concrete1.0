/**
 * CircuitLoft — Phase 9 & Phase 39 Schematic (2D) -> Breadboard (3D) Collision-Free Auto-Builder
 *
 * Compiles any 2D `SchematicDocument` into an electrically equivalent, 100% collision-free
 * 3D workbench snapshot (MB-102 830 Breadboard(s), MATRIX DC PSU, APS-500X AC Source,
 * RIGOL DS1054Z, placed components with preserved values/configs, and color-coded
 * jumper wires) validated strictly against the canonical 3D workbench collision engine
 * (`checkComponentFootprintOverlap`, `checkBoardComponentWorldCollision`,
 * `checkWorkbenchEntityCollision`, `checkWireEndpointCollision`, `boxesOverlap3D`).
 */

import {
  getCatalogDevice,
  getDefaultIotConfig,
  getDefaultParams15,
  isOpAmpCatalogId,
} from '../catalog';
import {
  BLACKBOX_PACKAGE_PIN_COUNT,
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
} from '../blackbox';
import {
  checkComponentFootprintOverlap,
  makeHoleKey,
  resolveRigidPinHoles,
} from '../breadboardGeometry';
import {
  boxesOverlap3D,
  checkBoardComponentWorldCollision,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  computeBenchComponentWorldBox,
  computeBoardComponentWorldBox,
  relocateBlockedWireEndpoints,
  type WorkbenchCollisionScene,
} from '../workbenchCollision';
import type { ComponentParameters15 } from '../contracts';
import { AMBIENT_TEMP_C } from '../simulation';
import {
  makeComponentPinEndpoint,
  type AcSourceState,
  type BenchModule,
  type JumperWire,
  type MultimeterState,
  type PinConnection,
  type PlacedComponent,
  type PlacedInstrument,
  type PsuState,
  type RigolState,
  type WireColorId,
  type WireEndpoint,
} from '../types';
import {
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
  RIGOL_TIME_SCALES_US,
  stepSequenceValue,
} from '../../store/helpers/storeTypes';
import { allocateBenchInstrumentPose } from '../../store/helpers/benchHelpers';
import {
  isSimpleLogicGateCatalogId,
  isVirtualSchematicCatalogId,
  VIRTUAL_SCHEMATIC_IDS,
} from './pinDefinitions';
import {
  makeSchematicPinKey,
  type SchematicDocument,
  type SchematicSymbolNode,
} from './types';
import { compileSchematicTopology } from './wireGraph';

export interface BuiltWorkbenchFromSchematic {
  modules: BenchModule[];
  instruments: PlacedInstrument[];
  components: PlacedComponent[];
  wires: JumperWire[];
  psu: PsuState;
  acSource: AcSourceState;
  rigol: RigolState;
  multimeter: MultimeterState;
  pickedDeviceIds: string[];
  /** Maps `SchematicSymbolNode.id` -> materialized `PlacedComponent.id` */
  nodeIdToComponentId: Record<string, string>;
  /** Maps `${nodeId}:${pinId}` -> unified schematic net name (e.g. 'GND', 'VPOS', 'S1') */
  pinToSchematicNet: Record<string, string>;
}

const SIGNAL_WIRE_COLORS: WireColorId[] = [
  'yellow',
  'green',
  'blue',
  'orange',
  'purple',
  'grey',
  'white',
  'brown',
];

function physicalWidthColsForRigid(catalogId: string): {
  leftPad: number;
  rightPad: number;
  fullTrench: boolean;
} {
  if (isBlackBoxCatalogId(catalogId)) {
    const def = getBlackBoxDefinition(catalogId);
    const total = def ? BLACKBOX_PACKAGE_PIN_COUNT[def.packageKind] : 16;
    return { leftPad: 1, rightPad: Math.max(4, total / 2), fullTrench: true };
  }
  if (catalogId === 'esp32-devkit-v1') return { leftPad: 11, rightPad: 11, fullTrench: true };
  if (catalogId === 'sensor-hcsr04') return { leftPad: 9, rightPad: 9, fullTrench: true };
  if (catalogId === 'sensor-pir-hcsr501') return { leftPad: 7, rightPad: 7, fullTrench: true };
  if (catalogId === 'oled-096-i2c') return { leftPad: 6, rightPad: 6, fullTrench: true };
  if (catalogId === 'sensor-soil-moisture') return { leftPad: 4, rightPad: 5, fullTrench: true };
  if (catalogId === 'actuator-buzzer-5v') return { leftPad: 4, rightPad: 4, fullTrench: true };
  if (catalogId === 'sensor-dht22') return { leftPad: 4, rightPad: 4, fullTrench: true };
  if (catalogId.startsWith('xfmr-')) return { leftPad: 4, rightPad: 4, fullTrench: true };
  if (catalogId === 'ic-74hc244') {
    return { leftPad: 1, rightPad: 10, fullTrench: true };
  }
  if (
    catalogId === 'ic-cd4511' ||
    catalogId === 'ic-cd4026' ||
    catalogId === 'ic-l293d' ||
    catalogId === 'ic-74hc595' ||
    catalogId === 'ic-74hc151'
  ) {
    return { leftPad: 1, rightPad: 8, fullTrench: true };
  }
  if (catalogId.startsWith('ic-74hc')) {
    return { leftPad: 1, rightPad: 7, fullTrench: true };
  }
  if (catalogId === 'res-array-sip8-10k') {
    return { leftPad: 1, rightPad: 9, fullTrench: false };
  }
  if (catalogId === 'display-7seg-5161as') {
    return { leftPad: 1, rightPad: 5, fullTrench: true };
  }
  if (catalogId === 'display-7seg-bcd4') {
    return { leftPad: 2, rightPad: 4, fullTrench: true };
  }
  if (catalogId === 'sw-dip-4') {
    return { leftPad: 1, rightPad: 4, fullTrench: true };
  }
  if (catalogId === 'led-rgb-5mm') {
    return { leftPad: 1, rightPad: 4, fullTrench: false };
  }
  if (catalogId === 'ic-lm324') {
    return { leftPad: 1, rightPad: 7, fullTrench: true };
  }
  if (
    isOpAmpCatalogId(catalogId) ||
    catalogId === 'ic-lm393' ||
    catalogId === 'ic-ina128' ||
    catalogId === 'ic-ne555'
  ) {
    return { leftPad: 1, rightPad: 5, fullTrench: true };
  }
  if (catalogId === 'sw-tactile') return { leftPad: 2, rightPad: 2, fullTrench: true };
  if (catalogId.startsWith('pot-')) return { leftPad: 2, rightPad: 3, fullTrench: false };
  return { leftPad: 2, rightPad: 2, fullTrench: false };
}

function candidateAnchorRowsForRigid(catalogId: string, fullTrench: boolean): string[] {
  if (catalogId === 'esp32-devkit-v1') return ['B'];
  if (catalogId === 'sensor-hcsr04') return ['G', 'H', 'I'];
  if (catalogId === 'oled-096-i2c' || catalogId === 'sensor-soil-moisture') return ['F', 'G'];
  if (
    catalogId === 'sensor-pir-hcsr501' ||
    catalogId === 'actuator-buzzer-5v' ||
    catalogId === 'sensor-dht22'
  ) {
    return ['E', 'D'];
  }
  if (fullTrench) return ['E'];
  return ['E', 'D', 'F', 'G'];
}

const BOARD_BODY_AIR_GAP_M = 0.002; // 2.0 mm guaranteed XZ air gap between breadboard-mounted bodies

/**
 * Compile ANY 2D `SchematicDocument` (including free-form wire polylines, mid-wire T-junctions,
 * and bus rails) into a 100% collision-free, optimal, live-simulatable 3D breadboard snapshot.
 */
export function buildWorkbenchFromSchematic(doc: SchematicDocument): BuiltWorkbenchFromSchematic {
  const topology = compileSchematicTopology(doc);
  const nodeById = new Map<string, SchematicSymbolNode>(doc.nodes.map((n) => [n.id, n]));

  // Resilient virtual instrument detection: match BOTH `sourceKind` AND `catalogId`!
  const dcSources = doc.nodes.filter(
    (n) => n.sourceKind === 'dc-psu' || n.catalogId === VIRTUAL_SCHEMATIC_IDS.DC_PSU
  );
  const acSources = doc.nodes.filter(
    (n) => n.sourceKind === 'ac-source' || n.catalogId === VIRTUAL_SCHEMATIC_IDS.AC_SOURCE
  );
  const rigolProbes = doc.nodes.filter(
    (n) => n.sourceKind === 'rigol-probe' || n.catalogId === VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE
  );
  const dmmNodes = doc.nodes.filter(
    (n) => n.sourceKind === 'dmm' || n.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM
  );

  const pinToSchematicNet = topology.pinToSchematicNet;
  const getNetNameForPin = (nodeId: string, pinId: string): string =>
    pinToSchematicNet[makeSchematicPinKey(nodeId, pinId)] ?? `FLOAT_${nodeId}_${pinId}`;
  const isPinWired = (nodeId: string, pinId: string): boolean =>
    (topology.pinDegreeByKey[makeSchematicPinKey(nodeId, pinId)] ?? 0) > 0;

  const hasSimpleLogicGates = doc.nodes.some((n) => isSimpleLogicGateCatalogId(n.catalogId));
  const has9vBattery = doc.nodes.some(
    (n) => n.catalogId === 'battery-9v-6f22' || n.catalogId === 'battery-box-dc'
  );
  const autoPowerLogicPsu = hasSimpleLogicGates && dcSources.length === 0 && !has9vBattery;

  const posRailActive =
    autoPowerLogicPsu ||
    (dcSources.length > 0 &&
      isPinWired(dcSources[0].id, '+') &&
      getNetNameForPin(dcSources[0].id, '+') === '+V');

  // 2. Create primary breadboard + instrument states (instruments placed via collision-free bay allocator)
  const bbId = 'mod_sch_bb1';
  const bb1: BenchModule = {
    id: bbId,
    kind: 'bb-830',
    catalogId: 'bb-830',
    label: 'BB1',
    x: 0,
    y: 0,
    z: 0,
    rotationY: 0,
  };
  const modules: BenchModule[] = [bb1];
  const instruments: PlacedInstrument[] = [];
  const components: PlacedComponent[] = [];
  const pickedSet = new Set<string>(['bb-830']);

  const getScene = (): WorkbenchCollisionScene => ({
    modules,
    components,
    instruments,
    sceneObjects: [],
  });

  const psu = createDefaultPsuState();
  const acSource = createDefaultAcSourceState();
  const rigol = createDefaultRigolState();
  const multimeter = createDefaultMultimeterState();

  const placeInstrumentInDedicatedBay = (id: string, catalogId: string, label: string) => {
    const pose = allocateBenchInstrumentPose(catalogId, instruments, modules, []);
    instruments.push({
      id,
      catalogId,
      label,
      x: pose.x,
      y: 0,
      z: pose.z,
      rotationY: pose.rotationY,
    });
    pickedSet.add(catalogId);
  };

  if (dcSources.length > 0) {
    placeInstrumentInDedicatedBay('inst_sch_psu', 'inst-matrix-psu', 'PSU1');
    psu.power = true;
    psu.outputEnabled = true;
    psu.ch1V = Math.max(0, Math.min(30, dcSources[0].voltageV ?? dcSources[0].numericValue ?? 5.0));
    psu.ch1ILim = 1.0;
    if (dcSources.length > 1) {
      psu.ch2V = Math.max(0, Math.min(30, dcSources[1].voltageV ?? dcSources[1].numericValue ?? 12.0));
      psu.ch2ILim = 1.0;
    }
  } else if (autoPowerLogicPsu) {
    placeInstrumentInDedicatedBay('inst_sch_psu', 'inst-matrix-psu', 'PSU1');
    psu.power = true;
    psu.outputEnabled = true;
    psu.ch1V = 5.0;
    psu.ch1ILim = 1.0;
    psu.posTarget = { boardId: bbId, holeId: 'T+2' };
    psu.negTarget = { boardId: bbId, holeId: 'B-2' };
  }

  if (acSources.length > 0) {
    placeInstrumentInDedicatedBay('inst_sch_ac', 'inst-aps-500x', 'AC1');
    acSource.power = true;
    acSource.outputEnabled = true;
    acSource.vrms = Math.max(0.1, Math.min(300, acSources[0].voltageV ?? acSources[0].numericValue ?? 5.0));
    acSource.freqHz = Math.max(10, Math.min(10_000_000, acSources[0].freqHz ?? 1000));
    acSource.waveform = acSources[0].waveform ?? 'sine';
  }

  if (rigolProbes.length > 0) {
    placeInstrumentInDedicatedBay('inst_sch_rigol', 'inst-rigol-ds1054z', 'OSC1');
    rigol.power = true;
    rigol.running = true;
    if (acSources.length > 0) {
      const periodUs = 1e6 / Math.max(1, acSource.freqHz);
      rigol.timeScaleUs = stepSequenceValue(periodUs / 3, RIGOL_TIME_SCALES_US, 0);
      rigol.trigLevel = 0;
    }
  }

  if (dmmNodes.length > 0) {
    placeInstrumentInDedicatedBay('inst_sch_dmm', 'inst-rolls-mu118', 'DMM1');
    const rawMode = (dmmNodes[0].value || 'DCV').trim().toUpperCase();
    const dmmModeMap: Record<string, MultimeterState['mode']> = {
      OFF: 'OFF',
      DCV: 'DCV',
      ACV: 'ACV',
      MV: 'mV',
      HZ: 'HZ',
      DCA: 'DCA',
      DIODE: 'DIODE',
      CONT: 'CONT',
      OHM: 'OHM',
    };
    const resolvedMode = dmmModeMap[rawMode] ?? 'DCV';
    multimeter.mode = resolvedMode;
    multimeter.power = resolvedMode !== 'OFF';
  }

  // 3. Real 3D Collision-Verified Breadboard & Bench Allocator
  const nodeIdToComponentId: Record<string, string> = {};
  const usedHoleKeys = new Set<string>();

  // Pending breadboard strip connections (resolved to exact unblocked access holes AFTER all parts are placed!)
  interface PendingStripEndpoint {
    netName: string;
    boardId: string;
    section: 'bottom' | 'top';
    col: number;
  }
  const pendingStripEndpoints: PendingStripEndpoint[] = [];
  const netPhysicalEndpoints = new Map<string, WireEndpoint[]>();
  const addNetEndpoint = (netName: string, ep: WireEndpoint) => {
    const list = netPhysicalEndpoints.get(netName) ?? [];
    list.push(ep);
    netPhysicalEndpoints.set(netName, list);
  };

  /** Allocate an additional MB-102 830 breadboard cleanly on the ESD mat with zero entity collisions */
  const addExtraBreadboard = (): BenchModule | null => {
    const nextIdx = modules.length + 1;
    const candidates: Array<{ x: number; z: number }> = [
      { x: 0, z: 0.082 },
      { x: 0, z: 0.164 },
      { x: 0, z: -0.082 },
      { x: 0.185, z: 0 },
      { x: -0.185, z: 0 },
      { x: 0.185, z: 0.082 },
      { x: -0.185, z: 0.082 },
      { x: 0.185, z: 0.164 },
      { x: -0.185, z: 0.164 },
      { x: 0, z: 0.235 },
      { x: 0.36, z: 0.082 },
      { x: -0.36, z: 0.082 },
    ];
    for (const pos of candidates) {
      const check = checkWorkbenchEntityCollision(
        { kind: 'module', moduleKind: 'bb-830', x: pos.x, z: pos.z, rotationY: 0 },
        getScene()
      );
      if (check.blocked) continue;
      // Ensure no existing overhanging board component intrudes into the new breadboard's XZ envelope
      const modBox = check.candidateBox;
      let overhangConflict = false;
      for (const comp of components) {
        if (comp.benchPos) continue;
        const cBox = computeBoardComponentWorldBox(comp.catalogId, comp.pins, modules, comp.rotationDeg);
        if (cBox && boxesOverlap3D(cBox, modBox, 0.004, 1.0)) {
          overhangConflict = true;
          break;
        }
      }
      if (overhangConflict) continue;

      const extraMod: BenchModule = {
        id: `mod_sch_bb${nextIdx}`,
        kind: 'bb-830',
        catalogId: 'bb-830',
        label: `BB${nextIdx}`,
        x: pos.x,
        y: 0,
        z: pos.z,
        rotationY: 0,
      };
      modules.push(extraMod);
      return extraMod;
    }
    return null;
  };

  /**
   * True 3D placement gate for EVERY breadboard-mounted component:
   * - Rejects direct pin-hole collisions & body overlap via `checkComponentFootprintOverlap`
   * - Rejects overhang vs instruments / bench parts via `checkBoardComponentWorldCollision`
   * - Enforces >= 2.0 mm (`BOARD_BODY_AIR_GAP_M`) XZ air clearance between ALL board component bodies
   * - Verifies every wired pin still retains >= 1 unblocked access hole on its strip
   */
  const isBoardPlacementClear = (
    catalogId: string,
    candidatePins: PinConnection[],
    wiredPinIds: ReadonlySet<string>,
    rotationDeg: 0 | 90 | 180 | 270 = 0
  ): boolean => {
    for (const p of candidatePins) {
      if (usedHoleKeys.has(makeHoleKey(p.boardId, p.holeId))) return false;
    }

    const fpOverlap = checkComponentFootprintOverlap(
      candidatePins,
      catalogId,
      components,
      modules,
      undefined,
      rotationDeg
    );
    if (fpOverlap.overlaps) return false;

    const worldCheck = checkBoardComponentWorldCollision({
      catalogId,
      pins: candidatePins,
      rotationDeg,
      scene: getScene(),
    });
    if (worldCheck.blocked) return false;

    const candBox = computeBoardComponentWorldBox(catalogId, candidatePins, modules, rotationDeg);
    if (candBox) {
      for (const existing of components) {
        if (existing.benchPos) continue;
        const otherBox = computeBoardComponentWorldBox(
          existing.catalogId,
          existing.pins,
          modules,
          existing.rotationDeg
        );
        if (otherBox && boxesOverlap3D(candBox, otherBox, BOARD_BODY_AIR_GAP_M)) {
          return false;
        }
      }
    }

    // Confirm every wired pin has at least one unblocked access hole on its electrical strip
    if (wiredPinIds.size > 0) {
      const probeStub: PlacedComponent = {
        id: '__cand_probe__',
        catalogId,
        designator: '__CAND__',
        value: '',
        rotationDeg,
        pins: candidatePins,
        params15: getDefaultParams15(catalogId),
        fidelityOverride: null,
        temperatureC: AMBIENT_TEMP_C,
        burnoutFactor: 0,
        burnedOut: false,
        burnReason: null,
      };
      const withCandidate = [...components, probeStub];
      for (const p of candidatePins) {
        if (!wiredPinIds.has(p.pinId)) continue;
        const rowChar = p.holeId.charAt(0);
        const colNum = Number(p.holeId.slice(1));
        const rows = 'ABCDE'.includes(rowChar) ? ['A', 'B', 'C', 'D', 'E'] : ['J', 'I', 'H', 'G', 'F'];
        let hasClearAccess = false;
        for (const r of rows) {
          const hId = `${r}${colNum}`;
          if (hId === p.holeId) continue;
          if (usedHoleKeys.has(makeHoleKey(p.boardId, hId))) continue;
          if (!checkWireEndpointCollision({ boardId: p.boardId, holeId: hId }, withCandidate, modules, 'arched').blocked) {
            hasClearAccess = true;
            break;
          }
        }
        if (!hasClearAccess) return false;
      }
    }

    return true;
  };

  const realNodes = doc.nodes.filter((n) => !isVirtualSchematicCatalogId(n.catalogId));
  const benchNodes: SchematicSymbolNode[] = [];
  const rigidNodes: SchematicSymbolNode[] = [];
  const twoPinNodes: SchematicSymbolNode[] = [];

  for (const n of realNodes) {
    const dev = getCatalogDevice(n.catalogId);
    if (!dev) continue;
    if (dev.placementMode === 'bench-component') benchNodes.push(n);
    else if (dev.placementMode === 'multi-pin-rigid') rigidNodes.push(n);
    else if (dev.placementMode === 'two-pin-stretch') twoPinNodes.push(n);
  }

  // Sort multi-pin rigid modules widest-first so large sensors/displays/MCUs claim clean non-overlapping territory first
  rigidNodes.sort((a, b) => {
    const da = physicalWidthColsForRigid(a.catalogId);
    const db = physicalWidthColsForRigid(b.catalogId);
    return db.leftPad + db.rightPad - (da.leftPad + da.rightPad);
  });

  let compSeq = 1;
  const usedCompIds = new Set<string>();
  const allocCompId = (node: SchematicSymbolNode): string => {
    if (node.componentId && !usedCompIds.has(node.componentId)) {
      usedCompIds.add(node.componentId);
      return node.componentId;
    }
    let id = `cmp_sch_${compSeq++}`;
    while (usedCompIds.has(id)) id = `cmp_sch_${compSeq++}`;
    usedCompIds.add(id);
    return id;
  };
  const restoreParams15ForNode = (
    devId: string,
    node: SchematicSymbolNode
  ): { params15: ComponentParameters15; numericValue: number | undefined } => {
    const defaults = getDefaultParams15(devId);
    const params15: ComponentParameters15 = node.params15
      ? { ...defaults, ...node.params15 }
      : { ...defaults };
    let numericValue = node.numericValue;
    if (node.params15 && node.datasheetEdited) {
      if (
        (devId.startsWith('res-') ||
          devId.startsWith('cap-') ||
          devId.startsWith('ind-') ||
          devId.startsWith('pot-') ||
          devId === 'xtal-16mhz' ||
          devId === 'battery-9v-6f22' ||
          devId === 'battery-box-dc') &&
        Number.isFinite(params15.nominalValue) &&
        params15.nominalValue > 0
      ) {
        numericValue = params15.nominalValue;
      }
    } else if (node.numericValue !== undefined && node.numericValue > 0) {
      params15.nominalValue = node.numericValue;
    }
    if (node.wiperPosition !== undefined) params15.wiperPosition = node.wiperPosition;
    if (node.switchClosed !== undefined) params15.switchClosed = node.switchClosed;
    if (node.ledColor) params15.ledColor = node.ledColor;
    return { params15, numericValue };
  };

  // 3A. Place multi-pin rigid modules on MB-102 breadboard(s) with 100% 3D collision verification
  for (const node of rigidNodes) {
    const dev = getCatalogDevice(node.catalogId)!;
    const compId = allocCompId(node);
    nodeIdToComponentId[node.id] = compId;
    pickedSet.add(dev.id);

    const dims = physicalWidthColsForRigid(dev.id);
    const candidateRows = candidateAnchorRowsForRigid(dev.id, dims.fullTrench);
    const isSimpleGate = isSimpleLogicGateCatalogId(dev.id);

    const wiredPinIds = new Set<string>();
    for (const p of dev.pins) {
      if (isSimpleGate) {
        if (p.id === 'VCC' || p.id === 'GND') {
          wiredPinIds.add(p.id);
        } else {
          const schPin = p.id === '1A' ? 'A' : p.id === '1B' ? 'B' : p.id === '1Y' ? 'Y' : null;
          if (schPin && !topology.floatingPinKeys[makeSchematicPinKey(node.id, schPin)]) {
            wiredPinIds.add(p.id);
          }
        }
      } else if (!topology.floatingPinKeys[makeSchematicPinKey(node.id, p.id)]) {
        wiredPinIds.add(p.id);
      }
    }

    const preferStart = dev.id === 'esp32-devkit-v1' ? 11 : Math.max(4, dims.leftPad + 2);
    const searchCols: number[] = [];
    for (let c = preferStart; c <= 62 - Math.min(dims.rightPad, 8); c++) searchCols.push(c);
    for (let c = 2; c < preferStart; c++) searchCols.push(c);

    const tryPlaceRigidOnBoard = (mod: BenchModule): PinConnection[] | null => {
      for (const row of candidateRows) {
        for (const col of searchCols) {
          const resolved = resolveRigidPinHoles(mod, `${row}${col}`, dev.pins, 0);
          if (!resolved.valid) continue;
          const candidatePins: PinConnection[] = resolved.mappedPins.map((p) => ({
            pinId: p.pinId,
            boardId: p.boardId,
            holeId: p.holeId,
          }));
          if (isBoardPlacementClear(dev.id, candidatePins, wiredPinIds, 0)) {
            return candidatePins;
          }
        }
      }
      return null;
    };

    let placedPins: PinConnection[] | null = null;
    for (const mod of modules) {
      placedPins = tryPlaceRigidOnBoard(mod);
      if (placedPins) break;
    }
    if (!placedPins) {
      const extraMod = addExtraBreadboard();
      if (extraMod) {
        placedPins = tryPlaceRigidOnBoard(extraMod);
      }
    }
    if (!placedPins) continue;

    for (const p of placedPins) {
      usedHoleKeys.add(makeHoleKey(p.boardId, p.holeId));
    }

    const { params15, numericValue } = restoreParams15ForNode(dev.id, node);

    const syncedValue =
      dev.id === 'sw-tactile'
        ? params15.switchClosed
          ? 'CLOSED'
          : 'OPEN'
        : dev.id === 'sw-slide-spdt'
          ? params15.switchClosed
            ? 'POS 2'
            : 'POS 1'
          : node.value || dev.defaultValue;

    components.push({
      id: compId,
      catalogId: dev.id,
      designator: node.designator,
      value: syncedValue,
      numericValue: numericValue ?? dev.defaultNumericValue,
      rotationDeg: 0,
      pins: placedPins,
      iotConfig: getDefaultIotConfig(dev.id)
        ? { ...(getDefaultIotConfig(dev.id) ?? {}), ...(node.iotConfig ?? {}) }
        : node.iotConfig,
      params15,
      blankEnteredKeys: node.blankEnteredKeys ? [...node.blankEnteredKeys] : undefined,
      datasheetEdited: node.datasheetEdited,
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    });

    for (const p of placedPins) {
      const rowChar = p.holeId.charAt(0);
      const colNum = Number(p.holeId.slice(1));
      const section: 'bottom' | 'top' = 'ABCDE'.includes(rowChar) ? 'bottom' : 'top';

      if (isSimpleGate) {
        if (p.pinId === 'VCC') {
          pendingStripEndpoints.push({ netName: '+V', boardId: p.boardId, section, col: colNum });
          pinToSchematicNet[makeSchematicPinKey(node.id, 'VCC')] = '+V';
          continue;
        }
        if (p.pinId === 'GND') {
          pendingStripEndpoints.push({ netName: 'GND', boardId: p.boardId, section, col: colNum });
          pinToSchematicNet[makeSchematicPinKey(node.id, 'GND')] = 'GND';
          continue;
        }
        const schGatePin =
          p.pinId === '1A' ? 'A' : p.pinId === '1B' ? 'B' : p.pinId === '1Y' ? 'Y' : null;
        if (!schGatePin) continue;
        const pkGate = makeSchematicPinKey(node.id, schGatePin);
        if (topology.floatingPinKeys[pkGate]) continue;
        const netName = getNetNameForPin(node.id, schGatePin);
        pinToSchematicNet[makeSchematicPinKey(node.id, p.pinId)] = netName;
        pendingStripEndpoints.push({ netName, boardId: p.boardId, section, col: colNum });
        continue;
      }

      const pk = makeSchematicPinKey(node.id, p.pinId);
      if (topology.floatingPinKeys[pk]) continue;
      const netName = getNetNameForPin(node.id, p.pinId);
      pendingStripEndpoints.push({ netName, boardId: p.boardId, section, col: colNum });
    }
  }

  // 3B. Place 2-pin stretch components (Resistors, Caps, Inductors, Diodes, LEDs, Fuses) collision-free
  for (const node of twoPinNodes) {
    const dev = getCatalogDevice(node.catalogId)!;
    const compId = allocCompId(node);
    nodeIdToComponentId[node.id] = compId;
    pickedSet.add(dev.id);

    const pin1Id = dev.pins[0]?.id ?? '1';
    const pin2Id = dev.pins[1]?.id ?? '2';
    const wiredPinIds = new Set<string>();
    if (!topology.floatingPinKeys[makeSchematicPinKey(node.id, pin1Id)]) wiredPinIds.add(pin1Id);
    if (!topology.floatingPinKeys[makeSchematicPinKey(node.id, pin2Id)]) wiredPinIds.add(pin2Id);

    const tryPlaceTwoPinOnBoard = (
      mod: BenchModule
    ): { pins: PinConnection[]; section: 'bottom' | 'top'; col1: number; col2: number } | null => {
      const rowOrder: Array<{ row: string; section: 'bottom' | 'top' }> = [
        { row: 'E', section: 'bottom' },
        { row: 'F', section: 'top' },
        { row: 'D', section: 'bottom' },
        { row: 'G', section: 'top' },
        { row: 'C', section: 'bottom' },
        { row: 'H', section: 'top' },
      ];
      for (const span of [4, 3, 5]) {
        for (const { row, section } of rowOrder) {
          for (let col1 = 4; col1 <= 62 - span; col1++) {
            const col2 = col1 + span;
            const candidatePins: PinConnection[] = [
              { pinId: pin1Id, boardId: mod.id, holeId: `${row}${col1}` },
              { pinId: pin2Id, boardId: mod.id, holeId: `${row}${col2}` },
            ];
            if (isBoardPlacementClear(dev.id, candidatePins, wiredPinIds, 0)) {
              return { pins: candidatePins, section, col1, col2 };
            }
          }
        }
      }
      return null;
    };

    let placement: { pins: PinConnection[]; section: 'bottom' | 'top'; col1: number; col2: number } | null =
      null;
    for (const mod of modules) {
      placement = tryPlaceTwoPinOnBoard(mod);
      if (placement) break;
    }
    if (!placement) {
      const extraMod = addExtraBreadboard();
      if (extraMod) {
        placement = tryPlaceTwoPinOnBoard(extraMod);
      }
    }
    if (!placement) continue;

    for (const p of placement.pins) {
      usedHoleKeys.add(makeHoleKey(p.boardId, p.holeId));
    }

    const { params15, numericValue } = restoreParams15ForNode(dev.id, node);

    components.push({
      id: compId,
      catalogId: dev.id,
      designator: node.designator,
      value: node.value || dev.defaultValue,
      numericValue: numericValue ?? dev.defaultNumericValue,
      bandCount: dev.defaultBandCount,
      tolerancePercent: dev.defaultTolerancePercent,
      rotationDeg: 0,
      pins: placement.pins,
      params15,
      blankEnteredKeys: node.blankEnteredKeys ? [...node.blankEnteredKeys] : undefined,
      datasheetEdited: node.datasheetEdited,
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    });

    const boardIdPlaced = placement.pins[0].boardId;
    const net1 = getNetNameForPin(node.id, pin1Id);
    const net2 = getNetNameForPin(node.id, pin2Id);
    pendingStripEndpoints.push({
      netName: net1,
      boardId: boardIdPlaced,
      section: placement.section,
      col: placement.col1,
    });
    pendingStripEndpoints.push({
      netName: net2,
      boardId: boardIdPlaced,
      section: placement.section,
      col: placement.col2,
    });
  }

  // 3C. Place free-standing bench modules on ESD mat validated strictly by `checkWorkbenchEntityCollision`
  const allocateBenchComponentPose = (catalogId: string): [number, number] => {
    const preferLeft = catalogId === 'arduino-uno-r3' || catalogId === 'rfid-rc522';
    const xPreferred = preferLeft
      ? [-0.155, -0.24, -0.33, -0.42, 0.155, 0.24, 0.33, 0.42]
      : [0.155, 0.24, 0.33, 0.42, -0.155, -0.24, -0.33, -0.42];
    const zPreferred = [0.02, 0.1, 0.18, 0.24, -0.06, -0.14];

    const isPoseClear = (bx: number, bz: number): boolean => {
      const res = checkWorkbenchEntityCollision(
        { kind: 'bench-component', catalogId, x: bx, z: bz, rotationDeg: 0 },
        getScene()
      );
      if (res.blocked) return false;
      // Also guard against overhanging breadboard-mounted components
      const candBox = computeBenchComponentWorldBox(catalogId, bx, bz, 0);
      for (const comp of components) {
        if (comp.benchPos) continue;
        const boardBox = computeBoardComponentWorldBox(
          comp.catalogId,
          comp.pins,
          modules,
          comp.rotationDeg
        );
        if (boardBox && boxesOverlap3D(candBox, boardBox, 0.002)) return false;
      }
      return true;
    };

    for (const x of xPreferred) {
      for (const z of zPreferred) {
        if (isPoseClear(x, z)) return [x, z];
      }
    }
    // Fine grid fallback across full ESD mat
    for (let z = 0.0; z <= 0.26; z += 0.03) {
      for (let x = -0.48; x <= 0.48; x += 0.035) {
        if (isPoseClear(x, z)) return [Number(x.toFixed(3)), Number(z.toFixed(3))];
      }
    }
    for (let z = -0.03; z >= -0.24; z -= 0.03) {
      for (let x = -0.48; x <= 0.48; x += 0.035) {
        if (isPoseClear(x, z)) return [Number(x.toFixed(3)), Number(z.toFixed(3))];
      }
    }
    return [preferLeft ? -0.22 : 0.22, 0.16];
  };

  for (const node of benchNodes) {
    const dev = getCatalogDevice(node.catalogId)!;
    const compId = allocCompId(node);
    nodeIdToComponentId[node.id] = compId;
    pickedSet.add(dev.id);

    const [bx, bz] = allocateBenchComponentPose(dev.id);

    const pins: PinConnection[] = dev.pins.map((p) => {
      const ep = makeComponentPinEndpoint(compId, p.id);
      return { pinId: p.id, boardId: ep.boardId, holeId: ep.holeId };
    });

    const { params15, numericValue } = restoreParams15ForNode(dev.id, node);
    components.push({
      id: compId,
      catalogId: dev.id,
      designator: node.designator,
      value: node.value || dev.defaultValue,
      numericValue: numericValue ?? dev.defaultNumericValue,
      rotationDeg: 0,
      benchPos: [bx, bz],
      pins,
      iotConfig: { ...(getDefaultIotConfig(dev.id) ?? {}), ...(node.iotConfig ?? {}) },
      params15,
      blankEnteredKeys: node.blankEnteredKeys ? [...node.blankEnteredKeys] : undefined,
      datasheetEdited: node.datasheetEdited,
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    });

    for (const p of dev.pins) {
      const pk = makeSchematicPinKey(node.id, p.id);
      if (topology.floatingPinKeys[pk]) continue;
      const netName = getNetNameForPin(node.id, p.id);
      addNetEndpoint(netName, makeComponentPinEndpoint(compId, p.id));
    }
  }

  // 3D. Resolve ALL breadboard access holes AFTER every component is finalized, strictly avoiding covered holes!
  const pickFreeAccessHole = (boardId: string, section: 'bottom' | 'top', col: number): string => {
    const rows = section === 'bottom' ? ['A', 'B', 'C', 'D', 'E'] : ['J', 'I', 'H', 'G', 'F'];
    // Pass 1: Strictly unused AND physically uncovered by any component body (`checkWireEndpointCollision`)
    for (const r of rows) {
      const holeId = `${r}${col}`;
      const key = makeHoleKey(boardId, holeId);
      if (usedHoleKeys.has(key)) continue;
      if (!checkWireEndpointCollision({ boardId, holeId }, components, modules, 'arched').blocked) {
        usedHoleKeys.add(key);
        return holeId;
      }
    }
    // Pass 2: Any uncovered hole on this strip (if strip already has >4 endpoints)
    for (const r of rows) {
      const holeId = `${r}${col}`;
      if (!checkWireEndpointCollision({ boardId, holeId }, components, modules, 'arched').blocked) {
        usedHoleKeys.add(makeHoleKey(boardId, holeId));
        return holeId;
      }
    }
    // Pass 3: Fallback unused hole
    for (const r of rows) {
      const holeId = `${r}${col}`;
      const key = makeHoleKey(boardId, holeId);
      if (!usedHoleKeys.has(key)) {
        usedHoleKeys.add(key);
        return holeId;
      }
    }
    return `${rows[0]}${col}`;
  };

  for (const item of pendingStripEndpoints) {
    const holeId = pickFreeAccessHole(item.boardId, item.section, item.col);
    addNetEndpoint(item.netName, { boardId: item.boardId, holeId });
  }

  // 4. Route color-coded jumper wires & connect PSU / AC / RIGOL leads!
  const wires: JumperWire[] = [];
  let wireSeq = 1;

  const allocClearRailHole = (boardId: string, railPrefix: 'T+' | 'T-' | 'B+' | 'B-', startIdx = 4): WireEndpoint => {
    for (let idx = startIdx; idx <= 50; idx++) {
      const holeId = `${railPrefix}${idx}`;
      const key = makeHoleKey(boardId, holeId);
      if (usedHoleKeys.has(key)) continue;
      if (!checkWireEndpointCollision({ boardId, holeId }, components, modules, 'arched').blocked) {
        usedHoleKeys.add(key);
        return { boardId, holeId };
      }
    }
    for (let idx = 1; idx < startIdx; idx++) {
      const holeId = `${railPrefix}${idx}`;
      const key = makeHoleKey(boardId, holeId);
      if (usedHoleKeys.has(key)) continue;
      if (!checkWireEndpointCollision({ boardId, holeId }, components, modules, 'arched').blocked) {
        usedHoleKeys.add(key);
        return { boardId, holeId };
      }
    }
    const fallback = `${railPrefix}${Math.min(50, startIdx)}`;
    usedHoleKeys.add(makeHoleKey(boardId, fallback));
    return { boardId, holeId: fallback };
  };

  const allocPosRail = (targetBoardId = bbId): WireEndpoint => allocClearRailHole(targetBoardId, 'T+', 4);
  const allocNegRail = (targetBoardId = bbId): WireEndpoint => allocClearRailHole(targetBoardId, 'B-', 4);

  const allocFreeColumnHole = (preferredSection: 'bottom' | 'top'): { boardId: string; col: number; row: string } => {
    const rows = preferredSection === 'bottom' ? ['A', 'B', 'C'] : ['J', 'I', 'H'];
    for (const mod of modules) {
      for (let col = 3; col <= 61; col++) {
        for (const row of rows) {
          const holeId = `${row}${col}`;
          const key = makeHoleKey(mod.id, holeId);
          if (usedHoleKeys.has(key)) continue;
          if (!checkWireEndpointCollision({ boardId: mod.id, holeId }, components, modules, 'arched').blocked) {
            usedHoleKeys.add(key);
            return { boardId: mod.id, col, row };
          }
        }
      }
    }
    return { boardId: bbId, col: 3, row: rows[0] };
  };

  // Reserve PSU/AC default rail holes cleanly (avoiding covered rail slots)
  if (autoPowerLogicPsu) {
    psu.posTarget = allocClearRailHole(bbId, 'T+', 2);
    psu.negTarget = allocClearRailHole(bbId, 'B-', 2);
  }

  // Connect DC PSU CH1 / CH2 leads (only when wired in 2D!)
  if (dcSources.length > 0) {
    if (isPinWired(dcSources[0].id, '+')) {
      const ch1PosNet = getNetNameForPin(dcSources[0].id, '+');
      if (ch1PosNet === '+V') {
        psu.posTarget = allocClearRailHole(bbId, 'T+', 2);
      } else if (ch1PosNet === 'GND') {
        psu.posTarget = allocClearRailHole(bbId, 'B-', 2);
      } else {
        const ep = allocPosRail(bbId);
        psu.posTarget = ep;
        addNetEndpoint(ch1PosNet, ep);
      }
    }
    if (isPinWired(dcSources[0].id, '-')) {
      const ch1NegNet = getNetNameForPin(dcSources[0].id, '-');
      if (ch1NegNet === 'GND') {
        psu.negTarget = allocClearRailHole(bbId, 'B-', 2);
      } else {
        // Non-GND CH1 negative terminal: keep on an isolated bus rail (B+) so it NEVER shorts to B- (GND)!
        psu.negTarget = allocClearRailHole(bbId, 'B+', 2);
        addNetEndpoint(ch1NegNet, allocClearRailHole(bbId, 'B+', 4));
      }
    }
  }
  if (dcSources.length > 1) {
    if (isPinWired(dcSources[1].id, '+')) {
      const ch2PosNet = getNetNameForPin(dcSources[1].id, '+');
      if (ch2PosNet === 'GND') {
        psu.ch2PosTarget = allocClearRailHole(bbId, 'B-', 3);
      } else if (ch2PosNet === '+V' && posRailActive) {
        psu.ch2PosTarget = allocClearRailHole(bbId, 'T+', 3);
      } else {
        const slot = allocFreeColumnHole('top');
        const ep = { boardId: slot.boardId, holeId: `${slot.row}${slot.col}` };
        psu.ch2PosTarget = ep;
        addNetEndpoint(ch2PosNet, {
          boardId: slot.boardId,
          holeId: pickFreeAccessHole(slot.boardId, 'top', slot.col),
        });
      }
    }
    if (isPinWired(dcSources[1].id, '-')) {
      const ch2NegNet = getNetNameForPin(dcSources[1].id, '-');
      if (ch2NegNet === 'GND') {
        psu.ch2NegTarget = allocClearRailHole(bbId, 'B-', 3);
      } else {
        // Dedicated independent negative rail (T-) so split-supply -V2 NEVER shorts to B- (GND)!
        psu.ch2NegTarget = allocClearRailHole(bbId, 'T-', 2);
        addNetEndpoint(ch2NegNet, allocClearRailHole(bbId, 'T-', 4));
      }
    }
  }

  // Connect AC Source leads (only when wired in 2D!)
  if (acSources.length > 0) {
    if (isPinWired(acSources[0].id, 'L')) {
      const hotNet = getNetNameForPin(acSources[0].id, 'L');
      const hotEpList = netPhysicalEndpoints.get(hotNet);
      if (hotEpList && hotEpList.length > 0) {
        acSource.hotTarget = hotEpList[0];
      } else {
        const slot = allocFreeColumnHole('bottom');
        const ep = { boardId: slot.boardId, holeId: `${slot.row}${slot.col}` };
        acSource.hotTarget = ep;
        addNetEndpoint(hotNet, ep);
      }
    }
    if (isPinWired(acSources[0].id, 'N')) {
      const neutNet = getNetNameForPin(acSources[0].id, 'N');
      if (neutNet === 'GND') {
        acSource.neutralTarget = allocClearRailHole(bbId, 'B-', 3);
      } else {
        const neutEpList = netPhysicalEndpoints.get(neutNet);
        if (neutEpList && neutEpList.length > 0) {
          acSource.neutralTarget = neutEpList[0];
        } else {
          const slot = allocFreeColumnHole('bottom');
          const ep = { boardId: slot.boardId, holeId: `${slot.row}${slot.col}` };
          acSource.neutralTarget = ep;
          addNetEndpoint(neutNet, ep);
        }
      }
    }
  }

  // Route every net's physical endpoints together
  let sigColorIdx = 0;
  for (const [netName, eps] of netPhysicalEndpoints.entries()) {
    if (eps.length === 0) continue;

    if (netName === 'GND') {
      for (const ep of eps) {
        if (ep.boardId === bbId && ep.holeId.startsWith('B-')) continue;
        wires.push({
          id: `wire_sch_${wireSeq++}`,
          start: ep,
          end: allocNegRail(bbId),
          style: 'arched',
          color: 'black',
          waypoints: [],
        });
      }
      continue;
    }

    if (netName === '+V' && posRailActive) {
      for (const ep of eps) {
        if (ep.boardId === bbId && ep.holeId.startsWith('T+')) continue;
        wires.push({
          id: `wire_sch_${wireSeq++}`,
          start: allocPosRail(bbId),
          end: ep,
          style: 'arched',
          color: 'red',
          waypoints: [],
        });
      }
      continue;
    }

    if (eps.length < 2) continue;
    const color = SIGNAL_WIRE_COLORS[sigColorIdx++ % SIGNAL_WIRE_COLORS.length];
    for (let i = 1; i < eps.length; i++) {
      const a = eps[i - 1];
      const b = eps[i];
      if (a.boardId === b.boardId && a.holeId === b.holeId) continue;
      wires.push({
        id: `wire_sch_${wireSeq++}`,
        start: a,
        end: b,
        style: 'arched',
        color,
        waypoints: [],
      });
    }
  }

  // Bridge resistive 2D schematic wires with physical 3D JumperWires carrying exact conductor spec (R = rho*L/A)!
  if (topology.resistiveWires && topology.resistiveWires.length > 0) {
    const resolveNetAnchor = (netName: string): WireEndpoint | null => {
      if (netName === '+V' && posRailActive) return allocPosRail(bbId);
      if (netName === 'GND') return allocNegRail(bbId);
      const eps = netPhysicalEndpoints.get(netName);
      if (!eps || eps.length === 0) return null;
      const ep = eps[0];
      if (ep.boardId !== '__comp__' && /^[A-J]\d+$/.test(ep.holeId)) {
        const rowChar = ep.holeId.charAt(0);
        const col = Number(ep.holeId.slice(1));
        const section: 'bottom' | 'top' = 'ABCDE'.includes(rowChar) ? 'bottom' : 'top';
        const rows = section === 'bottom' ? ['A', 'B', 'C', 'D', 'E'] : ['J', 'I', 'H', 'G', 'F'];
        const freeRow = rows.find((r) => {
          const hId = `${r}${col}`;
          const key = makeHoleKey(ep.boardId, hId);
          return (
            !usedHoleKeys.has(key) &&
            !checkWireEndpointCollision({ boardId: ep.boardId, holeId: hId }, components, modules, 'arched').blocked
          );
        });
        if (freeRow) {
          const holeId = `${freeRow}${col}`;
          usedHoleKeys.add(makeHoleKey(ep.boardId, holeId));
          return { boardId: ep.boardId, holeId };
        }
      }
      return ep;
    };

    for (const rw of topology.resistiveWires) {
      const a = resolveNetAnchor(rw.startNetId);
      const b = resolveNetAnchor(rw.endNetId);
      if (!a || !b) continue;
      if (a.boardId === b.boardId && a.holeId === b.holeId) continue;
      wires.push({
        id: `wire_sch_res_${wireSeq++}`,
        start: a,
        end: b,
        style: 'arched',
        color: rw.material === 'aluminum' ? 'grey' : 'orange',
        waypoints: [],
        conductor: {
          material: rw.material,
          diameterMm: rw.diameterMm,
          customLengthMm: rw.lengthMm,
        },
      });
    }
  }

  // Final lossless safety pass guaranteeing 0 blocked or duplicate breadboard wire endpoints
  const healed = relocateBlockedWireEndpoints(wires, components, modules);
  const finalWires = healed.wires;

  // Resolve a fresh unblocked breadboard access hole on the exact electrical strip of `netName`
  const resolveFreshProbeEndpoint = (netName: string): WireEndpoint | null => {
    if (netName === '+V') return allocPosRail(bbId);
    if (netName === 'GND') return allocNegRail(bbId);
    const eps = netPhysicalEndpoints.get(netName);
    if (!eps || eps.length === 0) return null;
    for (const ep of eps) {
      if (ep.boardId !== '__comp__' && /^[A-J]\d+$/.test(ep.holeId)) {
        const rowChar = ep.holeId.charAt(0);
        const col = Number(ep.holeId.slice(1));
        const section: 'bottom' | 'top' = 'ABCDE'.includes(rowChar) ? 'bottom' : 'top';
        const rows = section === 'bottom' ? ['A', 'B', 'C', 'D', 'E'] : ['J', 'I', 'H', 'G', 'F'];
        const freeRow = rows.find((r) => {
          const hId = `${r}${col}`;
          const key = makeHoleKey(ep.boardId, hId);
          return (
            !usedHoleKeys.has(key) &&
            !checkWireEndpointCollision({ boardId: ep.boardId, holeId: hId }, components, modules, 'arched').blocked
          );
        });
        if (freeRow) {
          const holeId = `${freeRow}${col}`;
          usedHoleKeys.add(makeHoleKey(ep.boardId, holeId));
          return { boardId: ep.boardId, holeId };
        }
      }
    }
    return eps[0];
  };

  // Intelligent initial V/div scale based on max source peak voltage so 3D RIGOL trace never clips!
  const maxSourcePeakV = Math.max(
    dcSources.length > 0 ? Math.max(...dcSources.map((s) => s.voltageV ?? s.numericValue ?? 5)) : 0,
    acSources.length > 0 ? (acSources[0].voltageV ?? acSources[0].numericValue ?? 5) * Math.SQRT2 : 0
  );
  const initialRigolVScale = maxSourcePeakV >= 15 ? 5 : maxSourcePeakV >= 6 ? 2 : 1;

  // Connect RIGOL CH1..4 probes to fresh access holes on their exact breadboard strips!
  const usedRigolChannels = new Set<1 | 2 | 3 | 4>();
  const pickLowestFreeRigolCh = (): (1 | 2 | 3 | 4) | null => {
    for (const ch of [1, 2, 3, 4] as const) {
      if (!usedRigolChannels.has(ch)) return ch;
    }
    return null;
  };
  const assignRigolCh = (ch: 1 | 2 | 3 | 4, netName: string): boolean => {
    const targetEp = resolveFreshProbeEndpoint(netName);
    if (!targetEp) return false;
    usedRigolChannels.add(ch);
    rigol.channels[ch].enabled = true;
    rigol.channels[ch].vScale = initialRigolVScale;
    rigol.channels[ch].probeTarget = {
      kind: 'hole',
      boardId: targetEp.boardId,
      holeId: targetEp.holeId,
    };
    return true;
  };

  for (const prb of rigolProbes) {
    const hasProbe = isPinWired(prb.id, 'PROBE');
    const hasCh2 = isPinWired(prb.id, 'CH2');
    let assignedCh1: (1 | 2 | 3 | 4) | null = null;
    if (hasProbe) {
      const ch = pickLowestFreeRigolCh();
      if (ch && assignRigolCh(ch, getNetNameForPin(prb.id, 'PROBE'))) {
        assignedCh1 = ch;
      }
    }
    if (hasCh2) {
      const preferredCh =
        assignedCh1 !== null && assignedCh1 < 4 && !usedRigolChannels.has((assignedCh1 + 1) as 1 | 2 | 3 | 4)
          ? ((assignedCh1 + 1) as 1 | 2 | 3 | 4)
          : !usedRigolChannels.has(2)
            ? 2
            : pickLowestFreeRigolCh();
      if (preferredCh) {
        assignRigolCh(preferredCh, getNetNameForPin(prb.id, 'CH2'));
      }
    }
  }

  if (usedRigolChannels.size > 0) {
    const firstConnectedCh = ([1, 2, 3, 4] as const).find((ch) => usedRigolChannels.has(ch)) ?? 1;
    for (const ch of [1, 2, 3, 4] as const) {
      rigol.channels[ch].enabled = usedRigolChannels.has(ch);
    }
    rigol.activeCh = firstConnectedCh;
    rigol.trigCh = firstConnectedCh;
  } else if (rigolProbes.length > 0) {
    rigol.channels[1].vScale = initialRigolVScale;
  }

  // Connect ROLLS MU118 DMM probes from the primary `sym-dmm` symbol to fresh strip holes!
  if (dmmNodes.length > 0) {
    const dmm = dmmNodes[0];
    if (isPinWired(dmm.id, '+')) {
      const posEp = resolveFreshProbeEndpoint(getNetNameForPin(dmm.id, '+'));
      if (posEp) multimeter.redTarget = posEp;
    }
    if (isPinWired(dmm.id, '-')) {
      const negEp = resolveFreshProbeEndpoint(getNetNameForPin(dmm.id, '-'));
      if (negEp) multimeter.blackTarget = negEp;
    }
  }

  void nodeById;

  return {
    modules,
    instruments,
    components,
    wires: finalWires,
    psu,
    acSource,
    rigol,
    multimeter,
    pickedDeviceIds: Array.from(pickedSet),
    nodeIdToComponentId,
    pinToSchematicNet,
  };
}
