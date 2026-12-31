/**
 * CircuitLoft — Root Application Shell (Single-WebGL-Context + React.lazy Code Splitting)
 *
 * Orchestrates:
 * - Strict Single-Context switching between `'workbench'` (`StudioEngine`) and
 *   lazy-loaded `'learning'` (`LearningStudioView` / `LearningEngine3D`) so only
 *   1 WebGL2 context exists at any time and initial boot never loads Learning Studio!
 * - Lazy-loaded closed-by-default heavy modals (`PickDevicesModal`, `LabsModal`)
 * - Bilingual FA (RTL) / EN (LTR) & Dark/Light Studio theme document attributes
 * - Debounced localStorage `.vclab` auto-save & one-time startup auto-restore
 * - Global engineering keyboard shortcuts (layout-independent via KeyboardEvent.code)
 */

import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  clearAutoSaveStorage,
  downloadVclabFile,
  openVclabFileDialog,
} from './core/projectFile';
import { getLabById } from './core/labs';
import {
  getAutoSaveKeyForSubTrack,
  parseStudioUrlQuery,
} from './core/subtracks';
import type { RigolHoverOverlay } from './engine3d/RigolController';
import {
  StudioEngine,
  type EnginePerfStats,
  type QualityMode,
} from './engine3d/StudioEngine';
import { computeJumperWireAutoLengthMm } from './core/wirePhysics';
import { getTranslations } from './i18n/translations';
import { useStudioStore, type StudioStoreState } from './store/useStudioStore';
import { ActiveLabOverlay } from './ui/ActiveLabOverlay';
import { ComponentContextMenu } from './ui/ComponentContextMenu';
import { InstrumentMiniHud } from './ui/InstrumentMiniHud';
import { PickedDevicesDock } from './ui/PickedDevicesDock';
import { RigolMiniHud } from './ui/RigolMiniHud';
import { TopBar } from './ui/TopBar';
import { CircuitLoftLogo } from './ui/CircuitLoftLogo';
import { ViewportHud, type ToastMessage } from './ui/ViewportHud';
import { WorkspaceBottomBar } from './ui/WorkspaceBottomBar';
import {
  DEFAULT_APPEARANCE,
  applyAppearanceToDocument,
  getPresetSpec,
  loadAppearanceConfig,
  normalizeHexColor,
  persistAppearanceConfig,
  type AppearanceConfig,
  type AppearanceFontId,
  type AppearancePresetId,
  type MotionPreference,
} from './ui/appearance';

const LearningStudioView = lazy(() =>
  import('./ui/LearningStudioView').then((m) => ({ default: m.LearningStudioView }))
);
const SchematicStudioView = lazy(() =>
  import('./ui/SchematicStudioView').then((m) => ({ default: m.SchematicStudioView }))
);
const LabsModal = lazy(() =>
  import('./ui/LabsModal').then((m) => ({ default: m.LabsModal }))
);
const PickDevicesModal = lazy(() =>
  import('./ui/PickDevicesModal').then((m) => ({ default: m.PickDevicesModal }))
);
const ArduinoCodeEditor = lazy(() =>
  import('./ui/ArduinoCodeEditor').then((m) => ({ default: m.ArduinoCodeEditor }))
);
const BlackBoxPackagerModal = lazy(() =>
  import('./ui/BlackBoxPackagerModal').then((m) => ({ default: m.BlackBoxPackagerModal }))
);
const PcbStudioView = lazy(() =>
  import('./ui/PcbStudioView').then((m) => ({ default: m.PcbStudioView }))
);
const ComponentDatasheetModal = lazy(() =>
  import('./ui/ComponentDatasheetModal').then((m) => ({
    default: m.ComponentDatasheetModal,
  }))
);
const WireDatasheetModal = lazy(() =>
  import('./ui/WireDatasheetModal').then((m) => ({
    default: m.WireDatasheetModal,
  }))
);
const BetaFeedbackModal = lazy(() =>
  import('./ui/BetaFeedbackModal').then((m) => ({
    default: m.BetaFeedbackModal,
  }))
);

interface StudioLazyFallbackProps {
  mode: 'fullscreen' | 'modal';
  label: string;
}

const StudioLazyFallback: React.FC<StudioLazyFallbackProps> = ({ mode, label }) => (
  <div
    className={mode === 'fullscreen' ? 'vc-lazy-fullscreen' : 'vc-modal-backdrop'}
    role="status"
    aria-live="polite"
    data-testid="studio-lazy-fallback"
  >
    <div className="vc-lazy-card">
      <div className="vc-lazy-card-row">
        <CircuitLoftLogo size={26} />
        <span className="vc-lazy-label">{label}</span>
      </div>
      <div className="vc-lazy-bar" aria-hidden="true">
        <div className="vc-lazy-bar-fill" />
      </div>
    </div>
  </div>
);

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

const CRISP_EDGES_STORAGE_KEY = 'voltcraft_crisp_edges_v1';

function loadCrispEdgesPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(CRISP_EDGES_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    if (raw === 'true' || raw === '1') return true;
    return true;
  } catch {
    return true;
  }
}

interface SignalChannel<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: (value: T) => void) => () => void;
}

