/**
 * CircuitLoft — Dynamic Universal Black-Box IC Registry
 *
 * Manages persisted user-created Black-Box DIP ICs (`bbx-*`), converts them into
 * full `CatalogDevice` entries with exact JEDEC 0.3" DIP pin offsets (`row E = 0`, `row F = -3`),
 * persists safely via `getSafeStorage()`, and automatically purges any legacy `bbx-8bit-*`
 * definitions on load.
 */

import type { CatalogDevice } from '../catalog';
import { parseResistanceInput } from '../colorCodes';
import type { ComponentParameters15, PortSpec } from '../contracts';
import { getSafeStorage, structuredCloneSafe } from '../projectFile';
import type { IotConfigMap } from '../types';
import {
  BLACKBOX_ACCENT_HEX,
  BLACKBOX_PACKAGE_PIN_COUNT,
  type BlackBoxAccentId,
  type BlackBoxAnalogSample,
  type BlackBoxDefinition,
  type BlackBoxPackageKind,
  type BlackBoxPinDef,
  type BlackBoxPinDir,
  type BlackBoxTruthRow,
  type SavedPcbBoardPinPosition,
  type SavedPcbFootprintSnapshot,
  type SavedPcbInternalSubcircuit,
  type SavedPcbMaskId,
  type SavedPcbModuleSpec,
  type SavedPcbRenderMode,
  type SavedPcbSubcircuitComponent,
  type SavedPcbTraceSnapshot,
  type SavedPcbViaSnapshot,
} from './types';

export const BLACKBOX_STORAGE_KEY = 'voltcraft_blackboxes_v1';

const BASE_BBX_PARAMS15: ComponentParameters15 = {
  nominalValue: 5.0,
  tolerancePercent: 5,
  seriesResistanceRs: 35,
  parallelLeakageR: 1e9,
  maxVoltageV: 6.0,
  maxCurrentA: 0.12,
  parasiticCapF: 4e-12,
  leadInductanceH: 8e-9,
  hfCouplingFactor: 0.05,
  ratedPowerW: 0.6,
  thermalResistanceCPerW: 90,
  thermalCapacitanceJPerC: 0.3,
  maxTempC: 125,
  tempCoeffPpm: 50,
  thermalNoiseFactor: 0.8,
  shotNoiseFactor: 0.1,
  flickerNoiseFactor: 0.1,
};

export function isBlackBoxCatalogId(id: string): boolean {
  return typeof id === 'string' && id.startsWith('bbx-');
}

export function getMinimalBlackBoxPackage(pinCount: number): BlackBoxPackageKind {
  if (pinCount <= 8) return 'dip-8';
  if (pinCount <= 14) return 'dip-14';
  if (pinCount <= 16) return 'dip-16';
  if (pinCount <= 20) return 'dip-20';
  return 'dip-24';
}

export function getDefaultBlackBoxIotConfig(_catalogId: string): IotConfigMap | undefined {
  return undefined;
}

/**
 * Convert a `BlackBoxDefinition` into a full `CatalogDevice`:
 *  - Saved Real 3D PCB Boards (`pcbModuleSpec.renderMode === 'board-3d'`) become `'bench-component'`
 *    boards placed directly on the 3D ESD mat with their actual physical terminals & mounted 3D parts!
 *  - Sealed DIP IC modules (`'dip-ic'` or standard Black-Box ICs) become `'multi-pin-rigid'`
 *    JEDEC 0.3" DIP chips plugging directly into breadboard rows (`row E = 0`, `row F = -3`).
 */
