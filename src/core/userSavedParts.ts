/**
 * CircuitLoft — User-Saved Custom Parts Registry & Persistence (`voltcraft_user_saved_parts_v1`)
 *
 * When a user edits at least one parameter on a component's Full Datasheet (`CatalogDatasheetPage`)
 * and clicks Save with a new name, it is persisted here as a brand-new reusable library part
 * belonging to the exact same category/family as its base component.
 *
 * Strict invariants:
 *  - Factory catalog defaults stay 100% immutable.
 *  - Saving with 0 parameter changes vs baseline is strictly blocked (no-op, returns null).
 *  - Saving with an empty/whitespace-only name is strictly blocked (returns null).
 *  - When placed on the 3D Breadboard / 2D Schematic / PCB, it resolves via `baseCatalogId`
 *    + `paramsOverrides` so 100% of MNA physics, GLBs, and PCB DRC work identically to factory parts.
 */

import type { CatalogDevice } from './catalog';
import type { ComponentParameters15, NumericParam15Key } from './contracts';

export const USER_SAVED_PARTS_STORAGE_KEY = 'voltcraft_user_saved_parts_v1';

export interface UserSavedPart {
  readonly id: string;
  readonly name: string;
  readonly baseCatalogId: string;
  readonly baseVariantId?: string | null;
  readonly numericValue?: number | null;
  readonly displayValue?: string;
  readonly paramsOverrides: Readonly<Partial<ComponentParameters15>>;
  readonly enteredBlankKeys?: readonly NumericParam15Key[];
  readonly createdAt: number;
}

export interface SaveUserCustomPartInput {
  name: string;
  baseCatalogId: string;
  baseVariantId?: string | null;
  baselineParams: ComponentParameters15;
  currentParams: ComponentParameters15;
  paramsOverrides: Partial<ComponentParameters15>;
  isBlank?: boolean;
  enteredBlankKeys?: readonly NumericParam15Key[];
  baselineEnteredKeys?: readonly NumericParam15Key[];
  numericValue?: number | null;
  displayValue?: string;
}

export function isUserSavedPartId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('user-part-');
}

function valuesDiffer(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) && !Number.isFinite(b)) return false;
    return Math.abs(a - b) > Math.max(1e-15, Math.abs(b) * 1e-6);
  }
  return a !== b;
}

/**
 * Count how many datasheet parameters actually changed compared to the opening baseline.
 * Returns 0 when nothing has been modified (strictly blocking no-op saves).
 */
export function countParamDifferences(
  baseline: ComponentParameters15,
  current: ComponentParameters15,
  options?: {
    isBlank?: boolean;
    enteredBlankKeys?: readonly NumericParam15Key[];
    baselineEnteredKeys?: readonly NumericParam15Key[];
  }
): number {
  const baseRec = baseline as unknown as Record<string, unknown>;
  const curRec = current as unknown as Record<string, unknown>;

  if (options?.isBlank) {
    const curEntered = new Set(options.enteredBlankKeys ?? []);
    const baseEntered = new Set(options.baselineEnteredKeys ?? []);
    let diffs = 0;

    // Count newly entered, removed, or value-changed numeric blank keys
    const allBlankKeys = new Set<string>([...curEntered, ...baseEntered]);
    for (const key of allBlankKeys) {
      const inCur = curEntered.has(key as NumericParam15Key);
      const inBase = baseEntered.has(key as NumericParam15Key);
      if (inCur !== inBase) {
        diffs++;
      } else if (inCur && inBase && valuesDiffer(curRec[key], baseRec[key])) {
        diffs++;
      }
    }
    // Also count non-numeric enum switches (e.g. bjtPolarity, mosfetChannel, ledColor)
    for (const enumKey of ['bjtPolarity', 'mosfetChannel', 'ledColor'] as const) {
      if (valuesDiffer(curRec[enumKey], baseRec[enumKey])) {
        diffs++;
      }
    }
    return diffs;
  }

  const allKeys = new Set<string>([...Object.keys(baseRec), ...Object.keys(curRec)]);
  let diffs = 0;
  for (const key of allKeys) {
    if (curRec[key] === undefined) continue;
    if (valuesDiffer(curRec[key], baseRec[key])) {
      diffs++;
    }
  }
  return diffs;
}

export function loadUserSavedParts(): UserSavedPart[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(USER_SAVED_PARTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is UserSavedPart =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          isUserSavedPartId(item.id) &&
          typeof item.name === 'string' &&
          item.name.trim().length > 0 &&
          typeof item.baseCatalogId === 'string' &&
          item.paramsOverrides &&
          typeof item.paramsOverrides === 'object'
      )
      .map((item) =>
        Object.freeze({
          ...item,
          paramsOverrides: Object.freeze({ ...item.paramsOverrides }),
          enteredBlankKeys: item.enteredBlankKeys ? Object.freeze([...item.enteredBlankKeys]) : undefined,
        })
      );
  } catch {
    return [];
  }
}

export function persistUserSavedParts(parts: readonly UserSavedPart[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(USER_SAVED_PARTS_STORAGE_KEY, JSON.stringify(parts));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function createUserSavedPartId(): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `user-part-${Date.now()}-${rand}`;
}

/**
 * Materialize a library-ready CatalogDevice from a UserSavedPart + its base factory CatalogDevice.
 * Preserves exact category, electronicsFamily, pins, GLB, schematic symbol, and physical preview
 * so the saved part appears seamlessly inside its own section in PickDevicesModal.
 */
export function buildCatalogDeviceFromUserSavedPart(
  part: UserSavedPart,
  base: CatalogDevice
): CatalogDevice {
  const mergedParams: ComponentParameters15 = Object.freeze({
    ...base.defaultParams15,
    ...part.paramsOverrides,
  });
  return {
    ...base,
    id: part.id,
    userSavedBaseCatalogId: base.id,
    isCustomBlank: false,
    libraryVisible: true,
    partNumber: part.name,
    nameFa: part.name,
    nameEn: part.name,
    defaultValue: part.displayValue ?? base.defaultValue,
    defaultNumericValue:
      typeof part.numericValue === 'number' && Number.isFinite(part.numericValue)
        ? part.numericValue
        : base.defaultNumericValue,
    defaultParams15: mergedParams,
    datasheetSummaryFa: `قطعه سفارشی ذخیره‌شده بر پایه ${base.partNumber}`,
    datasheetSummaryEn: `User-saved custom part based on ${base.partNumber}`,
    descriptionFa: `قطعه ذخیره‌شده بر پایه ${base.nameFa}`,
    descriptionEn: `Saved custom part based on ${base.nameEn}`,
    engineeringPointFa: `قطعه ذخیره‌شده با پارامترهای سفارشی (${part.displayValue ?? base.defaultValue})`,
    engineeringPointEn: `Saved part with custom parameters (${part.displayValue ?? base.defaultValue})`,
    keywords: Array.from(new Set([...base.keywords, part.name.toLowerCase(), 'custom', 'saved', 'سفارشی'])),
  };
}
