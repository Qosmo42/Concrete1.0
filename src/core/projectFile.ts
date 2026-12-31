/**
 * CircuitLoft — Unified Versioned `.vclab` Project File Format & Persistence (v1.1.0)
 *
 * Structure:
 *   {
 *     version: '1.1.0',
 *     meta: { name, createdAt, updatedAt, appVersion, lang, theme },
 *     netlist: CanonicalNetlist,
 *     breadboard3d: StudioBenchSnapshot, // Includes params15, fidelity, burnout, PSU/AC/DMM/RIGOL
 *     schematic2d: { nodes, wires, viewport }
 *   }
 * Fully backwards-compatible with v1.0.0 `.vclab` files!
 */

import type { CanonicalNetlist } from './contracts';
import type {
  AcSourceState,
  BenchModule,
  JumperWire,
  MultimeterState,
  PlacedComponent,
  PlacedInstrument,
  PsuState,
  RigolState,
  StudioBenchSnapshot,
  StudioLang,
  StudioTheme,
} from './types';

export const VCLAB_SCHEMA_VERSION = '1.1.0';
export const VCLAB_STORAGE_KEY = 'voltcraft-studio:autosave:v1';

export interface VclabMeta {
  name: string;
  description?: string;
  author?: string;
  createdAt: string;
  updatedAt: string;
  appVersion: string;
  theme?: StudioTheme;
  lang?: StudioLang;
}

/** Phase 2 forward-compatible 2D schematic layout container */
export interface VclabSchematic2D {
  schemaVersion: string;
  symbols: Array<{
    componentId: string;
    x: number;
    y: number;
    rotationDeg: number;
    mirrored?: boolean;
    labelOffset?: { dx: number; dy: number };
  }>;
  wires: Array<{
    id: string;
    points: Array<{ x: number; y: number }>;
    netId?: string;
  }>;
  /** Free-form 2D schematic text annotations & circuit notes */
  annotations?: import('./schematic/types').SchematicTextAnnotation[];
  viewport?: { panX: number; panY: number; zoom: number };
}

export interface VclabProjectFile {
  version: string;
  meta: VclabMeta;
  netlist: CanonicalNetlist;
  breadboard3d: StudioBenchSnapshot;
  schematic2d: VclabSchematic2D;
  /** Phase 18: Persisted custom Black-Box IC definitions used in this project */
  customBlackBoxes?: import('./blackbox/types').BlackBoxDefinition[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  project?: VclabProjectFile;
}

export function createVclabProject(params: {
  name?: string;
  snapshot: StudioBenchSnapshot;
  netlist: CanonicalNetlist;
  theme?: StudioTheme;
  lang?: StudioLang;
  createdAt?: string;
  schematic2d?: VclabSchematic2D;
  customBlackBoxes?: import('./blackbox/types').BlackBoxDefinition[];
}): VclabProjectFile {
  const now = new Date().toISOString();
  return {
    version: VCLAB_SCHEMA_VERSION,
    meta: {
      name: params.name?.trim() || 'Untitled Circuit',
      createdAt: params.createdAt ?? now,
      updatedAt: now,
      appVersion: '2.0.0-phase2',
      theme: params.theme,
      lang: params.lang,
    },
    netlist: params.netlist,
    breadboard3d: structuredCloneSafe(params.snapshot),
    schematic2d: params.schematic2d ?? {
      schemaVersion: '1.0.0',
      symbols: [],
      wires: [],
    },
    ...(params.customBlackBoxes && params.customBlackBoxes.length > 0
      ? { customBlackBoxes: structuredCloneSafe(params.customBlackBoxes) }
      : {}),
  };
}

export function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function serializeVclab(project: VclabProjectFile): string {
  return JSON.stringify(project, null, 2);
}

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/** Validate parsed JSON payload against the .vclab v1.0 / v1.1 schema */
export function validateVclabObject(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObject(raw)) {
    return { valid: false, errors: ['Root .vclab payload must be a JSON object.'] };
  }

