/**
 * CircuitLoft — Universal Black-Box IC Store Slice
 *
 * Manages the Black-Box Packager modal and persisted user Black-Box DIP IC
 * definitions (`voltcraft_blackboxes_v1`).
 */

import {
  getAllBlackBoxDefinitions,
  getBlackBoxDefinition,
  parseBlackBoxImportJson,
  registerBlackBox,
  unregisterBlackBox,
} from '../../core/blackbox';
import type { StudioSliceCreator, StudioStoreState } from '../helpers/storeTypes';

export type BlackBoxSlice = Pick<
  StudioStoreState,
  | 'blackBoxModalOpen'
  | 'blackBoxDefs'
  | 'blackBoxVersion'
  | 'openBlackBoxModal'
  | 'closeBlackBoxModal'
  | 'saveBlackBoxDefinition'
  | 'importBlackBoxDefinition'
  | 'deleteBlackBoxDefinition'
>;

export const createBlackBoxSlice: StudioSliceCreator<BlackBoxSlice> = (set, get) => ({
  blackBoxModalOpen: false,
  blackBoxDefs: getAllBlackBoxDefinitions(),
  blackBoxVersion: 0,

  openBlackBoxModal: () =>
    set({
      blackBoxModalOpen: true,
      pickModalOpen: false,
      labModalOpen: false,
      labSheetOpen: false,
    }),

  closeBlackBoxModal: () => set({ blackBoxModalOpen: false }),

  saveBlackBoxDefinition: (def) => {
    const saved = registerBlackBox(def);
    const s = get();
    const pickedDeviceIds = s.pickedDeviceIds.includes(saved.id)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, saved.id];
    set({
      blackBoxDefs: getAllBlackBoxDefinitions(),
      blackBoxVersion: s.blackBoxVersion + 1,
      pickedDeviceIds,
    });
    return saved;
  },

  importBlackBoxDefinition: (rawJsonOrDef) => {
    try {
      const normalized = parseBlackBoxImportJson(
        typeof rawJsonOrDef === 'string' ? rawJsonOrDef : JSON.stringify(rawJsonOrDef)
      );
      const existing = getBlackBoxDefinition(normalized.id);
      let finalDef = normalized;
      if (
        existing &&
        (existing.partCode !== normalized.partCode || existing.nameEn !== normalized.nameEn)
      ) {
        let suffix = 2;
        let candidateId = `${normalized.id}-${suffix}`;
        while (getBlackBoxDefinition(candidateId)) {
          suffix++;
          candidateId = `${normalized.id}-${suffix}`;
        }
        finalDef = { ...normalized, id: candidateId };
      }
      const saved = registerBlackBox(finalDef);
      const s = get();
      const pickedDeviceIds = s.pickedDeviceIds.includes(saved.id)
        ? s.pickedDeviceIds
        : [...s.pickedDeviceIds, saved.id];
      set({
        blackBoxDefs: getAllBlackBoxDefinitions(),
        blackBoxVersion: s.blackBoxVersion + 1,
        pickedDeviceIds,
      });
      return { ok: true, saved };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },

  deleteBlackBoxDefinition: (id) => {
    const removed = unregisterBlackBox(id);
    if (!removed) return;
    set((s) => ({
      blackBoxDefs: getAllBlackBoxDefinitions(),
      blackBoxVersion: s.blackBoxVersion + 1,
      pickedDeviceIds: s.pickedDeviceIds.filter((pid) => pid !== id),
    }));
  },
});