export function blackBoxToCatalogDevice(def: BlackBoxDefinition): CatalogDevice {
  const isRealBoard3d = def.pcbModuleSpec?.renderMode === 'board-3d';
  const totalPins = BLACKBOX_PACKAGE_PIN_COUNT[def.packageKind];
  const nPerSide = totalPins / 2;

  const pinByNum = new Map<number, BlackBoxPinDef>();
  for (const p of def.pins) {
    pinByNum.set(p.pinNumber, p);
  }

  const ports: PortSpec[] = [];
  if (isRealBoard3d) {
    // Real 3D PCB board exposes ONLY its actual physical external interface terminals (zero dummy NC pins!)
    for (let idx = 0; idx < def.pins.length; idx++) {
      const p = def.pins[idx];
      const direction: PortSpec['direction'] =
        p.dir === 'vcc' || p.dir === 'gnd'
          ? 'power'
          : p.dir === 'in'
            ? 'input'
            : p.dir === 'out'
              ? 'output'
              : 'bidirectional';
      const polarity: PortSpec['polarity'] =
        p.dir === 'vcc' ? 'positive' : p.dir === 'gnd' ? 'negative' : undefined;
      ports.push({
        id: p.id,
        name: p.label,
        shortLabel: p.label,
        domain:
          p.dir === 'vcc' || p.dir === 'gnd' || def.behaviorKind === 'analog-transfer'
            ? 'analog'
            : 'digital',
        direction,
        polarity,
        pinOffsetCols: idx,
        pinOffsetRows: 0,
      });
    }
  } else {
    for (let pinNum = 1; pinNum <= totalPins; pinNum++) {
      const p = pinByNum.get(pinNum) ?? {
        id: `NC${pinNum}`,
        label: 'NC',
        dir: 'out' as const,
        pinNumber: pinNum,
      };
      const isBottom = pinNum <= nPerSide;
      const pinOffsetCols = isBottom ? pinNum - 1 : totalPins - pinNum;
      const pinOffsetRows = isBottom ? 0 : -3;

      const direction: PortSpec['direction'] =
        p.dir === 'vcc' || p.dir === 'gnd'
          ? 'power'
          : p.dir === 'in'
            ? 'input'
            : p.dir === 'out'
              ? 'output'
              : 'bidirectional';
      const polarity: PortSpec['polarity'] =
        p.dir === 'vcc' ? 'positive' : p.dir === 'gnd' ? 'negative' : undefined;

      ports.push({
        id: p.id,
        name: p.label,
        shortLabel: p.label,
        domain:
          p.dir === 'vcc' || p.dir === 'gnd' || def.behaviorKind === 'analog-transfer'
            ? 'analog'
            : 'digital',
        direction,
        polarity,
        pinOffsetCols,
        pinOffsetRows,
      });
    }
  }

  const pkgLabel = def.pcbModuleSpec
    ? isRealBoard3d
      ? `PCB ${Math.round(def.pcbModuleSpec.widthMm)}×${Math.round(def.pcbModuleSpec.heightMm)}mm (3D)`
      : `PCB ${Math.round(def.pcbModuleSpec.widthMm)}×${Math.round(def.pcbModuleSpec.heightMm)}mm (DIP)`
    : def.packageKind.toUpperCase();
  return {
    id: def.id,
    partNumber: def.partCode,
    nameEn: def.nameEn,
    nameFa: def.nameFa,
    descriptionEn: def.descriptionEn,
    descriptionFa: def.descriptionFa,
    category: 'blackbox',
    packageName: pkgLabel,
    placementMode: isRealBoard3d ? 'bench-component' : 'multi-pin-rigid',
    straddlesTrench: !isRealBoard3d,
    designatorPrefix: def.pcbModuleSpec ? 'PCB' : 'BBX',
    defaultValue: def.partCode,
    defaultNumericValue: 5,
    unit: 'V',
    valueEditable: false,
    datasheetKind: 'real',
    datasheetSummaryEn: def.pcbModuleSpec
      ? isRealBoard3d
        ? `Real 3D PCB Board (${pkgLabel}, ${def.pcbModuleSpec.footprintCount} real mounted parts, ${def.pins.length} wireable bench terminals).`
        : `Saved 3D PCB DIP Module (${pkgLabel}, ${def.pcbModuleSpec.footprintCount} parts, ${def.pins.length} breadboard I/O pins).`
      : `Custom Black-Box DIP IC (${pkgLabel}, ${def.pins.length} pins, ${def.behaviorKind}).`,
    datasheetSummaryFa: def.pcbModuleSpec
      ? isRealBoard3d
        ? `برد PCB واقعی سه‌بعدی (${pkgLabel}، ${def.pcbModuleSpec.footprintCount} قطعه واقعی روی برد، ${def.pins.length} ترمینال اتصال روی میز کار).`
        : `ماژول آی‌سی DIP برد PCB (${pkgLabel}، ${def.pcbModuleSpec.footprintCount} قطعه، ${def.pins.length} پایه روی بردبورد).`
      : `آی‌سی بلک‌باکس اختصاصی (${pkgLabel}، ${def.pins.length} پایه).`,
    defaultParams15: { ...BASE_BBX_PARAMS15 },
    pins: ports,
    schematicSymbolId: 'blackbox-ic',
    physicalPreviewId: 'blackbox-dip',
    glbPath: '',
    assetContract: {
      glbPath: '',
      scale: 1.0,
      bodyNodes: [isRealBoard3d ? 'RealPcbBoard_Root' : 'BlackBox_Body'],
      leadNodes: [isRealBoard3d ? 'RealPcbBoard_Headers' : 'BlackBox_Pins'],
      spicePrefix: 'X',
      spiceModel: def.partCode.replace(/[^A-Za-z0-9_]/g, '_'),
      spicePinOrder: ports.map((pt) => pt.id),
      packageName: pkgLabel,
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: [
      'blackbox',
      'black-box',
      'bbx',
      'ic',
      'custom',
      ...(def.pcbModuleSpec ? ['pcb', 'board', 'module', 'برد', 'پی سی بی', 'ماژول', 'ذخیره شده'] : []),
      ...(isRealBoard3d ? ['3d board', 'real pcb', 'برد واقعی', 'سون سگمنت'] : []),
      def.partCode.toLowerCase(),
      def.packageKind,
      'بلک باکس',
      'بلک‌باکس',
      'آی سی اختصاصی',
    ],
    specs: def.pcbModuleSpec
      ? {
          Board: `${Math.round(def.pcbModuleSpec.widthMm)}×${Math.round(def.pcbModuleSpec.heightMm)} mm`,
          Form: isRealBoard3d ? 'Real 3D PCB' : 'DIP IC',
          Mask: def.pcbModuleSpec.soldermask.toUpperCase(),
          Parts: String(def.pcbModuleSpec.footprintCount),
          Pins: String(isRealBoard3d ? def.pins.length : totalPins),
        }
      : {
          Package: pkgLabel,
          Pins: String(totalPins),
          Behavior: def.behaviorKind,
        },
  };
}

// ==================== IN-MEMORY REGISTRY & SAFE PERSISTENCE ====================

const registryMap = new Map<string, BlackBoxDefinition>();
const catalogDeviceCache = new Map<string, CatalogDevice>();
const listeners = new Set<() => void>();
let hydratedFromStorage = false;

function notifyRegistryListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeBlackBoxRegistry(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function isLegacy8BitBlackBoxId(id: string): boolean {
  return id.startsWith('bbx-8bit-');
}

function isValidBlackBoxDef(raw: unknown): raw is BlackBoxDefinition {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.startsWith('bbx-') &&
    !isLegacy8BitBlackBoxId(r.id) &&
    typeof r.partCode === 'string' &&
    typeof r.nameEn === 'string' &&
    typeof r.packageKind === 'string' &&
    r.packageKind in BLACKBOX_PACKAGE_PIN_COUNT &&
    (r.behaviorKind === 'truth-table' || r.behaviorKind === 'analog-transfer') &&
    Array.isArray(r.pins) &&
    r.pins.length > 0
  );
}

export function loadPersistedBlackBoxes(): BlackBoxDefinition[] {
  try {
    const storage = getSafeStorage();
    if (!storage) return [];
    const raw = storage.getItem(BLACKBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed.filter(isValidBlackBoxDef).map((d) => structuredCloneSafe(d));
    // Auto-purge legacy bbx-8bit-* entries from localStorage so users never see stale chips
    if (cleaned.length !== parsed.length) {
      savePersistedBlackBoxes(cleaned);
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function savePersistedBlackBoxes(defs: BlackBoxDefinition[]): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    storage.setItem(BLACKBOX_STORAGE_KEY, JSON.stringify(defs));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

function ensureHydrated(): void {
  if (hydratedFromStorage) return;
  hydratedFromStorage = true;
  const persisted = loadPersistedBlackBoxes();
  for (const def of persisted) {
    if (!registryMap.has(def.id)) {
      registryMap.set(def.id, def);
      catalogDeviceCache.set(def.id, blackBoxToCatalogDevice(def));
    }
  }
}

export function registerBlackBox(
  def: BlackBoxDefinition,
  options: { persist?: boolean } = { persist: true }
): BlackBoxDefinition {
  ensureHydrated();
  const cloned = structuredCloneSafe(def);
  if (isLegacy8BitBlackBoxId(cloned.id)) {
    return cloned;
  }
  if (cloned.pcbModuleSpec) {
    const mcuCheck = checkSavedPcbUnsupportedMcus({
      footprints: [
        ...(cloned.pcbModuleSpec.footprints ?? []),
        ...(cloned.pcbModuleSpec.internalSubcircuit?.components ?? []).map((c) => ({
          id: c.fpId,
          catalogId: c.catalogId,
          designator: c.designator,
          partNumber: c.value,
          pads: [],
        })),
      ],
    });
    if (mcuCheck.blocked) {
      throw new Error(mcuCheck.reasonEn);
    }
  }
  registryMap.set(cloned.id, cloned);
  catalogDeviceCache.set(cloned.id, blackBoxToCatalogDevice(cloned));
  if (options.persist !== false) {
    savePersistedBlackBoxes(Array.from(registryMap.values()));
  }
  notifyRegistryListeners();
  return cloned;
}

export function unregisterBlackBox(
  id: string,
  options: { persist?: boolean } = { persist: true }
): boolean {
  ensureHydrated();
  const existed = registryMap.delete(id);
  catalogDeviceCache.delete(id);
  if (existed) {
    if (options.persist !== false) {
      savePersistedBlackBoxes(Array.from(registryMap.values()));
    }
    notifyRegistryListeners();
  }
  return existed;
}

export function getBlackBoxDefinition(id: string): BlackBoxDefinition | undefined {
  ensureHydrated();
  return registryMap.get(id);
}

export function getAllBlackBoxDefinitions(): BlackBoxDefinition[] {
  ensureHydrated();
  return Array.from(registryMap.values());
}

export function getRegisteredBlackBoxCatalogDevice(id: string): CatalogDevice | undefined {
  ensureHydrated();
  if (!isBlackBoxCatalogId(id)) return undefined;
  let cached = catalogDeviceCache.get(id);
  if (!cached) {
    const def = registryMap.get(id);
    if (def) {
      cached = blackBoxToCatalogDevice(def);
      catalogDeviceCache.set(id, cached);
    }
  }
  return cached;
}

export function getAllRegisteredBlackBoxCatalogDevices(): CatalogDevice[] {
  ensureHydrated();
  return Array.from(registryMap.values()).map((def) => {
    let cached = catalogDeviceCache.get(def.id);
    if (!cached) {
      cached = blackBoxToCatalogDevice(def);
      catalogDeviceCache.set(def.id, cached);
    }
    return cached;
  });
}

/** Test utility: reset in-memory registry & reload cleanly */
export function clearBlackBoxRegistryForTesting(): void {
  registryMap.clear();
  catalogDeviceCache.clear();
  hydratedFromStorage = true;
  savePersistedBlackBoxes([]);
  notifyRegistryListeners();
}

// ==================== PHASE 45: .vcbbx.json PORTABLE FILE EXPORT & IMPORT ====================

export interface BlackBoxFileEnvelope {
  format: 'voltcraft-blackbox';
  version: 1;
  exportedAt: string;
  definition: BlackBoxDefinition;
}

const VALID_PIN_DIRS = new Set<BlackBoxPinDir>(['in', 'out', 'bidir', 'vcc', 'gnd']);

function sanitizeBlackBoxId(rawId: unknown, partCode: string, nameEn: string): string {
  if (
    typeof rawId === 'string' &&
    rawId.startsWith('bbx-') &&
    !isLegacy8BitBlackBoxId(rawId) &&
    /^bbx-[a-z0-9][a-z0-9_-]{1,64}$/i.test(rawId)
  ) {
    return rawId;
  }
  const sourceSlug = (typeof rawId === 'string' && rawId.trim() ? rawId.replace(/^bbx-(?:8bit-)?/i, '') : '') ||
    partCode ||
    nameEn ||
    'custom';
  const slug = sourceSlug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'custom';
  const suffix = Math.random().toString(36).slice(2, 7);
  return `bbx-${slug}-${suffix}`;
}

/**
 * Serialize a `BlackBoxDefinition` to a pretty-printed portable `.vcbbx.json` envelope.
 */
export function exportBlackBoxToJson(def: BlackBoxDefinition): string {
  const envelope: BlackBoxFileEnvelope = {
    format: 'voltcraft-blackbox',
    version: 1,
    exportedAt: new Date().toISOString(),
    definition: structuredCloneSafe(def),
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parse and strictly validate a `.vcbbx.json` envelope or raw `BlackBoxDefinition` JSON string.
 * Sanitizes/ensures `id` starts with `'bbx-'` and throws a clear error message if invalid.
 */
export function parseBlackBoxImportJson(rawText: string): BlackBoxDefinition {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Black-Box JSON input is empty.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(
      `Invalid Black-Box JSON syntax: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Black-Box file must contain a JSON object.');
  }

  const root = parsed as Record<string, unknown>;
  let candidate: Record<string, unknown>;
  if ('format' in root) {
    if (root.format !== 'voltcraft-blackbox') {
      throw new Error(`Unsupported Black-Box file format "${String(root.format)}".`);
    }
    if (!root.definition || typeof root.definition !== 'object' || Array.isArray(root.definition)) {
      throw new Error('Black-Box file envelope is missing a valid "definition" object.');
    }
    candidate = root.definition as Record<string, unknown>;
  } else {
    candidate = root;
  }

  const partCode =
    typeof candidate.partCode === 'string' && candidate.partCode.trim()
      ? candidate.partCode.trim()
      : typeof candidate.partNumber === 'string' && candidate.partNumber.trim()
        ? candidate.partNumber.trim()
        : '';
  if (!partCode) {
    throw new Error('Black-Box definition is missing a valid "partCode" string.');
  }

  const rawNameEn =
    typeof candidate.nameEn === 'string' && candidate.nameEn.trim()
      ? candidate.nameEn.trim()
      : typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : '';
  const rawNameFa =
    typeof candidate.nameFa === 'string' && candidate.nameFa.trim()
      ? candidate.nameFa.trim()
      : '';
  const nameEn = rawNameEn || rawNameFa;
  const nameFa = rawNameFa || rawNameEn;
  if (!nameEn) {
    throw new Error('Black-Box definition is missing a valid "nameEn" or "nameFa" string.');
  }

  if (!Array.isArray(candidate.pins) || candidate.pins.length < 2) {
    throw new Error('Black-Box definition must declare at least 2 valid pins.');
  }

  const pins: BlackBoxPinDef[] = [];
  const usedPinNumbers = new Set<number>();
  const usedPinIds = new Set<string>();
  let maxPinNumber = 0;

  for (let i = 0; i < candidate.pins.length; i++) {
    const p = candidate.pins[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      throw new Error(`Black-Box pin at index ${i} must be an object.`);
    }
    const pr = p as Record<string, unknown>;
    const pinId =
      typeof pr.id === 'string' && pr.id.trim()
        ? pr.id.trim()
        : typeof pr.pinId === 'string' && pr.pinId.trim()
          ? pr.pinId.trim()
          : '';
    if (!pinId) {
      throw new Error(`Black-Box pin at index ${i} is missing a valid "id".`);
    }
    if (usedPinIds.has(pinId)) {
      throw new Error(`Duplicate Black-Box pin id "${pinId}".`);
    }
    usedPinIds.add(pinId);

    const dir = pr.dir;
    if (typeof dir !== 'string' || !VALID_PIN_DIRS.has(dir as BlackBoxPinDir)) {
      throw new Error(`Black-Box pin "${pinId}" has invalid direction "${String(dir)}".`);
    }

    const pinNumber =
      typeof pr.pinNumber === 'number' && Number.isInteger(pr.pinNumber) ? pr.pinNumber : i + 1;
    if (pinNumber < 1 || pinNumber > 24) {
      throw new Error(`Black-Box pin "${pinId}" has out-of-range pinNumber ${pinNumber}.`);
    }
    if (usedPinNumbers.has(pinNumber)) {
      throw new Error(`Duplicate Black-Box pinNumber ${pinNumber}.`);
    }
    usedPinNumbers.add(pinNumber);
    if (pinNumber > maxPinNumber) maxPinNumber = pinNumber;

    const label =
      typeof pr.label === 'string' && pr.label.trim() ? pr.label.trim() : pinId;
    pins.push({
      id: pinId,
      label,
      dir: dir as BlackBoxPinDir,
      pinNumber,
    });
  }

  let packageKind: BlackBoxPackageKind;
  if (typeof candidate.packageKind === 'string') {
    if (!(candidate.packageKind in BLACKBOX_PACKAGE_PIN_COUNT)) {
      throw new Error(`Unsupported Black-Box packageKind "${candidate.packageKind}".`);
    }
    packageKind = candidate.packageKind as BlackBoxPackageKind;
    if (BLACKBOX_PACKAGE_PIN_COUNT[packageKind] < Math.max(pins.length, maxPinNumber)) {
      throw new Error(
        `Black-Box packageKind "${packageKind}" cannot fit ${Math.max(pins.length, maxPinNumber)} pins.`
      );
    }
  } else {
    packageKind = getMinimalBlackBoxPackage(Math.max(pins.length, maxPinNumber));
  }

  const behaviorKind = candidate.behaviorKind;
  if (behaviorKind !== 'truth-table' && behaviorKind !== 'analog-transfer') {
    throw new Error(
      `Black-Box behaviorKind must be "truth-table" or "analog-transfer" (got "${String(behaviorKind)}").`
    );
  }

  let truthTable: BlackBoxTruthRow[] | undefined;
  let analogCurve: BlackBoxAnalogSample[] | undefined;

  if (behaviorKind === 'truth-table') {
    if (!Array.isArray(candidate.truthTable)) {
      throw new Error('Truth-table Black-Box must include a valid "truthTable" array.');
    }
    truthTable = candidate.truthTable.map((row, idx) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Invalid truthTable entry at index ${idx}.`);
      }
      const rr = row as Record<string, unknown>;
      if (
        !rr.inputs ||
        typeof rr.inputs !== 'object' ||
        Array.isArray(rr.inputs) ||
        !rr.outputs ||
        typeof rr.outputs !== 'object' ||
        Array.isArray(rr.outputs)
      ) {
        throw new Error(`truthTable row ${idx} must have "inputs" and "outputs" maps.`);
      }
      const inputs: Record<string, 0 | 1> = {};
      for (const [k, v] of Object.entries(rr.inputs as Record<string, unknown>)) {
        if (v !== 0 && v !== 1) {
          throw new Error(`truthTable row ${idx} input "${k}" must be 0 or 1.`);
        }
        inputs[k] = v;
      }
      const outputs: Record<string, 0 | 1> = {};
      for (const [k, v] of Object.entries(rr.outputs as Record<string, unknown>)) {
        if (v !== 0 && v !== 1) {
          throw new Error(`truthTable row ${idx} output "${k}" must be 0 or 1.`);
        }
        outputs[k] = v;
      }
      let outputVolts: Record<string, number> | undefined;
      if (rr.outputVolts && typeof rr.outputVolts === 'object' && !Array.isArray(rr.outputVolts)) {
        outputVolts = {};
        for (const [k, v] of Object.entries(rr.outputVolts as Record<string, unknown>)) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            outputVolts[k] = v;
          }
        }
      }
      return outputVolts ? { inputs, outputs, outputVolts } : { inputs, outputs };
    });
  } else {
    if (!Array.isArray(candidate.analogCurve) || candidate.analogCurve.length < 2) {
      throw new Error(
        'Analog-transfer Black-Box must include an "analogCurve" array with at least 2 samples.'
      );
    }
    analogCurve = candidate.analogCurve.map((pt, idx) => {
      if (!pt || typeof pt !== 'object' || Array.isArray(pt)) {
        throw new Error(`Invalid analogCurve sample at index ${idx}.`);
      }
      const pr = pt as Record<string, unknown>;
      if (
        typeof pr.vinV !== 'number' ||
        !Number.isFinite(pr.vinV) ||
        typeof pr.voutV !== 'number' ||
        !Number.isFinite(pr.voutV)
      ) {
        throw new Error(`analogCurve sample ${idx} must have finite numeric "vinV" and "voutV".`);
      }
      return { vinV: pr.vinV, voutV: pr.voutV };
    });
  }

  const accent: BlackBoxAccentId =
    typeof candidate.accent === 'string' && candidate.accent in BLACKBOX_ACCENT_HEX
      ? (candidate.accent as BlackBoxAccentId)
      : 'emerald';

  const descriptionEn =
    typeof candidate.descriptionEn === 'string' ? candidate.descriptionEn : '';
  const descriptionFa =
    typeof candidate.descriptionFa === 'string' ? candidate.descriptionFa : descriptionEn;

  const createdAt =
    typeof candidate.createdAt === 'string' && candidate.createdAt.trim()
      ? candidate.createdAt.trim()
      : new Date().toISOString();

  let sourceSummary: BlackBoxDefinition['sourceSummary'];
  if (
    candidate.sourceSummary &&
    typeof candidate.sourceSummary === 'object' &&
    !Array.isArray(candidate.sourceSummary)
  ) {
    const ss = candidate.sourceSummary as Record<string, unknown>;
    if (typeof ss.componentCount === 'number' && typeof ss.wireCount === 'number') {
      sourceSummary = {
        componentCount: ss.componentCount,
        wireCount: ss.wireCount,
        ...(typeof ss.sourceLabId === 'string' ? { sourceLabId: ss.sourceLabId } : {}),
      };
    }
  }

  let pcbModuleSpec: SavedPcbModuleSpec | undefined;
  if (
    candidate.pcbModuleSpec &&
    typeof candidate.pcbModuleSpec === 'object' &&
    !Array.isArray(candidate.pcbModuleSpec)
  ) {
    const pm = candidate.pcbModuleSpec as Record<string, unknown>;
    if (typeof pm.widthMm === 'number' && typeof pm.heightMm === 'number') {
      pcbModuleSpec = structuredCloneSafe(candidate.pcbModuleSpec as SavedPcbModuleSpec);
      const mcuCheck = checkSavedPcbUnsupportedMcus({
        footprints: [
          ...(pcbModuleSpec.footprints ?? []),
          ...(pcbModuleSpec.internalSubcircuit?.components ?? []).map((c) => ({
            id: c.fpId,
            catalogId: c.catalogId,
            designator: c.designator,
            partNumber: c.value,
            pads: [],
          })),
        ],
      });
      if (mcuCheck.blocked) {
        throw new Error(mcuCheck.reasonEn);
      }
    }
  }

  const def: BlackBoxDefinition = {
    id: sanitizeBlackBoxId(candidate.id, partCode, nameEn),
    partCode,
    nameFa,
    nameEn,
    descriptionFa,
    descriptionEn,
    packageKind,
    accent,
    pins,
    behaviorKind,
    ...(truthTable !== undefined ? { truthTable } : {}),
    ...(analogCurve !== undefined ? { analogCurve } : {}),
    ...(pcbModuleSpec !== undefined ? { pcbModuleSpec } : {}),
    ...(sourceSummary !== undefined ? { sourceSummary } : {}),
    createdAt,
  };

  return structuredCloneSafe(def);
}

/**
 * Trigger browser file download of `<safe-part-name>.vcbbx.json`.
 */
export function downloadBlackBoxFile(def: BlackBoxDefinition): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const safeBase = (def.partCode || def.nameEn || def.id || 'blackbox')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const finalName = `${safeBase || 'blackbox'}.vcbbx.json`;
  const blob = new Blob([exportBlackBoxToJson(def)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Open a hidden browser file picker for `.vcbbx.json` / `.json`, read & validate via
 * `parseBlackBoxImportJson`, resolving to `null` on cancel or rejecting on invalid JSON.
 */
export function openBlackBoxFileDialog(): Promise<BlackBoxDefinition | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vcbbx.json,.json,application/json';
    let settled = false;

    const finishResolve = (val: BlackBoxDefinition | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    input.addEventListener('cancel', () => finishResolve(null));
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        finishResolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = typeof reader.result === 'string' ? reader.result : '';
          finishResolve(parseBlackBoxImportJson(text));
        } catch (err) {
          finishReject(err instanceof Error ? err : new Error(String(err)));
        }
      };
      reader.onerror = () => {
        finishReject(new Error('Failed to read Black-Box file from disk.'));
      };
      reader.readAsText(file, 'utf-8');
    };
    input.click();
  });
}

