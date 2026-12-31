/**
 * CircuitLoft — Universal Black-Box IC Type Contracts
 *
 * Shared between `@core` (registry, characterizer, MNA behavioral engine, 2D schematic),
 * `@engine3d` (procedural DIP-8..DIP-24 3D mesh & preview renderer), and `@ui`
 * (Black-Box Packager Modal, My Black Boxes Library & Inspector).
 */

import type { ComponentParameters15 } from '../contracts';

export type BlackBoxPackageKind = 'dip-8' | 'dip-14' | 'dip-16' | 'dip-20' | 'dip-24';

export type BlackBoxAccentId = 'emerald' | 'indigo' | 'amber' | 'cyan' | 'rose' | 'violet';

export type BlackBoxPinDir = 'in' | 'out' | 'bidir' | 'vcc' | 'gnd';

export type BlackBoxBehaviorKind = 'truth-table' | 'analog-transfer';

export interface BlackBoxPinDef {
  id: string;
  label: string;
  dir: BlackBoxPinDir;
  /** 1-based JEDEC counter-clockwise DIP pin number (1..N) */
  pinNumber: number;
}

export interface BlackBoxTruthRow {
  inputs: Record<string, 0 | 1>;
  outputs: Record<string, 0 | 1>;
  outputVolts?: Record<string, number>;
}

export interface BlackBoxAnalogSample {
  vinV: number;
  voutV: number;
}

export type SavedPcbMaskId = 'green' | 'teal' | 'blue' | 'black' | 'red' | 'purple';

/**
 * Dual-mode saved PCB representation on the 3D workbench:
 *  - `'board-3d'` — Full real physical 3D PCB board seated directly on the ESD workbench mat with
 *                   all real 3D components (live 7-segment displays, glowing LEDs, ICs, resistors,
 *                   copper traces & wireable terminals)
 *  - `'dip-ic'`   — Compact sealed DIP IC module plugging directly into breadboard rows
 */
export type SavedPcbRenderMode = 'board-3d' | 'dip-ic';

export interface SavedPcbPadSnapshot {
  pinId: string;
  pinName: string;
  localXMm: number;
  localYMm: number;
  diameterMm: number;
  drillMm: number;
  netId: string | null;
}

export interface SavedPcbFootprintSnapshot {
  id: string;
  catalogId: string;
  designator: string;
  partNumber: string;
  value: string;
  packageName: string;
  glbPath: string;
  xMm: number;
  yMm: number;
  rotationDeg: 0 | 90 | 180 | 270;
  bodyWidthMm: number;
  bodyHeightMm: number;
  isTwoPinAxial: boolean;
  pcbConnectorKind?: string;
  ledColor?: string;
  sevenSegColor?: string;
  bandCount?: 4 | 5;
  pads: SavedPcbPadSnapshot[];
}

export interface SavedPcbTraceSnapshot {
  layer: 'F.Cu' | 'B.Cu';
  widthMm: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  netId: string;
}

export interface SavedPcbViaSnapshot {
  xMm: number;
  yMm: number;
  outerDiameterMm: number;
  drillMm: number;
}

export interface SavedPcbBoardPinPosition {
  pinId: string;
  pinName: string;
  /** Local 3D coordinates (meters, Y-up) on the seated PCB board where wires & probes attach */
  localPosM: [number, number, number];
  /** True when auto-added as a perimeter edge header pin (not an existing board connector pad) */
  isEdgeHeader?: boolean;
}

export interface SavedPcbSubcircuitComponent {
  /** Matches SavedPcbFootprintSnapshot.id so live 3D LED / RGB / 7-Segment visuals bind 1:1 */
  fpId: string;
  catalogId: string;
  designator: string;
  value: string;
  numericValue?: number;
  bandCount?: 4 | 5;
  params15?: Partial<ComponentParameters15>;
  /** Real catalog pinId -> internal PCB copper netId */
  pinNets: Record<string, string>;
}

export interface SavedPcbInternalSubcircuit {
  /** All internal electrical components on the saved PCB (excluding external interface connectors) */
  components: SavedPcbSubcircuitComponent[];
  /** Mapping from exposed external BlackBox pinId (e.g. VCC, GND, AC_L, IN, OUT) -> internal PCB netId */
  externalPinToNet: Record<string, string>;
  /** Internal PCB GND reference net ID, if detected */
  gndNetId?: string | null;
}

export interface SavedPcbModuleSpec {
  widthMm: number;
  heightMm: number;
  soldermask: SavedPcbMaskId;
  footprintCount: number;
  routedNetCount: number;
  partSummary: string;
  /** `'board-3d'` places the exact full physical 3D PCB on the bench; `'dip-ic'` packages it as a breadboard DIP chip */
  renderMode?: SavedPcbRenderMode;
  thicknessMm?: number;
  copperPour?: boolean;
  gndNetId?: string | null;
  footprints?: SavedPcbFootprintSnapshot[];
  traces?: SavedPcbTraceSnapshot[];
  vias?: SavedPcbViaSnapshot[];
  boardPinPositions?: SavedPcbBoardPinPosition[];
  /** Real SPICE-style internal circuit netlist solved directly inside MNA + Digital Logic Engine */
  internalSubcircuit?: SavedPcbInternalSubcircuit;
}

export interface SavedPcbSevenSegVisual {
  a: boolean;
  b: boolean;
  c: boolean;
  d: boolean;
  e: boolean;
  f: boolean;
  g: boolean;
  dp: boolean;
  brightness: number;
  digit: number | null;
}

export interface SavedPcbLiveVisuals {
  /** Mounted LED brightness (0..1) keyed by footprint ID */
  leds: Record<string, number>;
  /** Mounted RGB LED channels (0..1 each) keyed by footprint ID */
  rgbLeds: Record<string, { r: number; g: number; b: number }>;
  /** Mounted 7-Segment display segment states keyed by footprint ID */
  sevenSegs: Record<string, SavedPcbSevenSegVisual>;
}

export interface BlackBoxDefinition {
  id: string;
  partCode: string;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  packageKind: BlackBoxPackageKind;
  accent: BlackBoxAccentId;
  pins: BlackBoxPinDef[];
  behaviorKind: BlackBoxBehaviorKind;
  truthTable?: BlackBoxTruthRow[];
  analogCurve?: BlackBoxAnalogSample[];
  /** When set, this saved module originated from PCB Studio and renders as a colored 3D FR-4 PCB module on the 3D workbench */
  pcbModuleSpec?: SavedPcbModuleSpec;
  sourceSummary?: {
    componentCount: number;
    wireCount: number;
    sourceLabId?: string;
  };
  createdAt: string;
}

export interface BlackBoxRuntimeSnapshot {
  powered: boolean;
  vccV: number;
  pinLevels: Record<string, 0 | 1>;
  statusTextFa: string;
  statusTextEn: string;
  /** Live visual states for real 3D components (7-segment displays, LEDs, RGB LEDs) mounted on a saved 3D PCB board */
  pcbVisuals?: SavedPcbLiveVisuals;
  meta?: Record<string, string | number | boolean | number[]>;
}

export const BLACKBOX_PACKAGE_PIN_COUNT: Record<BlackBoxPackageKind, number> = {
  'dip-8': 8,
  'dip-14': 14,
  'dip-16': 16,
  'dip-20': 20,
  'dip-24': 24,
};

export const BLACKBOX_ACCENT_HEX: Record<BlackBoxAccentId, string> = {
  emerald: '#10b981',
  indigo: '#6366f1',
  amber: '#f59e0b',
  cyan: '#06b6d4',
  rose: '#f43f5e',
  violet: '#8b5cf6',
};
