/**
 * CircuitLoft — Modular Workbench, Components, Wires, Selection, Undo/Redo & .vclab Persistence Slice
 */

import {
  countParamDifferences,
  createUserSavedPartId,
  getCatalogDevice,
  getDefaultIotConfig,
  getDefaultParams15,
  isCustomBlankCatalogId,
  isFactoryRealElectronicsId,
  loadUserSavedParts,
  persistUserSavedParts,
  SCENE_OBJECT_SPECS,
  type UserSavedPart,
} from '../../core/catalog';
import {
  getAllBlackBoxDefinitions,
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
  registerBlackBox,
  resetBlackBoxStates,
} from '../../core/blackbox';
import {
  formatEngineeringValue,
  formatResistance,
  parseEngineeringValue,
  parseResistanceInput,
} from '../../core/colorCodes';
import {
  computeAttachPowerRailPlacement,
  getHoleById,
  getPhysicalMaxPinSpanCols,
  getPhysicalMinPinSpanCols,
  makeHoleKey,
  resolveRigidPinHoles,
  syncBreadboardGeometryFromManifest,
  validateTwoPinSpan,
} from '../../core/breadboardGeometry';
import {
  checkBoardComponentWorldCollision,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  findClearBreadboardPose,
  findClearSceneObjectPose,
  relocateBlockedWireEndpoints,
} from '../../core/workbenchCollision';
import type {
  ComponentParameters15,
  FidelityMode,
  LedColorId,
  NumericParam15Key,
  RigolChannelId,
  SevenSegColorId,
} from '../../core/contracts';
import {
  clearAutoSaveStorage,
  createVclabProject,
  loadAutoSaveFromStorage,
  sanitizeAcSourceState,
  sanitizeMultimeterState,
  sanitizePsuState,
  sanitizeRigolState,
  saveAutoSaveToStorage,
  structuredCloneSafe,
  VCLAB_STORAGE_KEY,
} from '../../core/projectFile';
import {
  DEFAULT_SUBTRACK_ID,
  getAutoSaveKeyForSubTrack,
  type ElectronicsSubTrackId,
} from '../../core/subtracks';
import {
  AMBIENT_TEMP_C,
  clearAllArduinoRuntimes,
  clearArduinoRuntimeSerial,
  clearMnaTransientCache,
  compileArduinoSketch,
  createEmptySimulationResult,
  getDefaultArduinoSketch,
  pushArduinoRuntimeSerialInput,
  resetArduinoRuntime,
  resetDigitalLogicStates,
} from '../../core/simulation';
import {
  COMP_ENDPOINT_BOARD_ID,
  makeComponentPinEndpoint,
  parseComponentPinEndpoint,
  type AcSourceState,
  type BenchModule,
  type JumperWire,
  type MultimeterState,
  type PinConnection,
  type PlacedComponent,
  type PlacedSceneObject,
  type PsuState,
  type WireEndpoint,
} from '../../core/types';
import {
  computeCalLugActive,
  nextDesignator,
  nextUid,
  pushHistory,
  recomputeNetlist,
  syncCircuitAfterMutation,
  takeSnapshot,
} from '../helpers/benchHelpers';
import {
  createDefaultAcSourceState,
  createDefaultFuncGenState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRfFieldMeterState,
  createDefaultRigolState,
  createDefaultSpectrumAnalyzerState,
  MAX_UNDO_HISTORY,
  type StudioSliceCreator,
  type StudioStoreState,
  type WorkbenchClipboardItem,
} from '../helpers/storeTypes';

const initialNetlist = recomputeNetlist({
  modules: [],
  components: [],
  wires: [],
  instruments: [],
  rigol: createDefaultRigolState(),
});

/**
 * Full-page datasheet: merge per-instance datasheet overrides (edited before placement in the
 * catalog datasheet page) onto a fresh copy of the immutable factory defaults.
 */
function applyPlacementParamOverrides(
  device: NonNullable<ReturnType<typeof getCatalogDevice>>,
  base: ComponentParameters15,
  overrides: Partial<ComponentParameters15> | null,
  current: { value: string; numericValue: number | undefined }
): {
  params15: ComponentParameters15;
  edited: boolean;
  blankKeys: NumericParam15Key[];
  value: string;
  numericValue: number | undefined;
} {
  const isBlank = isCustomBlankCatalogId(device.id);
  if (!overrides) {
    return { params15: base, edited: false, blankKeys: [], value: current.value, numericValue: current.numericValue };
  }
  const next: ComponentParameters15 = { ...base };
  const blankKeys: NumericParam15Key[] = [];
  let edited = false;
  let value = current.value;
  let numericValue = current.numericValue;
  for (const [rawKey, rawVal] of Object.entries(overrides)) {
    if (rawVal === undefined || rawVal === null) continue;
    const key = rawKey as keyof ComponentParameters15;
    (next as unknown as Record<string, unknown>)[key] = rawVal;
    if (typeof rawVal === 'number') {
      blankKeys.push(key as NumericParam15Key);
      const isNominalOnParametric = key === 'nominalValue' && Boolean(device.parametricPassive);
      const factoryVal = base[key];
      if (!isNominalOnParametric && (typeof factoryVal !== 'number' || Math.abs(factoryVal - rawVal) > Math.abs(factoryVal) * 1e-9)) {
        edited = true;
      }
      if (key === 'nominalValue' && rawVal > 0) {
        numericValue = rawVal;
        value =
          device.category === 'resistors'
            ? formatResistance(rawVal)
            : device.unit
              ? formatEngineeringValue(rawVal, device.unit)
              : value;
      }
      if (key === 'zenerVoltageV' && rawVal > 0 && device.id === 'diode-zener-5v1') {
        numericValue = rawVal;
        value = `${Number(rawVal.toPrecision(3))} V`;
      }
    } else if (key === 'bjtPolarity' && (rawVal === 'npn' || rawVal === 'pnp')) {
      if (isBlank) value = `Q? (${rawVal.toUpperCase()})`;
      else if (base.bjtPolarity !== rawVal) edited = true;
    } else if (key === 'mosfetChannel' && (rawVal === 'nch' || rawVal === 'pch')) {
      if (isBlank) value = `M? (${rawVal === 'nch' ? 'N-Ch' : 'P-Ch'})`;
      else if (base.mosfetChannel !== rawVal) edited = true;
    }
  }
  return {
    params15: next,
    edited: isBlank ? false : edited,
    blankKeys: isBlank ? Array.from(new Set(blankKeys)) : [],
    value,
    numericValue,
  };
}

export type WorkbenchSlice = Pick<
  StudioStoreState,
  | 'projectName'
  | 'projectCreatedAt'
  | 'modules'
  | 'components'
  | 'wires'
  | 'sceneObjects'
  | 'globalFidelity'
  | 'pickedDeviceIds'
  | 'netlist'
  | 'activeTool'
  | 'placingCatalogId'
  | 'pendingPlacementValue'
  | 'pendingPlacementParams15'
  | 'placementRotationDeg'
  | 'twoPinDraft'
  | 'wireStyle'
  | 'wireColor'
  | 'wireDraft'
  | 'movingComponentId'
  | 'movingBenchEntity'
  | 'selection'
  | 'hoverInfo'
  | 'contextMenu'
  | 'datasheetModal'
  | 'catalogDatasheet'
  | 'userSavedParts'
  | 'lastSavedUserPartId'
  | 'wireDatasheetWireId'
  | 'collisionWarning'
  | 'pickModalOpen'
  | 'theme'
  | 'lang'
  | 'activeSubTrack'
  | 'returnStudio'
  | 'showPins'
  | 'showViOverlay'
  | 'muted'
  | 'viewShowAxes'
  | 'viewShowBoundingBox'
  | 'viewWireframe'
  | 'viewShowGrid'
  | 'viewOrthographic'
  | 'viewMouseControl'
  | 'cameraCommand'
  | 'assetManifest'
  | 'historyPast'
  | 'historyFuture'
  | 'canUndo'
  | 'canRedo'
  | 'addBenchModule'
  | 'moveBenchModule'
  | 'rotateBenchModule'
  | 'attachPowerRailToModule'
  | 'detachPowerRailsFromModule'
  | 'removeBenchModule'
  | 'addSceneObject'
  | 'moveSceneObject'
  | 'setSceneObjectPoseLive'
  | 'updateSceneObject'
  | 'removeSceneObject'
  | 'addPickedDevice'
  | 'removePickedDevice'
  | 'startPlacingDevice'
  | 'setPendingPlacementValue'
  | 'rotatePlacement'
  | 'cancelActiveDraft'
  | 'setTwoPinPin1'
  | 'updateTwoPinHover'
  | 'commitTwoPinPlacement'
  | 'placeRigidComponent'
  | 'placeBenchComponent'
  | 'moveBenchComponent'
  | 'updateIotConfig'
  | 'triggerIotPulse'
  | 'startMovingComponent'
  | 'startMovingEntity'
  | 'repositionComponent'
  | 'updateComponentValue'
  | 'updateComponentBands'
  | 'rotateComponent'
  | 'removeComponent'
  | 'updateComponentParam15'
  | 'resetComponentDatasheet'
  | 'clearComponentParam15Key'
  | 'setCustomComponentPolarity'
  | 'setComponentFidelityOverride'
  | 'setPotentiometerWiper'
  | 'toggleSwitchState'
  | 'setLedColor'
  | 'setSevenSegColor'
  | 'setWireStyle'
  | 'setWireColor'
  | 'startWireDraft'
  | 'addWireDraftWaypoint'
  | 'popWireDraftWaypoint'
  | 'updateWireDraftHover'
  | 'commitWireDraft'
  | 'addWire'
  | 'updateWireColor'
  | 'updateWireStyle'
  | 'updateWireConductor'
  | 'convertAllWiresStyle'
  | 'updateWireWaypoint'
  | 'clearWireWaypoints'
  | 'removeWire'
  | 'setActiveTool'
  | 'setSelection'
  | 'deleteSelection'
  | 'workbenchClipboard'
  | 'workbenchClipboardPasteCount'
  | 'copySelection'
  | 'pasteClipboard'
  | 'openContextMenu'
  | 'closeContextMenu'
  | 'openDatasheetModal'
  | 'openSchematicDatasheetModal'
  | 'setDatasheetModalTab'
  | 'closeDatasheetModal'
  | 'openCatalogDatasheet'
  | 'closeCatalogDatasheet'
  | 'saveUserCustomPart'
  | 'deleteUserCustomPart'
  | 'clearLastSavedUserPartId'
  | 'openWireDatasheet'
  | 'closeWireDatasheet'
  | 'setHoverInfo'
  | 'setCollisionWarning'
  | 'setPickModalOpen'
  | 'setTheme'
  | 'toggleTheme'
  | 'setLang'
  | 'toggleLang'
  | 'setActiveSubTrack'
  | 'setReturnStudio'
  | 'setShowPins'
  | 'toggleShowPins'
  | 'setShowViOverlay'
  | 'toggleShowViOverlay'
  | 'setMuted'
  | 'toggleMuted'
  | 'toggleViewShowAxes'
  | 'toggleViewShowBoundingBox'
  | 'toggleViewWireframe'
  | 'toggleViewShowGrid'
  | 'toggleViewOrthographic'
  | 'setViewMouseControl'
  | 'issueCameraCommand'
  | 'setAssetManifest'
  | 'undo'
  | 'redo'
  | 'newProject'
  | 'setProjectName'
  | 'exportVclabProject'
  | 'loadVclabProject'
  | 'autoSave'
  | 'restoreAutoSave'
  | 'codeEditorOpen'
  | 'codeEditorTargetId'
  | 'mcuSerialLogs'
  | 'mcuCompileErrors'
  | 'mcuDraftCode'
  | 'openCodeEditor'
  | 'closeCodeEditor'
  | 'setCodeEditorTarget'
  | 'setMcuDraftCode'
  | 'verifyArduinoSketch'
  | 'uploadArduinoSketch'
  | 'stopArduinoSketch'
  | 'resetMcuSketch'
  | 'sendMcuSerialInput'
  | 'clearMcuSerial'
  | 'enterPcbMode'
  | 'exitPcbMode'
>;

