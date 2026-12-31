/**
 * CircuitLoft — Progressive Guided Circuit & IoT Labs Slice (40 Labs + Phase 17 Progress Save/Resume)
 */

import { getDefaultParams15 } from '../../core/catalog';
import { resetBlackBoxStates } from '../../core/blackbox';
import { relocateBlockedWireEndpoints } from '../../core/workbenchCollision';
import type { FidelityMode } from '../../core/contracts';
import { ENABLE_LAB_AUTO_BUILD, getLabById, materializeLabPreset } from '../../core/labs';
import {
  sanitizeAcSourceState,
  sanitizeMultimeterState,
  sanitizePsuState,
  sanitizeRigolState,
  structuredCloneSafe,
} from '../../core/projectFile';
import {
  clearAllArduinoRuntimes,
  createEmptySimulationResult,
  resetDigitalLogicStates,
} from '../../core/simulation';
import {
  computeCalLugActive,
  getElectricallyConnectedComponents,
  loadCompletedLabIds,
  loadLabProgressMap,
  pushHistory,
  recomputeNetlist,
  saveCompletedLabIds,
  saveLabProgressMap,
  takeSnapshot,
} from '../helpers/benchHelpers';
import {
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
  type LabSavedProgress,
  type StudioSliceCreator,
  type StudioStoreState,
} from '../helpers/storeTypes';

export type LabsSlice = Pick<
  StudioStoreState,
  | 'activeLabId'
  | 'completedLabIds'
  | 'labProgressById'
  | 'labModalOpen'
  | 'labSheetOpen'
  | 'labDrawerOpen'
  | 'lastLabEval'
  | 'openLabModal'
  | 'closeLabModal'
  | 'openLabSheet'
  | 'closeLabSheet'
  | 'setLabDrawerOpen'
  | 'startLab'
  | 'exitLab'
  | 'autoBuildLab'
  | 'evaluateActiveLab'
  | 'saveActiveLabProgress'
  | 'resumeSavedLab'
  | 'clearLabProgress'
>;