function createSignalChannel<T>(initial: T): SignalChannel<T> {
  let current = initial;
  const listeners = new Set<(value: T) => void>();
  return {
    get: () => current,
    set: (next: T) => {
      if (Object.is(current, next)) return;
      current = next;
      for (const fn of listeners) fn(next);
    },
    subscribe: (listener: (value: T) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Returns true ONLY when user-editable / structural workbench state changed
 * (ignores 16 Hz live MNA telemetry write-backs such as temperatureC, burnoutFactor,
 * PSU actual readbacks, AC actual readbacks, and DMM live readings).
 */
function hasStructuralAutosaveChange(
  state: StudioStoreState,
  prev: StudioStoreState
): boolean {
  if (
    state.modules !== prev.modules ||
    state.instruments !== prev.instruments ||
    state.wires !== prev.wires ||
    state.sceneObjects !== prev.sceneObjects ||
    state.globalFidelity !== prev.globalFidelity ||
    state.pickedDeviceIds !== prev.pickedDeviceIds ||
    state.rigol !== prev.rigol
  ) {
    return true;
  }

  if (state.psu !== prev.psu) {
    const a = state.psu;
    const b = prev.psu;
    if (
      a.power !== b.power ||
      a.outputEnabled !== b.outputEnabled ||
      a.activeCh !== b.activeCh ||
      a.ch1V !== b.ch1V ||
      a.ch1ILim !== b.ch1ILim ||
      a.ch2V !== b.ch2V ||
      a.ch2ILim !== b.ch2ILim ||
      a.ch3V !== b.ch3V ||
      a.posTarget !== b.posTarget ||
      a.negTarget !== b.negTarget ||
      a.ch2PosTarget !== b.ch2PosTarget ||
      a.ch2NegTarget !== b.ch2NegTarget
    ) {
      return true;
    }
  }

  if (state.acSource !== prev.acSource) {
    const a = state.acSource;
    const b = prev.acSource;
    if (
      a.power !== b.power ||
      a.outputEnabled !== b.outputEnabled ||
      a.vrms !== b.vrms ||
      a.freqHz !== b.freqHz ||
      a.waveform !== b.waveform ||
      a.fineMode !== b.fineMode ||
      a.currentLimitA !== b.currentLimitA ||
      a.hotTarget !== b.hotTarget ||
      a.neutralTarget !== b.neutralTarget
    ) {
      return true;
    }
  }

  if (state.multimeter !== prev.multimeter) {
    const a = state.multimeter;
    const b = prev.multimeter;
    if (
      a.power !== b.power ||
      a.mode !== b.mode ||
      a.hold !== b.hold ||
      a.relActive !== b.relActive ||
      a.minMaxMode !== b.minMaxMode ||
      a.autoRange !== b.autoRange ||
      a.manualRangeIdx !== b.manualRangeIdx ||
      a.backlightOn !== b.backlightOn ||
      a.redTarget !== b.redTarget ||
      a.blackTarget !== b.blackTarget
    ) {
      return true;
    }
  }

  if (state.components !== prev.components) {
    const cur = state.components;
    const old = prev.components;
    if (cur.length !== old.length) return true;
    for (let i = 0; i < cur.length; i++) {
      const a = cur[i];
      const b = old[i];
      if (a === b) continue;
      if (
        a.id !== b.id ||
        a.catalogId !== b.catalogId ||
        a.designator !== b.designator ||
        a.value !== b.value ||
        a.numericValue !== b.numericValue ||
        a.bandCount !== b.bandCount ||
        a.tolerancePercent !== b.tolerancePercent ||
        a.rotationDeg !== b.rotationDeg ||
        a.pins !== b.pins ||
        a.params15 !== b.params15 ||
        a.fidelityOverride !== b.fidelityOverride ||
        a.iotConfig !== b.iotConfig ||
        a.benchPos !== b.benchPos ||
        a.burnedOut !== b.burnedOut ||
        a.burnReason !== b.burnReason
      ) {
        return true;
      }
    }
  }

  return false;
}

const RigolHoverOverlayHost: React.FC<{
  channel: SignalChannel<RigolHoverOverlay | null>;
}> = React.memo(({ channel }) => {
  const lang = useStudioStore((s) => s.lang);
  const [rigolHover, setRigolHover] = useState<RigolHoverOverlay | null>(() => channel.get());

  useEffect(() => {
    setRigolHover(channel.get());
    return channel.subscribe(setRigolHover);
  }, [channel]);

  if (!rigolHover) return null;

  return (
    <div
      className="vc-rigol-tooltip vc-glass"
      style={{
        left: Math.min(Math.max(12, rigolHover.clientX), window.innerWidth - 260),
        top: Math.max(76, rigolHover.clientY - 10),
      }}
      data-testid="rigol-hover-tooltip"
    >
      <span className="vc-rigol-tooltip-title">
        {lang === 'fa' ? rigolHover.titleFa : rigolHover.titleEn}
      </span>
      <span className="vc-rigol-tooltip-hint">
        {lang === 'fa' ? rigolHover.hintFa : rigolHover.hintEn}
      </span>
    </div>
  );
});

const WorkbenchBottomBarHost: React.FC<{
  perfChannel: SignalChannel<EnginePerfStats | null>;
  onOpenSettings: () => void;
}> = React.memo(({ perfChannel, onOpenSettings }) => {
  const lang = useStudioStore((s) => s.lang);
  const hoverInfo = useStudioStore((s) => s.hoverInfo);
  const simulationRunning = useStudioStore((s) => s.simulationRunning);
  const componentCount = useStudioStore((s) => s.components.length);
  const wireCount = useStudioStore((s) => s.wires.length);
  const hasPowerShort = useStudioStore((s) => s.simResult.activePowerShorts.length > 0);
  const [perfStats, setPerfStats] = useState<EnginePerfStats | null>(() => perfChannel.get());

  useEffect(() => {
    setPerfStats(perfChannel.get());
    return perfChannel.subscribe(setPerfStats);
  }, [perfChannel]);

  const workbenchStatusText = hoverInfo
    ? hoverInfo.componentPin
      ? `${hoverInfo.componentPin.designator}:${hoverInfo.componentPin.pinId} · ${hoverInfo.netId ?? hoverInfo.stripId}`
      : `${hoverInfo.holeId} · ${hoverInfo.netId ?? hoverInfo.stripId}`
    : hasPowerShort
      ? lang === 'fa'
        ? 'هشدار اتصال کوتاه!'
        : 'Short Circuit Active!'
      : simulationRunning
        ? lang === 'fa'
          ? 'شبیه‌سازی زنده MNA'
          : 'Live MNA'
        : lang === 'fa'
          ? 'آماده (مکث)'
          : 'Ready (Paused)';

  const workbenchStatusKind: 'ready' | 'live' | 'warn' | 'error' = hasPowerShort
    ? 'error'
    : simulationRunning
      ? 'live'
      : 'ready';

  const workbenchSpecsText: React.ReactNode =
    lang === 'fa' ? (
      <>
        گرید <span className="eng-ltr-inline">2.54 mm</span> ·{' '}
        <span className="eng-ltr-inline">{componentCount}</span> قطعه ·{' '}
        <span className="eng-ltr-inline">{wireCount}</span> سیم
      </>
    ) : (
      <span className="eng-ltr-inline">
        Grid 2.54 mm · {componentCount} {componentCount === 1 ? 'part' : 'parts'} · {wireCount}{' '}
        {wireCount === 1 ? 'wire' : 'wires'}
      </span>
    );

  return (
    <WorkspaceBottomBar
      activeMode="workbench"
      statusText={workbenchStatusText}
      statusKind={workbenchStatusKind}
      specsText={workbenchSpecsText}
      perfStats={perfStats}
      showCameraQuickBtns
      onOpenSettings={onOpenSettings}
    />
  );
});

interface WorkbenchShellProps {
  qualityMode: QualityMode;
  onSetQualityMode: (mode: QualityMode) => void;
  crispEdges: boolean;
  onToggleCrispEdges: (next?: boolean) => void;
  appearance: AppearanceConfig;
  onSelectPreset: (preset: AppearancePresetId) => void;
  onSetAccentHex: (hex: string) => void;
  onSetFont: (font: AppearanceFontId) => void;
  onSetMotion: (motion: MotionPreference) => void;
  onResetAppearance: () => void;
}

const WorkbenchShell: React.FC<WorkbenchShellProps> = ({
  qualityMode,
  onSetQualityMode,
  crispEdges,
  onToggleCrispEdges,
  appearance,
  onSelectPreset,
  onSetAccentHex,
  onSetFont,
  onSetMotion,
  onResetAppearance,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const pickModalOpen = useStudioStore((s) => s.pickModalOpen);
  const labModalOpen = useStudioStore((s) => s.labModalOpen);
  const labSheetOpen = useStudioStore((s) => s.labSheetOpen);
  const codeEditorOpen = useStudioStore((s) => s.codeEditorOpen);
  const wireDatasheetWireId = useStudioStore((s) => s.wireDatasheetWireId);
  const datasheetModal = useStudioStore((s) => s.datasheetModal);
  const catalogDatasheet = useStudioStore((s) => s.catalogDatasheet);
  const blackBoxModalOpen = useStudioStore((s) => s.blackBoxModalOpen);
  const wires = useStudioStore((s) => s.wires);
  const modules = useStudioStore((s) => s.modules);
  const components = useStudioStore((s) => s.components);
  const updateWireConductor = useStudioStore((s) => s.updateWireConductor);
  const closeWireDatasheet = useStudioStore((s) => s.closeWireDatasheet);

  const viewportHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StudioEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const qualityModeRef = useRef<QualityMode>(qualityMode);
  qualityModeRef.current = qualityMode;

  const perfChannelRef = useRef<SignalChannel<EnginePerfStats | null> | null>(null);
  if (!perfChannelRef.current) {
    perfChannelRef.current = createSignalChannel<EnginePerfStats | null>(null);
  }
  const rigolHoverChannelRef = useRef<SignalChannel<RigolHoverOverlay | null> | null>(null);
  if (!rigolHoverChannelRef.current) {
    rigolHoverChannelRef.current = createSignalChannel<RigolHoverOverlay | null>(null);
  }
  const perfChannel = perfChannelRef.current;
  const rigolHoverChannel = rigolHoverChannelRef.current;

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [confirmNewProjectOpen, setConfirmNewProjectOpen] = useState(false);
  const [betaFeedbackOpen, setBetaFeedbackOpen] = useState(false);
  const [lowFpsSuggestEco, setLowFpsSuggestEco] = useState(false);
  const lowFpsSuggestEcoRef = useRef(false);

  const handleToggleRibbonCollapsed = useCallback((next?: boolean) => {
    setRibbonCollapsed((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleToggleSettings = useCallback(() => {
    setSettingsOpen((v) => !v);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const handleOpenBetaFeedback = useCallback(() => {
    setSettingsOpen(false);
    setBetaFeedbackOpen(true);
  }, []);

  // Mount Direct Three.js StudioEngine ONLY while Workbench is active (StrictMode-safe)
  useEffect(() => {
    const host = viewportHostRef.current;
    if (!host) return;

    const engine = new StudioEngine({
      onRigolHover: (overlay) => rigolHoverChannel.set(overlay),
      onPerfStats: (stats) => {
        perfChannel.set(stats);
        if (stats.qualityMode !== qualityModeRef.current) {
          onSetQualityMode(stats.qualityMode);
        }
        const nextLowFps = Boolean(stats.lowFpsSuggestEco);
        if (nextLowFps !== lowFpsSuggestEcoRef.current) {
          lowFpsSuggestEcoRef.current = nextLowFps;
          setLowFpsSuggestEco(nextLowFps);
        }
      },
    });
    engineRef.current = engine;
    engine.mount(host);
    engine.setQualityMode(qualityModeRef.current);
    engine.setCrispEdges(crispEdges);
    perfChannel.set(engine.getPerfStats());

    return () => {
      engine.dispose();
      engineRef.current = null;
      rigolHoverChannel.set(null);
      perfChannel.set(null);
    };
    // Mount once on Workbench enter; qualityMode & crispEdges synced in separate effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setQualityMode(qualityMode);
    perfChannel.set(engine.getPerfStats());
  }, [qualityMode, perfChannel]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setCrispEdges(crispEdges);
  }, [crispEdges]);

  // Post-modal 3D canvas recovery: whenever Pick Devices, Full Datasheet, Labs, Code IDE,
  // or Black-Box modals close, force a resize check + immediate WebGL render so the
  // main 3D workbench canvas never stays solid dark until clicking Home.
  const anyOverlayModalOpen = Boolean(
    pickModalOpen ||
      labModalOpen ||
      codeEditorOpen ||
      wireDatasheetWireId ||
      datasheetModal ||
      catalogDatasheet ||
      blackBoxModalOpen
  );
  const prevOverlayModalOpenRef = useRef(anyOverlayModalOpen);
  useEffect(() => {
    const wasOpen = prevOverlayModalOpenRef.current;
    prevOverlayModalOpenRef.current = anyOverlayModalOpen;
    if (!wasOpen || anyOverlayModalOpen) return;
    const rafId = window.requestAnimationFrame(() => {
      engineRef.current?.forceResizeAndRender();
    });
    const timerId = window.setTimeout(() => {
      engineRef.current?.forceResizeAndRender();
    }, 80);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [anyOverlayModalOpen]);

  const handleSetQualityMode = useCallback(
    (mode: QualityMode) => {
      onSetQualityMode(mode);
      const engine = engineRef.current;
      if (!engine) return;
      engine.setQualityMode(mode);
      perfChannel.set(engine.getPerfStats());
    },
    [onSetQualityMode, perfChannel]
  );

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), kind, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  // File operations (.vclab) — uses styled in-app confirmation modal instead of native window.confirm
  const handleNewProject = useCallback(() => {
    const state = useStudioStore.getState();
    const hasWork =
      state.modules.length > 0 ||
      state.instruments.length > 0 ||
      state.components.length > 0 ||
      state.wires.length > 0 ||
      state.sceneObjects.length > 0;
    if (hasWork) {
      setConfirmNewProjectOpen(true);
      return;
    }
    state.newProject();
  }, []);

  const handleConfirmNewProject = useCallback(() => {
    setConfirmNewProjectOpen(false);
    useStudioStore.getState().newProject();
  }, []);

  const handleSaveProject = useCallback(() => {
    const state = useStudioStore.getState();
    const t = getTranslations(state.lang);
    const project = state.exportVclabProject();
    downloadVclabFile(project);
    state.autoSave();
    showToast('success', t.fileSaved);
  }, [showToast]);

  const handleOpenProject = useCallback(async () => {
    const result = await openVclabFileDialog();
    if (!result) return;
    const state = useStudioStore.getState();
    const t = getTranslations(state.lang);
    if (result.valid && result.project) {
      state.loadVclabProject(result.project);
      state.autoSave();
      showToast('success', t.fileLoaded);
    } else {
      showToast('error', t.fileInvalid);
    }
  }, [showToast]);

  const downloadBlobAsPng = useCallback((blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }, []);

  const handleCopyView = useCallback(async () => {
    const state = useStudioStore.getState();
    const t = getTranslations(state.lang);
    const engine = engineRef.current;
    if (!engine) {
      showToast('error', t.viewCaptureFailed);
      return;
    }
    try {
      const blob = await engine.captureViewportPngBlob();
      if (!blob) {
        showToast('error', t.viewCaptureFailed);
        return;
      }
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          showToast('success', t.viewCopiedToast);
          return;
        } catch {
          // Clipboard write denied / non-secure context -> fallback to PNG download
        }
      }
      downloadBlobAsPng(blob, 'circuitloft-view.png');
      showToast('success', t.viewCopyFallbackToast);
    } catch {
      showToast('error', t.viewCaptureFailed);
    }
  }, [downloadBlobAsPng, showToast]);

  const handleExportImage = useCallback(async () => {
    const state = useStudioStore.getState();
    const t = getTranslations(state.lang);
    const engine = engineRef.current;
    if (!engine) {
      showToast('error', t.viewCaptureFailed);
      return;
    }
    try {
      const blob = await engine.captureViewportPngBlob();
      if (!blob) {
        showToast('error', t.viewCaptureFailed);
        return;
      }
      downloadBlobAsPng(blob, 'circuitloft-view.png');
      showToast('success', t.viewExportedToast);
    } catch {
      showToast('error', t.viewCaptureFailed);
    }
  }, [downloadBlobAsPng, showToast]);

  // Global Workbench Keyboard Shortcuts (active only in Workbench mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useStudioStore.getState();
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && !e.altKey) {
        if (e.code === 'KeyS') {
          e.preventDefault();
          handleSaveProject();
          return;
        }
        if (e.code === 'KeyO') {
          e.preventDefault();
          void handleOpenProject();
          return;
        }
        if (isEditableElement(e.target)) return;

        if (e.code === 'KeyZ') {
          e.preventDefault();
          if (e.shiftKey) state.redo();
          else state.undo();
          return;
        }
        if (e.code === 'KeyY') {
          e.preventDefault();
          state.redo();
          return;
        }
        if (state.appMode === 'workbench' && !e.shiftKey) {
          const modalBlocking =
            state.pickModalOpen ||
            state.labModalOpen ||
            state.labSheetOpen ||
            state.codeEditorOpen ||
            Boolean(state.datasheetModal) ||
            Boolean(state.catalogDatasheet) ||
            state.blackBoxModalOpen;
          if (!modalBlocking && e.code === 'KeyC') {
            const hasSelectedText = Boolean(window.getSelection?.()?.toString()?.trim());
            if (!hasSelectedText) {
              const copied = state.copySelection();
              if (copied) {
                e.preventDefault();
                const label =
                  copied.kind === 'component' ? copied.sourceDesignator : copied.sourceLabel;
                showToast(
                  'success',
                  state.lang === 'fa'
                    ? `کپی شد: ${label} — برای جای‌گذاری Ctrl+V بزنید`
                    : `Copied: ${label} — press Ctrl+V to paste`
                );
              }
            }
            return;
          }
          if (!modalBlocking && e.code === 'KeyV') {
            const pasted = state.pasteClipboard();
            if (pasted?.pasted) {
              e.preventDefault();
              showToast(
                'success',
                pasted.mode === 'placed'
                  ? state.lang === 'fa'
                    ? `چسبانده شد: ${pasted.label}`
                    : `Pasted: ${pasted.label}`
                  : state.lang === 'fa'
                    ? `آماده جای‌گذاری: ${pasted.label} (روی برد کلیک کنید)`
                    : `Ready to place: ${pasted.label} (click on board)`
              );
            }
            return;
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        if (confirmNewProjectOpen) {
          e.preventDefault();
          setConfirmNewProjectOpen(false);
          return;
        }
        if (betaFeedbackOpen) {
          e.preventDefault();
          setBetaFeedbackOpen(false);
          return;
        }
        if (state.catalogDatasheet) {
          e.preventDefault();
          state.closeCatalogDatasheet();
          return;
        }
        if (
          state.pickModalOpen ||
          state.labModalOpen ||
          state.labSheetOpen ||
          state.codeEditorOpen ||
          state.blackBoxModalOpen
        ) {
          return;
        }
        if (state.contextMenu) {
          e.preventDefault();
          state.closeContextMenu();
          state.setViewMouseControl('orbit');
          return;
        }
        if (state.datasheetModal) {
          e.preventDefault();
          state.closeDatasheetModal();
          return;
        }
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
        if (isEditableElement(e.target)) {
          (e.target as HTMLElement).blur();
        }
        // Phase 54: Esc releases cursor-following optical flashlight without deleting the object
        const activeCursorLight = state.sceneObjects.find(
          (o) => o.shape === 'light-cursor' && o.lightFollowCursor
        );
        if (activeCursorLight) {
          e.preventDefault();
          state.updateSceneObject(activeCursorLight.id, { lightFollowCursor: false });
          return;
        }
        e.preventDefault();
        state.setActiveTool('select');
        state.setViewMouseControl('orbit');
        state.cancelActiveDraft();
        return;
      }

      if (
        isEditableElement(e.target) ||
        state.pickModalOpen ||
        state.labModalOpen ||
        state.labSheetOpen ||
        state.codeEditorOpen ||
        Boolean(state.datasheetModal) ||
        Boolean(state.catalogDatasheet) ||
        state.blackBoxModalOpen ||
        e.altKey
      ) {
        return;
      }

      if (e.code === 'KeyP' && e.shiftKey) {
        e.preventDefault();
        state.toggleShowPins();
        return;
      }

      if (e.code === 'KeyP' && !e.shiftKey) {
        e.preventDefault();
        state.setPickModalOpen(true);
        return;
      }

      if (e.code === 'KeyL' && !e.shiftKey) {
        e.preventDefault();
        state.toggleShowPins();
        return;
      }

      if (e.code === 'KeyW' && !e.shiftKey) {
        e.preventDefault();
        state.setActiveTool(state.activeTool === 'wire' ? 'select' : 'wire');
        return;
      }

      if (e.code === 'KeyV' && !e.shiftKey) {
        e.preventDefault();
        state.closeContextMenu();
        state.setActiveTool('select');
        state.setViewMouseControl('orbit');
        state.cancelActiveDraft();
        return;
      }

      if (e.code === 'KeyH' && !e.shiftKey) {
        e.preventDefault();
        if (state.focusedInstrumentId) state.setFocusedInstrument(null);
        else state.issueCameraCommand('home');
        return;
      }

      if (e.code === 'Space' && !e.shiftKey && !state.focusedInstrumentId) {
        e.preventDefault();
        state.toggleSimulationRunning();
        return;
      }

      if (e.code === 'KeyR') {
        e.preventDefault();
        if (
          state.activeTool === 'select' &&
          !state.movingComponentId &&
          !state.movingBenchEntity &&
          state.selection?.kind === 'scene-object'
        ) {
          const obj = state.sceneObjects.find((o) => o.id === state.selection?.id);
          if (obj) {
            const stepRad = (e.shiftKey ? -Math.PI : Math.PI) / 4;
            state.updateSceneObject(obj.id, { rotationY: (obj.rotationY + stepRad) % (Math.PI * 2) });
            return;
          }
        }
        state.rotatePlacement(e.shiftKey ? -90 : 90);
        return;
      }

      if (e.code === 'KeyM' && !e.shiftKey) {
        if (state.selection?.kind === 'component') {
          e.preventDefault();
          state.startMovingComponent(state.selection.id);
        } else if (
          state.selection?.kind === 'module' ||
          state.selection?.kind === 'instrument' ||
          state.selection?.kind === 'scene-object'
        ) {
          e.preventDefault();
          state.startMovingEntity(state.selection.kind, state.selection.id);
        }
        return;
      }

      if (e.code === 'KeyF' && !e.shiftKey) {
        if (state.selection?.kind === 'instrument') {
          e.preventDefault();
          state.setFocusedInstrument(state.selection.id);
        } else if (
          state.selection?.kind === 'component' ||
          state.selection?.kind === 'module' ||
          state.selection?.kind === 'scene-object'
        ) {
          e.preventDefault();
          state.issueCameraCommand('macro', state.selection.id);
        }
        return;
      }

      if (
        (e.code === 'KeyI' && !e.shiftKey) ||
        (e.key === 'Enter' &&
          !e.shiftKey &&
          !(e.target instanceof HTMLButtonElement) &&
          !(e.target instanceof HTMLAnchorElement))
      ) {
        if (state.selection?.kind === 'component') {
          e.preventDefault();
          state.openDatasheetModal(state.selection.id, 'datasheet');
        } else if (state.selection?.kind === 'wire') {
          e.preventDefault();
          state.openWireDatasheet(state.selection.id);
        }
        return;
      }

      if (e.code === 'KeyN' && !e.shiftKey) {
        if (state.selection?.kind === 'component') {
          e.preventDefault();
          state.openDatasheetModal(state.selection.id, 'pinout');
        }
        return;
      }

      if (e.code === 'KeyC' && !e.shiftKey) {
        if (state.selection?.kind === 'component') {
          const comp = state.components.find((c) => c.id === state.selection?.id);
          if (comp && (comp.catalogId === 'arduino-uno-r3' || comp.catalogId === 'esp32-devkit-v1')) {
            e.preventDefault();
            state.openCodeEditor(comp.id);
          }
        }
        return;
      }

      if (e.code === 'KeyE' && !e.shiftKey) {
        if (state.selection?.kind === 'component') {
          const comp = state.components.find((c) => c.id === state.selection?.id);
          if (comp?.burnedOut) {
            e.preventDefault();
            state.repairComponent(comp.id);
          }
        }
        return;
      }

      if (e.code === 'KeyT' && !e.shiftKey) {
        if (state.selection?.kind === 'wire') {
          const wire = state.wires.find((w) => w.id === state.selection?.id);
          if (wire) {
            e.preventDefault();
            state.updateWireStyle(wire.id, wire.style === 'routed' ? 'arched' : 'routed');
          }
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace' || (e.code === 'KeyD' && !e.shiftKey)) {
        if (state.selection) {
          e.preventDefault();
          state.deleteSelection();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleOpenProject, handleSaveProject, settingsOpen, confirmNewProjectOpen, betaFeedbackOpen, showToast]);

  const handleOpenProjectClick = useCallback(() => {
    void handleOpenProject();
  }, [handleOpenProject]);

  const handleCopyViewClick = useCallback(() => {
    void handleCopyView();
  }, [handleCopyView]);

  const handleExportImageClick = useCallback(() => {
    void handleExportImage();
  }, [handleExportImage]);

  const modalFallbackLabel =
    lang === 'fa' ? 'در حال بارگذاری...' : 'Loading...';

  return (
    <div className={`vc-shell ${ribbonCollapsed ? 'vc-ribbon-collapsed' : ''}`}>
      {/* Full-bleed 3D Three.js Studio Viewport Host */}
      <div
        ref={viewportHostRef}
        className="vc-viewport-canvas"
        data-testid="studio-viewport"
      />

      {/* Engineering UI Layer */}
      <div className="vc-ui-layer">
        <TopBar
          onNewProject={handleNewProject}
          onOpenProject={handleOpenProjectClick}
          onSaveProject={handleSaveProject}
          onCopyView={handleCopyViewClick}
          onExportImage={handleExportImageClick}
          qualityMode={qualityMode}
          onSetQualityMode={handleSetQualityMode}
          crispEdges={crispEdges}
          onToggleCrispEdges={onToggleCrispEdges}
          settingsOpen={settingsOpen}
          onToggleSettings={handleToggleSettings}
          onCloseSettings={handleCloseSettings}
          ribbonCollapsed={ribbonCollapsed}
          onToggleRibbonCollapsed={handleToggleRibbonCollapsed}
          onOpenBetaFeedback={handleOpenBetaFeedback}
          appearance={appearance}
          onSelectPreset={onSelectPreset}
          onSetAccentHex={onSetAccentHex}
          onSetFont={onSetFont}
          onSetMotion={onSetMotion}
          onResetAppearance={onResetAppearance}
        />
        <PickedDevicesDock />
        <ViewportHud
          toast={toast}
          lowFpsSuggestEco={lowFpsSuggestEco}
          qualityMode={qualityMode}
          onSetQualityMode={handleSetQualityMode}
        />
        <RigolHoverOverlayHost channel={rigolHoverChannel} />
        <RigolMiniHud />
        <InstrumentMiniHud />
        <ActiveLabOverlay />

        <WorkbenchBottomBarHost
          perfChannel={perfChannel}
          onOpenSettings={handleToggleSettings}
        />

        {codeEditorOpen && (
          <Suspense fallback={<StudioLazyFallback mode="modal" label={modalFallbackLabel} />}>
            <ArduinoCodeEditor />
          </Suspense>
        )}

        {pickModalOpen && (
          <Suspense fallback={<StudioLazyFallback mode="modal" label={modalFallbackLabel} />}>
            <PickDevicesModal />
          </Suspense>
        )}

        {(labModalOpen || labSheetOpen) && (
          <Suspense fallback={<StudioLazyFallback mode="modal" label={modalFallbackLabel} />}>
            <LabsModal />
          </Suspense>
        )}

        <ComponentContextMenu />

        {wireDatasheetWireId && (() => {
          const targetWire = wires.find((w) => w.id === wireDatasheetWireId);
          if (!targetWire) return null;
          const autoLenMm = computeJumperWireAutoLengthMm(targetWire, modules, components);
          return (
            <Suspense fallback={<StudioLazyFallback mode="modal" label={modalFallbackLabel} />}>
              <WireDatasheetModal
                lang={lang}
                mode="wire-3d"
                titleCode={`${targetWire.start.holeId} → ${targetWire.end.holeId}`}
                subtitle={targetWire.style === 'routed' ? '3D Routed Wire' : '3D Arched Jumper'}
                autoLengthMm={autoLenMm}
                wireConductor={targetWire.conductor}
                onUpdateWire={(next) => updateWireConductor(targetWire.id, next)}
                onClose={closeWireDatasheet}
              />
            </Suspense>
          );
        })()}
        {confirmNewProjectOpen && (() => {
          const tConfirm = getTranslations(lang);
          return (
            <div
              className="vc-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label={tConfirm.newProject}
              onClick={(e) => {
                if (e.target === e.currentTarget) setConfirmNewProjectOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setConfirmNewProjectOpen(false);
                }
              }}
              data-testid="confirm-new-project-modal"
            >
              <div className="vc-confirm-modal">
                <h3 className="vc-confirm-modal-title">{tConfirm.newProject}</h3>
                <p className="vc-confirm-modal-body">{tConfirm.confirmNewProject}</p>
                <div className="vc-confirm-modal-actions">
                  <button
                    type="button"
                    className="vc-btn vc-btn-surface"
                    onClick={() => setConfirmNewProjectOpen(false)}
                    data-testid="confirm-new-project-cancel"
                  >
                    {lang === 'fa' ? 'انصراف' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    className="vc-btn vc-btn-danger"
                    onClick={handleConfirmNewProject}
                    autoFocus
                    data-testid="confirm-new-project-confirm"
                  >
                    {lang === 'fa' ? 'ایجاد پروژه جدید' : 'Start New Project'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {betaFeedbackOpen && (
          <Suspense fallback={<StudioLazyFallback mode="modal" label={modalFallbackLabel} />}>
            <BetaFeedbackModal
              open={betaFeedbackOpen}
              onClose={() => setBetaFeedbackOpen(false)}
              qualityMode={qualityMode}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const appMode = useStudioStore((s) => s.appMode);
  const blackBoxModalOpen = useStudioStore((s) => s.blackBoxModalOpen);
  const datasheetModal = useStudioStore((s) => s.datasheetModal);
  const catalogDatasheet = useStudioStore((s) => s.catalogDatasheet);
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);

  const hydratedRef = useRef(false);
  const [qualityMode, setQualityMode] = useState<QualityMode>('auto');
  const [crispEdges, setCrispEdgesState] = useState<boolean>(() => loadCrispEdgesPreference());
  const [appearance, setAppearance] = useState<AppearanceConfig>(() => loadAppearanceConfig());

  const updateAppearance = useCallback(
    (updater: (prev: AppearanceConfig) => AppearanceConfig) => {
      setAppearance((prev) => {
        const next = updater(prev);
        persistAppearanceConfig(next);
        return next;
      });
    },
    []
  );

  const handleSelectPreset = useCallback(
    (presetId: AppearancePresetId) => {
      const spec = getPresetSpec(presetId);
      useStudioStore.getState().setTheme(spec.baseTheme);
      updateAppearance((prev) => ({
        ...prev,
        preset: presetId,
        lastDarkPreset: presetId === 'swiss-light' ? prev.lastDarkPreset : presetId,
        accentHex: spec.defaultAccent,
      }));
    },
    [updateAppearance]
  );

  const handleSetAccentHex = useCallback(
    (hex: string) => {
      const normalized = normalizeHexColor(hex);
      updateAppearance((prev) => ({ ...prev, accentHex: normalized }));
    },
    [updateAppearance]
  );

  const handleSetFont = useCallback(
    (font: AppearanceFontId) => {
      updateAppearance((prev) => ({ ...prev, font }));
    },
    [updateAppearance]
  );

  const handleSetMotion = useCallback(
    (motion: MotionPreference) => {
      updateAppearance((prev) => ({ ...prev, motion }));
    },
    [updateAppearance]
  );

  const handleResetAppearance = useCallback(() => {
    useStudioStore.getState().setTheme('dark');
    const next: AppearanceConfig = { ...DEFAULT_APPEARANCE };
    persistAppearanceConfig(next);
    setAppearance(next);
  }, []);

  const handleToggleCrispEdges = useCallback((next?: boolean) => {
    setCrispEdgesState((prev) => {
      const value = typeof next === 'boolean' ? next : !prev;
      try {
        window.localStorage.setItem(CRISP_EDGES_STORAGE_KEY, String(value));
      } catch {
        // Storage quota or restricted mode
      }
      return value;
    });
  }, []);

  // Parse URL deep-link params (`?track=...`, `?mode=...`, `?lab=...`, `?lang=...`, `?theme=...`, `?returnStudio=...`)
  // and restore that sub-track's isolated localStorage auto-save ONCE on initial app mount.
  useEffect(() => {
    const store = useStudioStore.getState();
    const parsed = parseStudioUrlQuery(window.location.search);

    if (parsed.lang) store.setLang(parsed.lang);
    if (parsed.theme) store.setTheme(parsed.theme);
    if (parsed.returnStudio) store.setReturnStudio(parsed.returnStudio);

    const deepLinkLab = parsed.labId ? getLabById(parsed.labId) : undefined;
    const initialTrack = deepLinkLab?.subTrack ?? parsed.track;
    if (initialTrack && initialTrack !== store.activeSubTrack) {
      store.setActiveSubTrack(initialTrack, { preserveWorkbench: true });
    }

    useStudioStore.getState().restoreAutoSave();

    if (parsed.initialViewMode === 'pcb') {
      useStudioStore.getState().enterPcbMode();
    } else if (parsed.initialViewMode === 'schematic') {
      useStudioStore.getState().enterSchematicMode();
    } else if (
      parsed.initialViewMode === 'learning' ||
      window.location.pathname.replace(/\/+$/, '').endsWith('/learning')
    ) {
      const learnTrack =
        parsed.track && parsed.track !== 'bioelectronics' ? parsed.track : 'analog';
      useStudioStore.getState().enterLearningMode('components', learnTrack);
    }

    // Consume one-shot `?mode=...` deep-link param so reloading the app always boots cleanly into 3D Workbench
    if (parsed.initialViewMode && typeof window !== 'undefined' && window.history?.replaceState) {
      try {
        const cleanUrl = new URL(window.location.href);
        if (cleanUrl.searchParams.has('mode')) {
          cleanUrl.searchParams.delete('mode');
          window.history.replaceState(window.history.state, '', cleanUrl.toString());
        }
      } catch {
        // Ignore history errors in restricted origins
      }
    }

    if (deepLinkLab) {
      useStudioStore.getState().startLab(deepLinkLab.id);
      useStudioStore.getState().openLabSheet();
    }

    hydratedRef.current = true;
  }, []);

  // Keep `?track=<activeSubTrack>` synced and strip stale `?mode=` whenever in 3D Workbench
  useEffect(() => {
    if (!hydratedRef.current || typeof window === 'undefined' || !window.history?.replaceState) {
      return;
    }
    try {
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.get('track') !== activeSubTrack) {
        url.searchParams.set('track', activeSubTrack);
        changed = true;
      }
      if (appMode === 'workbench' && url.searchParams.has('mode')) {
        url.searchParams.delete('mode');
        changed = true;
      }
      if (changed) {
        window.history.replaceState(window.history.state, '', url.toString());
      }
    } catch {
      // Ignore history errors in restricted origins
    }
  }, [activeSubTrack, appMode]);

  // Global Browser-Zoom Lock: NEVER let trackpad pinch / Ctrl+Wheel / Ctrl± zoom TopBar or Sidebars!
  // Always forward out-of-canvas pinch gestures smoothly to the active 3D camera or 2D Schematic SVG.
  useEffect(() => {
    const onGlobalWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const target = e.target instanceof Element ? e.target : null;
      const insideCanvas = Boolean(
        target?.closest(
          '.vc-viewport-canvas, .vc-learn-viewport, [data-testid="schematic-canvas"]'
        )
      );
      if (!insideCanvas) {
        window.dispatchEvent(
          new CustomEvent('vc-canvas-pinch-zoom', {
            detail: { deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY },
          })
        );
      }
    };

    const onGlobalZoomKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent('vc-canvas-pinch-zoom', {
            detail: {
              deltaY: -120,
              clientX: window.innerWidth / 2,
              clientY: window.innerHeight / 2,
            },
          })
        );
      } else if (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent('vc-canvas-pinch-zoom', {
            detail: {
              deltaY: 120,
              clientX: window.innerWidth / 2,
              clientY: window.innerHeight / 2,
            },
          })
        );
      } else if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent('vc-canvas-pinch-zoom', {
            detail: {
              deltaY: 0,
              reset: true,
              clientX: window.innerWidth / 2,
              clientY: window.innerHeight / 2,
            },
          })
        );
      }
    };

    const onGesturePrevent = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('wheel', onGlobalWheel, { passive: false, capture: true });
    window.addEventListener('keydown', onGlobalZoomKey, { capture: true });
    window.addEventListener('gesturestart', onGesturePrevent, { passive: false });
    window.addEventListener('gesturechange', onGesturePrevent, { passive: false });
    return () => {
      window.removeEventListener('wheel', onGlobalWheel, { capture: true });
      window.removeEventListener('keydown', onGlobalZoomKey, { capture: true });
      window.removeEventListener('gesturestart', onGesturePrevent);
      window.removeEventListener('gesturechange', onGesturePrevent);
    };
  }, []);

  // Sync HTML lang, dir (RTL/LTR), and data-theme (dark/light) across BOTH modes
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    applyAppearanceToDocument(appearance, theme);
  }, [appearance, theme]);

  // Dismiss pre-hydration instant boot loader smoothly once the workbench shell paints
  useEffect(() => {
    const loader = document.getElementById('vc-boot-loader');
    if (!loader) return;
    const bootStart =
      typeof (window as unknown as { __vcBootStart?: number }).__vcBootStart === 'number'
        ? (window as unknown as { __vcBootStart?: number }).__vcBootStart!
        : Date.now();
    const minHoldMs = document.documentElement.dataset.motion === 'off' ? 0 : 280;
    const elapsed = Date.now() - bootStart;
    const remaining = Math.max(0, minHoldMs - elapsed);

    let removeTimer: number | null = null;
    let raf1 = 0;
    let raf2 = 0;

    const fadeOut = () => {
      loader.classList.add('is-done');
      const fadeMs = document.documentElement.dataset.motion === 'off' ? 0 : 260;
      removeTimer = window.setTimeout(() => {
        loader.remove();
      }, fadeMs);
    };

    const startTimer = window.setTimeout(() => {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(fadeOut);
      });
    }, remaining);

    return () => {
      window.clearTimeout(startTimer);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, []);

  // Imperative debounced auto-save (1200 ms) ONLY on structural / user-editable changes
  // Zero <App> React re-renders and zero localStorage churn on 16 Hz live telemetry write-backs!
  useEffect(() => {
    let timer: number | null = null;
    const unsubscribe = useStudioStore.subscribe((state, prev) => {
      if (!hydratedRef.current) return;
      if (!hasStructuralAutosaveChange(state, prev)) return;

      if (timer !== null) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        timer = null;
        const latest = useStudioStore.getState();
        const hasContent =
          latest.modules.length > 0 ||
          latest.instruments.length > 0 ||
          latest.components.length > 0 ||
          latest.wires.length > 0 ||
          latest.sceneObjects.length > 0 ||
          latest.pickedDeviceIds.length > 0;
        if (hasContent) {
          latest.autoSave();
        } else {
          clearAutoSaveStorage(getAutoSaveKeyForSubTrack(latest.activeSubTrack));
        }
      }, 1200);
    });

    return () => {
      unsubscribe();
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const bbxModalFallback =
    lang === 'fa' ? 'در حال بارگذاری سازنده بلک‌باکس...' : 'Loading Black-Box Packager...';

  const bbxModalNode = blackBoxModalOpen ? (
    <Suspense fallback={<StudioLazyFallback mode="modal" label={bbxModalFallback} />}>
      <BlackBoxPackagerModal />
    </Suspense>
  ) : null;

  const datasheetModalFallback =
    lang === 'fa' ? 'در حال بارگذاری دیتاشیت قطعه...' : 'Loading Component Datasheet...';

  const datasheetModalNode =
    datasheetModal || catalogDatasheet ? (
      <Suspense fallback={<StudioLazyFallback mode="modal" label={datasheetModalFallback} />}>
        <ComponentDatasheetModal />
      </Suspense>
    ) : null;

  if (appMode === 'schematic') {
    const schFallbackLabel =
      lang === 'fa'
        ? 'در حال بارگذاری استودیو شماتیک ۲بعدی...'
        : 'Loading 2D Schematic Studio...';
    return (
      <>
        <Suspense fallback={<StudioLazyFallback mode="fullscreen" label={schFallbackLabel} />}>
          <SchematicStudioView />
        </Suspense>
        {datasheetModalNode}
        {bbxModalNode}
      </>
    );
  }

  if (appMode === 'learning') {
    const learnFallbackLabel =
      lang === 'fa'
        ? 'در حال بارگذاری استودیو آموزش سه‌بعدی...'
        : 'Loading 3D Learning Studio...';
    return (
      <>
        <Suspense fallback={<StudioLazyFallback mode="fullscreen" label={learnFallbackLabel} />}>
          <LearningStudioView
            qualityMode={qualityMode}
            onSetQualityMode={setQualityMode}
          />
        </Suspense>
        {datasheetModalNode}
        {bbxModalNode}
      </>
    );
  }

  if (appMode === 'pcb') {
    const pcbFallbackLabel =
      lang === 'fa'
        ? 'در حال بارگذاری استودیو طراحی PCB...'
        : 'Loading PCB Designer Studio...';
    return (
      <>
        <Suspense fallback={<StudioLazyFallback mode="fullscreen" label={pcbFallbackLabel} />}>
          <PcbStudioView />
        </Suspense>
        {datasheetModalNode}
        {bbxModalNode}
      </>
    );
  }

  return (
    <>
      <WorkbenchShell
        qualityMode={qualityMode}
        onSetQualityMode={setQualityMode}
        crispEdges={crispEdges}
        onToggleCrispEdges={handleToggleCrispEdges}
        appearance={appearance}
        onSelectPreset={handleSelectPreset}
        onSetAccentHex={handleSetAccentHex}
        onSetFont={handleSetFont}
        onSetMotion={handleSetMotion}
        onResetAppearance={handleResetAppearance}
      />
      {datasheetModalNode}
      {bbxModalNode}
    </>
  );
};

export default App;
