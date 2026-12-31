/**
 * CircuitLoft — Phase 34 Core PCB Studio Barrel Exports
 */

export type {
  NetlistResult,
  PcbAssemblyStep,
  PcbBoardDocument,
  PcbConnectorKind,
  PcbCopperWeightOz,
  PcbDrcViolation,
  PcbFabPresetId,
  PcbFabPresetMeta,
  PcbFabSpec,
  PcbFinishMeta,
  PcbFootprint,
  PcbLayer,
  PcbMaterialId,
  PcbMaterialMeta,
  PcbMeanderSide,
  PcbMeanderSpec,
  PcbMeanderStyle,
  PcbPad,
  PcbQualityMetrics,
  PcbRatsnestEdge,
  PcbSampleId,
  PcbSilkscreenColor,
  PcbSoldermaskColor,
  PcbVisualMode,
  PcbSurfaceFinish,
  PcbTraceSegment,
  PcbTraceShapeMode,
  PcbVia,
} from './types';

export {
  calculateIpc2221MaxCurrentA,
  calculateIpc2221TraceWidthMm,
  DEFAULT_PCB_FAB_SPEC,
  getPcbCornerRadiusMm,
  getPcbFabSpec,
  getPcbFootprintBoundsMm,
  getPcbPadWorldMm,
  isPowerNetId,
  makeDefaultMountingHoles,
  PCB_BOARD_THICKNESS_MM,
  PCB_COPPER_WEIGHT_OPTIONS_OZ,
  PCB_DEFAULT_CORNER_RADIUS_MM,
  PCB_DRC_CLEARANCE_MM,
  PCB_EDGE_CLEARANCE_MM,
  PCB_FAB_PRESETS,
  PCB_FINISH_SPECS,
  PCB_GRID_MM,
  PCB_MATERIAL_SPECS,
  PCB_MIN_HEIGHT_MM,
  PCB_MIN_WIDTH_MM,
  PCB_MOUNTING_HOLE_DRILL_MM,
  PCB_MOUNTING_HOLE_INSET_MM,
  PCB_POWER_TRACE_MM,
  PCB_SIGNAL_TRACE_MM,
  PCB_SILKSCREEN_HEX,
  PCB_THICKNESS_OPTIONS_MM,
  PCB_VIA_DIAMETER_MM,
  PCB_VIA_DRILL_MM,
  roundMm,
  snapMmToGrid,
} from './types';

export {
  buildCurvedArcPoints,
  buildMiter45Points,
  buildOrtho90Points,
  buildRoutedTracePoints,
  checkPolylineSelfClearanceMm,
  computeMicrostripPropagationDelayPs,
  computePolylineLengthMm,
  computeSafeMeanderPitchMm,
  cyclePcbMeanderStyle,
  cyclePcbTraceShape,
  DEFAULT_MEANDER_SPEC,
  generateMeanderPolyline,
  getPcbTraceShapeLabel,
  PCB_MEANDER_STYLE_ORDER,
  PCB_TRACE_SHAPE_ORDER,
  solveMeanderForTargetLength,
  type MmPoint,
} from './traceShapes';

export {
  addFootprintFromCatalog,
  addStandalonePcbVia,
  assignPcbPadNet,
  buildPreviewFootprintFromCatalog,
  checkFootprintLiveDragCollision,
  commitManualPcbRouteWithNetAutoAssign,
  convertPcbTraceToMeander,
  createBlankPcbBoard,
  deletePcbFootprint,
  deletePcbNetTraces,
  deletePcbTrace,
  deletePcbVia,
  flipPcbTraceLayer,
  listPcbLibraryParts,
  movePcbFootprintWithRipup,
  PCB_SPECIAL_AC_HEADER_ID,
  PCB_SPECIAL_PWR_HEADER_ID,
  renamePcbNet,
  resizePcbBoard,
  rotatePcbFootprintDir,
  setPcbNetCurrentAmps,
  setPcbNetWidthOverride,
  straightenPcbTraceGroup,
  updatePcbFabSpec,
  updatePcbTraceDatasheet,
  updatePcbTraceWidth,
  type PcbLibraryCategoryId,
  type PcbLibraryPartEntry,
  type PcbTraceDatasheetPatch,
} from './pcbEditing';

export {
  createPcbFootprintFromComponent,
  createPowerHeaderFootprint,
  isPcbEligibleComponent,
} from './footprints';

export { buildPcbAssemblySteps } from './pcbAssemblyOrder';

export {
  resolveSilkscreenLabels,
  type ResolvedSilkscreenLabel,
  type SilkscreenBoxMm,
} from './silkscreenLayout';

export {
  addManualPcbRoute,
  addManualPcbTrace,
  autoRoutePcb,
  clearPcbTraces,
  computePcbQualityMetrics,
  computePcbRatsnestAndStats,
  finalizePcbDocument,
  movePcbFootprint,
  rotatePcbFootprint,
  runPcbDrc,
} from './pcbAutorouter';

export { autoPlacePcbFootprints, optimizePcbLayout } from './pcbOptimizer';

export {
  buildPcbFromWorkbench,
  buildSamplePcbCircuit,
} from './pcbFromWorkbench';