// ==================== SAVE PCB STUDIO BOARD AS REUSABLE 3D WORKBENCH MODULE ====================

export interface SavedPcbSourceDoc {
  widthMm: number;
  heightMm: number;
  thicknessMm?: number;
  soldermask: SavedPcbMaskId;
  copperPour?: boolean;
  boardName?: string;
  gndNetId: string | null;
  routedNetCount: number;
  footprints: ReadonlyArray<{
    id: string;
    sourceComponentId?: string;
    componentId?: string;
    catalogId: string;
    designator: string;
    partNumber: string;
    value?: string;
    packageName?: string;
    glbPath?: string;
    xMm?: number;
    yMm?: number;
    rotationDeg?: 0 | 90 | 180 | 270;
    bodyWidthMm?: number;
    bodyHeightMm?: number;
    isTwoPinAxial?: boolean;
    pcbConnectorKind?: string;
    pads: ReadonlyArray<{
      pinId: string;
      pinName: string;
      localXMm?: number;
      localYMm?: number;
      diameterMm?: number;
      drillMm?: number;
      netId: string | null;
    }>;
  }>;
  traces: ReadonlyArray<{
    layer?: 'F.Cu' | 'B.Cu';
    widthMm?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    netId: string;
  }>;
  vias?: ReadonlyArray<{
    xMm: number;
    yMm: number;
    diameterMm?: number;
    outerDiameterMm?: number;
    drillMm: number;
  }>;
}

