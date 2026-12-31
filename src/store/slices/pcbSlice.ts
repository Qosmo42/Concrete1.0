/**
 * CircuitLoft — Persistent PCB Designer Store Slice (Auto + Full Manual Mode + 60-Step Undo/Redo)
 *
 * Strictly zero imports from `src/ui/Pcb*` or `src/engine3d/PcbEngine3D` so the `pcb-studio`
 * bundle remains 100% lazy (0/8 eager preloads in dist/index.html).
 */

import {
  addFootprintFromCatalog,
  addStandalonePcbVia,
  assignPcbPadNet,
  autoRoutePcb,
  buildPcbFromWorkbench,
  buildSamplePcbCircuit,
  clearPcbTraces,
  commitManualPcbRouteWithNetAutoAssign,
  convertPcbTraceToMeander,
  createBlankPcbBoard,
  deletePcbFootprint,
  deletePcbNetTraces,
  deletePcbTrace,
  deletePcbVia,
  finalizePcbDocument,
  flipPcbTraceLayer,
  movePcbFootprintWithRipup,
  optimizePcbLayout,
  renamePcbNet,
  resizePcbBoard,
  rotatePcbFootprintDir,
  setPcbNetCurrentAmps,
  setPcbNetWidthOverride,
  straightenPcbTraceGroup,
  updatePcbFabSpec,
  updatePcbTraceDatasheet,
  updatePcbTraceWidth,
  type PcbBoardDocument,
  type PcbFabSpec,
  type PcbLayer,
  type PcbSampleId,
  type PcbSoldermaskColor,
  type PcbVisualMode,
} from '../../core/pcb';
import { getSafeStorage } from '../../core/projectFile';
import type { ElectronicsSubTrackId } from '../../core/subtracks';
import type { StudioSliceCreator, StudioStoreState } from '../helpers/storeTypes';

const MAX_PCB_UNDO = 60;

export function getPcbStorageKeyForSubTrack(track: ElectronicsSubTrackId): string {
  return `voltcraft_pcb_doc_v1_${track}`;
}

function savePcbDocToStorage(doc: PcbBoardDocument | null, track: ElectronicsSubTrackId): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    const key = getPcbStorageKeyForSubTrack(track);
    if (!doc) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(key, JSON.stringify(doc));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function loadPcbDocFromStorage(track: ElectronicsSubTrackId): PcbBoardDocument | null {
  try {
    const storage = getSafeStorage();
    if (!storage) return null;
    const raw = storage.getItem(getPcbStorageKeyForSubTrack(track));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PcbBoardDocument>;
    if (
      typeof parsed?.widthMm !== 'number' ||
      typeof parsed?.heightMm !== 'number' ||
      !Array.isArray(parsed?.footprints) ||
      !Array.isArray(parsed?.traces)
    ) {
      return null;
    }
    return finalizePcbDocument(parsed as PcbBoardDocument);
  } catch {
    return null;
  }
}

export type PcbSlice = Pick<
  StudioStoreState,
  | 'pcbDoc'
  | 'pcbEditorMode'
  | 'pcbVisualMode'
  | 'pcbVisualModeUserPinned'
  | 'setPcbVisualMode'
  | 'pcbUndoStack'
  | 'pcbRedoStack'
  | 'canPcbUndo'
  | 'canPcbRedo'
  | 'initPcbForSession'
  | 'syncPcbFromWorkbench'
  | 'newBlankPcb'
  | 'loadSamplePcb'
  | 'setPcbDocWithHistory'
  | 'pcbUndo'
  | 'pcbRedo'
  | 'pcbAutoPlace'
  | 'pcbAutoRoute'
  | 'pcbClearTraces'
  | 'pcbAddPart'
  | 'pcbMovePart'
  | 'pcbMoveFootprintLabel'
  | 'pcbSetFootprintLabelHidden'
  | 'pcbRotatePart'
  | 'pcbDeletePart'
  | 'pcbCommitManualRoute'
  | 'pcbAddVia'
  | 'pcbDeleteTrace'
  | 'pcbDeleteNetTraces'
  | 'pcbDeleteVia'
  | 'pcbFlipTraceLayer'
  | 'pcbSetTraceWidth'
  | 'pcbUpdateTraceDatasheet'
  | 'pcbConvertTraceToMeander'
  | 'pcbStraightenTrace'
  | 'pcbSetNetWidthOverride'
  | 'pcbSetNetCurrentAmps'
  | 'pcbAssignPadNet'
  | 'pcbRenameNet'
  | 'pcbResizeBoard'
  | 'pcbUpdateFabSpec'