export const createLabsSlice: StudioSliceCreator<LabsSlice> = (set, get) => ({
  activeLabId: null,
  completedLabIds: loadCompletedLabIds(),
  labProgressById: loadLabProgressMap(),
  labModalOpen: false,
  labSheetOpen: false,
  labDrawerOpen: true,
  lastLabEval: null,

  openLabModal: () => set({ labModalOpen: true, pickModalOpen: false }),
  closeLabModal: () => set({ labModalOpen: false }),
  openLabSheet: () => set({ labSheetOpen: true }),
  closeLabSheet: () => set({ labSheetOpen: false }),
  setLabDrawerOpen: (open) => set({ labDrawerOpen: open }),

  startLab: (labId) => {
    const lab = getLabById(labId);
    if (!lab) return;
    set({
      activeLabId: lab.id,
      labModalOpen: false,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
      mcuDraftCode: {},
    });
  },

  exitLab: () =>
    set({
      activeLabId: null,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
    }),

  autoBuildLab: (labId) => {
    if (!ENABLE_LAB_AUTO_BUILD) return false;
    const lab = getLabById(labId);
    if (!lab) return false;

    const s = get();
    resetDigitalLogicStates();
    resetBlackBoxStates();
    const snap = materializeLabPreset(lab.id, lab.buildPreset());
    const netlist = recomputeNetlist({
      modules: snap.modules,
      components: snap.components,
      wires: snap.wires,
      instruments: snap.instruments,
      rigol: snap.rigol,
    });

    const prevSeq = s.cameraCommand?.seq ?? 0;

    set({
      ...pushHistory(s),
      projectName: lab.titleEn,
      modules: snap.modules,
      instruments: snap.instruments,
      components: snap.components,
      wires: snap.wires,
      sceneObjects: snap.sceneObjects ?? [],
      rigol: snap.rigol,
      psu: snap.psu,
      acSource: snap.acSource,
      multimeter: snap.multimeter,
      globalFidelity: snap.globalFidelity,
      pickedDeviceIds: snap.pickedDeviceIds,
      netlist,
      simulationRunning: true,
      flirView: false,
      simResult: createEmptySimulationResult(snap.globalFidelity),
      lastBurnoutEvent: null,
      mcuDraftCode: {},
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
      activeLabId: lab.id,
      labModalOpen: false,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
      schematicDirtyFrom3D: false,
      cameraCommand: { seq: prevSeq + 1, preset: 'fit-bench' },
    });

    // Run an immediate live physics tick so PSU/AC/DMM/RIGOL & LEDs are live on frame 1!
    get().stepSimulation(0.05);
    return true;
  },

  evaluateActiveLab: () => {
    const labId = get().activeLabId;
    const lab = getLabById(labId);
    if (!lab) return null;

    // Ensure telemetry & transient buffers reflect the exact latest bench state
    get().stepSimulation(0.05);
    const s = get();
    const activeComponents = getElectricallyConnectedComponents(s.components, s.movingComponentId);

    const result = lab.verify({
      modules: s.modules,
      instruments: s.instruments,
      components: activeComponents,
      wires: s.wires,
      sceneObjects: s.sceneObjects,
      psu: s.psu,
      acSource: s.acSource,
      rigol: s.rigol,
      multimeter: s.multimeter,
      netlist: s.netlist,
      simResult: s.simResult,
    });

    const totalCount = result.criteria.length;
    const passedCount = result.criteria.filter((c) => c.passed).length;
    const percent =
      totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : result.passed ? 100 : 0;

    let completedLabIds = s.completedLabIds;
    if (result.passed && !completedLabIds.includes(lab.id)) {
      completedLabIds = [...completedLabIds, lab.id];
      saveCompletedLabIds(completedLabIds);
    }

    const progressEntry: LabSavedProgress = {
      labId: lab.id,
      percent,
      passedCount,
      totalCount,
      updatedAt: new Date().toISOString(),
      snapshot: takeSnapshot(s),
    };
    const labProgressById = {
      ...s.labProgressById,
      [lab.id]: progressEntry,
    };
    saveLabProgressMap(labProgressById);

    set({
      lastLabEval: result,
      completedLabIds,
      labProgressById,
    });
    return result;
  },

  saveActiveLabProgress: () => {
    const labId = get().activeLabId;
    const lab = getLabById(labId);
    if (!lab) return;

    // Evaluate silently so saved percent/counts always mirror the saved bench snapshot
    const s = get();
    const activeComponents = getElectricallyConnectedComponents(s.components, s.movingComponentId);
    const evalRes = lab.verify({
      modules: s.modules,
      instruments: s.instruments,
      components: activeComponents,
      wires: s.wires,
      sceneObjects: s.sceneObjects,
      psu: s.psu,
      acSource: s.acSource,
      rigol: s.rigol,
      multimeter: s.multimeter,
      netlist: s.netlist,
      simResult: s.simResult,
    });

    const totalCount = evalRes.criteria.length;
    const passedCount = evalRes.criteria.filter((c) => c.passed).length;
    const percent =
      totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : evalRes.passed ? 100 : 0;

    let completedLabIds = s.completedLabIds;
    if (evalRes.passed && !completedLabIds.includes(lab.id)) {
      completedLabIds = [...completedLabIds, lab.id];
      saveCompletedLabIds(completedLabIds);
    }

    const entry: LabSavedProgress = {
      labId: lab.id,
      percent,
      passedCount,
      totalCount,
      updatedAt: new Date().toISOString(),
      snapshot: takeSnapshot(s),
    };
    const labProgressById = {
      ...s.labProgressById,
      [lab.id]: entry,
    };
    saveLabProgressMap(labProgressById);
    set({ labProgressById, completedLabIds });
  },

  resumeSavedLab: (labId) => {
    const s = get();
    const lab = getLabById(labId);
    const saved = s.labProgressById[labId];
    if (!lab || !saved?.snapshot) return false;

    const snap = saved.snapshot;
    const rigol = sanitizeRigolState(snap.rigol ?? {}, createDefaultRigolState());
    rigol.calLugActive = computeCalLugActive(rigol);
    const psu = sanitizePsuState(snap.psu, createDefaultPsuState());
    const acSource = sanitizeAcSourceState(snap.acSource, createDefaultAcSourceState());
    const multimeter = sanitizeMultimeterState(snap.multimeter, createDefaultMultimeterState());
    const globalFidelity: FidelityMode = snap.globalFidelity ?? 'semi-ideal';

    const modules = structuredCloneSafe(snap.modules ?? []);
    const instruments = structuredCloneSafe(snap.instruments ?? []);
    const components = structuredCloneSafe(snap.components ?? []).map((c) => ({
      ...c,
      params15: { ...getDefaultParams15(c.catalogId), ...(c.params15 ?? {}) },
    }));
    // Phase 21: Electrically-lossless healing of stale saved lab snapshots whose wires sit inside covered bodies (e.g. pre-Phase-21 5161AS C..H wires)
    const { wires } = relocateBlockedWireEndpoints(
      structuredCloneSafe(snap.wires ?? []),
      components,
      modules
    );
    const sceneObjects = structuredCloneSafe(snap.sceneObjects ?? []);
    const pickedDeviceIds = structuredCloneSafe(snap.pickedDeviceIds ?? []);

    clearAllArduinoRuntimes();
    resetDigitalLogicStates();
    resetBlackBoxStates();

    const netlist = recomputeNetlist({
      modules,
      components,
      wires,
      instruments,
      rigol,
    });

    const prevSeq = s.cameraCommand?.seq ?? 0;

    set({
      ...pushHistory(s),
      projectName: lab.titleEn,
      modules,
      instruments,
      components,
      wires,
      sceneObjects,
      rigol,
      psu,
      acSource,
      multimeter,
      globalFidelity,
      pickedDeviceIds,
      netlist,
      simulationRunning: true,
      flirView: false,
      simResult: createEmptySimulationResult(globalFidelity),
      lastBurnoutEvent: null,
      codeEditorOpen: false,
      codeEditorTargetId: null,
      mcuSerialLogs: {},
      mcuCompileErrors: {},
      mcuDraftCode: {},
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
      activeLabId: lab.id,
      labModalOpen: false,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
      appMode: 'workbench',
      schematicDirtyFrom3D: false,
      cameraCommand: { seq: prevSeq + 1, preset: 'fit-bench' },
    });

    get().stepSimulation(0.05);
    return true;
  },

  clearLabProgress: (labId) => {
    const s = get();
    if (!(labId in s.labProgressById)) return;
    const next = { ...s.labProgressById };
    delete next[labId];
    saveLabProgressMap(next);
    set({ labProgressById: next });
  },
});