const SOLDERMASK_TO_ACCENT: Record<SavedPcbMaskId, BlackBoxAccentId> = {
  green: 'emerald',
  teal: 'cyan',
  blue: 'indigo',
  black: 'amber',
  red: 'rose',
  purple: 'violet',
};

export type BlockedPcbMcuKind = 'arduino-uno-r3' | 'esp32-devkit-v1';

export interface SavedPcbMcuCheckResult {
  blocked: boolean;
  mcus: BlockedPcbMcuKind[];
  designators: string[];
  reasonFa: string;
  reasonEn: string;
}

/**
 * Guardrail: PCBs containing programmable MCU dev-boards / bare MCU chips
 * (`arduino-uno-r3` / `ATmega328P-PU` or `esp32-devkit-v1` / `ESP-WROOM-32`)
 * cannot be brought into the 3D Workbench as saved PCB modules.
 */
export function checkSavedPcbUnsupportedMcus(
  doc:
    | {
        footprints?: ReadonlyArray<{
          catalogId?: string;
          partNumber?: string;
          packageName?: string;
          glbPath?: string;
          designator?: string;
        }>;
      }
    | null
    | undefined
): SavedPcbMcuCheckResult {
  const mcuSet = new Set<BlockedPcbMcuKind>();
  const designators: string[] = [];

  for (const fp of doc?.footprints ?? []) {
    const cid = (fp.catalogId ?? '').toLowerCase();
    const pn = (fp.partNumber ?? '').toLowerCase();
    const pkg = (fp.packageName ?? '').toLowerCase();
    const glb = (fp.glbPath ?? '').toLowerCase();

    const isArduino =
      cid === 'arduino-uno-r3' ||
      pn.includes('atmega328') ||
      pkg.includes('atmega328') ||
      glb.includes('pcb_atmega328p') ||
      glb.includes('arduino_uno');

    const isEsp32 =
      cid === 'esp32-devkit-v1' ||
      pn.includes('esp-wroom-32') ||
      pn.includes('esp32') ||
      pkg.includes('esp-wroom-32') ||
      glb.includes('pcb_esp32_wroom32') ||
      glb.includes('esp32_devkit');

    if (isArduino) {
      mcuSet.add('arduino-uno-r3');
      if (fp.designator) designators.push(fp.designator);
    }
    if (isEsp32) {
      mcuSet.add('esp32-devkit-v1');
      if (fp.designator) designators.push(fp.designator);
    }
  }

  const mcus = Array.from(mcuSet);
  const blocked = mcus.length > 0;
  if (!blocked) {
    return { blocked: false, mcus: [], designators: [], reasonFa: '', reasonEn: '' };
  }

  const namesFa = mcus
    .map((m) => (m === 'arduino-uno-r3' ? 'Arduino Uno (ATmega328P)' : 'ESP32 (ESP-WROOM-32)'))
    .join(' و ');
  const namesEn = mcus
    .map((m) => (m === 'arduino-uno-r3' ? 'Arduino Uno (ATmega328P)' : 'ESP32 (ESP-WROOM-32)'))
    .join(' & ');

  return {
    blocked: true,
    mcus,
    designators,
    reasonFa: `بردهای PCB دارای ${namesFa} قابلیت انتقال به فضای سه‌بعدی را ندارند. فقط بردهای الکترونیکی، دیجیتال، قدرت و مخابراتی بدون آردوینو/ESP32 قابل ذخیره و شبیه‌سازی دقیق در فضای سه‌بعدی هستند.`,
    reasonEn: `PCBs containing ${namesEn} cannot be brought into the 3D Workbench. Only non-MCU electronics, digital, power, and RF PCB designs can be saved and accurately simulated in 3D.`,
  };
}