export const createWorkbenchSlice: StudioSliceCreator<WorkbenchSlice> = (set, get) => ({
  projectName: 'Untitled Circuit',
  projectCreatedAt: new Date().toISOString(),
  modules: [],
  components: [],
  wires: [],
  sceneObjects: [],
  globalFidelity: 'realistic',
  pickedDeviceIds: [],
  netlist: initialNetlist,

  activeTool: 'select',
  placingCatalogId: null,
  pendingPlacementValue: null,
  pendingPlacementParams15: null,
  placementRotationDeg: 0,
  twoPinDraft: null,
  wireStyle: 'arched',
  wireColor: 'red',
  wireDraft: null,
  movingComponentId: null,
  movingBenchEntity: null,

  selection: null,
  workbenchClipboard: null,
  workbenchClipboardPasteCount: 0,
  hoverInfo: null,
  contextMenu: null,
  datasheetModal: null,
  catalogDatasheet: null,
  userSavedParts: loadUserSavedParts(),
  lastSavedUserPartId: null,
  wireDatasheetWireId: null,
  collisionWarning: null,
  pickModalOpen: false,
  theme: 'dark',
  lang: 'en',
  activeSubTrack: DEFAULT_SUBTRACK_ID,
  returnStudio: null,
  showPins: false,
  showViOverlay: false,
  muted: false,
  viewShowAxes: true,
  viewShowBoundingBox: false,
  viewWireframe: false,
  viewShowGrid: true,
  viewOrthographic: false,
  viewMouseControl: 'orbit',
  cameraCommand: null,
  assetManifest: null,

  historyPast: [],
  historyFuture: [],
  canUndo: false,
  canRedo: false,

  codeEditorOpen: false,
  codeEditorTargetId: null,
  mcuSerialLogs: {},
  mcuCompileErrors: {},
  mcuDraftCode: {},

  // ==================== BENCH MODULES ====================
  addBenchModule: (catalogId, pos) => {
    const s = get();
    const device = getCatalogDevice(catalogId);
    const prefix = device?.designatorPrefix ?? 'BB';
    const scene = {
      modules: s.modules,
      components: s.components,
      instruments: s.instruments,
      sceneObjects: s.sceneObjects,
    };

    let targetX: number;
    let targetZ: number;
    let targetRotY: number;
    if (pos !== undefined) {
      targetX = pos.x;
      targetZ = pos.z;
      targetRotY = pos.rotationY ?? 0;
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'module',
          moduleKind: catalogId,
          x: targetX,
          z: targetZ,
          rotationY: targetRotY,
          snappedToModuleId: pos.attachedToId,
        },
        scene
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return null;
      }
    } else {
      const clearPose = findClearBreadboardPose(catalogId, scene, 0, 0, 0);
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'module',
          moduleKind: catalogId,
          x: clearPose.x,
          z: clearPose.z,
          rotationY: clearPose.rotationY,
        },
        scene
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return null;
      }
      targetX = clearPose.x;
      targetZ = clearPose.z;
      targetRotY = clearPose.rotationY;
    }

    const mod: BenchModule = {
      id: nextUid('mod'),
      kind: catalogId,
      catalogId,
      label: nextDesignator(prefix, s.modules),
      x: targetX,
      y: 0,
      z: targetZ,
      rotationY: targetRotY,
      attachedToId: pos?.attachedToId,
      attachedEdge: pos?.attachedEdge,
    };
    const modules = [...s.modules, mod];
    const pickedDeviceIds = s.pickedDeviceIds.includes(catalogId)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, catalogId];

    set({
      ...pushHistory(s),
      modules,
      pickedDeviceIds,
      collisionWarning: null,
      selection: { kind: 'module', id: mod.id },
      netlist: recomputeNetlist({
        modules,
        components: s.components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
      }),
    });
    return mod;
  },

  moveBenchModule: (id, x, z, rotationY, attachedToId, attachedEdge) => {
    const s = get();
    const existing = s.modules.find((m) => m.id === id);
    if (!existing) return;
    const nextRotY = rotationY ?? existing.rotationY;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'module',
        moduleKind: existing.kind,
        x,
        z,
        rotationY: nextRotY,
        excludeId: id,
        snappedToModuleId: attachedToId,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const modules = s.modules.map((m) =>
      m.id === id
        ? {
            ...m,
            x,
            z,
            rotationY: nextRotY,
            attachedToId,
            attachedEdge,
          }
        : m
    );
    set({
      ...pushHistory(s),
      modules,
      collisionWarning: null,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'module' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
      netlist: recomputeNetlist({
        modules,
        components: s.components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
      }),
    });
  },

  rotateBenchModule: (id, deltaDeg = 90) => {
    const s = get();
    const existing = s.modules.find((m) => m.id === id);
    if (!existing) return;
    const deltaRad = (deltaDeg * Math.PI) / 180;
    const nextRotY = existing.rotationY + deltaRad;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'module',
        moduleKind: existing.kind,
        x: existing.x,
        z: existing.z,
        rotationY: nextRotY,
        excludeId: id,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const modules = s.modules.map((m) =>
      m.id === id ? { ...m, rotationY: nextRotY } : m
    );
    set({ ...pushHistory(s), modules, collisionWarning: null });
  },

  attachPowerRailToModule: (moduleId, side = 'north') => {
    const s = get();
    const target = s.modules.find((m) => m.id === moduleId);
    if (!target) return null;
    const placement = computeAttachPowerRailPlacement(target, s.modules, side);
    if (!placement) return null;
    return get().addBenchModule('bb-power-rail', {
      x: placement.x,
      z: placement.z,
      rotationY: placement.rotationY,
      attachedToId: target.id,
      attachedEdge: placement.edge,
    });
  },

  detachPowerRailsFromModule: (moduleId) => {
    const s = get();
    const attachedRailIds = new Set(
      s.modules
        .filter((m) => m.kind === 'bb-power-rail' && m.attachedToId === moduleId)
        .map((m) => m.id)
    );
    if (attachedRailIds.size === 0) return;

    const modules = s.modules.filter((m) => !attachedRailIds.has(m.id));
    const components = s.components.filter(
      (c) => !c.pins.some((p) => attachedRailIds.has(p.boardId))
    );
    const wires = s.wires.filter(
      (w) => !attachedRailIds.has(w.start.boardId) && !attachedRailIds.has(w.end.boardId)
    );

    // Clean any ghost instrument probe / lead targets attached to the detached rails
    const nextRigol = structuredCloneSafe(s.rigol);
    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const target = nextRigol.channels[ch].probeTarget;
      if (target?.kind === 'hole' && attachedRailIds.has(target.boardId)) {
        nextRigol.channels[ch].probeTarget = null;
      }
    }
    nextRigol.calLugActive = computeCalLugActive(nextRigol);

    const nextPsu: PsuState = {
      ...s.psu,
      posTarget: s.psu.posTarget && attachedRailIds.has(s.psu.posTarget.boardId) ? null : s.psu.posTarget,
      negTarget: s.psu.negTarget && attachedRailIds.has(s.psu.negTarget.boardId) ? null : s.psu.negTarget,
      ch2PosTarget: s.psu.ch2PosTarget && attachedRailIds.has(s.psu.ch2PosTarget.boardId) ? null : s.psu.ch2PosTarget,
      ch2NegTarget: s.psu.ch2NegTarget && attachedRailIds.has(s.psu.ch2NegTarget.boardId) ? null : s.psu.ch2NegTarget,
    };
    const nextAc: AcSourceState = {
      ...s.acSource,
      hotTarget: s.acSource.hotTarget && attachedRailIds.has(s.acSource.hotTarget.boardId) ? null : s.acSource.hotTarget,
      neutralTarget:
        s.acSource.neutralTarget && attachedRailIds.has(s.acSource.neutralTarget.boardId)
          ? null
          : s.acSource.neutralTarget,
    };
    const nextDmm: MultimeterState = {
      ...s.multimeter,
      redTarget: s.multimeter.redTarget && attachedRailIds.has(s.multimeter.redTarget.boardId) ? null : s.multimeter.redTarget,
      blackTarget:
        s.multimeter.blackTarget && attachedRailIds.has(s.multimeter.blackTarget.boardId)
          ? null
          : s.multimeter.blackTarget,
    };

    set({
      ...pushHistory(s),
      modules,
      components,
      wires,
      rigol: nextRigol,
      psu: nextPsu,
      acSource: nextAc,
      multimeter: nextDmm,
      netlist: recomputeNetlist({
        modules,
        components,
        wires,
        instruments: s.instruments,
        rigol: nextRigol,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  removeBenchModule: (id) => {
    const s = get();
    if (!s.modules.some((m) => m.id === id)) return;
    const modules = s.modules
      .filter((m) => m.id !== id)
      .map((m) => (m.attachedToId === id ? { ...m, attachedToId: undefined, attachedEdge: undefined } : m));
    const components = s.components.filter((c) => !c.pins.some((p) => p.boardId === id));
    const wires = s.wires.filter((w) => w.start.boardId !== id && w.end.boardId !== id);

    const nextRigol = structuredCloneSafe(s.rigol);
    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const target = nextRigol.channels[ch].probeTarget;
      if (target?.kind === 'hole' && target.boardId === id) {
        nextRigol.channels[ch].probeTarget = null;
      }
    }
    nextRigol.calLugActive = computeCalLugActive(nextRigol);

    const nextPsu: PsuState = {
      ...s.psu,
      posTarget: s.psu.posTarget?.boardId === id ? null : s.psu.posTarget,
      negTarget: s.psu.negTarget?.boardId === id ? null : s.psu.negTarget,
      ch2PosTarget: s.psu.ch2PosTarget?.boardId === id ? null : s.psu.ch2PosTarget,
      ch2NegTarget: s.psu.ch2NegTarget?.boardId === id ? null : s.psu.ch2NegTarget,
    };
    const nextAc: AcSourceState = {
      ...s.acSource,
      hotTarget: s.acSource.hotTarget?.boardId === id ? null : s.acSource.hotTarget,
      neutralTarget: s.acSource.neutralTarget?.boardId === id ? null : s.acSource.neutralTarget,
    };
    const nextDmm: MultimeterState = {
      ...s.multimeter,
      redTarget: s.multimeter.redTarget?.boardId === id ? null : s.multimeter.redTarget,
      blackTarget: s.multimeter.blackTarget?.boardId === id ? null : s.multimeter.blackTarget,
    };

    set({
      ...pushHistory(s),
      modules,
      components,
      wires,
      rigol: nextRigol,
      psu: nextPsu,
      acSource: nextAc,
      multimeter: nextDmm,
      selection: s.selection?.kind === 'module' && s.selection.id === id ? null : s.selection,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'module' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
      contextMenu:
        s.contextMenu?.target.id === id ||
        (s.contextMenu?.target.kind === 'component' &&
          !components.some((c) => c.id === s.contextMenu!.target.id))
          ? null
          : s.contextMenu,
      datasheetModal:
        s.datasheetModal && !components.some((c) => c.id === s.datasheetModal!.componentId)
          ? null
          : s.datasheetModal,
      netlist: recomputeNetlist({
        modules,
        components,
        wires,
        instruments: s.instruments,
        rigol: nextRigol,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  // ==================== PHASE 14/54: PHYSICAL 3D SCENE OBJECTS & LIGHT SOURCES ====================
  addSceneObject: (catalogId, pos) => {
    const s = get();
    const spec = SCENE_OBJECT_SPECS[catalogId];
    const dims: [number, number, number] = pos?.dimensionsM
      ? [pos.dimensionsM[0], pos.dimensionsM[1], pos.dimensionsM[2]]
      : [spec.defaultDimensionsM[0], spec.defaultDimensionsM[1], spec.defaultDimensionsM[2]];
    const y = pos?.y ?? spec.defaultY ?? 0;
    const rotY = pos?.rotationY ?? 0;
    const scene = {
      modules: s.modules,
      components: s.components,
      instruments: s.instruments,
      sceneObjects: s.sceneObjects,
    };

    let targetX: number;
    let targetZ: number;
    if (pos?.x !== undefined && pos?.z !== undefined) {
      targetX = pos.x;
      targetZ = pos.z;
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'scene-object',
          x: targetX,
          y,
          z: targetZ,
          dimensionsM: dims,
          shape: spec.shape,
          rotationY: rotY,
        },
        scene
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return null;
      }
    } else if (spec.shape === 'light-cursor') {
      // Hovering cursor light spawns directly over center of workbench (zero board collision!)
      targetX = pos?.x ?? 0;
      targetZ = pos?.z ?? 0.04;
    } else {
      const clearPose = findClearSceneObjectPose(
        dims,
        spec.shape,
        scene,
        pos?.x ?? 0,
        pos?.z ?? 0.2,
        rotY
      );
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'scene-object',
          x: clearPose.x,
          y,
          z: clearPose.z,
          dimensionsM: dims,
          shape: spec.shape,
          rotationY: rotY,
        },
        scene
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return null;
      }
      targetX = clearPose.x;
      targetZ = clearPose.z;
    }

    const isLight = Boolean(spec.isLightSource);
    const followCursor =
      pos?.lightFollowCursor !== undefined
        ? Boolean(pos.lightFollowCursor)
        : Boolean(spec.defaultLightFollowCursor);
    const rawLux = pos?.lightIntensityLux ?? spec.defaultLightIntensityLux;
    const clampedLux =
      rawLux !== undefined ? Math.max(50, Math.min(1000, Math.round(rawLux))) : undefined;

    const obj: PlacedSceneObject = {
      id: nextUid('obj'),
      catalogId,
      shape: spec.shape,
      label: pos?.label ?? nextDesignator(isLight ? 'LIGHT' : 'OBJ', s.sceneObjects),
      x: targetX,
      y,
      z: targetZ,
      rotationY: rotY,
      dimensionsM: dims,
      colorHex: pos?.colorHex ?? spec.defaultColorHex,
      reflectivity: spec.defaultReflectivity,
      ...(isLight
        ? {
            lightEnabled: pos?.lightEnabled ?? spec.defaultLightEnabled ?? true,
            lightIntensityLux: clampedLux ?? (spec.shape === 'light-cursor' ? 900 : 350),
            lightFollowCursor: followCursor,
            lightColorHex: pos?.lightColorHex ?? spec.defaultLightColorHex ?? '#ffb347',
          }
        : {}),
    };

    // Only one cursor-following light should actively track the pointer at a time
    const existingList =
      spec.shape === 'light-cursor' && followCursor
        ? s.sceneObjects.map((o) =>
            o.shape === 'light-cursor' && o.lightFollowCursor
              ? { ...o, lightFollowCursor: false }
              : o
          )
        : s.sceneObjects;

    const sceneObjects = [...existingList, obj];
    const pickedDeviceIds = s.pickedDeviceIds.includes(catalogId)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, catalogId];

    set({
      ...pushHistory(s),
      sceneObjects,
      pickedDeviceIds,
      collisionWarning: null,
      selection: { kind: 'scene-object', id: obj.id },
    });
    syncCircuitAfterMutation(get);
    return obj;
  },

  moveSceneObject: (id, x, z, y, rotationY, historyFromPose) => {
    const s = get();
    const existing = s.sceneObjects.find((o) => o.id === id);
    if (!existing) return;
    const nextY = y !== undefined ? y : existing.y;
    const nextRotY = rotationY !== undefined ? rotationY : existing.rotationY;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'scene-object',
        x,
        y: nextY,
        z,
        dimensionsM: existing.dimensionsM,
        shape: existing.shape,
        rotationY: nextRotY,
        excludeId: id,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const historyState = historyFromPose
      ? {
          ...s,
          sceneObjects: s.sceneObjects.map((o) =>
            o.id === id
              ? {
                  ...o,
                  x: historyFromPose.x,
                  z: historyFromPose.z,
                  y: historyFromPose.y ?? o.y,
                  rotationY: historyFromPose.rotationY ?? o.rotationY,
                }
              : o
          ),
        }
      : s;
    const sceneObjects = s.sceneObjects.map((o) =>
      o.id === id
        ? {
            ...o,
            x,
            z,
            y: nextY,
            rotationY: nextRotY,
          }
        : o
    );
    set({
      ...pushHistory(historyState),
      sceneObjects,
      collisionWarning: null,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'scene-object' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
    });
    syncCircuitAfterMutation(get);
  },

  setSceneObjectPoseLive: (id, x, z, y) => {
    const s = get();
    const existing = s.sceneObjects.find((o) => o.id === id);
    if (!existing) return;
    const nextY =
      y !== undefined
        ? Math.max(0.02, Math.min(0.16, y))
        : existing.y;
    // Match SceneObjectController.clampMatXZ exactly (BENCH_MAT_WIDTH=1.34, DEPTH=0.72, CENTER_Z=-0.04, *0.46)
    const maxX = 1.34 * 0.46;
    const minZ = -0.04 - 0.72 * 0.46;
    const maxZ = -0.04 + 0.72 * 0.46;
    const clampedX = Math.max(-maxX, Math.min(maxX, x));
    const clampedZ = Math.max(minZ, Math.min(maxZ, z));
    if (
      Math.abs(existing.x - clampedX) < 1e-4 &&
      Math.abs(existing.z - clampedZ) < 1e-4 &&
      Math.abs(existing.y - nextY) < 1e-4
    ) {
      return;
    }
    const sceneObjects = s.sceneObjects.map((o) =>
      o.id === id ? { ...o, x: clampedX, y: nextY, z: clampedZ } : o
    );
    set({ sceneObjects });
  },

  updateSceneObject: (id, patch, options) => {
    const s = get();
    const existing = s.sceneObjects.find((o) => o.id === id);
    if (!existing) return;
    const sanitizedPatch = { ...patch };
    if (sanitizedPatch.lightIntensityLux !== undefined) {
      sanitizedPatch.lightIntensityLux = Math.max(
        50,
        Math.min(1000, Math.round(sanitizedPatch.lightIntensityLux))
      );
    }
    if (sanitizedPatch.y !== undefined && existing.shape === 'light-cursor') {
      sanitizedPatch.y = Math.max(0.02, Math.min(0.16, sanitizedPatch.y));
    }
    const touchesGeo =
      sanitizedPatch.x !== undefined ||
      sanitizedPatch.y !== undefined ||
      sanitizedPatch.z !== undefined ||
      sanitizedPatch.rotationY !== undefined ||
      sanitizedPatch.dimensionsM !== undefined;
    if (touchesGeo) {
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'scene-object',
          x: sanitizedPatch.x ?? existing.x,
          y: sanitizedPatch.y ?? existing.y,
          z: sanitizedPatch.z ?? existing.z,
          dimensionsM: sanitizedPatch.dimensionsM ?? existing.dimensionsM,
          shape: existing.shape,
          rotationY: sanitizedPatch.rotationY ?? existing.rotationY,
          excludeId: id,
        },
        {
          modules: s.modules,
          components: s.components,
          instruments: s.instruments,
          sceneObjects: s.sceneObjects,
        }
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return;
      }
    }
    const takingCursorFollow =
      existing.shape === 'light-cursor' && sanitizedPatch.lightFollowCursor === true;
    const sceneObjects = s.sceneObjects.map((o) => {
      if (o.id === id) return { ...o, ...sanitizedPatch };
      if (takingCursorFollow && o.shape === 'light-cursor' && o.lightFollowCursor) {
        return { ...o, lightFollowCursor: false };
      }
      return o;
    });
    set({ ...(options?.skipHistory ? {} : pushHistory(s)), sceneObjects, collisionWarning: null });
    syncCircuitAfterMutation(get);
  },

  removeSceneObject: (id) => {
    const s = get();
    if (!s.sceneObjects.some((o) => o.id === id)) return;
    const sceneObjects = s.sceneObjects.filter((o) => o.id !== id);
    set({
      ...pushHistory(s),
      sceneObjects,
      selection: s.selection?.kind === 'scene-object' && s.selection.id === id ? null : s.selection,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'scene-object' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
      contextMenu: s.contextMenu?.target.id === id ? null : s.contextMenu,
    });
    syncCircuitAfterMutation(get);
  },

  // ==================== PICKED DEVICES & PLACEMENT ====================
  addPickedDevice: (catalogId) => {
    const s = get();
    if (!getCatalogDevice(catalogId)) return;
    if (s.pickedDeviceIds.includes(catalogId)) return;
    set({ pickedDeviceIds: [...s.pickedDeviceIds, catalogId] });
  },

  removePickedDevice: (catalogId) => {
    const s = get();
    const pickedDeviceIds = s.pickedDeviceIds.filter((id) => id !== catalogId);
    const placingCatalogId = s.placingCatalogId === catalogId ? null : s.placingCatalogId;
    set({
      pickedDeviceIds,
      placingCatalogId,
      activeTool: placingCatalogId ? s.activeTool : s.activeTool === 'place' ? 'select' : s.activeTool,
      twoPinDraft: placingCatalogId ? s.twoPinDraft : null,
    });
  },

  startPlacingDevice: (catalogId, customNumericValue = null, params15Overrides = null) => {
    const device = getCatalogDevice(catalogId);
    if (!device) return;
    const s = get();
    const pickedDeviceIds = s.pickedDeviceIds.includes(catalogId)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, catalogId];

    const validCustom =
      typeof customNumericValue === 'number' && Number.isFinite(customNumericValue) && customNumericValue > 0
        ? customNumericValue
        : null;
    const validOverrides =
      params15Overrides && Object.keys(params15Overrides).length > 0 ? { ...params15Overrides } : null;

    const wasMoving = s.movingComponentId !== null;
    set({
      pickedDeviceIds,
      pickModalOpen: false,
      catalogDatasheet: null,
      activeTool: 'place',
      placingCatalogId: catalogId,
      pendingPlacementValue: validCustom,
      pendingPlacementParams15: validOverrides,
      placementRotationDeg: 0,
      wireDraft: null,
      activeLeadConnect: null,
      movingComponentId: null,
      movingBenchEntity: null,
      ...(wasMoving
        ? {
            netlist: recomputeNetlist({
              modules: s.modules,
              components: s.components,
              wires: s.wires,
              instruments: s.instruments,
              rigol: s.rigol,
              movingComponentId: null,
            }),
          }
        : {}),
      twoPinDraft:
        device.placementMode === 'two-pin-stretch'
          ? {
              catalogId,
              pin1: null,
              hoverHole: null,
              spanCols: null,
              spanValid: false,
              sameStripShort: false,
              reason: 'idle',
            }
          : null,
    });
    if (wasMoving) syncCircuitAfterMutation(get);
  },

  setPendingPlacementValue: (value) => {
    const valid = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    set({ pendingPlacementValue: valid });
  },

  rotatePlacement: (deltaDeg = 90) => {
    const s = get();
    if (!s.movingComponentId && !s.movingBenchEntity) {
      if (s.activeTool === 'select' && s.selection?.kind === 'component') {
        get().rotateComponent(s.selection.id, deltaDeg);
        return;
      }
      if (s.activeTool === 'select' && s.selection?.kind === 'module') {
        get().rotateBenchModule(s.selection.id, deltaDeg);
        return;
      }
      if (s.activeTool === 'select' && s.selection?.kind === 'instrument') {
        get().rotateInstrument(s.selection.id, deltaDeg);
        return;
      }
      if (s.activeTool === 'select' && s.selection?.kind === 'scene-object') {
        const obj = s.sceneObjects.find((o) => o.id === s.selection!.id);
        if (obj) {
          get().updateSceneObject(obj.id, {
            rotationY: obj.rotationY + (deltaDeg * Math.PI) / 180,
          });
        }
        return;
      }
    }
    const next = (((s.placementRotationDeg + deltaDeg) % 360) + 360) % 360;
    set({ placementRotationDeg: next as 0 | 90 | 180 | 270 });
  },

  cancelActiveDraft: () => {
    const s = get();
    if (s.contextMenu) {
      set({ contextMenu: null });
      return;
    }
    if (s.datasheetModal) {
      set({ datasheetModal: null });
      return;
    }
    if (s.wireDatasheetWireId) {
      set({ wireDatasheetWireId: null });
      return;
    }
    if (s.blackBoxModalOpen) {
      set({ blackBoxModalOpen: false });
      return;
    }
    if (s.labSheetOpen) {
      set({ labSheetOpen: false });
      return;
    }
    if (s.labModalOpen) {
      set({ labModalOpen: false });
      return;
    }
    if (s.pickModalOpen) {
      set({ pickModalOpen: false });
      return;
    }
    if (s.codeEditorOpen) {
      set({ codeEditorOpen: false });
      return;
    }
    if (s.rigolExactEdit) {
      set({ rigolExactEdit: null });
      return;
    }
    if (s.focusedInstrumentId) {
      get().setFocusedInstrument(null);
      return;
    }
    if (s.twoPinDraft?.pin1) {
      set({
        twoPinDraft: {
          ...s.twoPinDraft,
          pin1: null,
          spanCols: null,
          spanValid: false,
          sameStripShort: false,
          reason: 'idle',
        },
      });
      return;
    }
    if (s.wireDraft?.start) {
      set({ wireDraft: null });
      return;
    }
    if (s.movingComponentId) {
      set({
        movingComponentId: null,
        collisionWarning: null,
        netlist: recomputeNetlist({
          modules: s.modules,
          components: s.components,
          wires: s.wires,
          instruments: s.instruments,
          rigol: s.rigol,
          movingComponentId: null,
        }),
      });
      syncCircuitAfterMutation(get);
      return;
    }
    if (s.movingBenchEntity) {
      set({
        movingBenchEntity: null,
        collisionWarning: null,
      });
      return;
    }
    if (s.activeTool !== 'select' || s.activeLeadConnect || s.placingCatalogId) {
      set({
        activeTool: 'select',
        viewMouseControl: 'orbit',
        placingCatalogId: null,
        pendingPlacementValue: null,
        pendingPlacementParams15: null,
        twoPinDraft: null,
        wireDraft: null,
        activeLeadConnect: null,
        collisionWarning: null,
      });
      return;
    }
    if (s.viewMouseControl !== 'orbit') {
      set({ viewMouseControl: 'orbit' });
      return;
    }
    if (s.selection) {
      set({ selection: null });
    }
  },

  // ==================== 2-CLICK PIN-TO-PIN & COMPONENTS ====================
  setTwoPinPin1: (endpoint) => {
    const s = get();
    const catalogId = s.twoPinDraft?.catalogId ?? s.placingCatalogId;
    if (!catalogId) return;
    set({
      twoPinDraft: {
        catalogId,
        pin1: endpoint,
        hoverHole: endpoint,
        spanCols: 0,
        spanValid: false,
        sameStripShort: false,
        reason: 'same-hole',
      },
    });
  },

  updateTwoPinHover: (endpoint) => {
    const s = get();
    if (!s.twoPinDraft) return;
    const device = getCatalogDevice(s.twoPinDraft.catalogId);
    if (!s.twoPinDraft.pin1) {
      set({
        twoPinDraft: {
          ...s.twoPinDraft,
          hoverHole: endpoint,
          spanCols: null,
          spanValid: Boolean(endpoint),
          sameStripShort: false,
          reason: endpoint ? 'ok' : 'idle',
        },
      });
      return;
    }
    if (!endpoint) {
      set({
        twoPinDraft: {
          ...s.twoPinDraft,
          hoverHole: null,
          spanCols: null,
          spanValid: false,
          sameStripShort: false,
          reason: 'idle',
        },
      });
      return;
    }

    const minSpanCols = device
      ? Math.max(device.minPinSpanCols ?? 1, getPhysicalMinPinSpanCols(device.id))
      : 1;
    const maxSpanCols = device
      ? getPhysicalMaxPinSpanCols(device.id, device.maxPinSpanCols)
      : 12;
    const validation = validateTwoPinSpan(
      s.modules,
      s.twoPinDraft.pin1,
      endpoint,
      minSpanCols,
      maxSpanCols
    );

    set({
      twoPinDraft: {
        ...s.twoPinDraft,
        hoverHole: endpoint,
        spanCols: validation.spanPitches !== null ? Number(validation.spanPitches.toFixed(2)) : null,
        spanValid: validation.valid,
        sameStripShort: validation.sameStripShort,
        reason: validation.reason,
      },
    });
  },

  commitTwoPinPlacement: (pin2) => {
    const s = get();
    const draft = s.twoPinDraft;
    if (!draft?.pin1) return null;
    const device = getCatalogDevice(draft.catalogId);
    if (!device || device.pins.length < 2) return null;

    const minSpanCols = Math.max(device.minPinSpanCols ?? 1, getPhysicalMinPinSpanCols(device.id));
    const maxSpanCols = getPhysicalMaxPinSpanCols(device.id, device.maxPinSpanCols);
    const validation = validateTwoPinSpan(
      s.modules,
      draft.pin1,
      pin2,
      minSpanCols,
      maxSpanCols
    );
    if (!validation.valid) {
      if (validation.reason === 'too-short') {
        const minMm = (minSpanCols * 2.54).toFixed(1);
        set({
          collisionWarning: {
            textFa: `فاصله پایه‌ها خیلی کم است (پایه‌ها داخل بدنه ${device.partNumber} می‌روند) — حداقل ${minSpanCols} سوراخ (${minMm} mm) فاصله انتخاب کنید`,
            textEn: `Pin span too narrow (leads clip inside ${device.partNumber} body) — select at least ${minSpanCols} holes (${minMm} mm)`,
          },
        });
      } else if (validation.reason === 'too-long') {
        set({
          collisionWarning: {
            textFa: `فاصله پایه‌ها از حداکثر طول پایه‌های ${device.partNumber} (${maxSpanCols} سوراخ) بیشتر است`,
            textEn: `Pin span exceeds maximum ${device.partNumber} lead span (${maxSpanCols} holes)`,
          },
        });
      }
      return null;
    }

    const candidatePins: PinConnection[] = [
      { pinId: device.pins[0].id, boardId: draft.pin1.boardId, holeId: draft.pin1.holeId },
      { pinId: device.pins[1].id, boardId: pin2.boardId, holeId: pin2.holeId },
    ];
    const col = checkBoardComponentWorldCollision({
      catalogId: device.id,
      pins: candidatePins,
      rotationDeg: 0,
      scene: {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      },
    });
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return null;
    }

    const matchesPlacing = s.placingCatalogId === device.id;
    const customVal =
      matchesPlacing && s.pendingPlacementValue !== null && device.valueEditable
        ? device.parametricPassive
          ? Math.min(
              device.parametricPassive.maxValue,
              Math.max(device.parametricPassive.minValue, s.pendingPlacementValue)
            )
          : s.pendingPlacementValue
        : null;
    const resolvedNumericValue = customVal ?? device.defaultNumericValue;
    const resolvedValueStr =
      customVal !== null
        ? device.category === 'resistors'
          ? formatResistance(customVal)
          : formatEngineeringValue(customVal, device.unit ?? '')
        : device.defaultValue;
    const baseParams15 = getDefaultParams15(device.id);
    const nominalParams15 =
      customVal !== null ? { ...baseParams15, nominalValue: customVal } : baseParams15;
    const applied2p = applyPlacementParamOverrides(
      device,
      nominalParams15,
      matchesPlacing ? s.pendingPlacementParams15 : null,
      {
        value: resolvedValueStr,
        numericValue: resolvedNumericValue,
      }
    );

    const isBlank = isCustomBlankCatalogId(device.id);
    const comp: PlacedComponent = {
      id: nextUid('cmp'),
      catalogId: device.id,
      designator: nextDesignator(device.designatorPrefix, s.components),
      value: applied2p.value,
      numericValue: applied2p.numericValue,
      bandCount: device.defaultBandCount,
      tolerancePercent:
        typeof applied2p.params15.tolerancePercent === 'number' && s.pendingPlacementParams15?.tolerancePercent !== undefined
          ? applied2p.params15.tolerancePercent
          : device.defaultTolerancePercent,
      rotationDeg: 0,
      pins: candidatePins,
      params15: applied2p.params15,
      datasheetEdited: applied2p.edited,
      ...(isBlank ? { blankEnteredKeys: applied2p.blankKeys } : {}),
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    };

    const components = [...s.components, comp];
    const healed = relocateBlockedWireEndpoints(s.wires, components, s.modules);
    const wires = healed.relocatedCount > 0 ? healed.wires : s.wires;
    set({
      ...pushHistory(s),
      components,
      wires,
      collisionWarning: null,
      selection: { kind: 'component', id: comp.id },
      twoPinDraft: {
        catalogId: device.id,
        pin1: null,
        hoverHole: null,
        spanCols: null,
        spanValid: false,
        sameStripShort: false,
        reason: 'idle',
      },
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
    return comp;
  },

  placeRigidComponent: (catalogId, boardId, anchorHoleId, rotationDeg) => {
    const s = get();
    const device = getCatalogDevice(catalogId);
    const mod = s.modules.find((m) => m.id === boardId);
    if (!device || !mod) return null;

    const rot = rotationDeg ?? s.placementRotationDeg;
    const resolved = resolveRigidPinHoles(mod, anchorHoleId, device.pins, rot);
    if (!resolved.valid) return null;

    const rigidPins: PinConnection[] = resolved.mappedPins.map((p) => ({
      pinId: p.pinId,
      boardId: p.boardId,
      holeId: p.holeId,
    }));
    const col = checkBoardComponentWorldCollision({
      catalogId: device.id,
      pins: rigidPins,
      rotationDeg: rot,
      scene: {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      },
    });
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return null;
    }

    const matchesPlacing = s.placingCatalogId === device.id;
    const customVal =
      matchesPlacing && s.pendingPlacementValue !== null && device.valueEditable
        ? device.parametricPassive
          ? Math.min(
              device.parametricPassive.maxValue,
              Math.max(device.parametricPassive.minValue, s.pendingPlacementValue)
            )
          : s.pendingPlacementValue
        : null;
    const resolvedNumericValue = customVal ?? device.defaultNumericValue;
    const resolvedValueStr =
      customVal !== null
        ? device.category === 'resistors'
          ? formatResistance(customVal)
          : formatEngineeringValue(customVal, device.unit ?? '')
        : device.defaultValue;
    const baseParams15 = getDefaultParams15(device.id);
    const nominalParams15 =
      customVal !== null ? { ...baseParams15, nominalValue: customVal } : baseParams15;
    const appliedRigid = applyPlacementParamOverrides(
      device,
      nominalParams15,
      matchesPlacing ? s.pendingPlacementParams15 : null,
      {
        value: resolvedValueStr,
        numericValue: resolvedNumericValue,
      }
    );
    const isBlank = isCustomBlankCatalogId(device.id);

    const comp: PlacedComponent = {
      id: nextUid('cmp'),
      catalogId: device.id,
      designator: nextDesignator(device.designatorPrefix, s.components),
      value: appliedRigid.value,
      numericValue: appliedRigid.numericValue,
      rotationDeg: rot,
      pins: rigidPins,
      params15: appliedRigid.params15,
      datasheetEdited: appliedRigid.edited,
      ...(isBlank ? { blankEnteredKeys: appliedRigid.blankKeys } : {}),
      iotConfig: getDefaultIotConfig(device.id),
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    };

    const components = [...s.components, comp];
    const healed = relocateBlockedWireEndpoints(s.wires, components, s.modules);
    const wires = healed.relocatedCount > 0 ? healed.wires : s.wires;
    set({
      ...pushHistory(s),
      components,
      wires,
      collisionWarning: null,
      selection: { kind: 'component', id: comp.id },
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
    return comp;
  },

  placeBenchComponent: (catalogId, x, z, rotationDeg) => {
    const s = get();
    const device = getCatalogDevice(catalogId);
    if (!device) return null;

    const rot = rotationDeg ?? s.placementRotationDeg;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'bench-component',
        catalogId: device.id,
        x,
        z,
        rotationDeg: rot,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return null;
    }

    const id = nextUid('cmp');
    const pins: PinConnection[] = device.pins.map((p) => {
      const ep = makeComponentPinEndpoint(id, p.id);
      return { pinId: p.id, boardId: ep.boardId, holeId: ep.holeId };
    });

    const matchesPlacing = s.placingCatalogId === device.id;
    const customVal =
      matchesPlacing && s.pendingPlacementValue !== null && device.valueEditable
        ? device.parametricPassive
          ? Math.min(
              device.parametricPassive.maxValue,
              Math.max(device.parametricPassive.minValue, s.pendingPlacementValue)
            )
          : s.pendingPlacementValue
        : null;
    const resolvedNumericValue = customVal ?? device.defaultNumericValue;
    const resolvedValueStr =
      customVal !== null
        ? device.category === 'resistors'
          ? formatResistance(customVal)
          : formatEngineeringValue(customVal, device.unit ?? '')
        : device.defaultValue;
    const baseParams15 = getDefaultParams15(device.id);
    const nominalParams15 =
      customVal !== null ? { ...baseParams15, nominalValue: customVal } : baseParams15;
    const appliedBench = applyPlacementParamOverrides(
      device,
      nominalParams15,
      matchesPlacing ? s.pendingPlacementParams15 : null,
      {
        value: resolvedValueStr,
        numericValue: resolvedNumericValue,
      }
    );
    const isBlank = isCustomBlankCatalogId(device.id);

    const comp: PlacedComponent = {
      id,
      catalogId: device.id,
      designator: nextDesignator(device.designatorPrefix, s.components),
      value: appliedBench.value,
      numericValue: appliedBench.numericValue,
      rotationDeg: rot,
      benchPos: [x, z],
      pins,
      iotConfig: getDefaultIotConfig(device.id),
      params15: appliedBench.params15,
      datasheetEdited: appliedBench.edited,
      ...(isBlank ? { blankEnteredKeys: appliedBench.blankKeys } : {}),
      fidelityOverride: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
      burnedOut: false,
      burnReason: null,
    };

    const components = [...s.components, comp];
    const pickedDeviceIds = s.pickedDeviceIds.includes(device.id)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, device.id];

    set({
      ...pushHistory(s),
      components,
      pickedDeviceIds,
      collisionWarning: null,
      selection: { kind: 'component', id: comp.id },
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
    return comp;
  },

  moveBenchComponent: (componentId, x, z, rotationDeg) => {
    const s = get();
    const existing = s.components.find((c) => c.id === componentId);
    if (!existing) return;
    const nextRot = rotationDeg ?? existing.rotationDeg;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'bench-component',
        catalogId: existing.catalogId,
        x,
        z,
        rotationDeg: nextRot,
        excludeId: componentId,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const components = s.components.map((c) =>
      c.id === componentId
        ? { ...c, benchPos: [x, z] as [number, number], rotationDeg: nextRot }
        : c
    );
    const wasMoving = s.movingComponentId !== null;
    set({
      ...pushHistory(s),
      components,
      collisionWarning: null,
      movingComponentId: null,
      ...(wasMoving
        ? {
            netlist: recomputeNetlist({
              modules: s.modules,
              components,
              wires: s.wires,
              instruments: s.instruments,
              rigol: s.rigol,
              movingComponentId: null,
            }),
          }
        : {}),
    });
    if (wasMoving) syncCircuitAfterMutation(get);
  },

  updateIotConfig: (componentId, patch) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
      return { ...c, iotConfig: { ...base, ...patch } };
    });
    set({ components, schematicDirtyFrom3D: false });
    syncCircuitAfterMutation(get);
  },

  triggerIotPulse: (componentId, action) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target) return;
    const cur = target.iotConfig ?? getDefaultIotConfig(target.catalogId) ?? {};
    if (action === 'reset') {
      get().updateIotConfig(componentId, { resetPulseAt: s.simResult.simTimeS + 0.01 });
    } else if (action === 'boot') {
      get().updateIotConfig(componentId, { bootPulseAt: s.simResult.simTimeS + 0.01 });
    } else if (action === 'motion') {
      get().updateIotConfig(componentId, { motionDetected: !Boolean(cur.motionDetected) });
    } else if (action === 'card-auth') {
      get().updateIotConfig(componentId, { cardPresent: 'authorized' });
    } else if (action === 'card-unknown') {
      get().updateIotConfig(componentId, { cardPresent: 'unknown' });
    } else if (action === 'card-remove') {
      get().updateIotConfig(componentId, { cardPresent: 'none' });
    } else if (action === 'test-toggle') {
      get().updateIotConfig(componentId, { manualTest: !Boolean(cur.manualTest) });
    }
  },

  startMovingComponent: (componentId) => {
    const s = get();
    const comp = s.components.find((c) => c.id === componentId);
    if (!comp) return;
    set({
      movingComponentId: componentId,
      movingBenchEntity: null,
      activeTool: 'select',
      viewMouseControl: 'orbit',
      placingCatalogId: null,
      wireDraft: null,
      twoPinDraft: null,
      activeLeadConnect: null,
      focusedInstrumentId: null,
      contextMenu: null,
      collisionWarning: null,
      placementRotationDeg: (comp.rotationDeg ?? 0) as 0 | 90 | 180 | 270,
      selection: { kind: 'component', id: componentId },
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: componentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  startMovingEntity: (kind, id) => {
    const s = get();
    let initialRotRad = 0;
    if (kind === 'module') {
      const mod = s.modules.find((m) => m.id === id);
      if (!mod) return;
      initialRotRad = mod.rotationY;
    } else if (kind === 'instrument') {
      const inst = s.instruments.find((i) => i.id === id);
      if (!inst) return;
      initialRotRad = inst.rotationY;
    } else {
      const obj = s.sceneObjects.find((o) => o.id === id);
      if (!obj) return;
      initialRotRad = obj.rotationY;
    }
    const snappedDeg = ((((Math.round(((initialRotRad * 180) / Math.PI) / 90) * 90) % 360) + 360) % 360) as
      | 0
      | 90
      | 180
      | 270;
    const wasMovingComp = s.movingComponentId !== null;
    set({
      movingComponentId: null,
      movingBenchEntity: { kind, id },
      activeTool: 'select',
      viewMouseControl: 'orbit',
      placingCatalogId: null,
      wireDraft: null,
      twoPinDraft: null,
      activeLeadConnect: null,
      focusedInstrumentId: null,
      contextMenu: null,
      collisionWarning: null,
      placementRotationDeg: snappedDeg,
      selection: { kind, id },
      ...(wasMovingComp
        ? {
            netlist: recomputeNetlist({
              modules: s.modules,
              components: s.components,
              wires: s.wires,
              instruments: s.instruments,
              rigol: s.rigol,
              movingComponentId: null,
            }),
          }
        : {}),
    });
    if (wasMovingComp) syncCircuitAfterMutation(get);
  },

  repositionComponent: (componentId, pins, rotationDeg) => {
    const s = get();
    const existing = s.components.find((c) => c.id === componentId);
    if (!existing) return;
    const nextRot = rotationDeg ?? existing.rotationDeg;
    const col = checkBoardComponentWorldCollision({
      catalogId: existing.catalogId,
      pins,
      rotationDeg: nextRot,
      excludeId: componentId,
      scene: {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      },
    });
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const components = s.components.map((c) =>
      c.id === componentId
        ? { ...c, pins, rotationDeg: nextRot }
        : c
    );
    set({
      ...pushHistory(s),
      components,
      collisionWarning: null,
      movingComponentId: null,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: null,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  updateComponentValue: (componentId, rawInput) => {
    const s = get();
    const comp = s.components.find((c) => c.id === componentId);
    if (!comp) return { valid: false };
    const device = getCatalogDevice(comp.catalogId);
    const isAdjustableBattery =
      comp.catalogId === 'battery-box-dc' || comp.catalogId === 'battery-9v-6f22';
    if (!device || (!device.valueEditable && !isAdjustableBattery)) return { valid: false };

    let parsed: number | null = null;
    let formatted: string;

    if (device.category === 'resistors' || comp.catalogId.startsWith('pot-')) {
      parsed = parseResistanceInput(rawInput);
      if (parsed === null || parsed <= 0) return { valid: false };
      formatted = formatResistance(parsed);
    } else if (isAdjustableBattery) {
      const rawV = parseEngineeringValue(rawInput, 'V');
      if (rawV === null || !Number.isFinite(rawV) || rawV <= 0) return { valid: false };
      const maxV = comp.catalogId === 'battery-box-dc' ? 100 : 48;
      parsed = Math.max(0.1, Math.min(maxV, rawV));
      formatted = `${Number(parsed.toFixed(2))} V`;
    } else {
      parsed = parseEngineeringValue(rawInput, device.unit);
      if (parsed === null || parsed <= 0) return { valid: false };
      formatted = formatEngineeringValue(parsed, device.unit ?? '');
    }

    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      return {
        ...c,
        value: formatted,
        numericValue: parsed!,
        params15: { ...base15, nominalValue: parsed! },
      };
    });
    set({
      ...pushHistory(s),
      components,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
    return { valid: true, formatted };
  },

  updateComponentBands: (componentId, bandCount) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const tol = bandCount === 5 ? 1 : 5;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      return {
        ...c,
        bandCount,
        tolerancePercent: tol,
        params15: { ...base15, tolerancePercent: tol },
      };
    });
    set({ ...pushHistory(s), components });
  },

  rotateComponent: (componentId, deltaDeg = 90) => {
    const s = get();
    const comp = s.components.find((c) => c.id === componentId);
    if (!comp) return false;
    const device = getCatalogDevice(comp.catalogId);
    if (!device) return false;

    const nextRot = ((((comp.rotationDeg + deltaDeg) % 360) + 360) % 360) as 0 | 90 | 180 | 270;

    if (device.placementMode === 'two-pin-stretch' && comp.pins.length === 2) {
      const swapped: PinConnection[] = [
        { ...comp.pins[0], boardId: comp.pins[1].boardId, holeId: comp.pins[1].holeId },
        { ...comp.pins[1], boardId: comp.pins[0].boardId, holeId: comp.pins[0].holeId },
      ];
      get().repositionComponent(componentId, swapped, nextRot);
      return true;
    }

    if (comp.benchPos || device.placementMode === 'bench-component') {
      if (comp.benchPos) {
        const col = checkWorkbenchEntityCollision(
          {
            kind: 'bench-component',
            catalogId: comp.catalogId,
            x: comp.benchPos[0],
            z: comp.benchPos[1],
            rotationDeg: nextRot,
            excludeId: componentId,
          },
          {
            modules: s.modules,
            components: s.components,
            instruments: s.instruments,
            sceneObjects: s.sceneObjects,
          }
        );
        if (col.blocked) {
          set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
          return false;
        }
      }
      const components = s.components.map((c) =>
        c.id === componentId ? { ...c, rotationDeg: nextRot } : c
      );
      set({ ...pushHistory(s), components, collisionWarning: null });
      return true;
    }

    if (device.placementMode === 'multi-pin-rigid' && comp.pins.length >= 2) {
      const anchorPin = device.straddlesTrench
        ? comp.pins[0]
        : comp.pins[Math.floor(comp.pins.length / 2)];
      const mod = s.modules.find((m) => m.id === anchorPin.boardId);
      if (!mod) return false;
      const resolved = resolveRigidPinHoles(mod, anchorPin.holeId, device.pins, nextRot);
      if (!resolved.valid) return false;
      const nextPins = resolved.mappedPins.map((p) => ({
        pinId: p.pinId,
        boardId: p.boardId,
        holeId: p.holeId,
      }));
      const col = checkBoardComponentWorldCollision({
        catalogId: comp.catalogId,
        pins: nextPins,
        rotationDeg: nextRot,
        excludeId: componentId,
        scene: {
          modules: s.modules,
          components: s.components,
          instruments: s.instruments,
          sceneObjects: s.sceneObjects,
        },
      });
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return false;
      }
      get().repositionComponent(componentId, nextPins, nextRot);
      return true;
    }

    return false;
  },

  removeComponent: (componentId) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const isThisCompEndpoint = (ep: WireEndpoint | null | undefined) => {
      const parsed = parseComponentPinEndpoint(ep);
      return parsed !== null && parsed.componentId === componentId;
    };
    const components = s.components.filter((c) => c.id !== componentId);
    const wires = s.wires.filter(
      (w) => !isThisCompEndpoint(w.start) && !isThisCompEndpoint(w.end)
    );

    const nextRigol = structuredCloneSafe(s.rigol);
    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const target = nextRigol.channels[ch].probeTarget;
      if (target?.kind === 'hole' && target.boardId === COMP_ENDPOINT_BOARD_ID) {
        const parsed = parseComponentPinEndpoint(target);
        if (parsed?.componentId === componentId) {
          nextRigol.channels[ch].probeTarget = null;
        }
      }
    }
    nextRigol.calLugActive = computeCalLugActive(nextRigol);

    const nextPsu: PsuState = {
      ...s.psu,
      posTarget: isThisCompEndpoint(s.psu.posTarget) ? null : s.psu.posTarget,
      negTarget: isThisCompEndpoint(s.psu.negTarget) ? null : s.psu.negTarget,
      ch2PosTarget: isThisCompEndpoint(s.psu.ch2PosTarget) ? null : s.psu.ch2PosTarget,
      ch2NegTarget: isThisCompEndpoint(s.psu.ch2NegTarget) ? null : s.psu.ch2NegTarget,
    };
    const nextAc: AcSourceState = {
      ...s.acSource,
      hotTarget: isThisCompEndpoint(s.acSource.hotTarget) ? null : s.acSource.hotTarget,
      neutralTarget: isThisCompEndpoint(s.acSource.neutralTarget) ? null : s.acSource.neutralTarget,
    };
    const nextDmm: MultimeterState = {
      ...s.multimeter,
      redTarget: isThisCompEndpoint(s.multimeter.redTarget) ? null : s.multimeter.redTarget,
      blackTarget: isThisCompEndpoint(s.multimeter.blackTarget) ? null : s.multimeter.blackTarget,
    };

    resetArduinoRuntime(componentId);
    const nextSerialLogs = { ...s.mcuSerialLogs };
    delete nextSerialLogs[componentId];
    const nextCompileErrors = { ...s.mcuCompileErrors };
    delete nextCompileErrors[componentId];
    const nextDraftCode = { ...s.mcuDraftCode };
    delete nextDraftCode[componentId];
    const remainingMcu = components.find(
      (c) => c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1'
    );

    set({
      ...pushHistory(s),
      components,
      wires,
      rigol: nextRigol,
      psu: nextPsu,
      acSource: nextAc,
      multimeter: nextDmm,
      mcuSerialLogs: nextSerialLogs,
      mcuCompileErrors: nextCompileErrors,
      mcuDraftCode: nextDraftCode,
      codeEditorTargetId:
        s.codeEditorTargetId === componentId ? (remainingMcu?.id ?? null) : s.codeEditorTargetId,
      movingComponentId: s.movingComponentId === componentId ? null : s.movingComponentId,
      selection: s.selection?.kind === 'component' && s.selection.id === componentId ? null : s.selection,
      contextMenu: s.contextMenu?.target.id === componentId ? null : s.contextMenu,
      datasheetModal: s.datasheetModal?.componentId === componentId ? null : s.datasheetModal,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires,
        instruments: s.instruments,
        rigol: nextRigol,
        movingComponentId: s.movingComponentId === componentId ? null : s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  // ==================== 15-FACTOR, FIDELITY & INTERACTIVE PARTS ====================
  updateComponentParam15: (componentId, key, value, options) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target) return;
    const device = getCatalogDevice(target.catalogId);
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const prev15 = c.params15 ?? getDefaultParams15(c.catalogId);
      const next15: ComponentParameters15 = { ...prev15, [key]: value };
      let nextVal = c.value;
      let nextNum = c.numericValue;
      let nextTol = c.tolerancePercent;

      if (key === 'nominalValue' && typeof value === 'number' && Number.isFinite(value) && value > 0) {
        nextNum = value;
        if (device?.category === 'resistors' || c.catalogId.startsWith('pot-')) {
          nextVal = formatResistance(value);
        } else if (device?.unit) {
          nextVal = formatEngineeringValue(value, device.unit);
        }
      }
      if (key === 'tolerancePercent' && typeof value === 'number') {
        nextTol = value;
      }
      if (key === 'zenerVoltageV' && typeof value === 'number' && Number.isFinite(value) && value > 0 && c.catalogId === 'diode-zener-5v1') {
        nextNum = value;
        nextVal = `${Number(value.toPrecision(3))} V`;
      }
      const isBlank = isCustomBlankCatalogId(c.catalogId);
      const nextBlankKeys = isBlank
        ? Array.from(new Set([...(c.blankEnteredKeys ?? []), key as NumericParam15Key]))
        : c.blankEnteredKeys;
      const isParametricNominalOnly =
        key === 'nominalValue' && Boolean(device?.parametricPassive);
      const nextEdited = isBlank ? false : isParametricNominalOnly ? Boolean(c.datasheetEdited) : true;
      return {
        ...c,
        value: nextVal,
        numericValue: nextNum,
        tolerancePercent: nextTol,
        params15: next15,
        datasheetEdited: nextEdited,
        ...(isBlank ? { blankEnteredKeys: nextBlankKeys } : {}),
      };
    });

    set({
      ...(options?.skipHistory ? {} : pushHistory(s)),
      components,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  resetComponentDatasheet: (componentId) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target) return;
    const device = getCatalogDevice(target.catalogId);
    const factory = getDefaultParams15(target.catalogId);
    const isBlank = isCustomBlankCatalogId(target.catalogId);
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      if (isBlank) {
        return {
          ...c,
          value: device?.defaultValue ?? c.value,
          numericValue: device?.defaultNumericValue,
          params15: factory,
          datasheetEdited: false,
          blankEnteredKeys: [],
        };
      }
      const preserveParametricNominal =
        Boolean(device?.parametricPassive) &&
        typeof c.numericValue === 'number' &&
        Number.isFinite(c.numericValue);
      return {
        ...c,
        value: preserveParametricNominal ? c.value : (device?.defaultValue ?? c.value),
        numericValue: preserveParametricNominal ? c.numericValue : device?.defaultNumericValue,
        tolerancePercent: device?.defaultTolerancePercent,
        params15: preserveParametricNominal
          ? { ...factory, nominalValue: c.numericValue! }
          : factory,
        datasheetEdited: false,
      };
    });
    set({
      ...pushHistory(s),
      components,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  clearComponentParam15Key: (componentId, key) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target || !isCustomBlankCatalogId(target.catalogId)) return;
    const factory = getDefaultParams15(target.catalogId);
    const device = getCatalogDevice(target.catalogId);
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const prev15 = c.params15 ?? getDefaultParams15(c.catalogId);
      const next15: ComponentParameters15 = { ...prev15, [key]: factory[key] };
      const nextBlankKeys = (c.blankEnteredKeys ?? []).filter((k) => k !== key);
      return {
        ...c,
        value: key === 'nominalValue' ? (device?.defaultValue ?? c.value) : c.value,
        numericValue: key === 'nominalValue' ? device?.defaultNumericValue : c.numericValue,
        params15: next15,
        blankEnteredKeys: nextBlankKeys,
      };
    });
    set({
      ...pushHistory(s),
      components,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  setCustomComponentPolarity: (componentId, polarity) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target) return;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const prev15 = c.params15 ?? getDefaultParams15(c.catalogId);
      if (polarity === 'npn' || polarity === 'pnp') {
        return {
          ...c,
          value: `Q? (${polarity.toUpperCase()})`,
          params15: { ...prev15, bjtPolarity: polarity },
        };
      }
      return {
        ...c,
        value: `M? (${polarity === 'nch' ? 'N-Ch' : 'P-Ch'})`,
        params15: { ...prev15, mosfetChannel: polarity },
      };
    });
    set({
      ...pushHistory(s),
      components,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  setComponentFidelityOverride: (componentId, mode) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const components = s.components.map((c) =>
      c.id === componentId ? { ...c, fidelityOverride: mode } : c
    );
    set({ ...pushHistory(s), components });
    syncCircuitAfterMutation(get);
  },

  setPotentiometerWiper: (componentId, wiper01) => {
    const clamped = Math.max(0, Math.min(1, wiper01));
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      return { ...c, params15: { ...base15, wiperPosition: Number(clamped.toFixed(3)) } };
    });
    set({ components, schematicDirtyFrom3D: false });
    syncCircuitAfterMutation(get);
  },

  toggleSwitchState: (componentId) => {
    const s = get();
    const target = s.components.find((c) => c.id === componentId);
    if (!target) return;
    const prev15 = target.params15 ?? getDefaultParams15(target.catalogId);
    const nextClosed = !prev15.switchClosed;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      return {
        ...c,
        value: nextClosed ? 'CLOSED' : 'OPEN',
        params15: { ...base15, switchClosed: nextClosed },
      };
    });
    set({ components, schematicDirtyFrom3D: false });
    syncCircuitAfterMutation(get);
  },

  setLedColor: (componentId, color) => {
    const vfByColor: Record<LedColorId, number> = {
      red: 1.9,
      green: 2.1,
      blue: 3.1,
      yellow: 2.0,
      white: 3.2,
    };
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      if (c.catalogId === 'display-7seg-5161as' || c.catalogId === 'display-7seg-bcd4') {
        const segCol: SevenSegColorId = color === 'yellow' ? 'amber' : color;
        const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
        const baseIot = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
        return {
          ...c,
          iotConfig: { ...baseIot, segmentColor: segCol },
          params15: { ...base15, ledColor: color, sevenSegColor: segCol },
        };
      }
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      return {
        ...c,
        value: `${vfByColor[color]} V`,
        numericValue: vfByColor[color],
        params15: { ...base15, ledColor: color, forwardVoltageV: vfByColor[color] },
      };
    });
    set({ ...pushHistory(s), components });
  },

  setSevenSegColor: (componentId, color) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    const mappedLed: LedColorId =
      color === 'amber' ? 'yellow' : color === 'cyan' ? 'blue' : color;
    const components = s.components.map((c) => {
      if (c.id !== componentId) return c;
      const base15 = c.params15 ?? getDefaultParams15(c.catalogId);
      const baseIot = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
      return {
        ...c,
        iotConfig: { ...baseIot, segmentColor: color },
        params15: { ...base15, sevenSegColor: color, ledColor: mappedLed },
      };
    });
    set({ ...pushHistory(s), components });
    syncCircuitAfterMutation(get);
  },

  // ==================== DUAL-MODE JUMPER WIRES ====================
  setWireStyle: (style) => set({ wireStyle: style }),
  setWireColor: (color) => set({ wireColor: color }),

  startWireDraft: (start) => {
    const s = get();
    const col = checkWireEndpointCollision(start, s.components, s.modules, s.wireStyle);
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    set({
      wireDraft: { start, waypoints: [], hoverHole: start },
      collisionWarning: null,
    });
  },

  addWireDraftWaypoint: (waypoint) => {
    const s = get();
    if (!s.wireDraft?.start) return;
    set({ wireDraft: { ...s.wireDraft, waypoints: [...s.wireDraft.waypoints, waypoint] } });
  },

  popWireDraftWaypoint: () => {
    const s = get();
    if (!s.wireDraft?.start || s.wireDraft.waypoints.length === 0) return;
    set({ wireDraft: { ...s.wireDraft, waypoints: s.wireDraft.waypoints.slice(0, -1) } });
  },

  updateWireDraftHover: (hole) => {
    const s = get();
    if (!s.wireDraft) return;
    set({ wireDraft: { ...s.wireDraft, hoverHole: hole } });
  },

  commitWireDraft: (end) => {
    const s = get();
    const draft = s.wireDraft;
    if (!draft?.start) return null;
    if (draft.start.boardId === end.boardId && draft.start.holeId === end.holeId) return null;

    const col = checkWireEndpointCollision(end, s.components, s.modules, s.wireStyle);
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return null;
    }

    const wire = get().addWire({
      start: draft.start,
      end,
      style: s.wireStyle,
      color: s.wireColor,
      waypoints: s.wireStyle === 'routed' ? [...draft.waypoints] : [],
    });
    if (!wire) return null;
    set({ wireDraft: null, collisionWarning: null });
    return wire;
  },

  addWire: (wireData) => {
    const s = get();
    const style = wireData.style ?? 'arched';
    const colStart = checkWireEndpointCollision(wireData.start, s.components, s.modules, style);
    if (colStart.blocked) {
      set({ collisionWarning: { textFa: colStart.reasonFa, textEn: colStart.reasonEn } });
      return null;
    }
    const colEnd = checkWireEndpointCollision(wireData.end, s.components, s.modules, style);
    if (colEnd.blocked) {
      set({ collisionWarning: { textFa: colEnd.reasonFa, textEn: colEnd.reasonEn } });
      return null;
    }

    const wire: JumperWire = { id: nextUid('wire'), ...wireData };
    const wires = [...s.wires, wire];
    set({
      ...pushHistory(s),
      wires,
      collisionWarning: null,
      selection: { kind: 'wire', id: wire.id },
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
    return wire;
  },

  updateWireColor: (wireId, color) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    set({ ...pushHistory(s), wires: s.wires.map((w) => (w.id === wireId ? { ...w, color } : w)) });
  },

  updateWireStyle: (wireId, style) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    set({
      ...pushHistory(s),
      wires: s.wires.map((w) =>
        w.id === wireId ? { ...w, style, waypoints: style === 'arched' ? [] : w.waypoints } : w
      ),
    });
  },

  updateWireConductor: (wireId, conductor, options) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    const wires = s.wires.map((w) => {
      if (w.id !== wireId) return w;
      if (!conductor) {
        const { conductor: _drop, ...rest } = w;
        return rest;
      }
      return { ...w, conductor };
    });
    clearMnaTransientCache();
    set({
      ...(options?.skipHistory ? {} : pushHistory(s)),
      wires,
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  convertAllWiresStyle: (targetStyle, clearCustomWaypoints = true) => {
    const s = get();
    const styledWires = s.wires.map((w) => ({
      ...w,
      style: targetStyle,
      waypoints: clearCustomWaypoints ? [] : w.waypoints,
    }));
    const { wires, relocatedCount } = relocateBlockedWireEndpoints(
      styledWires,
      s.components,
      s.modules
    );
    set({
      ...pushHistory(s),
      wireStyle: targetStyle,
      wires,
      ...(relocatedCount > 0
        ? {
            netlist: recomputeNetlist({
              modules: s.modules,
              components: s.components,
              wires,
              instruments: s.instruments,
              rigol: s.rigol,
            }),
          }
        : {}),
    });
  },

  updateWireWaypoint: (wireId, index, waypoint) => {
    const s = get();
    const target = s.wires.find((w) => w.id === wireId);
    if (!target || index < 0 || index >= target.waypoints.length) return;
    const wires = s.wires.map((w) => {
      if (w.id !== wireId) return w;
      const nextWp = [...w.waypoints];
      nextWp[index] = waypoint;
      return { ...w, waypoints: nextWp };
    });
    set({ ...pushHistory(s), wires });
  },

  clearWireWaypoints: (wireId) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    set({ ...pushHistory(s), wires: s.wires.map((w) => (w.id === wireId ? { ...w, waypoints: [] } : w)) });
  },

  removeWire: (wireId) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    const wires = s.wires.filter((w) => w.id !== wireId);
    set({
      ...pushHistory(s),
      wires,
      selection: s.selection?.kind === 'wire' && s.selection.id === wireId ? null : s.selection,
      contextMenu: s.contextMenu?.target.id === wireId ? null : s.contextMenu,
      wireDatasheetWireId: s.wireDatasheetWireId === wireId ? null : s.wireDatasheetWireId,
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires,
        instruments: s.instruments,
        rigol: s.rigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncCircuitAfterMutation(get);
  },

  // ==================== SELECTION, UI, CAMERA, HISTORY & PERSISTENCE ====================
  setActiveTool: (tool) => {
    const prevMoving = get().movingComponentId;
    const clearedMoving = tool !== 'select' && prevMoving !== null;
    set((s) => ({
      activeTool: tool,
      viewMouseControl: tool === 'select' ? s.viewMouseControl : 'orbit',
      contextMenu: null,
      wireDraft: tool === 'wire' ? s.wireDraft : null,
      twoPinDraft: tool === 'place' ? s.twoPinDraft : null,
      placingCatalogId: tool === 'place' ? s.placingCatalogId : null,
      activeLeadConnect:
        tool === 'probe'
          ? (s.activeLeadConnect ?? { instrument: 'rigol', channel: s.probeChannelToConnect })
          : null,
      movingComponentId: tool === 'select' ? s.movingComponentId : null,
      movingBenchEntity: tool === 'select' ? s.movingBenchEntity : null,
      ...(clearedMoving
        ? {
            netlist: recomputeNetlist({
              modules: s.modules,
              components: s.components,
              wires: s.wires,
              instruments: s.instruments,
              rigol: s.rigol,
              movingComponentId: null,
            }),
          }
        : {}),
    }));
    if (clearedMoving) syncCircuitAfterMutation(get);
  },

  setSelection: (selection) => set({ selection }),

  deleteSelection: () => {
    const sel = get().selection;
    if (!sel) return;
    if (sel.kind === 'component') get().removeComponent(sel.id);
    else if (sel.kind === 'wire') get().removeWire(sel.id);
    else if (sel.kind === 'module') get().removeBenchModule(sel.id);
    else if (sel.kind === 'instrument') get().removeInstrument(sel.id);
    else if (sel.kind === 'scene-object') get().removeSceneObject(sel.id);
  },

  copySelection: (explicitTarget) => {
    const s = get();
    const sel = explicitTarget ?? s.selection;
    if (!sel) return null;

    if (sel.kind === 'component') {
      const comp = s.components.find((c) => c.id === sel.id);
      if (!comp) return null;
      const item: WorkbenchClipboardItem = {
        kind: 'component',
        catalogId: comp.catalogId,
        sourceDesignator: comp.designator,
        value: comp.value,
        numericValue: comp.numericValue,
        bandCount: comp.bandCount,
        tolerancePercent: comp.tolerancePercent,
        rotationDeg: comp.rotationDeg,
        pins: comp.pins.map((p) => ({ ...p })),
        ...(comp.benchPos ? { benchPos: [comp.benchPos[0], comp.benchPos[1]] as [number, number] } : {}),
        ...(comp.iotConfig ? { iotConfig: structuredCloneSafe(comp.iotConfig) } : {}),
        ...(comp.params15 ? { params15: structuredCloneSafe(comp.params15) } : {}),
        datasheetEdited: comp.datasheetEdited,
        ...(comp.blankEnteredKeys ? { blankEnteredKeys: [...comp.blankEnteredKeys] } : {}),
      };
      set({ workbenchClipboard: item, workbenchClipboardPasteCount: 0 });
      return item;
    }

    if (sel.kind === 'scene-object') {
      const obj = s.sceneObjects.find((o) => o.id === sel.id);
      if (!obj) return null;
      const item: WorkbenchClipboardItem = {
        kind: 'scene-object',
        catalogId: obj.catalogId,
        sourceLabel: obj.label,
        x: obj.x,
        y: obj.y,
        z: obj.z,
        dimensionsM: [obj.dimensionsM[0], obj.dimensionsM[1], obj.dimensionsM[2]],
        colorHex: obj.colorHex,
        rotationY: obj.rotationY,
        lightEnabled: obj.lightEnabled,
        lightIntensityLux: obj.lightIntensityLux,
        lightFollowCursor: obj.lightFollowCursor,
        lightColorHex: obj.lightColorHex,
      };
      set({ workbenchClipboard: item, workbenchClipboardPasteCount: 0 });
      return item;
    }

    if (sel.kind === 'module') {
      const mod = s.modules.find((m) => m.id === sel.id);
      if (!mod) return null;
      const item: WorkbenchClipboardItem = {
        kind: 'module',
        catalogId: mod.kind,
        sourceLabel: mod.label,
        x: mod.x,
        z: mod.z,
        rotationY: mod.rotationY,
      };
      set({ workbenchClipboard: item, workbenchClipboardPasteCount: 0 });
      return item;
    }

    if (sel.kind === 'instrument') {
      const inst = s.instruments.find((i) => i.id === sel.id);
      if (!inst) return null;
      const item: WorkbenchClipboardItem = {
        kind: 'instrument',
        catalogId: inst.catalogId,
        sourceLabel: inst.label,
        x: inst.x,
        z: inst.z,
        rotationY: inst.rotationY,
      };
      set({ workbenchClipboard: item, workbenchClipboardPasteCount: 0 });
      return item;
    }

    return null;
  },

  pasteClipboard: () => {
    const s = get();
    const item = s.workbenchClipboard;
    if (!item) return null;
    const pasteIdx = s.workbenchClipboardPasteCount + 1;

    if (item.kind === 'component') {
      const device = getCatalogDevice(item.catalogId);
      if (!device) return null;

      const scene = {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      };

      // A) Free-standing bench component (Arduino, ESP32, motors, 9V battery, relay, etc.)
      if (item.benchPos || device.placementMode === 'bench-component') {
        const baseX = item.benchPos?.[0] ?? 0;
        const baseZ = item.benchPos?.[1] ?? 0.08;
        const candidates: Array<[number, number]> = [];
        const step = 0.085;
        candidates.push(
          [baseX + step * pasteIdx, baseZ],
          [baseX - step * pasteIdx, baseZ],
          [baseX, baseZ + step * pasteIdx],
          [baseX, baseZ - step * pasteIdx]
        );
        for (let r = 1; r <= 6; r++) {
          const rad = r * 0.07;
          for (let a = 0; a < 12; a++) {
            const ang = (a / 12) * Math.PI * 2;
            candidates.push([baseX + Math.cos(ang) * rad, baseZ + Math.sin(ang) * rad]);
          }
        }

        const maxX = 1.16 * 0.44;
        const minZ = -0.04 - 0.62 * 0.42;
        const maxZ = -0.04 + 0.62 * 0.44;

        for (const [cx, cz] of candidates) {
          if (Math.abs(cx) > maxX || cz < minZ || cz > maxZ) continue;
          const col = checkWorkbenchEntityCollision(
            {
              kind: 'bench-component',
              catalogId: device.id,
              x: cx,
              z: cz,
              rotationDeg: item.rotationDeg,
            },
            scene
          );
          if (!col.blocked) {
            const id = nextUid('cmp');
            const pins: PinConnection[] = device.pins.map((p) => {
              const ep = makeComponentPinEndpoint(id, p.id);
              return { pinId: p.id, boardId: ep.boardId, holeId: ep.holeId };
            });
            const comp: PlacedComponent = {
              id,
              catalogId: device.id,
              designator: nextDesignator(device.designatorPrefix, s.components),
              value: item.value,
              numericValue: item.numericValue,
              bandCount: item.bandCount,
              tolerancePercent: item.tolerancePercent,
              rotationDeg: item.rotationDeg,
              benchPos: [cx, cz],
              pins,
              iotConfig: item.iotConfig
                ? structuredCloneSafe(item.iotConfig)
                : getDefaultIotConfig(device.id),
              params15: item.params15
                ? structuredCloneSafe(item.params15)
                : getDefaultParams15(device.id),
              datasheetEdited: item.datasheetEdited,
              ...(item.blankEnteredKeys ? { blankEnteredKeys: [...item.blankEnteredKeys] } : {}),
              fidelityOverride: null,
              temperatureC: AMBIENT_TEMP_C,
              burnoutFactor: 0,
              burnedOut: false,
              burnReason: null,
            };
            const components = [...s.components, comp];
            const pickedDeviceIds = s.pickedDeviceIds.includes(device.id)
              ? s.pickedDeviceIds
              : [...s.pickedDeviceIds, device.id];
            set({
              ...pushHistory(s),
              components,
              pickedDeviceIds,
              collisionWarning: null,
              contextMenu: null,
              selection: { kind: 'component', id: comp.id },
              workbenchClipboardPasteCount: pasteIdx,
              netlist: recomputeNetlist({
                modules: s.modules,
                components,
                wires: s.wires,
                instruments: s.instruments,
                rigol: s.rigol,
                movingComponentId: s.movingComponentId,
              }),
            });
            syncCircuitAfterMutation(get);
            return { pasted: true, mode: 'placed', label: comp.designator, id: comp.id };
          }
        }
      } else if (item.pins.length > 0) {
        // B) Breadboard-mounted component (two-pin-stretch OR rigid DIP / TO-92 / TO-220 / pot / LED / etc.)
        const occupiedHoles = new Set<string>();
        for (const c of s.components) {
          for (const p of c.pins) {
            occupiedHoles.add(makeHoleKey(p.boardId, p.holeId));
          }
        }

        const primaryBoardId = item.pins[0].boardId;
        const allSameBoard = item.pins.every((p) => p.boardId === primaryBoardId);
        const mod =
          s.modules.find((m) => m.id === primaryBoardId) ??
          s.modules.find((m) => m.kind !== 'bb-power-rail') ??
          s.modules[0];

        if (mod && allSameBoard) {
          const srcHoles = item.pins.map((p) => getHoleById(mod.kind, p.holeId));
          if (srcHoles.every((h): h is NonNullable<typeof h> => Boolean(h))) {
            const cols = srcHoles.map((h) => h.colIndex);
            const colSpan = Math.max(...cols) - Math.min(...cols) + 1;
            const step = Math.max(colSpan + 1, 2);
            const prefShift = step * pasteIdx;

            const dColList: number[] = [];
            const seenShift = new Set<number>([0]);
            const pushShift = (d: number) => {
              if (!seenShift.has(d)) {
                seenShift.add(d);
                dColList.push(d);
              }
            };
            pushShift(prefShift);
            for (let d = prefShift + 1; d <= 62; d++) pushShift(d);
            for (let d = step; d < prefShift; d++) pushShift(d);
            for (let d = 1; d < step; d++) pushShift(d);
            for (let d = -step; d >= -62; d--) pushShift(d);
            for (let d = -1; d > -step; d--) pushShift(d);

            const MIRROR_ROW: Record<string, string> = {
              A: 'J',
              B: 'I',
              C: 'H',
              D: 'G',
              E: 'F',
              F: 'E',
              G: 'D',
              H: 'C',
              I: 'B',
              J: 'A',
            };
            const canMirrorSide =
              srcHoles.every((h) => h.section === 'main-ae') ||
              srcHoles.every((h) => h.section === 'main-fj');

            const tryPinSet = (candidatePins: PinConnection[]): PlacedComponent | null => {
              for (const cp of candidatePins) {
                if (occupiedHoles.has(makeHoleKey(cp.boardId, cp.holeId))) return null;
              }
              if (device.placementMode === 'two-pin-stretch' && candidatePins.length >= 2) {
                const v = validateTwoPinSpan(
                  s.modules,
                  candidatePins[0],
                  candidatePins[1],
                  Math.max(device.minPinSpanCols ?? 1, getPhysicalMinPinSpanCols(device.id)),
                  getPhysicalMaxPinSpanCols(device.id, device.maxPinSpanCols)
                );
                if (!v.valid) return null;
              }
              const col = checkBoardComponentWorldCollision({
                catalogId: device.id,
                pins: candidatePins,
                rotationDeg: item.rotationDeg,
                scene,
              });
              if (col.blocked) return null;

              const comp: PlacedComponent = {
                id: nextUid('cmp'),
                catalogId: device.id,
                designator: nextDesignator(device.designatorPrefix, s.components),
                value: item.value,
                numericValue: item.numericValue,
                bandCount: item.bandCount,
                tolerancePercent: item.tolerancePercent,
                rotationDeg: item.rotationDeg,
                pins: candidatePins,
                ...(item.iotConfig ? { iotConfig: structuredCloneSafe(item.iotConfig) } : {}),
                params15: item.params15
                  ? structuredCloneSafe(item.params15)
                  : getDefaultParams15(device.id),
                datasheetEdited: item.datasheetEdited,
                ...(item.blankEnteredKeys ? { blankEnteredKeys: [...item.blankEnteredKeys] } : {}),
                fidelityOverride: null,
                temperatureC: AMBIENT_TEMP_C,
                burnoutFactor: 0,
                burnedOut: false,
                burnReason: null,
              };
              const components = [...s.components, comp];
              const pickedDeviceIds = s.pickedDeviceIds.includes(device.id)
                ? s.pickedDeviceIds
                : [...s.pickedDeviceIds, device.id];
              set({
                ...pushHistory(s),
                components,
                pickedDeviceIds,
                collisionWarning: null,
                contextMenu: null,
                selection: { kind: 'component', id: comp.id },
                workbenchClipboardPasteCount: pasteIdx,
                netlist: recomputeNetlist({
                  modules: s.modules,
                  components,
                  wires: s.wires,
                  instruments: s.instruments,
                  rigol: s.rigol,
                  movingComponentId: s.movingComponentId,
                }),
              });
              syncCircuitAfterMutation(get);
              return comp;
            };

            // 1. Try column shifts on the same row(s)
            for (const dCol of dColList) {
              const mapped: PinConnection[] = [];
              let validAll = true;
              for (let i = 0; i < item.pins.length; i++) {
                const h = srcHoles[i];
                const nextHoleId = `${h.rowLabel}${h.colIndex + dCol}`;
                if (!getHoleById(mod.kind, nextHoleId)) {
                  validAll = false;
                  break;
                }
                mapped.push({ pinId: item.pins[i].pinId, boardId: mod.id, holeId: nextHoleId });
              }
              if (!validAll) continue;
              const placed = tryPinSet(mapped);
              if (placed) {
                return { pasted: true, mode: 'placed', label: placed.designator, id: placed.id };
              }
            }

            // 2. If same side is packed, try mirroring across the center ravine (A..E <-> F..J)
            if (canMirrorSide) {
              for (const dCol of [0, ...dColList]) {
                const mapped: PinConnection[] = [];
                let validAll = true;
                for (let i = 0; i < item.pins.length; i++) {
                  const h = srcHoles[i];
                  const mRow = MIRROR_ROW[h.rowLabel];
                  if (!mRow) {
                    validAll = false;
                    break;
                  }
                  const nextHoleId = `${mRow}${h.colIndex + dCol}`;
                  if (!getHoleById(mod.kind, nextHoleId)) {
                    validAll = false;
                    break;
                  }
                  mapped.push({ pinId: item.pins[i].pinId, boardId: mod.id, holeId: nextHoleId });
                }
                if (!validAll) continue;
                const placed = tryPinSet(mapped);
                if (placed) {
                  return { pasted: true, mode: 'placed', label: placed.designator, id: placed.id };
                }
              }
            }
          }
        }
      }

      // Graceful fallback: enter live placement ghost preloaded with exact copied parameters & rotation
      get().startPlacingDevice(
        item.catalogId,
        item.numericValue ?? null,
        item.params15 ? structuredCloneSafe(item.params15) : null
      );
      set({
        placementRotationDeg: item.rotationDeg,
        contextMenu: null,
        workbenchClipboardPasteCount: pasteIdx,
      });
      return { pasted: true, mode: 'placing', label: device.partNumber };
    }

    if (item.kind === 'scene-object') {
      const created = get().addSceneObject(item.catalogId, {
        dimensionsM: [item.dimensionsM[0], item.dimensionsM[1], item.dimensionsM[2]],
        colorHex: item.colorHex,
        rotationY: item.rotationY,
        lightEnabled: item.lightEnabled,
        lightIntensityLux: item.lightIntensityLux,
        lightFollowCursor: false,
        lightColorHex: item.lightColorHex,
      });
      if (!created) return null;
      set({ workbenchClipboardPasteCount: pasteIdx, contextMenu: null });
      return { pasted: true, mode: 'placed', label: created.label, id: created.id };
    }

    if (item.kind === 'module') {
      const created = get().addBenchModule(item.catalogId);
      if (!created) return null;
      set({ workbenchClipboardPasteCount: pasteIdx, contextMenu: null });
      return { pasted: true, mode: 'placed', label: created.label, id: created.id };
    }

    if (item.kind === 'instrument') {
      const created = get().addInstrument(item.catalogId);
      if (!created) return null;
      set({ workbenchClipboardPasteCount: pasteIdx, contextMenu: null });
      return { pasted: true, mode: 'placed', label: created.label, id: created.id };
    }

    return null;
  },

  openContextMenu: (menu) =>
    set((s) => ({
      contextMenu: menu,
      selection: menu.target.kind === 'canvas' ? s.selection : menu.target,
    })),
  closeContextMenu: () => set({ contextMenu: null }),

  openDatasheetModal: (componentId, tab = 'datasheet') => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    set({ datasheetModal: { componentId, tab }, contextMenu: null });
  },
  openSchematicDatasheetModal: (nodeId, tab = 'datasheet') => {
    const s = get();
    const node = s.schematicDoc.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    set({
      datasheetModal: {
        componentId: node.componentId ?? '',
        schematicNodeId: node.id,
        tab,
      },
      contextMenu: null,
    });
  },
  setDatasheetModalTab: (tab) =>
    set((s) => (s.datasheetModal ? { datasheetModal: { ...s.datasheetModal, tab } } : {})),
  closeDatasheetModal: () => set({ datasheetModal: null }),
  openCatalogDatasheet: (catalogId, variantId, savedPartId) => {
    if (!getCatalogDevice(catalogId)) return;
    const next: { catalogId: string; variantId?: string; savedPartId?: string } = { catalogId };
    if (variantId) next.variantId = variantId;
    if (savedPartId) next.savedPartId = savedPartId;
    set({
      catalogDatasheet: next,
      contextMenu: null,
    });
  },
  closeCatalogDatasheet: () => set({ catalogDatasheet: null }),
  saveUserCustomPart: (input) => {
    const trimmedName = input.name.trim();
    if (!trimmedName) return null;
    if (!getCatalogDevice(input.baseCatalogId)) return null;
    const diffCount = countParamDifferences(input.baselineParams, input.currentParams, {
      isBlank: input.isBlank,
      enteredBlankKeys: input.enteredBlankKeys,
      baselineEnteredKeys: input.baselineEnteredKeys,
    });
    // Strict guardrail: if no parameter changed relative to baseline, save NOTHING!
    if (diffCount <= 0) return null;

    const saved: UserSavedPart = Object.freeze({
      id: createUserSavedPartId(),
      name: trimmedName,
      baseCatalogId: input.baseCatalogId,
      baseVariantId: input.baseVariantId ?? null,
      numericValue:
        typeof input.numericValue === 'number' && Number.isFinite(input.numericValue)
          ? input.numericValue
          : null,
      displayValue: input.displayValue,
      paramsOverrides: Object.freeze({ ...input.paramsOverrides }),
      enteredBlankKeys: input.enteredBlankKeys
        ? Object.freeze([...input.enteredBlankKeys])
        : undefined,
      createdAt: Date.now(),
    });
    const nextList = [saved, ...get().userSavedParts];
    persistUserSavedParts(nextList);
    set({
      userSavedParts: nextList,
      lastSavedUserPartId: saved.id,
      catalogDatasheet: null,
    });
    return saved;
  },
  deleteUserCustomPart: (id) => {
    const prev = get().userSavedParts;
    const nextList = prev.filter((p) => p.id !== id);
    if (nextList.length === prev.length) return;
    persistUserSavedParts(nextList);
    set((s) => ({
      userSavedParts: nextList,
      lastSavedUserPartId: s.lastSavedUserPartId === id ? null : s.lastSavedUserPartId,
      pickedDeviceIds: s.pickedDeviceIds.filter((pid) => pid !== id),
    }));
  },
  clearLastSavedUserPartId: () => set({ lastSavedUserPartId: null }),
  openWireDatasheet: (wireId) => {
    const s = get();
    if (!s.wires.some((w) => w.id === wireId)) return;
    set({ wireDatasheetWireId: wireId, contextMenu: null });
  },
  closeWireDatasheet: () => set({ wireDatasheetWireId: null }),

  setHoverInfo: (hoverInfo) => set({ hoverInfo }),
  setCollisionWarning: (collisionWarning) => {
    const cur = get().collisionWarning;
    if (
      cur === collisionWarning ||
      (cur &&
        collisionWarning &&
        cur.textFa === collisionWarning.textFa &&
        cur.textEn === collisionWarning.textEn)
    ) {
      return;
    }
    set({ collisionWarning });
  },
  setPickModalOpen: (pickModalOpen) => set({ pickModalOpen }),

  setTheme: (theme) => set({ theme }),
  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),

  setLang: (lang) => set({ lang }),
  toggleLang: () => set((s) => ({ lang: s.lang === 'fa' ? 'en' : 'fa' })),

  setReturnStudio: (returnStudio) => set({ returnStudio }),

  setActiveSubTrack: (nextTrack: ElectronicsSubTrackId, options) => {
    const s = get();
    if (nextTrack === s.activeSubTrack) return;

    if (options?.preserveWorkbench) {
      set({ activeSubTrack: nextTrack });
      return;
    }

    // 1. Persist outgoing sub-track workspace cleanly to its isolated auto-save slot
    const prevKey = getAutoSaveKeyForSubTrack(s.activeSubTrack);
    const hasContent =
      s.modules.length > 0 ||
      s.instruments.length > 0 ||
      s.components.length > 0 ||
      s.wires.length > 0 ||
      s.sceneObjects.length > 0 ||
      s.pickedDeviceIds.length > 0;
    if (hasContent) {
      s.autoSave();
    } else {
      clearAutoSaveStorage(prevKey);
    }

    // 2. Switch active sub-track and clear cross-track lab/learning/PCB selections
    set({
      activeSubTrack: nextTrack,
      activeLabId: null,
      lastLabEval: null,
      labModalOpen: false,
      labSheetOpen: false,
      activeLessonComponentId: null,
      pcbDoc: null,
      pcbUndoStack: [],
      pcbRedoStack: [],
      canPcbUndo: false,
      canPcbRedo: false,
    });

    if (options?.skipAutoRestore) return;

    // 3. Restore destination sub-track workspace if previously saved, else open a fresh bench
    const restored = get().restoreAutoSave();
    if (!restored) {
      const freshRigol = createDefaultRigolState();
      const freshPsu = createDefaultPsuState();
      const freshAc = createDefaultAcSourceState();
      const freshDmm = createDefaultMultimeterState();
      clearAllArduinoRuntimes();
      resetDigitalLogicStates();
      resetBlackBoxStates();
      set({
        projectName: 'Untitled Circuit',
        projectCreatedAt: new Date().toISOString(),
        modules: [],
        instruments: [],
        components: [],
        wires: [],
        sceneObjects: [],
        rigol: freshRigol,
        psu: freshPsu,
        acSource: freshAc,
        multimeter: freshDmm,
        globalFidelity: 'realistic',
        pickedDeviceIds: [],
        simulationRunning: true,
        flirView: false,
        simResult: createEmptySimulationResult('semi-ideal'),
        lastBurnoutEvent: null,
        codeEditorOpen: false,
        codeEditorTargetId: null,
        mcuSerialLogs: {},
        mcuCompileErrors: {},
        mcuDraftCode: {},
        schematicDoc: { nodes: [], wires: [], probes: [], hiddenBiasIds: [], revision: 0 },
        schematicSim: null,
        schematicSimRun: false,
        schematicSimStale: false,
        schematicDirtyFrom3D: false,
        pspiceResult: null,
        pspicePlotterOpen: false,
        schematicInstrumentView: 'none',
        schematicHistoryPast: [],
        schematicHistoryFuture: [],
        canSchematicUndo: false,
        canSchematicRedo: false,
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
        contextMenu: null,
        datasheetModal: null,
        catalogDatasheet: null,
        collisionWarning: null,
        focusedInstrumentId: null,
        rigolExactEdit: null,
        historyPast: [],
        historyFuture: [],
        canUndo: false,
        canRedo: false,
        netlist: recomputeNetlist({
          modules: [],
          components: [],
          wires: [],
          instruments: [],
          rigol: freshRigol,
        }),
      });
    }
  },

  setShowPins: (showPins) => set({ showPins }),
  toggleShowPins: () => set((s) => ({ showPins: !s.showPins })),

  setShowViOverlay: (showViOverlay) => set({ showViOverlay }),
  toggleShowViOverlay: () => set((s) => ({ showViOverlay: !s.showViOverlay })),

  setMuted: (muted) => set({ muted }),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),

  toggleViewShowAxes: (next) =>
    set((s) => ({ viewShowAxes: typeof next === 'boolean' ? next : !s.viewShowAxes })),
  toggleViewShowBoundingBox: (next) =>
    set((s) => ({
      viewShowBoundingBox: typeof next === 'boolean' ? next : !s.viewShowBoundingBox,
    })),
  toggleViewWireframe: (next) =>
    set((s) => ({ viewWireframe: typeof next === 'boolean' ? next : !s.viewWireframe })),
  toggleViewShowGrid: (next) =>
    set((s) => ({ viewShowGrid: typeof next === 'boolean' ? next : !s.viewShowGrid })),
  toggleViewOrthographic: (next) =>
    set((s) => ({ viewOrthographic: typeof next === 'boolean' ? next : !s.viewOrthographic })),
  setViewMouseControl: (viewMouseControl) => set({ viewMouseControl }),

  issueCameraCommand: (preset, targetId, targetPos) => {
    const prevSeq = get().cameraCommand?.seq ?? 0;
    set({
      cameraCommand: { seq: prevSeq + 1, preset, targetId, targetPos },
    });
  },

  setAssetManifest: (manifest) => {
    syncBreadboardGeometryFromManifest(manifest);
    const s = get();
    set({
      assetManifest: manifest,
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
      }),
    });
  },

  undo: () => {
    const s = get();
    if (s.historyPast.length === 0) return false;
    clearMnaTransientCache();
    const previous = s.historyPast[s.historyPast.length - 1];
    const nextPast = s.historyPast.slice(0, -1);
    const currentSnap = takeSnapshot(s);
    const nextFuture = [currentSnap, ...s.historyFuture].slice(0, MAX_UNDO_HISTORY);

    set({
      ...structuredCloneSafe(previous),
      sceneObjects: structuredCloneSafe(previous.sceneObjects ?? []),
      selection: null,
      contextMenu: null,
      datasheetModal: null,
      catalogDatasheet: null,
      wireDatasheetWireId: null,
      twoPinDraft: null,
      wireDraft: null,
      activeLeadConnect: null,
      movingComponentId: null,
      movingBenchEntity: null,
      historyPast: nextPast,
      historyFuture: nextFuture,
      canUndo: nextPast.length > 0,
      canRedo: nextFuture.length > 0,
      schematicDirtyFrom3D: false,
      netlist: recomputeNetlist({
        modules: previous.modules,
        components: previous.components,
        wires: previous.wires,
        instruments: previous.instruments,
        rigol: previous.rigol,
      }),
    });
    syncCircuitAfterMutation(get);
    return true;
  },

  redo: () => {
    const s = get();
    if (s.historyFuture.length === 0) return false;
    clearMnaTransientCache();
    const next = s.historyFuture[0];
    const remainingFuture = s.historyFuture.slice(1);
    const currentSnap = takeSnapshot(s);
    const nextPast = [...s.historyPast, currentSnap].slice(-MAX_UNDO_HISTORY);

    set({
      ...structuredCloneSafe(next),
      sceneObjects: structuredCloneSafe(next.sceneObjects ?? []),
      selection: null,
      contextMenu: null,
      datasheetModal: null,
      catalogDatasheet: null,
      wireDatasheetWireId: null,
      twoPinDraft: null,
      wireDraft: null,
      activeLeadConnect: null,
      movingComponentId: null,
      movingBenchEntity: null,
      historyPast: nextPast,
      historyFuture: remainingFuture,
      canUndo: nextPast.length > 0,
      canRedo: remainingFuture.length > 0,
      schematicDirtyFrom3D: false,
      netlist: recomputeNetlist({
        modules: next.modules,
        components: next.components,
        wires: next.wires,
        instruments: next.instruments,
        rigol: next.rigol,
      }),
    });
    syncCircuitAfterMutation(get);
    return true;
  },

  newProject: () => {
    const activeTrack = get().activeSubTrack;
    const freshRigol = createDefaultRigolState();
    const freshPsu = createDefaultPsuState();
    const freshAc = createDefaultAcSourceState();
    const freshDmm = createDefaultMultimeterState();
    clearAutoSaveStorage(getAutoSaveKeyForSubTrack(activeTrack));
    if (activeTrack === DEFAULT_SUBTRACK_ID) {
      clearAutoSaveStorage(VCLAB_STORAGE_KEY);
    }
    clearAllArduinoRuntimes();
    resetDigitalLogicStates();
    resetBlackBoxStates();
    clearMnaTransientCache();
    set({
      projectName: 'Untitled Circuit',
      projectCreatedAt: new Date().toISOString(),
      modules: [],
      instruments: [],
      components: [],
      wires: [],
      sceneObjects: [],
      rigol: freshRigol,
      psu: freshPsu,
      acSource: freshAc,
      multimeter: freshDmm,
      funcGen: createDefaultFuncGenState(),
      spectrumAnalyzer: createDefaultSpectrumAnalyzerState(),
      rfFieldMeter: createDefaultRfFieldMeterState(),
      globalFidelity: 'realistic',
      pickedDeviceIds: [],
      simulationRunning: true,
      flirView: false,
      simResult: createEmptySimulationResult('semi-ideal'),
      lastBurnoutEvent: null,
      codeEditorOpen: false,
      codeEditorTargetId: null,
      mcuSerialLogs: {},
      mcuCompileErrors: {},
      mcuDraftCode: {},
      schematicDoc: { nodes: [], wires: [], probes: [], hiddenBiasIds: [], annotations: [], revision: 0 },
      schematicSim: null,
      schematicSimRun: false,
      schematicSimStale: false,
      schematicDirtyFrom3D: false,
      pspiceProfile: {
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
      },
      pspiceResult: null,
      pspicePlotterOpen: false,
      schematicInstrumentView: 'none',
      schematicHistoryPast: [],
      schematicHistoryFuture: [],
      canSchematicUndo: false,
      canSchematicRedo: false,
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
      contextMenu: null,
      datasheetModal: null,
      catalogDatasheet: null,
      wireDatasheetWireId: null,
      collisionWarning: null,
      focusedInstrumentId: null,
      rigolExactEdit: null,
      historyPast: [],
      historyFuture: [],
      canUndo: false,
      canRedo: false,
      netlist: recomputeNetlist({
        modules: [],
        components: [],
        wires: [],
        instruments: [],
        rigol: freshRigol,
      }),
    });
  },

  setProjectName: (projectName) => set({ projectName }),

  exportVclabProject: () => {
    const s = get();
    const bbxIds = new Set<string>();
    for (const c of s.components) {
      if (isBlackBoxCatalogId(c.catalogId)) bbxIds.add(c.catalogId);
    }
    for (const pid of s.pickedDeviceIds) {
      if (isBlackBoxCatalogId(pid)) bbxIds.add(pid);
    }
    const customBlackBoxes = Array.from(bbxIds)
      .map((id) => getBlackBoxDefinition(id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
    const schematic2d = {
      schemaVersion: '1.1.0',
      symbols: s.schematicDoc.nodes.map((n) => ({
        componentId: n.componentId ?? n.id,
        x: n.x,
        y: n.y,
        rotationDeg: n.rotationDeg,
        ...(n.mirrored ? { mirrored: true } : {}),
        ...(n.labelOffset ? { labelOffset: { ...n.labelOffset } } : {}),
      })),
      wires: s.schematicDoc.wires.map((w) => ({
        id: w.id,
        points: (w.points ?? w.waypoints ?? []).map(([x, y]) => ({ x, y })),
        ...(w.netName ? { netId: w.netName } : {}),
      })),
      annotations: structuredCloneSafe(s.schematicDoc.annotations ?? []),
    };
    return createVclabProject({
      name: s.projectName,
      createdAt: s.projectCreatedAt,
      snapshot: takeSnapshot(s),
      netlist: s.netlist.canonical,
      theme: s.theme,
      lang: s.lang,
      schematic2d,
      customBlackBoxes,
    });
  },

  loadVclabProject: (project) => {
    clearMnaTransientCache();
    if (Array.isArray(project.customBlackBoxes) && project.customBlackBoxes.length > 0) {
      for (const def of project.customBlackBoxes) {
        registerBlackBox(def);
      }
    }
    const bb = project.breadboard3d;
    const rigol = sanitizeRigolState(bb.rigol ?? {}, createDefaultRigolState());
    rigol.calLugActive = computeCalLugActive(rigol);
    const psu = sanitizePsuState(bb.psu, createDefaultPsuState());
    const acSource = sanitizeAcSourceState(bb.acSource, createDefaultAcSourceState());
    const multimeter = sanitizeMultimeterState(bb.multimeter, createDefaultMultimeterState());
    const globalFidelity: FidelityMode = bb.globalFidelity ?? 'semi-ideal';

    const modules = structuredCloneSafe(bb.modules ?? []);
    const instruments = structuredCloneSafe(bb.instruments ?? []);
    const components = structuredCloneSafe(bb.components ?? []).map((c) => {
      const factory = getDefaultParams15(c.catalogId);
      if (isCustomBlankCatalogId(c.catalogId)) {
        return {
          ...c,
          params15: { ...factory, ...(c.params15 ?? {}) },
          blankEnteredKeys: Array.isArray(c.blankEnteredKeys) ? c.blankEnteredKeys : [],
          datasheetEdited: false,
        };
      }
      if (isFactoryRealElectronicsId(c.catalogId)) {
        // Phase 48 Immutable Factory Defaults: reload/fresh load ALWAYS restores untouched factory datasheet
        // on the 56 real electronics parts (keeping only legitimate circuit value on parametric passives / adjustable Zener).
        const dev = getCatalogDevice(c.catalogId);
        const restored: ComponentParameters15 = { ...factory };
        if (dev?.parametricPassive && typeof c.numericValue === 'number' && Number.isFinite(c.numericValue)) {
          restored.nominalValue = c.numericValue;
        }
        if (c.catalogId === 'diode-zener-5v1' && typeof c.params15?.zenerVoltageV === 'number' && c.params15.zenerVoltageV > 0) {
          restored.zenerVoltageV = c.params15.zenerVoltageV;
        }
        return {
          ...c,
          params15: restored,
          datasheetEdited: false,
        };
      }
      return {
        ...c,
        params15: { ...factory, ...(c.params15 ?? {}) },
      };
    });
    const rawWires = structuredCloneSafe(bb.wires ?? []);
    const { wires } = relocateBlockedWireEndpoints(rawWires, components, modules);
    const sceneObjects = structuredCloneSafe(bb.sceneObjects ?? []);
    const pickedDeviceIds = structuredCloneSafe(bb.pickedDeviceIds ?? []);
    clearAllArduinoRuntimes();
    resetDigitalLogicStates();
    resetBlackBoxStates();
    clearMnaTransientCache();

    set((s) => ({
      projectName: project.meta.name || 'Untitled Circuit',
      projectCreatedAt: project.meta.createdAt || new Date().toISOString(),
      blackBoxDefs: getAllBlackBoxDefinitions(),
      blackBoxVersion: s.blackBoxVersion + (project.customBlackBoxes?.length ? 1 : 0),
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
      simResult: createEmptySimulationResult(globalFidelity),
      lastBurnoutEvent: null,
      codeEditorOpen: false,
      codeEditorTargetId: null,
      mcuSerialLogs: {},
      mcuCompileErrors: {},
      mcuDraftCode: {},
      selection: null,
      contextMenu: null,
      datasheetModal: null,
      catalogDatasheet: null,
      wireDatasheetWireId: null,
      twoPinDraft: null,
      wireDraft: null,
      activeLeadConnect: null,
      movingComponentId: null,
      movingBenchEntity: null,
      focusedInstrumentId: null,
      rigolExactEdit: null,
      activeTool: 'select',
      placingCatalogId: null,
      pendingPlacementValue: null,
      pendingPlacementParams15: null,
      historyPast: [],
      historyFuture: [],
      canUndo: false,
      canRedo: false,
      schematicDoc: {
        ...s.schematicDoc,
        annotations: structuredCloneSafe(project.schematic2d?.annotations ?? []),
        revision: s.schematicDoc.revision + 1,
      },
      schematicSim: null,
      schematicSimRun: false,
      schematicSimStale: false,
      schematicDirtyFrom3D: false,
      netlist: recomputeNetlist({
        modules,
        components,
        wires,
        instruments,
        rigol,
      }),
    }));
  },

  autoSave: () => {
    const project = get().exportVclabProject();
    // Phase 48 Immutable Factory Defaults: never persist temporary session datasheet edits for the 56 real parts
    // to localStorage auto-save; preserve 100% of user-entered fields for the 8 `*-custom-blank` parts!
    project.breadboard3d.components = project.breadboard3d.components.map((c) => {
      if (isCustomBlankCatalogId(c.catalogId)) return c;
      if (isFactoryRealElectronicsId(c.catalogId)) {
        const factory = getDefaultParams15(c.catalogId);
        const dev = getCatalogDevice(c.catalogId);
        const cleanParams: ComponentParameters15 = { ...factory };
        if (dev?.parametricPassive && typeof c.numericValue === 'number' && Number.isFinite(c.numericValue)) {
          cleanParams.nominalValue = c.numericValue;
        }
        if (c.catalogId === 'diode-zener-5v1' && typeof c.params15?.zenerVoltageV === 'number' && c.params15.zenerVoltageV > 0) {
          cleanParams.zenerVoltageV = c.params15.zenerVoltageV;
        }
        return { ...c, params15: cleanParams, datasheetEdited: false };
      }
      return c;
    });
    const storageKey = getAutoSaveKeyForSubTrack(get().activeSubTrack);
    return saveAutoSaveToStorage(project, storageKey);
  },

  restoreAutoSave: () => {
    const activeTrack = get().activeSubTrack;
    const storageKey = getAutoSaveKeyForSubTrack(activeTrack);
    const scopedSaved = loadAutoSaveFromStorage(storageKey);
    const fromLegacyKey = !scopedSaved && activeTrack === DEFAULT_SUBTRACK_ID;
    const saved =
      scopedSaved ??
      (activeTrack === DEFAULT_SUBTRACK_ID ? loadAutoSaveFromStorage(VCLAB_STORAGE_KEY) : null);
    if (!saved) return false;
    const prevWires = saved.breadboard3d?.wires ?? [];
    get().loadVclabProject(saved);
    const curWires = get().wires;
    const relocated = curWires.some(
      (w, idx) =>
        w.start.boardId !== prevWires[idx]?.start.boardId ||
        w.start.holeId !== prevWires[idx]?.start.holeId ||
        w.end.boardId !== prevWires[idx]?.end.boardId ||
        w.end.holeId !== prevWires[idx]?.end.holeId
    );
    if (relocated) {
      get().autoSave();
      if (fromLegacyKey) {
        saveAutoSaveToStorage(get().exportVclabProject(), VCLAB_STORAGE_KEY);
      }
    }
    return true;
  },

  // ==================== PHASE 7: ARDUINO C++ CODE IDE & SERIAL MONITOR ====================
  openCodeEditor: (compId) => {
    const s = get();
    const isMcu = (c: PlacedComponent) =>
      c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1';
    const mcus = s.components.filter(isMcu);

    let targetId: string | null = null;
    if (compId && mcus.some((m) => m.id === compId)) {
      targetId = compId;
    } else if (
      s.selection?.kind === 'component' &&
      mcus.some((m) => m.id === s.selection?.id)
    ) {
      targetId = s.selection.id;
    } else if (s.codeEditorTargetId && mcus.some((m) => m.id === s.codeEditorTargetId)) {
      targetId = s.codeEditorTargetId;
    } else {
      targetId = mcus[0]?.id ?? null;
    }

    // Phase 16: Pre-populate sketchCode matching the MCU's active built-in program when not yet customized
    let components = s.components;
    if (targetId) {
      const targetComp = s.components.find((c) => c.id === targetId);
      if (targetComp) {
        const cfg = targetComp.iotConfig ?? getDefaultIotConfig(targetComp.catalogId) ?? {};
        const curProg = typeof cfg.program === 'string' ? cfg.program : 'blink';
        const hasSketch = typeof cfg.sketchCode === 'string' && cfg.sketchCode.trim().length > 0;
        if (!hasSketch && curProg !== 'custom-code') {
          const boardType = targetComp.catalogId === 'esp32-devkit-v1' ? 'esp32' : 'arduino-uno';
          const matchedCode = getDefaultArduinoSketch(curProg, boardType);
          components = s.components.map((c) =>
            c.id === targetId ? { ...c, iotConfig: { ...cfg, sketchCode: matchedCode } } : c
          );
        }
      }
    }

    set({
      components,
      codeEditorOpen: true,
      codeEditorTargetId: targetId,
      appMode: 'workbench',
    });
  },

  closeCodeEditor: () => set({ codeEditorOpen: false }),

  setCodeEditorTarget: (compId) => set({ codeEditorTargetId: compId }),

  setMcuDraftCode: (compId, code) =>
    set((s) => ({
      mcuDraftCode: { ...s.mcuDraftCode, [compId]: code },
    })),

  verifyArduinoSketch: (compId, code) => {
    const s = get();
    const target = s.components.find(
      (c) =>
        c.id === compId &&
        (c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1')
    );
    if (!target) {
      return {
        ok: false,
        error: {
          line: 1,
          messageEn: 'No target microcontroller found on workbench',
          messageFa: 'میکروکنترلری روی میز کار یافت نشد',
        },
      };
    }

    const compiled = compileArduinoSketch(code);
    set({
      mcuDraftCode: { ...s.mcuDraftCode, [compId]: code },
      mcuCompileErrors: { ...s.mcuCompileErrors, [compId]: compiled.ok ? null : (compiled.error ?? null) },
    });
    return compiled.ok ? { ok: true } : { ok: false, error: compiled.error };
  },

  uploadArduinoSketch: (compId, code) => {
    const s = get();
    const target = s.components.find(
      (c) =>
        c.id === compId &&
        (c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1')
    );
    if (!target) {
      return {
        ok: false,
        error: {
          line: 1,
          messageEn: 'No target microcontroller found on workbench',
          messageFa: 'میکروکنترلری روی میز کار یافت نشد',
        },
      };
    }

    const compiled = compileArduinoSketch(code);
    if (!compiled.ok) {
      const components = s.components.map((c) => {
        if (c.id !== compId) return c;
        const base = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
        return { ...c, iotConfig: { ...base, sketchCode: code } };
      });
      set({
        components,
        mcuDraftCode: { ...s.mcuDraftCode, [compId]: code },
        mcuCompileErrors: { ...s.mcuCompileErrors, [compId]: compiled.error ?? null },
      });
      return { ok: false, error: compiled.error };
    }

    resetArduinoRuntime(compId);
    const components = s.components.map((c) => {
      if (c.id !== compId) return c;
      const base = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
      const nextNonce = Number(base.sketchUploadNonce ?? 0) + 1;
      return {
        ...c,
        iotConfig: {
          ...base,
          program: 'custom-code',
          sketchCode: code,
          sketchRunning: true,
          sketchUploadNonce: nextNonce,
        },
      };
    });

    set({
      components,
      simulationRunning: true,
      schematicDirtyFrom3D: false,
      mcuDraftCode: { ...s.mcuDraftCode, [compId]: code },
      mcuCompileErrors: { ...s.mcuCompileErrors, [compId]: null },
      mcuSerialLogs: { ...s.mcuSerialLogs, [compId]: [] },
    });
    return { ok: true };
  },

  stopArduinoSketch: (compId) => {
    const s = get();
    if (!s.components.some((c) => c.id === compId)) return;
    resetArduinoRuntime(compId);
    const components = s.components.map((c) => {
      if (c.id !== compId) return c;
      const base = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
      return { ...c, iotConfig: { ...base, sketchRunning: false } };
    });
    set({ components, schematicDirtyFrom3D: false });
  },

  resetMcuSketch: (compId) => {
    const s = get();
    const target = s.components.find(
      (c) =>
        c.id === compId &&
        (c.catalogId === 'arduino-uno-r3' || c.catalogId === 'esp32-devkit-v1')
    );
    if (!target) return;
    resetArduinoRuntime(compId);
    const components = s.components.map((c) => {
      if (c.id !== compId) return c;
      const base = c.iotConfig ?? getDefaultIotConfig(c.catalogId) ?? {};
      const nextNonce = Number(base.sketchUploadNonce ?? 0) + 1;
      return {
        ...c,
        iotConfig: {
          ...base,
          sketchRunning: true,
          sketchUploadNonce: nextNonce,
          resetPulseAt: s.simResult.simTimeS + 0.01,
          resetAtMs: Date.now(),
        },
      };
    });
    set({
      components,
      simulationRunning: true,
      schematicDirtyFrom3D: false,
      mcuSerialLogs: { ...s.mcuSerialLogs, [compId]: [] },
    });
  },

  sendMcuSerialInput: (compId, text) => {
    const pushed = pushArduinoRuntimeSerialInput(compId, text);
    if (!pushed) return false;
    get().stepSimulation(0.016);
    return true;
  },

  clearMcuSerial: (compId) => {
    clearArduinoRuntimeSerial(compId);
    set((s) => {
      const prevIot = s.simResult.iotTelemetry;
      let nextSimResult = s.simResult;
      if (prevIot && prevIot[compId]?.serialLines && prevIot[compId].serialLines!.length > 0) {
        nextSimResult = {
          ...s.simResult,
          iotTelemetry: {
            ...prevIot,
            [compId]: {
              ...prevIot[compId],
              serialLines: [],
            },
          },
        };
      }
      return {
        simResult: nextSimResult,
        mcuSerialLogs: { ...s.mcuSerialLogs, [compId]: [] },
      };
    });
  },

  enterPcbMode: () => {
    const s = get();
    // Phase 34: If transitioning directly from 2D Schematic CAD with unsynced edits,
    // flush them cleanly to the workbench circuit first so PCB Studio builds from the latest netlist.
    if (s.appMode === 'schematic' && s.schematicDirtyFrom3D) {
      s.exitSchematicMode();
    }
    set({
      appMode: 'pcb',
      contextMenu: null,
      datasheetModal: null,
      catalogDatasheet: null,
      pickModalOpen: false,
      labModalOpen: false,
      labSheetOpen: false,
      codeEditorOpen: false,
      schematicInstrumentView: 'none',
      pspicePlotterOpen: false,
      activeTool: 'select',
      placingCatalogId: null,
      pendingPlacementValue: null,
      pendingPlacementParams15: null,
      twoPinDraft: null,
      wireDraft: null,
      activeLeadConnect: null,
      movingComponentId: null,
      movingBenchEntity: null,
    });
  },

  exitPcbMode: () => {
    set({
      appMode: 'workbench',
    });
  },
});