  if (typeof raw.version !== 'string' || !raw.version.trim()) {
    errors.push('Missing or invalid "version" string.');
  }
  if (!isObject(raw.meta) || typeof raw.meta.name !== 'string') {
    errors.push('Missing or invalid "meta.name".');
  }
  if (!isObject(raw.netlist) || !Array.isArray(raw.netlist.nodes) || !Array.isArray(raw.netlist.components)) {
    errors.push('Missing or invalid "netlist" structure.');
  }
  if (!isObject(raw.breadboard3d)) {
    errors.push('Missing or invalid "breadboard3d" object.');
  } else {
    const bb = raw.breadboard3d;
    if (!Array.isArray(bb.modules)) errors.push('breadboard3d.modules must be an array.');
    if (!Array.isArray(bb.components)) errors.push('breadboard3d.components must be an array.');
    if (!Array.isArray(bb.wires)) errors.push('breadboard3d.wires must be an array.');
    if (!Array.isArray(bb.instruments)) errors.push('breadboard3d.instruments must be an array.');
    if (!isObject(bb.rigol)) errors.push('breadboard3d.rigol must be an object.');

    if (Array.isArray(bb.modules)) {
      for (let i = 0; i < bb.modules.length; i++) {
        const m = bb.modules[i] as Partial<BenchModule>;
        if (!isObject(m) || typeof m.id !== 'string' || typeof m.kind !== 'string') {
          errors.push(`Invalid module at breadboard3d.modules[${i}].`);
        }
      }
    }
    if (Array.isArray(bb.components)) {
      for (let i = 0; i < bb.components.length; i++) {
        const c = bb.components[i] as Partial<PlacedComponent>;
        if (!isObject(c) || typeof c.id !== 'string' || typeof c.catalogId !== 'string' || !Array.isArray(c.pins)) {
          errors.push(`Invalid component at breadboard3d.components[${i}].`);
        }
      }
    }
    if (Array.isArray(bb.wires)) {
      for (let i = 0; i < bb.wires.length; i++) {
        const w = bb.wires[i] as Partial<JumperWire>;
        if (!isObject(w) || typeof w.id !== 'string' || !isObject(w.start) || !isObject(w.end)) {
          errors.push(`Invalid wire at breadboard3d.wires[${i}].`);
        }
      }
    }
    if (Array.isArray(bb.instruments)) {
      for (let i = 0; i < bb.instruments.length; i++) {
        const inst = bb.instruments[i] as Partial<PlacedInstrument>;
        if (!isObject(inst) || typeof inst.id !== 'string' || typeof inst.catalogId !== 'string') {
          errors.push(`Invalid instrument at breadboard3d.instruments[${i}].`);
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const parsed = raw as unknown as VclabProjectFile;
  if (!Array.isArray(parsed.breadboard3d.pickedDeviceIds)) {
    parsed.breadboard3d.pickedDeviceIds = [];
  }
  if (!Array.isArray(parsed.breadboard3d.sceneObjects)) {
    parsed.breadboard3d.sceneObjects = [];
  } else {
    parsed.breadboard3d.sceneObjects = parsed.breadboard3d.sceneObjects.map((so) => {
      const next = { ...so };
      if (next.lightEnabled !== undefined) {
        next.lightEnabled = Boolean(next.lightEnabled);
      }
      if (next.lightIntensityLux !== undefined) {
        const rawLux = Number(next.lightIntensityLux);
        next.lightIntensityLux = Number.isFinite(rawLux)
          ? Math.max(50, Math.min(1000, rawLux))
          : next.shape === 'light-cursor'
            ? 900
            : 350;
      }
      if (next.lightFollowCursor !== undefined) {
        next.lightFollowCursor = Boolean(next.lightFollowCursor);
      }
      if (next.lightColorHex !== undefined && typeof next.lightColorHex !== 'string') {
        next.lightColorHex = next.shape === 'light-cursor' ? '#e0f2fe' : '#ffb347';
      }
      return next;
    });
  }
  if (!isObject(parsed.schematic2d)) {
    parsed.schematic2d = { schemaVersion: '1.0.0', symbols: [], wires: [], annotations: [] };
  } else if (Array.isArray(parsed.schematic2d.annotations)) {
    const validFonts = new Set(['sans', 'mono', 'serif', 'cad']);
    parsed.schematic2d.annotations = parsed.schematic2d.annotations
      .filter((a) => isObject(a) && typeof a.id === 'string' && typeof a.text === 'string')
      .map((a) => ({
        id: a.id,
        text: a.text,
        x: Number.isFinite(Number(a.x)) ? Number(a.x) : 0,
        y: Number.isFinite(Number(a.y)) ? Number(a.y) : 0,
        fontFamily: validFonts.has(String(a.fontFamily))
          ? (a.fontFamily as import('./schematic/types').SchematicFontFamily)
          : 'sans',
        fontSizePx: Number.isFinite(Number(a.fontSizePx))
          ? Math.max(8, Math.min(64, Math.round(Number(a.fontSizePx))))
          : 13,
        ...(typeof a.color === 'string' && a.color.trim() ? { color: a.color.trim() } : {}),
        ...(a.bold !== undefined ? { bold: Boolean(a.bold) } : {}),
        ...(a.italic !== undefined ? { italic: Boolean(a.italic) } : {}),
        ...(a.framed !== undefined ? { framed: Boolean(a.framed) } : {}),
      }));
  } else {
    parsed.schematic2d.annotations = [];
  }

  return { valid: true, errors: [], project: parsed };
}

export function parseVclab(jsonText: string): ValidationResult {
  try {
    const raw: unknown = JSON.parse(jsonText);
    return validateVclabObject(raw);
  } catch (err) {
    return {
      valid: false,
      errors: [`JSON parse error: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
}

/**
 * Safe Web Storage accessor that works cleanly in browsers, Vitest shims, and bare Node
 * without ever invoking Node's experimental `globalThis.localStorage` getter.
 */
export function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined') {
      return window.localStorage ?? null;
    }
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    if (!desc || !('value' in desc)) return null;
    const candidate = desc.value as Partial<Storage> | undefined;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate as Storage;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAutoSaveToStorage(
  project: VclabProjectFile,
  storageKey = VCLAB_STORAGE_KEY
): boolean {
  try {
    const storage = getSafeStorage();
    if (!storage) return false;
    storage.setItem(storageKey, serializeVclab(project));
    return true;
  } catch {
    return false;
  }
}

export function loadAutoSaveFromStorage(
  storageKey = VCLAB_STORAGE_KEY
): VclabProjectFile | null {
  try {
    const storage = getSafeStorage();
    if (!storage) return null;
    const raw = storage.getItem(storageKey);
    if (!raw) return null;
    const res = parseVclab(raw);
    return res.valid && res.project ? res.project : null;
  } catch {
    return null;
  }
}

export function clearAutoSaveStorage(storageKey = VCLAB_STORAGE_KEY): void {
  try {
    const storage = getSafeStorage();
    if (storage) {
      storage.removeItem(storageKey);
    }
  } catch {
    // Ignore storage quota / security exceptions
  }
}

export function downloadVclabFile(project: VclabProjectFile, filename?: string): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const safeBase = (filename ?? project.meta.name ?? 'circuitloft-project')
    .replace(/[^a-zA-Z0-9_\-\u0600-\u06FF ]+/g, '_')
    .trim();
  const finalName = safeBase.endsWith('.vclab') ? safeBase : `${safeBase || 'circuit'}.vclab`;
  const blob = new Blob([serializeVclab(project)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openVclabFileDialog(): Promise<ValidationResult | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vclab,.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        resolve(parseVclab(text));
      };
      reader.onerror = () => {
        resolve({ valid: false, errors: ['Failed to read file from disk.'] });
      };
      reader.readAsText(file, 'utf-8');
    };
    input.click();
  });
}

export function sanitizeRigolState(partial: Partial<RigolState>, fallback: RigolState): RigolState {
  const selectedMeasurements =
    Array.isArray(partial.selectedMeasurements) && partial.selectedMeasurements.length > 0
      ? partial.selectedMeasurements.slice(0, 6)
      : [...fallback.selectedMeasurements];
  return {
    ...fallback,
    ...partial,
    selectedMeasurements,
    showAllMeasure: partial.showAllMeasure ?? fallback.showAllMeasure ?? false,
    channels: {
      1: { ...fallback.channels[1], ...(partial.channels?.[1] ?? {}) },
      2: { ...fallback.channels[2], ...(partial.channels?.[2] ?? {}) },
      3: { ...fallback.channels[3], ...(partial.channels?.[3] ?? {}) },
      4: { ...fallback.channels[4], ...(partial.channels?.[4] ?? {}) },
    },
  };
}

export function sanitizePsuState(partial: Partial<PsuState> | undefined, fallback: PsuState): PsuState {
  if (!partial) return structuredCloneSafe(fallback);
  return { ...fallback, ...partial };
}

export function sanitizeAcSourceState(
  partial: Partial<AcSourceState> | undefined,
  fallback: AcSourceState
): AcSourceState {
  if (!partial) return structuredCloneSafe(fallback);
  const rawFreq = partial.freqHz;
  const freqHz =
    typeof rawFreq === 'number' && Number.isFinite(rawFreq)
      ? Math.max(10, Math.min(10_000_000, rawFreq))
      : fallback.freqHz;
  return {
    ...fallback,
    ...partial,
    freqHz,
    fineMode: partial.fineMode ?? fallback.fineMode ?? false,
  };
}

export function sanitizeMultimeterState(
  partial: Partial<MultimeterState> | undefined,
  fallback: MultimeterState
): MultimeterState {
  if (!partial) return structuredCloneSafe(fallback);
  return { ...fallback, ...partial };
}