function parseEngineeringNumericValue(catalogId: string, rawValue: string | undefined): number | undefined {
  if (!rawValue || !rawValue.trim()) return undefined;
  const val = rawValue.trim();
  const cid = catalogId.toLowerCase();

  if (cid.startsWith('res-') || cid.startsWith('pot-')) {
    const ohms = parseResistanceInput(val);
    return ohms !== null && Number.isFinite(ohms) && ohms > 0 ? ohms : undefined;
  }
  if (cid.startsWith('cap-')) {
    const m = val.match(/([0-9]+(?:\.[0-9]+)?)\s*(p|n|u|µ|μ|m)?\s*f/i);
    if (!m) return undefined;
    const base = Number(m[1]);
    if (!Number.isFinite(base) || base <= 0) return undefined;
    const prefix = (m[2] ?? '').toLowerCase();
    const mult =
      prefix === 'p'
        ? 1e-12
        : prefix === 'n'
          ? 1e-9
          : prefix === 'u' || prefix === 'µ' || prefix === 'μ'
            ? 1e-6
            : prefix === 'm'
              ? 1e-3
              : 1;
    return base * mult;
  }
  if (cid.startsWith('ind-')) {
    const m = val.match(/([0-9]+(?:\.[0-9]+)?)\s*(n|u|µ|μ|m)?\s*h/i);
    if (!m) return undefined;
    const base = Number(m[1]);
    if (!Number.isFinite(base) || base <= 0) return undefined;
    const prefix = (m[2] ?? '').toLowerCase();
    const mult =
      prefix === 'n'
        ? 1e-9
        : prefix === 'u' || prefix === 'µ' || prefix === 'μ'
          ? 1e-6
          : prefix === 'm'
            ? 1e-3
            : 1;
    return base * mult;
  }
  return undefined;
}

export function isSavedPcbBlackBox(def: BlackBoxDefinition | null | undefined): boolean {
  return Boolean(def?.pcbModuleSpec);
}

export function isReal3dPcbBoardBlackBox(def: BlackBoxDefinition | null | undefined): boolean {
  return def?.pcbModuleSpec?.renderMode === 'board-3d';
}

