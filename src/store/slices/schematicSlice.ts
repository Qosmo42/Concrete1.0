/**
 * CircuitLoft — Phase 9 Bidirectional 2D Schematic CAD Studio Slice
 *
 * Uses `schematicBridge` (zero static runtime import of `src/core/schematic/`)
 * so Rollup keeps the entire `schematic-studio` chunk 100% lazy and unpreloaded!
 */

import { getCatalogDevice, getDefaultIotConfig, getDefaultParams15 } from '../../core/catalog';
import {
  formatEngineeringValue,
  formatResistance,
  parseEngineeringValue,
  parseResistanceInput,
} from '../../core/colorCodes';
import type { LedColorId } from '../../core/contracts';
import type {
  PSpiceAnalysisResult,
  PSpiceProfileConfig,
  SchematicDocument,
  SchematicProbeMarker,
  SchematicSimOverlay,
  SchematicSymbolNode,
  SchematicTextAnnotation,
  SchematicWireEdge,
} from '../../core/schematic';
import { createEmptySimulationResult } from '../../core/simulation';
import { nextUid, pushHistory, recomputeNetlist } from '../helpers/benchHelpers';
import { getSchematicRuntime } from '../helpers/schematicBridge';
import {
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
  type StudioSliceCreator,
  type StudioStoreState,
} from '../helpers/storeTypes';

const SCHEMATIC_GRID_PX = 20;

const DEFAULT_PROBE_COLORS = [
  '#facc15',
  '#22d3ee',
  '#c084fc',
  '#4ade80',
  '#fb923c',
  '#f472b6',
  '#38bdf8',
  '#a3e635',
] as const;

function createDefaultProfile(): PSpiceProfileConfig {
  return {
    kind: 'transient',
    sweepSourceId: null,
    dcStartV: 0,
    dcStopV: 12,
    dcSteps: 61,
    tranStopMs: 20,
    tranPoints: 160,
    acStartHz: 10,
    acStopHz: 1_000_000,
    acPoints: 80,
  };
}

function snapGrid(v: number): number {
  return Math.round(v / SCHEMATIC_GRID_PX) * SCHEMATIC_GRID_PX;
}

function nextSchDesignator(prefix: string, nodes: SchematicSymbolNode[]): string {
  const used = new Set(nodes.map((n) => n.designator.toUpperCase()));
  let idx = 1;
  while (used.has(`${prefix.toUpperCase()}${idx}`)) idx++;
  return `${prefix}${idx}`;
}

export type SchematicSlice = Pick<
  StudioStoreState,
  | 'schematicDoc'
  | 'schematicSim'
  | 'schematicSimRun'
  | 'schematicSimStale'
  | 'schematicShowOverlay'
  | 'schematicDirtyFrom3D'
  | 'schematicShowV'
  | 'schematicShowI'
  | 'schematicShowW'
  | 'pspiceProfile'
  | 'pspiceResult'
  | 'pspicePlotterOpen'
  | 'schematicInstrumentView'
  | 'schematicHistoryPast'
  | 'schematicHistoryFuture'
  | 'canSchematicUndo'
  | 'canSchematicRedo'
  | 'enterSchematicMode'
  | 'exitSchematicMode'
  | 'syncSchematicFromWorkbench'
  | 'applySchematicToWorkbench'
  | 'addSchematicNode'
  | 'moveSchematicNode'
  | 'rotateSchematicNode'
  | 'mirrorSchematicNode'
  | 'duplicateSchematicNode'
  | 'updateSchematicNodeValue'
  | 'updateSchematicNodeProps'
  | 'removeSchematicNode'
  | 'addSchematicWire'
  | 'removeSchematicWire'
  | 'updateSchematicWireConductor'
  | 'addSchematicAnnotation'
  | 'updateSchematicAnnotation'
  | 'moveSchematicAnnotation'
  | 'duplicateSchematicAnnotation'
  | 'removeSchematicAnnotation'
  | 'autoLayoutSchematic'
  | 'clearSchematic'
  | 'schematicUndo'
  | 'schematicRedo'
  | 'toggleSchematicOverlay'
  | 'runSchematicSimulation'
  | 'stopSchematicSimulation'
  | 'stepSchematicSimulation'
  | 'toggleSchematicShowV'
  | 'toggleSchematicShowI'
  | 'toggleSchematicShowW'
  | 'dismissSchematicBiasBadge'
  | 'restoreSchematicBiasBadges'
  | 'addSchematicProbe'
  | 'updateSchematicProbe'
  | 'removeSchematicProbe'
  | 'setPspiceProfile'
  | 'runPspiceAnalysis'
  | 'setPspicePlotterOpen'
  | 'setSchematicVisualMode'
  | 'openSchematicInstrument'
  | 'closeSchematicInstrument'
>;

const MAX_SCHEMATIC_UNDO = 30;

