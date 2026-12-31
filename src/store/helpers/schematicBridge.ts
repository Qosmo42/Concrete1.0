/**
 * CircuitLoft — Zero-Dependency 2D Schematic Studio Runtime Bridge
 *
 * Keeps `src/core/schematic/*` + `src/ui/SchematicStudioView*` 100% strictly lazy
 * inside the `schematic-studio` chunk (zero static runtime imports from `studio-store`
 * into `schematic-studio`, zero `<link rel="modulepreload">` in `dist/index.html`).
 */

import type { FidelityMode } from '../../core/contracts';
import type {
  BuiltWorkbenchFromSchematic,
  ExtractSchematicInput,
  PSpiceAnalysisResult,
  PSpiceProfileConfig,
  SchematicDocument,
  SchematicSimOverlay,
  SchematicVisualMode,
} from '../../core/schematic';

export interface SchematicRuntimeApi {
  extractSchematicFromWorkbench: (input: ExtractSchematicInput) => SchematicDocument;
  autoLayoutSchematicDocument: (doc: SchematicDocument) => SchematicDocument;
  buildWorkbenchFromSchematic: (doc: SchematicDocument) => BuiltWorkbenchFromSchematic;
  simulateSchematicDocument: (
    doc: SchematicDocument,
    globalFidelity?: FidelityMode
  ) => SchematicSimOverlay;
  runPSpiceAnalysis: (
    doc: SchematicDocument,
    profile: PSpiceProfileConfig,
    globalFidelity?: FidelityMode
  ) => PSpiceAnalysisResult;
  computeOrthogonalWaypoints: (
    fromPos: { x: number; y: number; side: string },
    toPos: { x: number; y: number; side: string },
    laneOffset?: number
  ) => Array<[number, number]>;
  getSchematicPinWorldPos: (
    node: { catalogId: string; x: number; y: number; rotationDeg: 0 | 90 | 180 | 270; mirrored?: boolean },
    pinId: string,
    visualMode?: SchematicVisualMode
  ) => { x: number; y: number; side: string } | null;
}

let registeredSchematicRuntime: SchematicRuntimeApi | null = null;

export function registerSchematicRuntime(api: SchematicRuntimeApi): void {
  registeredSchematicRuntime = api;
}

export function getSchematicRuntime(): SchematicRuntimeApi | null {
  return registeredSchematicRuntime;
}
