/**
 * CircuitLoft — Central Modular Zustand Store
 *
 * Composes 5 cohesive domain slices with 100% backwards-compatible re-exports:
 *  - `workbenchSlice`  (breadboards, components, IoT configs, wires, selection, undo/redo, .vclab)
 *  - `instrumentsSlice` (RIGOL DS1054Z, MATRIX DC PSU, APS-500X AC Source, ROLLS MU118 DMM)
 *  - `simulationSlice` (live MNA physics tick, thermal/burnout, repair, FLIR)
 *  - `labsSlice`       (29 progressive guided circuit & IoT labs)
 *  - `learningSlice`   (Phase 4 interactive 3D Learning Studio via lazy-safe bridge)
 */

import { create } from 'zustand';
import {
  COMPLETED_LABS_STORAGE_KEY,
  LAB_PROGRESS_STORAGE_KEY,
  MAX_UNDO_HISTORY,
  RIGOL_TIME_SCALES_US,
  RIGOL_V_SCALES,
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
  stepSequenceValue,
  type BenchSnapshot,
  type BurnoutToastEvent,
  type ContextMenuState,
  type DatasheetModalState,
  type DatasheetModalTab,
  type LabSavedProgress,
  type RigolExactEditRequest,
  type StudioState,
  type StudioStoreState,
} from './helpers/storeTypes';
import { createWorkbenchSlice } from './slices/workbenchSlice';
import {
  AC_FREQ_MAX_HZ,
  AC_FREQ_MIN_HZ,
  createInstrumentsSlice,
  stepAcFreqValue,
} from './slices/instrumentsSlice';
import { createSimulationSlice } from './slices/simulationSlice';
import { createLabsSlice } from './slices/labsSlice';
import { createLearningSlice } from './slices/learningSlice';
import { createSchematicSlice } from './slices/schematicSlice';
import { createBlackBoxSlice } from './slices/blackboxSlice';
import { createPcbSlice } from './slices/pcbSlice';

export {
  AC_FREQ_MAX_HZ,
  AC_FREQ_MIN_HZ,
  COMPLETED_LABS_STORAGE_KEY,
  LAB_PROGRESS_STORAGE_KEY,
  MAX_UNDO_HISTORY,
  RIGOL_TIME_SCALES_US,
  RIGOL_V_SCALES,
  createDefaultAcSourceState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRigolState,
  stepAcFreqValue,
  stepSequenceValue,
  type BenchSnapshot,
  type BurnoutToastEvent,
  type ContextMenuState,
  type DatasheetModalState,
  type DatasheetModalTab,
  type LabSavedProgress,
  type RigolExactEditRequest,
  type StudioState,
  type StudioStoreState,
};

export const useStudioStore = create<StudioStoreState>((...args) => {
  const [set, get] = args;
  const instrumentsSlice = createInstrumentsSlice(...args);
  return {
    ...createWorkbenchSlice(...args),
    ...instrumentsSlice,
    ...createSimulationSlice(...args),
    ...createLabsSlice(...args),
    ...createLearningSlice(...args),
    ...createSchematicSlice(...args),
    ...createBlackBoxSlice(...args),
    ...createPcbSlice(...args),
    removeInstrument: (id) => {
      instrumentsSlice.removeInstrument(id);
      if (get().contextMenu?.target.id === id) {
        set({ contextMenu: null });
      }
    },
    setFocusedInstrument: (id) => {
      instrumentsSlice.setFocusedInstrument(id);
      if (get().contextMenu) {
        set({ contextMenu: null });
      }
    },
  };
});