export const createSchematicSlice: StudioSliceCreator<SchematicSlice> = (set, get) => {
  let lastDragMoveNodeId: string | null = null;
  let lastDragMoveTs = 0;
  let lastDragMoveAnnId: string | null = null;
  let lastDragMoveAnnTs = 0;

  const pushSchHistory = (s: StudioStoreState, currentDoc = s.schematicDoc) => {
    const nextPast = [...s.schematicHistoryPast, currentDoc].slice(-MAX_SCHEMATIC_UNDO);
    return {
      schematicHistoryPast: nextPast,
      schematicHistoryFuture: [] as SchematicDocument[],
      canSchematicUndo: nextPast.length > 0,
      canSchematicRedo: false,
    };
  };

  const runLazyHydrateThen = (fn: () => void) => {
    if (getSchematicRuntime()) {
      fn();
      return;
    }
    void import('../../core/schematic').then(() => {
      fn();
    });
  };

  const reRouteConnectedWires = (
    nodes: SchematicSymbolNode[],
    wires: SchematicWireEdge[],
    movedNodeId: string,
    visualMode: 'ieee' | 'physical' = 'ieee'
  ): SchematicWireEdge[] => {
    const rt = getSchematicRuntime();
    if (!rt) return wires;
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    return wires.map((w, idx) => {
      if (w.fromNodeId !== movedNodeId && w.toNodeId !== movedNodeId) return w;

      // Pin-to-pin wire: re-route cleanly between both pins
      if (w.fromNodeId && w.fromPinId && w.toNodeId && w.toPinId) {
        const a = nodeById.get(w.fromNodeId);
        const b = nodeById.get(w.toNodeId);
        if (!a || !b) return w;
        const pa = rt.getSchematicPinWorldPos(a, w.fromPinId, visualMode);
        const pb = rt.getSchematicPinWorldPos(b, w.toPinId, visualMode);
        if (!pa || !pb) return w;
        const waypoints = rt.computeOrthogonalWaypoints(pa, pb, ((idx % 3) - 1) * 20);
        return {
          ...w,
          waypoints,
          points: [[pa.x, pa.y], ...waypoints, [pb.x, pb.y]],
        };
      }

      // Half-free-form wire (e.g. mid-wire T-junction to a moved pin): update the pin-attached end smoothly!
      if (w.points && w.points.length >= 2) {
        const nextPts: Array<[number, number]> = w.points.map((pt) => [pt[0], pt[1]]);
        if (w.fromNodeId === movedNodeId && w.fromPinId) {
          const a = nodeById.get(w.fromNodeId);
          const pa = a ? rt.getSchematicPinWorldPos(a, w.fromPinId, visualMode) : null;
          if (pa) {
            const anchorEnd = nextPts[nextPts.length - 1];
            const midWay = rt.computeOrthogonalWaypoints(
              pa,
              { x: anchorEnd[0], y: anchorEnd[1], side: anchorEnd[0] >= pa.x ? 'left' : 'right' },
              0
            );
            const rebuilt: Array<[number, number]> = [[pa.x, pa.y], ...midWay, anchorEnd];
            return { ...w, points: rebuilt, waypoints: rebuilt.slice(1, -1) };
          }
        } else if (w.toNodeId === movedNodeId && w.toPinId) {
          const b = nodeById.get(w.toNodeId);
          const pb = b ? rt.getSchematicPinWorldPos(b, w.toPinId, visualMode) : null;
          if (pb) {
            const anchorStart = nextPts[0];
            const midWay = rt.computeOrthogonalWaypoints(
              { x: anchorStart[0], y: anchorStart[1], side: pb.x >= anchorStart[0] ? 'right' : 'left' },
              pb,
              0
            );
            const rebuilt: Array<[number, number]> = [anchorStart, ...midWay, [pb.x, pb.y]];
            return { ...w, points: rebuilt, waypoints: rebuilt.slice(1, -1) };
          }
        }
      }
      return w;
    });
  };

  return {
    schematicDoc: { nodes: [], wires: [], probes: [], hiddenBiasIds: [], annotations: [], revision: 0 },
    schematicSim: null,
    schematicSimRun: false,
    schematicSimStale: false,
    schematicShowOverlay: true,
    schematicDirtyFrom3D: false,
    schematicShowV: false,
    schematicShowI: false,
    schematicShowW: false,
    pspiceProfile: createDefaultProfile(),
    pspiceResult: null,
    pspicePlotterOpen: false,
    schematicInstrumentView: 'none',
    schematicHistoryPast: [],
    schematicHistoryFuture: [],
    canSchematicUndo: false,
    canSchematicRedo: false,

    enterSchematicMode: () => {
      set({
        appMode: 'schematic',
        pickModalOpen: false,
        labModalOpen: false,
        labSheetOpen: false,
        codeEditorOpen: false,
      });

      runLazyHydrateThen(() => {
        const s = get();
        if (
          (s.components.length > 0 || s.instruments.length > 0) &&
          (!s.schematicDirtyFrom3D || s.schematicDoc.nodes.length === 0)
        ) {
          s.syncSchematicFromWorkbench();
        } else if (s.schematicDoc.nodes.length > 0 && !s.schematicSimRun) {
          set({ schematicSim: null, schematicSimRun: false, schematicSimStale: true });
        }
      });
    },

    exitSchematicMode: () => {
      const s = get();
      // Phase 13: Automatic effortless bidirectional sync when leaving 2D CAD for 3D Workbench!
      if (s.schematicDirtyFrom3D) {
        if (s.schematicDoc.nodes.length > 0) {
          const applied = s.applySchematicToWorkbench();
          if (applied) return;
          // If schematic runtime was still hydrating asynchronously, applySchematicToWorkbench
          // has already scheduled itself post-hydrate; ensure UI switches cleanly to workbench.
          set({
            appMode: 'workbench',
            schematicInstrumentView: 'none',
            pspicePlotterOpen: false,
          });
          return;
        }
        // User cleared the entire 2D schematic -> cleanly clear 3D placed parts, wires & instruments
        const freshRigol = createDefaultRigolState();
        const freshPsu = createDefaultPsuState();
        const freshAc = createDefaultAcSourceState();
        const freshDmm = createDefaultMultimeterState();
        set({
          ...pushHistory(s),
          instruments: [],
          components: [],
          wires: [],
          rigol: freshRigol,
          psu: freshPsu,
          acSource: freshAc,
          multimeter: freshDmm,
          simResult: createEmptySimulationResult(s.globalFidelity),
          lastBurnoutEvent: null,
          activeLabId: null,
          lastLabEval: null,
          selection: null,
          focusedInstrumentId: null,
          rigolExactEdit: null,
          activeLeadConnect: null,
          movingComponentId: null,
          movingBenchEntity: null,
          schematicDirtyFrom3D: false,
          schematicInstrumentView: 'none',
          pspicePlotterOpen: false,
          appMode: 'workbench',
          netlist: recomputeNetlist({
            modules: s.modules,
            components: [],
            wires: [],
            instruments: [],
            rigol: freshRigol,
          }),
        });
        return;
      }

      set({
        appMode: 'workbench',
        schematicInstrumentView: 'none',
        pspicePlotterOpen: false,
      });
    },

    syncSchematicFromWorkbench: () => {
      const rt = getSchematicRuntime();
      if (!rt) {
        runLazyHydrateThen(() => get().syncSchematicFromWorkbench());
        return;
      }
      const s = get();
      const doc = rt.extractSchematicFromWorkbench({
        components: s.components,
        instruments: s.instruments,
        netlist: s.netlist,
        psu: s.psu,
        acSource: s.acSource,
        rigol: s.rigol,
        multimeter: s.multimeter,
        existingProbes: s.schematicDoc.probes,
      });
      set({
        schematicDoc: {
          ...doc,
          annotations: [...(s.schematicDoc.annotations ?? [])],
        },
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: doc.nodes.length > 0,
        schematicDirtyFrom3D: false,
        pspiceResult: null,
        schematicHistoryPast: [],
        schematicHistoryFuture: [],
        canSchematicUndo: false,
        canSchematicRedo: false,
      });
    },

    applySchematicToWorkbench: () => {
      const rt = getSchematicRuntime();
      if (!rt) {
        runLazyHydrateThen(() => get().applySchematicToWorkbench());
        return false;
      }
      const s = get();
      if (s.schematicDoc.nodes.length === 0) return false;

      const built = rt.buildWorkbenchFromSchematic(s.schematicDoc);
      const netlist = recomputeNetlist({
        modules: built.modules,
        components: built.components,
        wires: built.wires,
        instruments: built.instruments,
        rigol: built.rigol,
      });

      const prevSeq = s.cameraCommand?.seq ?? 0;

      set({
        ...pushHistory(s),
        projectName: s.activeLabId ? 'Schematic Circuit' : s.projectName,
        modules: built.modules,
        instruments: built.instruments,
        components: built.components,
        wires: built.wires,
        psu: built.psu,
        acSource: built.acSource,
        rigol: built.rigol,
        multimeter: built.multimeter,
        pickedDeviceIds: built.pickedDeviceIds,
        netlist,
        simulationRunning: true,
        flirView: false,
        simResult: createEmptySimulationResult(s.globalFidelity),
        lastBurnoutEvent: null,
        activeLabId: null,
        lastLabEval: null,
        labSheetOpen: false,
        labModalOpen: false,
        activeTool: 'select',
        placingCatalogId: null,
        pendingPlacementValue: null,
        pendingPlacementParams15: null,
        twoPinDraft: null,
        wireDraft: null,
        activeLeadConnect: null,
        movingComponentId: null,
        movingBenchEntity: null,
        selection: null,
        focusedInstrumentId: null,
        rigolExactEdit: null,
        schematicDirtyFrom3D: false,
        schematicInstrumentView: 'none',
        pspicePlotterOpen: false,
        appMode: 'workbench',
        cameraCommand: { seq: prevSeq + 1, preset: 'fit-bench' },
      });

      // Run immediate live MNA tick so 3D LEDs, PSU amps, RIGOL & displays light up on frame 1!
      get().stepSimulation(0.05);
      return true;
    },

    addSchematicNode: (spec) => {
      const s = get();
      const dev = getCatalogDevice(spec.catalogId);
      const isDc = spec.catalogId === 'sym-dc-psu';
      const isAc = spec.catalogId === 'sym-ac-source';
      const isGnd = spec.catalogId === 'sym-gnd';
      const isPrb = spec.catalogId === 'sym-rigol-probe';
      const isDmm = spec.catalogId === 'sym-dmm';

      const prefix =
        spec.designatorPrefix ??
        (isDc ? 'V' : isAc ? 'VAC' : isGnd ? 'GND' : isPrb ? 'CH' : isDmm ? 'DMM' : (dev?.designatorPrefix ?? 'U'));

      const defaultLedColor: LedColorId | undefined =
        spec.ledColor ??
        (spec.catalogId === 'led-red'
          ? 'red'
          : spec.catalogId === 'led-green'
            ? 'green'
            : spec.catalogId === 'led-blue'
              ? 'blue'
              : spec.catalogId === 'led-yellow'
                ? 'yellow'
                : spec.catalogId === 'led-white'
                  ? 'white'
                  : undefined);

      const isSwitch = spec.catalogId === 'sw-tactile' || spec.catalogId === 'sw-slide-spdt';
      const initialSwitchClosed =
        spec.switchClosed !== undefined ? spec.switchClosed : isSwitch ? false : undefined;
      const defaultSwitchValue =
        spec.catalogId === 'sw-tactile'
          ? initialSwitchClosed
            ? 'CLOSED'
            : 'OPEN'
          : spec.catalogId === 'sw-slide-spdt'
            ? initialSwitchClosed
              ? 'POS 2'
              : 'POS 1'
            : undefined;

      const node: SchematicSymbolNode = {
        id: nextUid('sch'),
        catalogId: spec.catalogId,
        designator: spec.designator ?? nextSchDesignator(prefix, s.schematicDoc.nodes),
        value:
          spec.value ??
          defaultSwitchValue ??
          (isDc ? '5 V' : isAc ? '5 Vrms / 1 kHz' : isGnd ? '0 V' : isPrb ? 'CH1' : isDmm ? 'DCV' : (dev?.defaultValue ?? '')),
        numericValue:
          spec.numericValue ?? (isDc || isAc ? 5 : dev?.defaultNumericValue),
        x: snapGrid(spec.x),
        y: snapGrid(spec.y),
        rotationDeg: spec.rotationDeg ?? 0,
        ledColor: defaultLedColor,
        sourceKind:
          spec.sourceKind ??
          (isDc ? 'dc-psu' : isAc ? 'ac-source' : isGnd ? 'gnd' : isPrb ? 'rigol-probe' : isDmm ? 'dmm' : undefined),
        voltageV: spec.voltageV ?? (isDc || isAc ? 5 : undefined),
        freqHz: spec.freqHz ?? (isAc ? 1000 : undefined),
        waveform: spec.waveform ?? (isAc ? 'sine' : undefined),
        iotConfig: spec.iotConfig ?? getDefaultIotConfig(spec.catalogId),
        switchClosed: initialSwitchClosed,
        wiperPosition: spec.catalogId.startsWith('pot-') ? 0.5 : undefined,
      };

      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes: [...s.schematicDoc.nodes, node],
        wires: s.schematicDoc.wires,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
      return node;
    },

    moveSchematicNode: (nodeId, x, y) => {
      const s = get();
      const sx = snapGrid(x);
      const sy = snapGrid(y);
      const existing = s.schematicDoc.nodes.find((n) => n.id === nodeId);
      if (!existing || (existing.x === sx && existing.y === sy)) return;

      const now = Date.now();
      const shouldPushUndo = nodeId !== lastDragMoveNodeId || now - lastDragMoveTs > 450;
      lastDragMoveNodeId = nodeId;
      lastDragMoveTs = now;

      const dx = sx - existing.x;
      const dy = sy - existing.y;
      const nodes = s.schematicDoc.nodes.map((n) =>
        n.id === nodeId ? { ...n, x: sx, y: sy } : n
      );
      const mode = s.schematicDoc.visualMode ?? 'ieee';
      const wires = reRouteConnectedWires(nodes, s.schematicDoc.wires, nodeId, mode);
      const probes = (s.schematicDoc.probes ?? []).map((p) =>
        p.nodeId === nodeId && !p.wireId ? { ...p, x: p.x + dx, y: p.y + dy } : p
      );
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires,
        probes,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...(shouldPushUndo ? pushSchHistory(s) : {}),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    rotateSchematicNode: (nodeId, deltaDeg = 90) => {
      const s = get();
      if (!s.schematicDoc.nodes.some((n) => n.id === nodeId)) return;
      const nodes = s.schematicDoc.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const nextRot = ((((n.rotationDeg + deltaDeg) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
        const { labelOffset: _clearOffset, ...rest } = n;
        return { ...rest, rotationDeg: nextRot };
      });
      const mode = s.schematicDoc.visualMode ?? 'ieee';
      const wires = reRouteConnectedWires(nodes, s.schematicDoc.wires, nodeId, mode);
      const rt = getSchematicRuntime();
      const rotatedNode = nodes.find((n) => n.id === nodeId);
      const probes = (s.schematicDoc.probes ?? []).map((p) => {
        if (p.nodeId !== nodeId || p.wireId || !rotatedNode) return p;
        if (p.pinId && rt) {
          const pos = rt.getSchematicPinWorldPos(rotatedNode, p.pinId, mode);
          if (pos) return { ...p, x: pos.x, y: pos.y };
        }
        return { ...p, x: rotatedNode.x, y: rotatedNode.y };
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires,
        probes,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    mirrorSchematicNode: (nodeId) => {
      const s = get();
      if (!s.schematicDoc.nodes.some((n) => n.id === nodeId)) return;
      const nodes = s.schematicDoc.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const { labelOffset: _clearOffset, ...rest } = n;
        return { ...rest, mirrored: !n.mirrored };
      });
      const mode = s.schematicDoc.visualMode ?? 'ieee';
      const wires = reRouteConnectedWires(nodes, s.schematicDoc.wires, nodeId, mode);
      const rt = getSchematicRuntime();
      const mirroredNode = nodes.find((n) => n.id === nodeId);
      const probes = (s.schematicDoc.probes ?? []).map((p) => {
        if (p.nodeId !== nodeId || p.wireId || !mirroredNode) return p;
        if (p.pinId && rt) {
          const pos = rt.getSchematicPinWorldPos(mirroredNode, p.pinId, mode);
          if (pos) return { ...p, x: pos.x, y: pos.y };
        }
        return { ...p, x: mirroredNode.x, y: mirroredNode.y };
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires,
        probes,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    duplicateSchematicNode: (nodeId) => {
      const s = get();
      const src = s.schematicDoc.nodes.find((n) => n.id === nodeId);
      if (!src) return null;
      const prefix = src.designator.replace(/\d+$/, '') || 'U';
      const created = get().addSchematicNode({
        catalogId: src.catalogId,
        x: src.x + 40,
        y: src.y + 40,
        rotationDeg: src.rotationDeg,
        designatorPrefix: prefix,
        value: src.value,
        numericValue: src.numericValue,
        ledColor: src.ledColor,
        sourceKind: src.sourceKind,
        voltageV: src.voltageV,
        freqHz: src.freqHz,
        waveform: src.waveform,
        switchClosed: src.switchClosed,
      });
      if (src.mirrored) {
        get().mirrorSchematicNode(created.id);
      }
      return get().schematicDoc.nodes.find((n) => n.id === created.id) ?? created;
    },

    updateSchematicNodeValue: (nodeId, rawInput) => {
      const s = get();
      const target = s.schematicDoc.nodes.find((n) => n.id === nodeId);
      if (!target) return { valid: false };

      let numericValue: number | undefined = target.numericValue;
      let formatted = rawInput.trim();
      let voltageV = target.voltageV;

      if (target.sourceKind === 'dc-psu') {
        const parsed = Number(rawInput.replace(/[^\d.-]/g, ''));
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 30) return { valid: false };
        voltageV = parsed;
        numericValue = parsed;
        formatted = `${Number(parsed.toFixed(2))} V`;
      } else if (target.catalogId === 'battery-9v-6f22' || target.catalogId === 'battery-box-dc') {
        const parsed = Number(rawInput.replace(/[^\d.-]/g, ''));
        const maxV = target.catalogId === 'battery-box-dc' ? 100 : 30;
        if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > maxV) return { valid: false };
        voltageV = parsed;
        numericValue = parsed;
        formatted = `${Number(parsed.toFixed(2))} V`;
      } else if (target.sourceKind === 'ac-source') {
        const parsed = Number(rawInput.replace(/[^\d.-]/g, ''));
        if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > 300) return { valid: false };
        voltageV = parsed;
        numericValue = parsed;
        const f = target.freqHz ?? 1000;
        const freqLabel =
          f >= 1_000_000
            ? `${Number((f / 1_000_000).toFixed(3))} MHz`
            : f >= 1000
              ? `${Number((f / 1000).toFixed(3))} kHz`
              : `${f} Hz`;
        formatted = `${Number(parsed.toFixed(2))} Vrms / ${freqLabel}`;
      } else {
        const dev = getCatalogDevice(target.catalogId);
        if (dev?.category === 'resistors' || target.catalogId.startsWith('pot-')) {
          const parsed = parseResistanceInput(rawInput);
          if (parsed === null || parsed <= 0) return { valid: false };
          numericValue = parsed;
          formatted = formatResistance(parsed);
        } else if (dev?.unit) {
          const parsed = parseEngineeringValue(rawInput, dev.unit);
          if (parsed === null || parsed <= 0) return { valid: false };
          numericValue = parsed;
          formatted = formatEngineeringValue(parsed, dev.unit);
        } else if (!formatted) {
          return { valid: false };
        }
      }

      const nodes = s.schematicDoc.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const isBattery = n.catalogId === 'battery-9v-6f22';
        const baseParams = n.params15 ?? (isBattery ? getDefaultParams15(n.catalogId) : undefined);
        const nextParams =
          baseParams && numericValue !== undefined
            ? { ...baseParams, nominalValue: numericValue }
            : baseParams;
        return {
          ...n,
          value: formatted,
          numericValue,
          voltageV,
          params15: nextParams,
          datasheetEdited: isBattery ? true : n.datasheetEdited,
        };
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires: s.schematicDoc.wires,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
      return { valid: true, formatted };
    },

    updateSchematicNodeProps: (nodeId, patch) => {
      const s = get();
      if (!s.schematicDoc.nodes.some((n) => n.id === nodeId)) return;
      const nodes = s.schematicDoc.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const next: SchematicSymbolNode = {
          ...n,
          ...patch,
          iotConfig: patch.iotConfig ? { ...(n.iotConfig ?? {}), ...patch.iotConfig } : n.iotConfig,
        };
        if (next.sourceKind === 'ac-source' && (patch.freqHz !== undefined || patch.voltageV !== undefined)) {
          const v = next.voltageV ?? 5;
          const f = next.freqHz ?? 1000;
          const freqLabel =
            f >= 1_000_000
              ? `${Number((f / 1_000_000).toFixed(3))} MHz`
              : f >= 1000
                ? `${Number((f / 1000).toFixed(3))} kHz`
                : `${f} Hz`;
          next.value = `${Number(v.toFixed(2))} Vrms / ${freqLabel}`;
        }
        if (next.sourceKind === 'dc-psu' && patch.voltageV !== undefined && patch.value === undefined) {
          next.numericValue = patch.voltageV;
          next.value = `${Number(patch.voltageV.toFixed(2))} V`;
        }
        if (
          next.catalogId === 'battery-9v-6f22' &&
          patch.voltageV !== undefined &&
          patch.value === undefined
        ) {
          next.numericValue = patch.voltageV;
          next.value = `${Number(patch.voltageV.toFixed(2))} V`;
          next.params15 = {
            ...(next.params15 ?? getDefaultParams15(next.catalogId)),
            nominalValue: patch.voltageV,
          };
          next.datasheetEdited = true;
        }
        if (
          patch.switchClosed !== undefined &&
          patch.value === undefined &&
          (next.catalogId === 'sw-tactile' || next.catalogId === 'sw-slide-spdt')
        ) {
          next.value =
            next.catalogId === 'sw-slide-spdt'
              ? patch.switchClosed
                ? 'POS 2'
                : 'POS 1'
              : patch.switchClosed
                ? 'CLOSED'
                : 'OPEN';
        }
        return next;
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires: s.schematicDoc.wires,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    removeSchematicNode: (nodeId) => {
      const s = get();
      if (!s.schematicDoc.nodes.some((n) => n.id === nodeId)) return;
      const nodes = s.schematicDoc.nodes.filter((n) => n.id !== nodeId);
      const wires = s.schematicDoc.wires.filter(
        (w) => w.fromNodeId !== nodeId && w.toNodeId !== nodeId
      );
      const probes = (s.schematicDoc.probes ?? []).filter(
        (p) => p.nodeId !== nodeId && p.refNodeId !== nodeId
      );
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes,
        wires,
        probes,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    addSchematicWire: (wireSpec) => {
      const s = get();
      const rt = getSchematicRuntime();
      const hasBothPins = Boolean(
        wireSpec.fromNodeId && wireSpec.fromPinId && wireSpec.toNodeId && wireSpec.toPinId
      );

      if (hasBothPins && wireSpec.fromNodeId === wireSpec.toNodeId && wireSpec.fromPinId === wireSpec.toPinId) {
        return null;
      }

      const fromNode = wireSpec.fromNodeId
        ? s.schematicDoc.nodes.find((n) => n.id === wireSpec.fromNodeId)
        : undefined;
      const toNode = wireSpec.toNodeId
        ? s.schematicDoc.nodes.find((n) => n.id === wireSpec.toNodeId)
        : undefined;
      const fromLabel =
        fromNode && wireSpec.fromPinId ? `${fromNode.designator}.${wireSpec.fromPinId}` : undefined;
      const toLabel =
        toNode && wireSpec.toPinId ? `${toNode.designator}.${wireSpec.toPinId}` : undefined;

      // Free-form geometric polyline wire path (`points` explicitly supplied!)
      if (wireSpec.points && wireSpec.points.length >= 2) {
        const cleaned: Array<[number, number]> = [];
        for (const pt of wireSpec.points) {
          const prev = cleaned[cleaned.length - 1];
          if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
            cleaned.push([pt[0], pt[1]]);
          }
        }
        if (cleaned.length < 2) return null;

        const wire: SchematicWireEdge = {
          id: nextUid('sw'),
          fromNodeId: wireSpec.fromNodeId,
          fromPinId: wireSpec.fromPinId,
          toNodeId: wireSpec.toNodeId,
          toPinId: wireSpec.toPinId,
          fromLabel,
          toLabel,
          waypoints: cleaned.slice(1, -1),
          points: cleaned,
          color: wireSpec.color,
        };

        const nextDoc: SchematicDocument = {
          ...s.schematicDoc,
          nodes: s.schematicDoc.nodes,
          wires: [...s.schematicDoc.wires, wire],
          revision: s.schematicDoc.revision + 1,
        };
        set({
          ...pushSchHistory(s),
          schematicDoc: nextDoc,
          schematicDirtyFrom3D: true,
          schematicSim: null,
          schematicSimRun: false,
          schematicSimStale: true,
        });
        return wire;
      }

      if (!hasBothPins) return null;

      // Prevent duplicate identical pin-to-pin wire
      const dup = s.schematicDoc.wires.some(
        (w) =>
          (w.fromNodeId === wireSpec.fromNodeId &&
            w.fromPinId === wireSpec.fromPinId &&
            w.toNodeId === wireSpec.toNodeId &&
            w.toPinId === wireSpec.toPinId) ||
          (w.fromNodeId === wireSpec.toNodeId &&
            w.fromPinId === wireSpec.toPinId &&
            w.toNodeId === wireSpec.fromNodeId &&
            w.toPinId === wireSpec.fromPinId)
      );
      if (dup) return null;

      let waypoints = wireSpec.waypoints ?? [];
      let fullPoints: Array<[number, number]> | undefined;
      if (rt) {
        const mode = s.schematicDoc.visualMode ?? 'ieee';
        if (fromNode && toNode && wireSpec.fromPinId && wireSpec.toPinId) {
          const pa = rt.getSchematicPinWorldPos(fromNode, wireSpec.fromPinId, mode);
          const pb = rt.getSchematicPinWorldPos(toNode, wireSpec.toPinId, mode);
          if (pa && pb) {
            if (waypoints.length === 0) {
              waypoints = rt.computeOrthogonalWaypoints(pa, pb, 0);
            }
            fullPoints = [[pa.x, pa.y], ...waypoints, [pb.x, pb.y]];
          }
        }
      }

      const wire: SchematicWireEdge = {
        id: nextUid('sw'),
        fromNodeId: wireSpec.fromNodeId,
        fromPinId: wireSpec.fromPinId,
        toNodeId: wireSpec.toNodeId,
        toPinId: wireSpec.toPinId,
        fromLabel,
        toLabel,
        waypoints,
        points: fullPoints,
        color: wireSpec.color,
      };

      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes: s.schematicDoc.nodes,
        wires: [...s.schematicDoc.wires, wire],
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
      return wire;
    },

    removeSchematicWire: (wireId) => {
      const s = get();
      if (!s.schematicDoc.wires.some((w) => w.id === wireId)) return;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        nodes: s.schematicDoc.nodes,
        wires: s.schematicDoc.wires.filter((w) => w.id !== wireId),
        probes: (s.schematicDoc.probes ?? []).filter((p) => p.wireId !== wireId),
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: true,
      });
    },

    updateSchematicWireConductor: (wireId, conductor) => {
      const s = get();
      if (!s.schematicDoc.wires.some((w) => w.id === wireId)) return;
      const nextWires = s.schematicDoc.wires.map((w) => {
        if (w.id !== wireId) return w;
        if (!conductor) {
          const { conductor: _drop, ...rest } = w;
          return rest;
        }
        return { ...w, conductor };
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        wires: nextWires,
        revision: s.schematicDoc.revision + 1,
      };
      const wasRunning = s.schematicSimRun;
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
        schematicDirtyFrom3D: true,
        schematicSimStale: true,
      });
      if (wasRunning) {
        get().runSchematicSimulation();
      }
    },

    addSchematicAnnotation: (spec) => {
      const s = get();
      const clampedSize = Math.max(
        8,
        Math.min(64, Math.round(Number.isFinite(spec.fontSizePx) ? spec.fontSizePx : 13))
      );
      const ann: SchematicTextAnnotation = {
        id: spec.id ?? nextUid('sann'),
        text: spec.text,
        x: Math.round(spec.x),
        y: Math.round(spec.y),
        fontFamily: spec.fontFamily ?? 'sans',
        fontSizePx: clampedSize,
        ...(spec.color ? { color: spec.color } : {}),
        ...(spec.bold !== undefined ? { bold: spec.bold } : {}),
        ...(spec.italic !== undefined ? { italic: spec.italic } : {}),
        ...(spec.framed !== undefined ? { framed: spec.framed } : {}),
      };
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        annotations: [...(s.schematicDoc.annotations ?? []), ann],
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
      });
      return ann;
    },

    updateSchematicAnnotation: (id, patch, options) => {
      const s = get();
      const cur = s.schematicDoc.annotations ?? [];
      if (!cur.some((a) => a.id === id)) return;
      const nextAnns = cur.map((a) => {
        if (a.id !== id) return a;
        const nextSize =
          patch.fontSizePx !== undefined
            ? Math.max(8, Math.min(64, Math.round(patch.fontSizePx)))
            : a.fontSizePx;
        const merged: SchematicTextAnnotation = {
          ...a,
          ...patch,
          fontSizePx: nextSize,
          x: patch.x !== undefined ? Math.round(patch.x) : a.x,
          y: patch.y !== undefined ? Math.round(patch.y) : a.y,
        };
        if ('color' in patch && !patch.color) {
          delete merged.color;
        }
        return merged;
      });
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        annotations: nextAnns,
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...(options?.skipHistory ? {} : pushSchHistory(s)),
        schematicDoc: nextDoc,
      });
    },

    moveSchematicAnnotation: (id, x, y) => {
      const s = get();
      const cur = s.schematicDoc.annotations ?? [];
      const existing = cur.find((a) => a.id === id);
      const nx = Math.round(x);
      const ny = Math.round(y);
      if (!existing || (existing.x === nx && existing.y === ny)) return;
      const now = Date.now();
      const shouldPushUndo = id !== lastDragMoveAnnId || now - lastDragMoveAnnTs > 450;
      lastDragMoveAnnId = id;
      lastDragMoveAnnTs = now;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        annotations: cur.map((a) => (a.id === id ? { ...a, x: nx, y: ny } : a)),
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...(shouldPushUndo ? pushSchHistory(s) : {}),
        schematicDoc: nextDoc,
      });
    },

    duplicateSchematicAnnotation: (id) => {
      const s = get();
      const src = (s.schematicDoc.annotations ?? []).find((a) => a.id === id);
      if (!src) return null;
      return get().addSchematicAnnotation({
        text: src.text,
        x: src.x + 24,
        y: src.y + 24,
        fontFamily: src.fontFamily,
        fontSizePx: src.fontSizePx,
        color: src.color,
        bold: src.bold,
        italic: src.italic,
        framed: src.framed,
      });
    },

    removeSchematicAnnotation: (id) => {
      const s = get();
      const cur = s.schematicDoc.annotations ?? [];
      if (!cur.some((a) => a.id === id)) return;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        annotations: cur.filter((a) => a.id !== id),
        revision: s.schematicDoc.revision + 1,
      };
      set({
        ...pushSchHistory(s),
        schematicDoc: nextDoc,
      });
    },

    autoLayoutSchematic: () => {
      const rt = getSchematicRuntime();
      if (!rt) return;
      const s = get();
      const laidOut = rt.autoLayoutSchematicDocument(s.schematicDoc);
      set({
        ...pushSchHistory(s),
        schematicDoc: laidOut,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: laidOut.nodes.length > 0,
      });
    },

    clearSchematic: () => {
      set((s) => ({
        ...pushSchHistory(s),
        schematicDoc: {
          nodes: [],
          wires: [],
          probes: [],
          hiddenBiasIds: [],
          annotations: [],
          revision: s.schematicDoc.revision + 1,
        },
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: false,
        pspiceResult: null,
        pspicePlotterOpen: false,
        schematicInstrumentView: 'none',
        schematicDirtyFrom3D: true,
      }));
    },

    schematicUndo: () => {
      const s = get();
      if (s.schematicHistoryPast.length === 0) return false;
      const prevDoc = s.schematicHistoryPast[s.schematicHistoryPast.length - 1];
      const nextPast = s.schematicHistoryPast.slice(0, -1);
      const nextFuture = [s.schematicDoc, ...s.schematicHistoryFuture].slice(0, MAX_SCHEMATIC_UNDO);
      set({
        schematicDoc: prevDoc,
        schematicHistoryPast: nextPast,
        schematicHistoryFuture: nextFuture,
        canSchematicUndo: nextPast.length > 0,
        canSchematicRedo: nextFuture.length > 0,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: prevDoc.nodes.length > 0,
      });
      return true;
    },

    schematicRedo: () => {
      const s = get();
      if (s.schematicHistoryFuture.length === 0) return false;
      const nextDoc = s.schematicHistoryFuture[0];
      const nextFuture = s.schematicHistoryFuture.slice(1);
      const nextPast = [...s.schematicHistoryPast, s.schematicDoc].slice(-MAX_SCHEMATIC_UNDO);
      set({
        schematicDoc: nextDoc,
        schematicHistoryPast: nextPast,
        schematicHistoryFuture: nextFuture,
        canSchematicUndo: nextPast.length > 0,
        canSchematicRedo: nextFuture.length > 0,
        schematicDirtyFrom3D: true,
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: nextDoc.nodes.length > 0,
      });
      return true;
    },

    toggleSchematicOverlay: () =>
      set((s) => ({ schematicShowOverlay: !s.schematicShowOverlay })),

    runSchematicSimulation: () => {
      const rt = getSchematicRuntime();
      if (!rt) {
        set({ schematicSimRun: true, schematicSimStale: false });
        runLazyHydrateThen(() => {
          get().runSchematicSimulation();
        });
        return null;
      }
      const s = get();
      const sim: SchematicSimOverlay = rt.simulateSchematicDocument(
        s.schematicDoc,
        s.globalFidelity
      );
      const nextPspice = s.pspicePlotterOpen
        ? rt.runPSpiceAnalysis(s.schematicDoc, s.pspiceProfile, s.globalFidelity)
        : s.pspiceResult;
      set({
        schematicSim: sim,
        schematicSimRun: true,
        schematicSimStale: false,
        pspiceResult: nextPspice,
      });
      return sim;
    },

    stopSchematicSimulation: () =>
      set({
        schematicSimRun: false,
        schematicSim: null,
      }),

    stepSchematicSimulation: () => {
      const rt = getSchematicRuntime();
      if (!rt) return null;
      const s = get();
      const sim: SchematicSimOverlay = rt.simulateSchematicDocument(s.schematicDoc, s.globalFidelity);
      set({
        schematicSim: sim,
        schematicSimRun: true,
        schematicSimStale: false,
      });
      return sim;
    },

    toggleSchematicShowV: () =>
      set((s) => ({ schematicShowV: !s.schematicShowV })),

    toggleSchematicShowI: () =>
      set((s) => ({ schematicShowI: !s.schematicShowI })),

    toggleSchematicShowW: () =>
      set((s) => ({ schematicShowW: !s.schematicShowW })),

    dismissSchematicBiasBadge: (badgeId) =>
      set((s) => {
        const cur = s.schematicDoc.hiddenBiasIds ?? [];
        if (cur.includes(badgeId)) return s;
        return {
          schematicDoc: {
            ...s.schematicDoc,
            hiddenBiasIds: [...cur, badgeId],
            revision: s.schematicDoc.revision + 1,
          },
        };
      }),

    restoreSchematicBiasBadges: () =>
      set((s) => {
        if ((s.schematicDoc.hiddenBiasIds ?? []).length === 0) return s;
        return {
          schematicDoc: {
            ...s.schematicDoc,
            hiddenBiasIds: [],
            revision: s.schematicDoc.revision + 1,
          },
        };
      }),

    addSchematicProbe: (probeSpec) => {
      const s = get();
      const existingProbes = s.schematicDoc.probes ?? [];
      const isFloatingProbe = probeSpec.attached === false;
      const dup = isFloatingProbe
        ? undefined
        : existingProbes.find((p) => {
            if (p.attached === false || p.kind !== probeSpec.kind) return false;
            if (probeSpec.kind === 'voltage-diff') {
              const samePos = probeSpec.wireId
                ? p.wireId === probeSpec.wireId
                : !p.wireId &&
                  p.nodeId === probeSpec.nodeId &&
                  (p.pinId ?? '') === (probeSpec.pinId ?? '');
              const sameRef =
                (p.refNodeId ?? '') === (probeSpec.refNodeId ?? '') &&
                (p.refPinId ?? '') === (probeSpec.refPinId ?? '') &&
                (p.refNetId ?? '') === (probeSpec.refNetId ?? '');
              return samePos && sameRef;
            }
            if (probeSpec.wireId) {
              return p.wireId === probeSpec.wireId;
            }
            return (
              !p.wireId &&
              p.nodeId === probeSpec.nodeId &&
              (p.pinId ?? '') === (probeSpec.pinId ?? '')
            );
          });
      if (dup) {
        // Re-pin existing probe cleanly to the newly clicked coordinates along the wire/part
        const updated: SchematicProbeMarker = {
          ...dup,
          x: probeSpec.x,
          y: probeSpec.y,
          anchorX: probeSpec.anchorX ?? probeSpec.x,
          anchorY: probeSpec.anchorY ?? probeSpec.y,
          attached: true,
          netId: probeSpec.netId ?? dup.netId,
          refNodeId: probeSpec.refNodeId ?? dup.refNodeId,
          refPinId: probeSpec.refPinId ?? dup.refPinId,
          refNetId: probeSpec.refNetId ?? dup.refNetId,
          refX: probeSpec.refX ?? dup.refX,
          refY: probeSpec.refY ?? dup.refY,
          label: probeSpec.label || dup.label,
        };
        set({
          schematicDoc: {
            ...s.schematicDoc,
            probes: existingProbes.map((p) => (p.id === dup.id ? updated : p)),
            revision: s.schematicDoc.revision + 1,
          },
        });
        return updated;
      }

      // First connected probe always lights up bright yellow (#facc15); each subsequent probe gets a vivid distinct color!
      const usedColors = new Set(existingProbes.filter((p) => p.attached !== false).map((p) => p.color));
      const pickDistinctColor = (preferredIdx: number): string => {
        for (let i = 0; i < DEFAULT_PROBE_COLORS.length; i++) {
          const c = DEFAULT_PROBE_COLORS[(preferredIdx + i) % DEFAULT_PROBE_COLORS.length];
          if (!usedColors.has(c)) return c;
        }
        return DEFAULT_PROBE_COLORS[existingProbes.length % DEFAULT_PROBE_COLORS.length];
      };

      const defaultColor =
        probeSpec.color ??
        (usedColors.size === 0
          ? DEFAULT_PROBE_COLORS[0]
          : probeSpec.kind === 'current'
            ? pickDistinctColor(2)
            : probeSpec.kind === 'power'
              ? pickDistinctColor(4)
              : probeSpec.kind === 'voltage-diff'
                ? pickDistinctColor(1 + existingProbes.filter((p) => p.kind === 'voltage-diff').length)
                : pickDistinctColor(usedColors.size));

      const marker: SchematicProbeMarker = {
        id: probeSpec.id ?? nextUid('prb'),
        kind: probeSpec.kind,
        nodeId: probeSpec.nodeId,
        pinId: probeSpec.pinId,
        wireId: probeSpec.wireId,
        netId: probeSpec.netId,
        ...(probeSpec.refNodeId !== undefined ? { refNodeId: probeSpec.refNodeId } : {}),
        ...(probeSpec.refPinId !== undefined ? { refPinId: probeSpec.refPinId } : {}),
        ...(probeSpec.refNetId !== undefined ? { refNetId: probeSpec.refNetId } : {}),
        ...(probeSpec.refX !== undefined ? { refX: probeSpec.refX } : {}),
        ...(probeSpec.refY !== undefined ? { refY: probeSpec.refY } : {}),
        anchorX: probeSpec.anchorX ?? probeSpec.x,
        anchorY: probeSpec.anchorY ?? probeSpec.y,
        attached: probeSpec.attached ?? true,
        label: probeSpec.label,
        color: defaultColor,
        x: probeSpec.x,
        y: probeSpec.y,
      };

      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        probes: [...existingProbes, marker],
        revision: s.schematicDoc.revision + 1,
      };
      const rt = getSchematicRuntime();
      set({
        schematicDoc: nextDoc,
        pspiceResult:
          rt && s.pspicePlotterOpen
            ? rt.runPSpiceAnalysis(nextDoc, s.pspiceProfile, s.globalFidelity)
            : s.pspiceResult,
      });
      return marker;
    },

    updateSchematicProbe: (probeId, patch) => {
      const s = get();
      const existingProbes = s.schematicDoc.probes ?? [];
      if (!existingProbes.some((p) => p.id === probeId)) return;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        probes: existingProbes.map((p) => (p.id === probeId ? { ...p, ...patch } : p)),
        revision: s.schematicDoc.revision + 1,
      };
      const rt = getSchematicRuntime();
      set({
        schematicDoc: nextDoc,
        pspiceResult:
          rt && (s.pspicePlotterOpen || s.pspiceResult !== null)
            ? rt.runPSpiceAnalysis(nextDoc, s.pspiceProfile, s.globalFidelity)
            : s.pspiceResult,
      });
    },

    removeSchematicProbe: (probeId) => {
      const s = get();
      const existingProbes = s.schematicDoc.probes ?? [];
      if (!existingProbes.some((p) => p.id === probeId)) return;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        probes: existingProbes.filter((p) => p.id !== probeId),
        revision: s.schematicDoc.revision + 1,
      };
      const rt = getSchematicRuntime();
      set({
        schematicDoc: nextDoc,
        pspiceResult:
          rt && (s.pspicePlotterOpen || s.pspiceResult !== null)
            ? rt.runPSpiceAnalysis(nextDoc, s.pspiceProfile, s.globalFidelity)
            : null,
      });
    },

    setPspiceProfile: (patch) => {
      const s = get();
      const nextProfile: PSpiceProfileConfig = { ...s.pspiceProfile, ...patch };
      const rt = getSchematicRuntime();
      if (s.pspicePlotterOpen && rt) {
        const result = rt.runPSpiceAnalysis(s.schematicDoc, nextProfile, s.globalFidelity);
        set({ pspiceProfile: nextProfile, pspiceResult: result });
      } else {
        set({ pspiceProfile: nextProfile });
      }
    },

    runPspiceAnalysis: (kindOverride, targetView) => {
      const s = get();
      const profile: PSpiceProfileConfig = kindOverride
        ? { ...s.pspiceProfile, kind: kindOverride }
        : s.pspiceProfile;
      const nextView: 'analyzer' | 'scope' =
        targetView ?? (s.schematicInstrumentView === 'scope' ? 'scope' : 'analyzer');

      const rt = getSchematicRuntime();
      if (!rt) {
        set({
          pspiceProfile: profile,
          pspicePlotterOpen: nextView === 'analyzer' || nextView === 'scope',
          schematicInstrumentView: nextView,
        });
        runLazyHydrateThen(() => {
          get().runPspiceAnalysis(kindOverride, nextView);
        });
        return null;
      }

      const result: PSpiceAnalysisResult = rt.runPSpiceAnalysis(
        s.schematicDoc,
        profile,
        s.globalFidelity
      );
      set({
        pspiceProfile: profile,
        pspiceResult: result,
        pspicePlotterOpen: nextView === 'analyzer' || nextView === 'scope',
        schematicInstrumentView: nextView,
      });
      return result;
    },

    setPspicePlotterOpen: (open) =>
      set((s) => ({
        pspicePlotterOpen: open,
        schematicInstrumentView: open
          ? 'analyzer'
          : s.schematicInstrumentView === 'analyzer' || s.schematicInstrumentView === 'scope'
            ? 'none'
            : s.schematicInstrumentView,
      })),

    setSchematicVisualMode: (mode) => {
      const s = get();
      if ((s.schematicDoc.visualMode ?? 'ieee') === mode) return;
      const nextDoc: SchematicDocument = {
        ...s.schematicDoc,
        visualMode: mode,
        revision: s.schematicDoc.revision + 1,
      };
      set({ schematicDoc: nextDoc });
      if (s.schematicSimRun) {
        get().stepSchematicSimulation();
      }
    },

    openSchematicInstrument: (view) => {
      if (view === 'scope') {
        get().runPspiceAnalysis(undefined, 'scope');
        return;
      }
      if (view === 'analyzer') {
        get().runPspiceAnalysis(undefined, 'analyzer');
        return;
      }
      set({
        schematicInstrumentView: 'dmm',
        pspicePlotterOpen: false,
      });
      runLazyHydrateThen(() => {
        get().stepSchematicSimulation();
      });
    },

    closeSchematicInstrument: () =>
      set({
        schematicInstrumentView: 'none',
        pspicePlotterOpen: false,
      }),
  };
};
