export * from './types';
export * from './pinDefinitions';
export * from './wireGraph';
export * from './labelLayout';
export * from './breadboardToSchematic';
export * from './schematicToBreadboard';
export * from './schematicSimulator';
export * from './pspiceAnalysis';
export * from './waveformMath';

import { registerSchematicRuntime } from '../../store/helpers/schematicBridge';
import {
  autoLayoutSchematicDocument,
  computeOrthogonalWaypoints,
  extractSchematicFromWorkbench,
} from './breadboardToSchematic';
import { getSchematicPinWorldPos } from './pinDefinitions';
import { runPSpiceAnalysis } from './pspiceAnalysis';
import { buildWorkbenchFromSchematic } from './schematicToBreadboard';
import { simulateSchematicDocument } from './schematicSimulator';

// Register synchronously whenever the lazy `schematic-studio` chunk (or Vitest) loads this module
registerSchematicRuntime({
  extractSchematicFromWorkbench,
  autoLayoutSchematicDocument,
  buildWorkbenchFromSchematic,
  simulateSchematicDocument,
  runPSpiceAnalysis,
  computeOrthogonalWaypoints,
  getSchematicPinWorldPos,
});