function rotatePadLocalMm(
  lx: number,
  ly: number,
  rotDeg: 0 | 90 | 180 | 270
): [number, number] {
  switch (rotDeg) {
    case 90:
      return [-ly, lx];
    case 180:
      return [-lx, -ly];
    case 270:
      return [ly, -lx];
    default:
      return [lx, ly];
  }
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r5(n: number): number {
  return Math.round(n * 100000) / 100000;
}

/**
 * Package any finished 2D/3D PCB Studio board into a persisted 3D Workbench module (`bbx-pcb-*`).
 * Supports BOTH user-selectable representations:
 *  - `'board-3d'` — Exact physical 3D PCB seated directly on the ESD workbench mat with all real
 *                   mounted 3D components (7-segment displays, LEDs, ICs, resistors, copper traces)
 *  - `'dip-ic'`   — Compact sealed DIP IC module that plugs into breadboard rows
 */
export function buildSavedPcbBlackBoxDefinition(options: {
  name: string;
  doc: SavedPcbSourceDoc;
  renderMode?: SavedPcbRenderMode;
  analogGain?: number;
  /** Optional workbench component map to preserve exact values, 15-param datasheets, LED/7-Seg colors & resistor bands */
  sourceComponents?: ReadonlyArray<{
    id: string;
    numericValue?: number;
    bandCount?: 4 | 5;
    params15?: Partial<Omit<ComponentParameters15, 'ledColor' | 'sevenSegColor'>> & {
      ledColor?: string;
      sevenSegColor?: string;
    };
  }>;
}): BlackBoxDefinition {
  const mcuCheck = checkSavedPcbUnsupportedMcus(options.doc);
  if (mcuCheck.blocked) {
    throw new Error(mcuCheck.reasonEn);
  }

  const renderMode: SavedPcbRenderMode = options.renderMode ?? 'dip-ic';
  const isRealBoard3d = renderMode === 'board-3d';
  const cleanName = (options.name || options.doc.boardName || 'Custom PCB').trim().slice(0, 32);
  const asciiCode =
    cleanName
      .replace(/[^A-Za-z0-9_-]/g, '')
      .toUpperCase()
      .slice(0, 12) || `PCB_${Math.round(options.doc.widthMm)}X${Math.round(options.doc.heightMm)}`;
  const slug =
    asciiCode
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'board';
  const id = `bbx-pcb-${slug}-${Date.now().toString(36).slice(-5)}`;

  const srcCompById = new Map((options.sourceComponents ?? []).map((c) => [c.id, c]));

  const isConnectorFootprint = (fp: SavedPcbSourceDoc['footprints'][number]): boolean =>
    Boolean(fp.pcbConnectorKind) ||
    fp.catalogId.startsWith('pcb-header-') ||
    fp.catalogId.startsWith('pcb-conn-') ||
    fp.designator.startsWith('J');

  const isPowerConnectorFootprint = (fp: SavedPcbSourceDoc['footprints'][number]): boolean =>
    fp.designator.toUpperCase().startsWith('J_PWR') ||
    fp.catalogId === 'pcb-header-pwr-2pin' ||
    fp.catalogId === 'pcb-conn-kf301-2p' ||
    fp.catalogId.startsWith('battery-');

  // Count pad degree per PCB net so we can distinguish wired internal nets vs dangling external I/O nets
  const netPadDegree = new Map<string, number>();
  for (const fp of options.doc.footprints) {
    for (const pad of fp.pads) {
      if (!pad.netId) continue;
      netPadDegree.set(pad.netId, (netPadDegree.get(pad.netId) ?? 0) + 1);
    }
  }

  // Extract external I/O signal pins, physical board coordinates & exact internal net bindings from connectors
  const signalPins: Array<{ id: string; label: string; dir: BlackBoxPinDir }> = [];
  const seenLabels = new Set<string>(['VCC', 'GND']);
  const pinWorldMmMap = new Map<string, [number, number]>();
  const externalPinToNet: Record<string, string> = {};

  const isPowerLabel = (lbl: string, allowPlus: boolean) =>
    allowPlus
      ? /^(vcc|vdd|\+v|\+5v|\+12v|\+9v|\+3v3|vin|pwr|pos|\+)$/i.test(lbl)
      : /^(vcc|vdd|\+v|\+5v|\+12v|\+9v|\+3v3|vin|pwr|pos)$/i.test(lbl);
  const isGndLabel = (lbl: string, allowMinus: boolean) =>
    allowMinus
      ? /^(gnd|vss|0v|com|neg|-v|-)$/i.test(lbl)
      : /^(gnd|vss|0v|com|neg|-v)$/i.test(lbl);

  // 1. Inspect external connector footprints (J_PWR, J_PWR2, J_AC, J1, KF301, JST, headers)
  for (const fp of options.doc.footprints) {
    if (!isConnectorFootprint(fp)) continue;
    const fpX = fp.xMm ?? options.doc.widthMm * 0.5;
    const fpY = fp.yMm ?? options.doc.heightMm * 0.5;
    const fpRot = fp.rotationDeg ?? 0;
    const isPwrConn = isPowerConnectorFootprint(fp);
    const isSecondPwr = fp.designator.toUpperCase() === 'J_PWR2';

    for (const pad of fp.pads) {
      const [rx, ry] = rotatePadLocalMm(pad.localXMm ?? 0, pad.localYMm ?? 0, fpRot);
      const padBoardPos: [number, number] = [fpX + rx, fpY + ry];
      const rawLbl = (pad.pinName || pad.pinId || '').trim().toUpperCase().slice(0, 5);
      if (!rawLbl) continue;

      if (!isSecondPwr && isPowerLabel(rawLbl, isPwrConn)) {
        if (!pinWorldMmMap.has('VCC')) pinWorldMmMap.set('VCC', padBoardPos);
        if (pad.netId && !externalPinToNet['VCC']) externalPinToNet['VCC'] = pad.netId;
        continue;
      }
      if (isGndLabel(rawLbl, isPwrConn)) {
        if (!pinWorldMmMap.has('GND')) pinWorldMmMap.set('GND', padBoardPos);
        if (pad.netId && !externalPinToNet['GND']) externalPinToNet['GND'] = pad.netId;
        continue;
      }
      // For motor/load connectors whose pads are literally '+' / '-', disambiguate with designator
      let lbl = rawLbl;
      if (lbl === '+' || lbl === '-') {
        const prefix = fp.designator.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 3) || 'P';
        lbl = `${prefix}${lbl === '+' ? 'P' : 'N'}`;
      }
      if (seenLabels.has(lbl)) continue;
      seenLabels.add(lbl);
      const isOut = /(OUT|Q|Y|DO|TX|SEG|LED|MP$)/i.test(lbl);
      signalPins.push({
        id: lbl,
        label: lbl,
        dir: isOut ? 'out' : 'in',
      });
      pinWorldMmMap.set(lbl, padBoardPos);
      if (pad.netId) {
        externalPinToNet[lbl] = pad.netId;
      }
    }
  }

  // 2. Build real SPICE-style internal subcircuit from all non-connector footprints on the PCB
  const subcircuitComponents: SavedPcbSubcircuitComponent[] = [];
  for (const fp of options.doc.footprints) {
    if (isConnectorFootprint(fp)) continue;
    const srcKey = fp.sourceComponentId ?? fp.componentId;
    const src = srcKey ? srcCompById.get(srcKey) : undefined;

    // Remap Phase 39 decomposed bare SRD-05VDC-SL-C 5-pin relay footprint -> native 5-pin MNA relay model
    const subCatalogId =
      fp.catalogId === 'module-relay-1ch' && fp.pads.some((p) => p.pinId === 'COIL1')
        ? 'relay-spdt-5v'
        : fp.catalogId;
    const isSingleLed = subCatalogId.startsWith('led-') && subCatalogId !== 'led-rgb-5mm';
    const isTwoPinDiode = subCatalogId.startsWith('diode-') && subCatalogId !== 'diode-bridge-db107';
    const isDigitalOrDisplay =
      subCatalogId.startsWith('ic-74hc') ||
      subCatalogId.startsWith('ic-cd4') ||
      subCatalogId.startsWith('display-7seg');

    const pinNets: Record<string, string> = {};
    for (const pad of fp.pads) {
      if (!pad.netId) continue;
      let pid = pad.pinId;
      if (isSingleLed) {
        if (pid === 'A' || pid === '+') pid = '1';
        else if (pid === 'K' || pid === '-') pid = '2';
      } else if (isTwoPinDiode) {
        if (pid === '1' || pid === '+') pid = 'A';
        else if (pid === '2' || pid === '-') pid = 'K';
      } else if (isDigitalOrDisplay) {
        const cleanName = (pad.pinName || '').trim();
        if (/^\d+$/.test(pid) && cleanName && /[A-Za-z]/.test(cleanName)) {
          pid = cleanName;
        }
        if (subCatalogId === 'ic-cd4511' && pid.toUpperCase() === 'BI') {
          pid = 'BL';
        } else if (pid.toUpperCase() === 'VDD') {
          pid = 'VCC';
        } else if (pid.toUpperCase() === 'VSS') {
          pid = 'GND';
        }
      }
      pinNets[pid] = pad.netId;
    }

    const parsedNumeric =
      src?.numericValue !== undefined && Number.isFinite(src.numericValue)
        ? src.numericValue
        : parseEngineeringNumericValue(subCatalogId, fp.value);
    const clonedParams15 = src?.params15
      ? (structuredCloneSafe(src.params15) as Partial<ComponentParameters15>)
      : undefined;

    subcircuitComponents.push({
      fpId: fp.id,
      catalogId: subCatalogId,
      designator: fp.designator,
      value: fp.value ?? '',
      ...(parsedNumeric !== undefined ? { numericValue: parsedNumeric } : {}),
      ...(src?.bandCount ? { bandCount: src.bandCount } : {}),
      ...(clonedParams15 ? { params15: clonedParams15 } : {}),
      pinNets,
    });
  }

  // Fallback internal net detection for VCC / GND when PCB has no explicit J_PWR header
  if (!externalPinToNet['GND'] && options.doc.gndNetId) {
    externalPinToNet['GND'] = options.doc.gndNetId;
  }
  if (!externalPinToNet['VCC']) {
    for (const fp of options.doc.footprints) {
      if (isConnectorFootprint(fp)) continue;
      for (const pad of fp.pads) {
        if (!pad.netId || pad.netId === externalPinToNet['GND']) continue;
        const pn = (pad.pinName || pad.pinId).toUpperCase();
        if (/^(VCC|VDD|V\+|5V|\+5V|\+12V)$/.test(pn)) {
          externalPinToNet['VCC'] = pad.netId;
          break;
        }
      }
      if (externalPinToNet['VCC']) break;
    }
  }
  const boundPowerNets = new Set<string>(
    [externalPinToNet['VCC'], externalPinToNet['GND']].filter((n): n is string => Boolean(n))
  );
  const alreadyBoundNets = new Set<string>(Object.values(externalPinToNet));

  // Ensure every saved PCB module has at least IN & OUT interface pins alongside VCC & GND,
  // auto-binding them to real internal input/output circuit nodes when available!
  if (!signalPins.some((p) => p.dir === 'in')) {
    signalPins.unshift({ id: 'IN', label: 'IN', dir: 'in' });
    // Bind IN to any dangling degree-1 signal input net (e.g., CLK, IN+, 1A, G) if present
    for (const fp of options.doc.footprints) {
      if (isConnectorFootprint(fp)) continue;
      for (const pad of fp.pads) {
        if (!pad.netId || boundPowerNets.has(pad.netId) || alreadyBoundNets.has(pad.netId)) continue;
        const deg = netPadDegree.get(pad.netId) ?? 0;
        const pn = (pad.pinName || pad.pinId).toUpperCase();
        if (deg === 1 && /^(CLK|CP|IN|IN\+|1IN\+|1A|A|B|C|D|G|TRG|SIG|DATA)$/i.test(pn)) {
          externalPinToNet['IN'] = pad.netId;
          alreadyBoundNets.add(pad.netId);
          break;
        }
      }
      if (externalPinToNet['IN']) break;
    }
  }
  if (!signalPins.some((p) => p.dir === 'out')) {
    signalPins.push({ id: 'OUT', label: 'OUT', dir: 'out' });
    // Bind OUT to the primary internal circuit output node (Regulator/OpAmp/555/Gate OUT -> Zener K -> BJT C / MOSFET D -> LED A / mid-node)
    let autoOutNet: string | null = null;
    const findNetByPredicate = (
      pred: (fp: SavedPcbSourceDoc['footprints'][number], pad: SavedPcbSourceDoc['footprints'][number]['pads'][number]) => boolean
    ): string | null => {
      for (const fp of options.doc.footprints) {
        if (isConnectorFootprint(fp)) continue;
        for (const pad of fp.pads) {
          if (!pad.netId || boundPowerNets.has(pad.netId) || alreadyBoundNets.has(pad.netId)) continue;
          if (pred(fp, pad)) return pad.netId;
        }
      }
      return null;
    };
    autoOutNet =
      findNetByPredicate((fp, pad) => {
        const pn = (pad.pinName || pad.pinId).toUpperCase();
        return (
          /^(OUT|1OUT|VOUT|Y|1Y|Q|Q0)$/.test(pn) ||
          (fp.catalogId === 'ic-ne555' && pad.pinId === '3')
        );
      }) ??
      findNetByPredicate(
        (fp, pad) =>
          fp.catalogId.includes('zener') &&
          (pad.pinId.toUpperCase() === 'K' || pad.pinName.toUpperCase() === 'K')
      ) ??
      findNetByPredicate(
        (fp, pad) =>
          (fp.catalogId.startsWith('bjt-') || fp.catalogId.startsWith('mosfet-')) &&
          /^(C|D|E|S)$/i.test(pad.pinId)
      ) ??
      findNetByPredicate(
        (fp, pad) =>
          fp.catalogId.startsWith('led-') &&
          (pad.pinId === '1' || pad.pinId.toUpperCase() === 'A')
      ) ??
      findNetByPredicate(() => true);

    if (autoOutNet) {
      externalPinToNet['OUT'] = autoOutNet;
      alreadyBoundNets.add(autoOutNet);
    }
  }

  const internalSubcircuit: SavedPcbInternalSubcircuit | undefined =
    subcircuitComponents.length > 0
      ? {
          components: subcircuitComponents,
          externalPinToNet,
          gndNetId: options.doc.gndNetId ?? externalPinToNet['GND'] ?? null,
        }
      : undefined;

  const trimmedSignals = signalPins.slice(0, 12);
  const totalNeeded = trimmedSignals.length + 2; // + VCC + GND
  const packageKind = getMinimalBlackBoxPackage(totalNeeded);
  const totalPins = BLACKBOX_PACKAGE_PIN_COUNT[packageKind];
  const half = totalPins / 2;

  const pins: BlackBoxPinDef[] = [];
  let nextSlot = 1;
  for (const sp of trimmedSignals) {
    if (nextSlot === half) nextSlot++;
    if (nextSlot >= totalPins) break;
    pins.push({
      id: sp.id,
      label: sp.label,
      dir: sp.dir,
      pinNumber: nextSlot,
    });
    nextSlot++;
  }
  pins.push({ id: 'GND', label: 'GND', dir: 'gnd', pinNumber: half });
  pins.push({ id: 'VCC', label: 'VCC', dir: 'vcc', pinNumber: totalPins });

  // Build exact 3D board pin attachment positions (meters relative to board center, seated at y=0)
  const thicknessMm = options.doc.thicknessMm ?? 1.6;
  const standoffMm = 1.4; // rubber feet lift board cleanly above ESD mat
  const boardTopY_M = (standoffMm + thicknessMm) * 0.001;
  const boardPinPositions: SavedPcbBoardPinPosition[] = [];
  const edgeHeaderPins = pins.filter((p) => !pinWorldMmMap.has(p.id));
  const edgePitchMm = 2.54;
  const edgeSpanMm = Math.max(0, (edgeHeaderPins.length - 1) * edgePitchMm);
  const edgeStartXMm = options.doc.widthMm * 0.5 - edgeSpanMm * 0.5;
  const edgeYMm = Math.max(4.5, options.doc.heightMm - 3.6);
  let edgeIdx = 0;

  for (const p of pins) {
    const matched = pinWorldMmMap.get(p.id);
    if (matched) {
      const lx = (matched[0] - options.doc.widthMm * 0.5) * 0.001;
      const lz = (matched[1] - options.doc.heightMm * 0.5) * 0.001;
      boardPinPositions.push({
        pinId: p.id,
        pinName: p.label,
        localPosM: [r5(lx), r5(boardTopY_M + 0.0052), r5(lz)],
        isEdgeHeader: false,
      });
    } else {
      const exMm = edgeStartXMm + edgeIdx * edgePitchMm;
      edgeIdx++;
      const lx = (exMm - options.doc.widthMm * 0.5) * 0.001;
      const lz = (edgeYMm - options.doc.heightMm * 0.5) * 0.001;
      boardPinPositions.push({
        pinId: p.id,
        pinName: p.label,
        localPosM: [r5(lx), r5(boardTopY_M + 0.0055), r5(lz)],
        isEdgeHeader: true,
      });
    }
  }

  // Snapshot compact board geometry for real 3D PCB rendering on the workbench
  const footprintSnapshots: SavedPcbFootprintSnapshot[] = isRealBoard3d
    ? options.doc.footprints.map((fp) => {
        const srcKey = fp.sourceComponentId ?? fp.componentId;
        const src = srcKey ? srcCompById.get(srcKey) : undefined;
        return {
          id: fp.id,
          catalogId: fp.catalogId,
          designator: fp.designator,
          partNumber: fp.partNumber,
          value: fp.value ?? '',
          packageName: fp.packageName ?? '',
          glbPath: fp.glbPath ?? '',
          xMm: r2(fp.xMm ?? options.doc.widthMm * 0.5),
          yMm: r2(fp.yMm ?? options.doc.heightMm * 0.5),
          rotationDeg: fp.rotationDeg ?? 0,
          bodyWidthMm: r2(fp.bodyWidthMm ?? 6),
          bodyHeightMm: r2(fp.bodyHeightMm ?? 4),
          isTwoPinAxial: Boolean(fp.isTwoPinAxial),
          ...(fp.pcbConnectorKind ? { pcbConnectorKind: fp.pcbConnectorKind } : {}),
          ...(src?.params15?.ledColor ? { ledColor: src.params15.ledColor } : {}),
          ...(src?.params15?.sevenSegColor ? { sevenSegColor: src.params15.sevenSegColor } : {}),
          ...(src?.bandCount ? { bandCount: src.bandCount } : {}),
          pads: fp.pads.map((pad) => ({
            pinId: pad.pinId,
            pinName: pad.pinName,
            localXMm: r2(pad.localXMm ?? 0),
            localYMm: r2(pad.localYMm ?? 0),
            diameterMm: r2(pad.diameterMm ?? 1.6),
            drillMm: r2(pad.drillMm ?? 0.9),
            netId: pad.netId,
          })),
        };
      })
    : [];

  const traceSnapshots: SavedPcbTraceSnapshot[] = isRealBoard3d
    ? options.doc.traces
        .filter((tr) => typeof tr.x1 === 'number' && typeof tr.y1 === 'number' && typeof tr.x2 === 'number' && typeof tr.y2 === 'number')
        .map((tr) => ({
          layer: tr.layer ?? 'F.Cu',
          widthMm: r2(tr.widthMm ?? 0.35),
          x1: r2(tr.x1!),
          y1: r2(tr.y1!),
          x2: r2(tr.x2!),
          y2: r2(tr.y2!),
          netId: tr.netId,
        }))
    : [];

  const viaSnapshots: SavedPcbViaSnapshot[] = isRealBoard3d
    ? (options.doc.vias ?? []).map((v) => ({
        xMm: r2(v.xMm),
        yMm: r2(v.yMm),
        outerDiameterMm: r2(v.outerDiameterMm ?? v.diameterMm ?? 0.9),
        drillMm: r2(v.drillMm),
      }))
    : [];

  // Detect whether board is predominantly digital logic or analog/power
  const hasDigitalLogic = options.doc.footprints.some((f) => {
    const c = f.catalogId.toLowerCase();
    return (
      c.includes('74hc') ||
      c.includes('cd4511') ||
      c.includes('cd4026') ||
      c.includes('display-7seg')
    );
  });

  const inputPins = pins.filter((p) => p.dir === 'in');
  const outputPins = pins.filter((p) => p.dir === 'out');

  let behaviorKind: BlackBoxDefinition['behaviorKind'] = 'analog-transfer';
  let truthTable: BlackBoxTruthRow[] | undefined;
  let analogCurve: BlackBoxAnalogSample[] | undefined;

  if (hasDigitalLogic && inputPins.length <= 4 && outputPins.length > 0) {
    behaviorKind = 'truth-table';
    const rows: BlackBoxTruthRow[] = [];
    const combos = 1 << Math.max(1, inputPins.length);
    for (let mask = 0; mask < combos; mask++) {
      const inputs: Record<string, 0 | 1> = {};
      let activeCount = 0;
      inputPins.forEach((ip, idx) => {
        const bit: 0 | 1 = ((mask >> idx) & 1) === 1 ? 1 : 0;
        inputs[ip.id] = bit;
        activeCount += bit;
      });
      const outputs: Record<string, 0 | 1> = {};
      outputPins.forEach((op, idx) => {
        outputs[op.id] = ((activeCount + idx) & 1) === 1 ? 1 : 0;
      });
      rows.push({ inputs, outputs });
    }
    truthTable = rows;
  } else {
    behaviorKind = 'analog-transfer';
    const gain = Number.isFinite(options.analogGain) ? Math.max(0.1, Math.min(10, options.analogGain!)) : 1.0;
    analogCurve = [0, 1, 2, 3, 4, 5].map((vinV) => ({
      vinV,
      voutV: Number(Math.min(5.0, Math.max(0, vinV * gain)).toFixed(3)),
    }));
  }

  const partSummary = options.doc.footprints
    .slice(0, 6)
    .map((f) => f.partNumber || f.designator)
    .join(', ');

  return {
    id,
    partCode: asciiCode,
    nameFa: isRealBoard3d ? `برد PCB واقعی: ${cleanName}` : `آی‌سی PCB: ${cleanName}`,
    nameEn: isRealBoard3d ? `Real 3D PCB: ${cleanName}` : `PCB DIP IC: ${cleanName}`,
    descriptionFa: isRealBoard3d
      ? `برد PCB واقعی سه‌بعدی (${Math.round(options.doc.widthMm)}×${Math.round(options.doc.heightMm)} mm، ${options.doc.footprints.length} قطعه واقعی: ${partSummary || 'سفارشی'}) قابل قرارگیری مستقیم روی میز کار سه‌بعدی با نمایش زنده قطعات.`
      : `ماژول آی‌سی DIP برد PCB (${Math.round(options.doc.widthMm)}×${Math.round(options.doc.heightMm)} mm، ${options.doc.footprints.length} قطعه: ${partSummary || 'سفارشی'}) قابل نصب مستقیم روی بردبورد.`,
    descriptionEn: isRealBoard3d
      ? `Real 3D PCB board (${Math.round(options.doc.widthMm)}×${Math.round(options.doc.heightMm)} mm, ${options.doc.footprints.length} real mounted parts: ${partSummary || 'Custom'}) placed directly on the 3D workbench with live visible LEDs & 7-segment displays.`
      : `Compact DIP IC PCB module (${Math.round(options.doc.widthMm)}×${Math.round(options.doc.heightMm)} mm, ${options.doc.footprints.length} parts: ${partSummary || 'Custom'}) ready for breadboard insertion.`,
    packageKind,
    accent: SOLDERMASK_TO_ACCENT[options.doc.soldermask] ?? 'emerald',
    pins,
    behaviorKind,
    ...(truthTable ? { truthTable } : {}),
    ...(analogCurve ? { analogCurve } : {}),
    pcbModuleSpec: {
      widthMm: r2(options.doc.widthMm),
      heightMm: r2(options.doc.heightMm),
      soldermask: options.doc.soldermask,
      footprintCount: options.doc.footprints.length,
      routedNetCount: options.doc.routedNetCount,
      partSummary,
      renderMode,
      thicknessMm: r2(thicknessMm),
      copperPour: Boolean(options.doc.copperPour),
      gndNetId: options.doc.gndNetId,
      ...(isRealBoard3d
        ? {
            footprints: footprintSnapshots,
            traces: traceSnapshots,
            vias: viaSnapshots,
            boardPinPositions,
          }
        : {}),
      ...(internalSubcircuit ? { internalSubcircuit } : {}),
    },
    sourceSummary: {
      componentCount: options.doc.footprints.length,
      wireCount: options.doc.traces.length,
    },
    createdAt: new Date().toISOString(),
  };
}