>;

export const createPcbSlice: StudioSliceCreator<PcbSlice> = (set, get) => {
  const pushAndCommit = (
    nextDoc: PcbBoardDocument,
    options?: { mode?: 'auto' | 'manual'; persist?: boolean }
  ) => {
    const s = get();
    const prev = s.pcbDoc;
    const nextUndo = prev
      ? [...s.pcbUndoStack.slice(-(MAX_PCB_UNDO - 1)), prev]
      : s.pcbUndoStack;
    const nextMode = options?.mode ?? nextDoc.editorMode ?? s.pcbEditorMode;
    set({
      pcbDoc: nextDoc,
      pcbEditorMode: nextMode,
      pcbUndoStack: nextUndo,
      pcbRedoStack: [],
      canPcbUndo: nextUndo.length > 0,
      canPcbRedo: false,
    });
    if (options?.persist !== false) {
      savePcbDocToStorage(nextDoc, s.activeSubTrack);
    }
  };

  return {
    pcbDoc: null,
    pcbEditorMode: 'auto',
    pcbVisualMode: 'cad',
    pcbVisualModeUserPinned: false,
    setPcbVisualMode: (mode: PcbVisualMode) =>
      set({ pcbVisualMode: mode, pcbVisualModeUserPinned: true }),
    pcbUndoStack: [],
    pcbRedoStack: [],
    canPcbUndo: false,
    canPcbRedo: false,

    initPcbForSession: () => {
      const s = get();
      if (s.pcbDoc) return s.pcbDoc;
      // If workbench already has a circuit, prefer building a fresh optimal PCB when no saved manual board exists
      const saved = loadPcbDocFromStorage(s.activeSubTrack);
      if (saved && saved.editorMode === 'manual') {
        set({
          pcbDoc: saved,
          pcbEditorMode: 'manual',
          pcbUndoStack: [],
          pcbRedoStack: [],
          canPcbUndo: false,
          canPcbRedo: false,
        });
        return saved;
      }
      const built = buildPcbFromWorkbench({
        components: s.components,
        netlist: s.netlist,
        psu: s.psu,
        acSource: s.acSource,
      });
      const initialDoc = built.footprints.length > 0 ? built : saved ?? built;
      set({
        pcbDoc: initialDoc,
        pcbEditorMode: initialDoc.editorMode ?? 'auto',
        pcbUndoStack: [],
        pcbRedoStack: [],
        canPcbUndo: false,
        canPcbRedo: false,
      });
      return initialDoc;
    },

    syncPcbFromWorkbench: () => {
      const s = get();
      const built = buildPcbFromWorkbench({
        components: s.components,
        netlist: s.netlist,
        psu: s.psu,
        acSource: s.acSource,
      });
      const prevFab = s.pcbDoc?.fabSpec;
      const merged: PcbBoardDocument = prevFab
        ? {
            ...built,
            soldermask: s.pcbDoc?.soldermask ?? built.soldermask,
            thicknessMm: s.pcbDoc?.thicknessMm ?? built.thicknessMm,
            fabSpec: prevFab,
            editorMode: 'auto',
          }
        : { ...built, editorMode: 'auto' };
      pushAndCommit(merged, { mode: 'auto', persist: true });
      return merged;
    },

    newBlankPcb: (options) => {
      const blank = createBlankPcbBoard(options);
      pushAndCommit(blank, { mode: 'manual', persist: true });
      return blank;
    },

    loadSamplePcb: (sampleId: PcbSampleId) => {
      const sample = buildSamplePcbCircuit(sampleId);
      const doc: PcbBoardDocument = { ...sample, editorMode: 'auto' };
      pushAndCommit(doc, { mode: 'auto', persist: true });
      return doc;
    },

    setPcbDocWithHistory: (nextDoc, markManual = true) => {
      const tagged: PcbBoardDocument = markManual
        ? { ...nextDoc, editorMode: 'manual' }
        : nextDoc;
      pushAndCommit(tagged, { mode: tagged.editorMode ?? get().pcbEditorMode });
    },

    pcbUndo: () => {
      const s = get();
      if (s.pcbUndoStack.length === 0 || !s.pcbDoc) return false;
      const previous = s.pcbUndoStack[s.pcbUndoStack.length - 1];
      const nextUndo = s.pcbUndoStack.slice(0, -1);
      const nextRedo = [...s.pcbRedoStack.slice(-(MAX_PCB_UNDO - 1)), s.pcbDoc];
      set({
        pcbDoc: previous,
        pcbEditorMode: previous.editorMode ?? s.pcbEditorMode,
        pcbUndoStack: nextUndo,
        pcbRedoStack: nextRedo,
        canPcbUndo: nextUndo.length > 0,
        canPcbRedo: nextRedo.length > 0,
      });
      savePcbDocToStorage(previous, s.activeSubTrack);
      return true;
    },

    pcbRedo: () => {
      const s = get();
      if (s.pcbRedoStack.length === 0 || !s.pcbDoc) return false;
      const next = s.pcbRedoStack[s.pcbRedoStack.length - 1];
      const nextRedo = s.pcbRedoStack.slice(0, -1);
      const nextUndo = [...s.pcbUndoStack.slice(-(MAX_PCB_UNDO - 1)), s.pcbDoc];
      set({
        pcbDoc: next,
        pcbEditorMode: next.editorMode ?? s.pcbEditorMode,
        pcbUndoStack: nextUndo,
        pcbRedoStack: nextRedo,
        canPcbUndo: nextUndo.length > 0,
        canPcbRedo: nextRedo.length > 0,
      });
      savePcbDocToStorage(next, s.activeSubTrack);
      return true;
    },

    pcbAutoPlace: () => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(optimizePcbLayout(doc));
    },

    pcbAutoRoute: () => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(autoRoutePcb(doc));
    },

    pcbClearTraces: () => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(clearPcbTraces(doc), { mode: 'manual' });
    },

    pcbAddPart: (catalogId, xMm, yMm, rotationDeg = 0, options) => {
      const doc = get().pcbDoc ?? createBlankPcbBoard();
      const res = addFootprintFromCatalog(doc, catalogId, xMm, yMm, rotationDeg, options);
      if (res.addedId) {
        pushAndCommit(res.doc, { mode: 'manual' });
      }
      return res.addedId;
    },

    pcbMovePart: (footprintId, xMm, yMm, ripupConnected = true) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = movePcbFootprintWithRipup(doc, footprintId, xMm, yMm, ripupConnected);
      if (next !== doc) {
        pushAndCommit(next, { mode: 'manual' });
      }
    },

    pcbRotatePart: (footprintId, dir = 'cw', ripupConnected = true) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = rotatePcbFootprintDir(doc, footprintId, dir, ripupConnected);
      if (next !== doc) {
        pushAndCommit(next, { mode: 'manual' });
      }
    },

    pcbDeletePart: (footprintId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = deletePcbFootprint(doc, footprintId);
      if (next !== doc) {
        pushAndCommit(next, { mode: 'manual' });
      }
    },

    pcbCommitManualRoute: (options) => {
      const doc = get().pcbDoc;
      if (!doc) return { assignedNetId: null };
      const res = commitManualPcbRouteWithNetAutoAssign(doc, options);
      if (!res.blockedReasonEn && res.doc !== doc) {
        pushAndCommit(res.doc, { mode: 'manual' });
      }
      return {
        assignedNetId: res.assignedNetId,
        blockedReasonFa: res.blockedReasonFa,
        blockedReasonEn: res.blockedReasonEn,
      };
    },

    pcbAddVia: (xMm, yMm, netId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(addStandalonePcbVia(doc, xMm, yMm, netId), { mode: 'manual' });
    },

    pcbDeleteTrace: (traceId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = deletePcbTrace(doc, traceId);
      if (next !== doc) pushAndCommit(next, { mode: 'manual' });
    },

    pcbDeleteNetTraces: (netId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(deletePcbNetTraces(doc, netId), { mode: 'manual' });
    },

    pcbDeleteVia: (viaId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = deletePcbVia(doc, viaId);
      if (next !== doc) pushAndCommit(next, { mode: 'manual' });
    },

    pcbFlipTraceLayer: (traceId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const next = flipPcbTraceLayer(doc, traceId);
      if (next !== doc) pushAndCommit(next, { mode: 'manual' });
    },

    pcbSetTraceWidth: (traceId, widthMm, applyToWholeNet = false) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(updatePcbTraceWidth(doc, traceId, widthMm, applyToWholeNet), { mode: 'manual' });
    },

    pcbUpdateTraceDatasheet: (traceId, patch, scope = 'segment') => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(updatePcbTraceDatasheet(doc, traceId, patch, scope), { mode: 'manual' });
    },

    pcbConvertTraceToMeander: (traceId, specPatch, targetLengthMm) => {
      const doc = get().pcbDoc;
      if (!doc) return null;
      const res = convertPcbTraceToMeander(doc, traceId, specPatch, targetLengthMm);
      if (res.doc !== doc) {
        pushAndCommit(res.doc, { mode: 'manual' });
      }
      return {
        traceId: res.traceId,
        groupId: res.groupId,
        totalLengthMm: res.totalLengthMm,
        addedLengthMm: res.addedLengthMm,
      };
    },

    pcbStraightenTrace: (traceId) => {
      const doc = get().pcbDoc;
      if (!doc) return null;
      const res = straightenPcbTraceGroup(doc, traceId);
      if (res.doc !== doc) {
        pushAndCommit(res.doc, { mode: 'manual' });
      }
      return res.traceId;
    },

    pcbSetNetWidthOverride: (netId, widthMm) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(setPcbNetWidthOverride(doc, netId, widthMm), { mode: 'manual' });
    },

    pcbSetNetCurrentAmps: (netId, currentAmps) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(setPcbNetCurrentAmps(doc, netId, currentAmps));
    },

    pcbAssignPadNet: (footprintId, padId, netId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(assignPcbPadNet(doc, footprintId, padId, netId), { mode: 'manual' });
    },

    pcbRenameNet: (oldNetId, newNetId) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(renamePcbNet(doc, oldNetId, newNetId), { mode: 'manual' });
    },

    pcbResizeBoard: (widthMm, heightMm) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(resizePcbBoard(doc, widthMm, heightMm), { mode: 'manual' });
    },

    pcbUpdateFabSpec: (patch: {
      fabSpec?: Partial<PcbFabSpec>;
      thicknessMm?: number;
      soldermask?: PcbSoldermaskColor;
      showGndPour?: boolean;
      boardName?: string;
      cornerRadiusMm?: number;
      mountingHolesEnabled?: boolean;
    }) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      pushAndCommit(updatePcbFabSpec(doc, patch));
    },

    pcbMoveFootprintLabel: (footprintId, offsetMm) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const exists = doc.footprints.some((f) => f.id === footprintId);
      if (!exists) return;
      const nextDoc: PcbBoardDocument = {
        ...doc,
        footprints: doc.footprints.map((f) => {
          if (f.id !== footprintId) return f;
          if (!offsetMm) {
            const copy = { ...f };
            delete copy.labelOffsetMm;
            return copy;
          }
          return {
            ...f,
            labelOffsetMm: {
              dx: Number(offsetMm.dx.toFixed(2)),
              dy: Number(offsetMm.dy.toFixed(2)),
            },
          };
        }),
      };
      pushAndCommit(nextDoc, { mode: 'manual' });
    },

    pcbSetFootprintLabelHidden: (footprintId, hidden) => {
      const doc = get().pcbDoc;
      if (!doc) return;
      const exists = doc.footprints.some((f) => f.id === footprintId);
      if (!exists) return;
      const nextDoc: PcbBoardDocument = {
        ...doc,
        footprints: doc.footprints.map((f) =>
          f.id === footprintId ? { ...f, labelHidden: hidden || undefined } : f
        ),
      };
      pushAndCommit(nextDoc, { mode: 'manual' });
    },
  };
};
