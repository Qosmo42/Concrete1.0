/**
 * CircuitLoft — Interactive 2D PCB Layout Studio + Pure 3D Output Viewer
 *
 * OrCAD / PSpice-inspired Single-Row Slim Topbar (~40 px):
 *  - Zero multi-tab ribbon overhead, zero Sample Boards clutter, zero floating corner boxes!
 *  - Single ordered command row:
 *      [Sync Bench | Blank PCB | Undo/Redo]
 *      | [Pick PCB Parts Modal CTA]
 *      | [Select (S) | Route (W) | Via (V) | Auto-Place | Auto-Route | Clear Traces]
 *      | [F.Cu | B.Cu | Silk | Ratsnest | GND Pour | DRC Badge]
 *      | [Zoom + / - / Fit (F) | Pure 3D Output CTA]
 *  - Full-page `PcbPartsLibraryModal` hosts commercial PCB footprints (with 3D GLB preview
 *    and clear Selected state), board elements (Via / KF301 / Trace Width), and Board Fab /
 *    Soldermask / IPC-2221 / Nets management.
 *
 * Strictly code-split into Vite's lazy `'pcb-studio'` chunk (0 bytes on boot,
 * mounts `PcbEngine3D` ONLY while the 3D Output view is active -> strict Single-WebGL2-Context).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Camera,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  CircuitBoard,
  Cpu,
  Eraser,
  FilePlus2,
  Layers,
  LayoutGrid,
  Maximize2,
  Moon,
  MousePointer2,
  PackagePlus,
  Palette,
  Redo2,
  RefreshCw,
  Route,
  Save,
  ScanEye,
  ShieldAlert,
  Sliders,
  Sparkles,
  Sun,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildSavedPcbBlackBoxDefinition,
  checkSavedPcbUnsupportedMcus,
  type BlackBoxDefinition,
  type SavedPcbRenderMode,
} from '../core/blackbox';
import {
  addManualPcbRoute,
  computePcbQualityMetrics,
  createBlankPcbBoard,
  cyclePcbTraceShape,
  DEFAULT_MEANDER_SPEC,
  getPcbFabSpec,
  getPcbTraceShapeLabel,
  PCB_MATERIAL_SPECS,
  PCB_MEANDER_STYLE_ORDER,
  PCB_TRACE_SHAPE_ORDER,
  type PcbBoardDocument,
  type PcbFootprint,
  type PcbLayer,
  type PcbMeanderSpec,
  type PcbSoldermaskColor,
  type PcbTraceShapeMode,
} from '../core/pcb';
import {
  computePcbNetAutoLengthMm,
  computePcbTraceAutoLengthMm,
  DEFAULT_WIRE_MATERIAL,
} from '../core/wirePhysics';
import { PcbEngine3D } from '../engine3d/PcbEngine3D';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { Model3DPreviewCanvas } from './Model3DPreviewCanvas';
import {
  PcbCanvas2D,
  type PcbCanvas2DHandle,
  type PcbLayerVisibility,
  type PcbManualRouteSegmentRun,
  type PcbTool2D,
} from './PcbCanvas2D';
import { PcbFabPanel } from './PcbFabPanel';
import { MiniPcbOrientationDiagram } from './PcbOrientationGraphics';
import {
  PcbPartsLibraryModal,
  type PcbLibraryModalTab,
} from './PcbPartsLibraryModal';
import { WireDatasheetModal } from './WireDatasheetModal';
import { WorkspaceBottomBar } from './WorkspaceBottomBar';

type PcbSubTab = '2d' | '3d';
type PcbCameraPreset = 'hero' | 'top' | 'bottom' | 'side';

const SOLDERMASK_SWATCHES: Array<{
  id: PcbSoldermaskColor;
  hex: string;
  labelFa: string;
  labelEn: string;
}> = [
  { id: 'green', hex: '#0e6b3d', labelFa: 'سبز کلاسیک', labelEn: 'Classic Green' },
  { id: 'teal', hex: '#0d7482', labelFa: 'فیروزه‌ای Arduino', labelEn: 'Arduino Teal' },
  { id: 'blue', hex: '#14449c', labelFa: 'آبی مهندسی', labelEn: 'Engineering Blue' },
  { id: 'black', hex: '#1e2430', labelFa: 'مشکی مات', labelEn: 'Matte Black' },
  { id: 'red', hex: '#a11b2a', labelFa: 'قرمز آزمایشگاهی', labelEn: 'Lab Red' },
  { id: 'purple', hex: '#5d2696', labelFa: 'بنفش OSHPark', labelEn: 'Royal Purple' },
];

const EMPTY_FALLBACK_DOC: PcbBoardDocument = createBlankPcbBoard({ widthMm: 80, heightMm: 60 });

export const PcbStudioView: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);

  const pcbDoc = useStudioStore((s) => s.pcbDoc);
  const canPcbUndo = useStudioStore((s) => s.canPcbUndo);
  const canPcbRedo = useStudioStore((s) => s.canPcbRedo);
  const benchComponentsCount = useStudioStore((s) => s.components.length);

  const initPcbForSession = useStudioStore((s) => s.initPcbForSession);
  const syncPcbFromWorkbench = useStudioStore((s) => s.syncPcbFromWorkbench);
  const newBlankPcb = useStudioStore((s) => s.newBlankPcb);
  const setPcbDocWithHistory = useStudioStore((s) => s.setPcbDocWithHistory);
  const pcbUndo = useStudioStore((s) => s.pcbUndo);
  const pcbRedo = useStudioStore((s) => s.pcbRedo);
  const pcbAutoPlace = useStudioStore((s) => s.pcbAutoPlace);
  const pcbAutoRoute = useStudioStore((s) => s.pcbAutoRoute);
  const pcbClearTraces = useStudioStore((s) => s.pcbClearTraces);
  const pcbAddPart = useStudioStore((s) => s.pcbAddPart);
  const pcbMovePart = useStudioStore((s) => s.pcbMovePart);
  const pcbMoveFootprintLabel = useStudioStore((s) => s.pcbMoveFootprintLabel);
  const pcbSetFootprintLabelHidden = useStudioStore((s) => s.pcbSetFootprintLabelHidden);
  const pcbRotatePart = useStudioStore((s) => s.pcbRotatePart);
  const pcbDeletePart = useStudioStore((s) => s.pcbDeletePart);
  const pcbCommitManualRoute = useStudioStore((s) => s.pcbCommitManualRoute);
  const pcbAddVia = useStudioStore((s) => s.pcbAddVia);
  const pcbDeleteTrace = useStudioStore((s) => s.pcbDeleteTrace);
  const pcbDeleteNetTraces = useStudioStore((s) => s.pcbDeleteNetTraces);
  const pcbFlipTraceLayer = useStudioStore((s) => s.pcbFlipTraceLayer);
  const pcbDeleteVia = useStudioStore((s) => s.pcbDeleteVia);
  const pcbSetTraceWidth = useStudioStore((s) => s.pcbSetTraceWidth);
  const pcbUpdateTraceDatasheet = useStudioStore((s) => s.pcbUpdateTraceDatasheet);
  const pcbConvertTraceToMeander = useStudioStore((s) => s.pcbConvertTraceToMeander);
  const pcbStraightenTrace = useStudioStore((s) => s.pcbStraightenTrace);
  const pcbSetNetWidthOverride = useStudioStore((s) => s.pcbSetNetWidthOverride);
  const pcbSetNetCurrentAmps = useStudioStore((s) => s.pcbSetNetCurrentAmps);
  const pcbResizeBoard = useStudioStore((s) => s.pcbResizeBoard);
  const pcbUpdateFabSpec = useStudioStore((s) => s.pcbUpdateFabSpec);
  const saveBlackBoxDefinition = useStudioStore((s) => s.saveBlackBoxDefinition);
  const exitPcbMode = useStudioStore((s) => s.exitPcbMode);
  const startPlacingDevice = useStudioStore((s) => s.startPlacingDevice);

  const setLang = useStudioStore((s) => s.setLang);
  const setTheme = useStudioStore((s) => s.setTheme);

  const t = getTranslations(lang);
  const isFa = lang === 'fa';

  useEffect(() => {
    initPcbForSession();
  }, [initPcbForSession]);

  const doc: PcbBoardDocument = pcbDoc ?? EMPTY_FALLBACK_DOC;

  const [activeTab, setActiveTab] = useState<PcbSubTab>('2d');
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [libraryModalTab, setLibraryModalTab] = useState<PcbLibraryModalTab>('parts');
  const [placingCatalogId, setPlacingCatalogId] = useState<string | null>(null);
  const [manualTraceWidthMm, setManualTraceWidthMm] = useState<number>(0.32);
  const [selectedFootprintId, setSelectedFootprintId] = useState<string | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedViaId, setSelectedViaId] = useState<string | null>(null);
  const [highlightedNetId, setHighlightedNetId] = useState<string | null>(null);
  const [focusTargetMm, setFocusTargetMm] = useState<{
    xMm: number;
    yMm: number;
    nonce: number;
  } | null>(null);
  const [activeTool, setActiveTool] = useState<PcbTool2D>('select');
  const [activeLayer, setActiveLayer] = useState<PcbLayer>('F.Cu');
  const [traceShapeMode, setTraceShapeMode] = useState<PcbTraceShapeMode>('miter45');
  const [meanderSpec, setMeanderSpec] = useState<PcbMeanderSpec>({ ...DEFAULT_MEANDER_SPEC });
  const [shapeMenuOpen, setShapeMenuOpen] = useState<boolean>(false);
  const [layers, setLayers] = useState<PcbLayerVisibility>({
    fCu: true,
    bCu: true,
    silkscreen: true,
    ratsnest: true,
  });
  const [drcOpen, setDrcOpen] = useState(false);
  const [fabDrawerOpen, setFabDrawerOpen] = useState(false);
  const [shapePopoverPos, setShapePopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [drcPopoverPos, setDrcPopoverPos] = useState<{ top: number; left: number } | null>(null);
  const [preview3dFootprint, setPreview3dFootprint] = useState<PcbFootprint | null>(null);
  const [traceDatasheetId, setTraceDatasheetId] = useState<string | null>(null);
  const pcbClipboardRef = useRef<{
    catalogId: string;
    value?: string;
    xMm: number;
    yMm: number;
    rotationDeg: 0 | 90 | 180 | 270;
    pasteCount: number;
  } | null>(null);

  // Pure 3D Output Viewer State
  const [cameraPreset, setCameraPreset] = useState<PcbCameraPreset>('hero');
  const [copperXray, setCopperXray] = useState<boolean>(false);
  const [save3dModalOpen, setSave3dModalOpen] = useState<boolean>(false);
  const [save3dName, setSave3dName] = useState<string>('');
  const [save3dRenderMode, setSave3dRenderMode] = useState<SavedPcbRenderMode>('board-3d');
  const [savedPcbDef, setSavedPcbDef] = useState<BlackBoxDefinition | null>(null);

  const canvas2dRef = useRef<PcbCanvas2DHandle | null>(null);
  const stage3dHostRef = useRef<HTMLDivElement | null>(null);
  const engine3dRef = useRef<PcbEngine3D | null>(null);
  const shapeBtnRef = useRef<HTMLButtonElement | null>(null);
  const drcBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapePopoverRef = useRef<HTMLDivElement | null>(null);
  const drcPopoverRef = useRef<HTMLDivElement | null>(null);

  const computeFixedPopoverPos = useCallback(
    (btn: HTMLButtonElement | null, popWidth: number): { top: number; left: number } => {
      if (!btn || typeof window === 'undefined') {
        return { top: 44, left: 16 };
      }
      const r = btn.getBoundingClientRect();
      const vw = window.innerWidth;
      const preferredLeft = isFa ? r.right - popWidth : r.left;
      const left = Math.max(8, Math.min(vw - popWidth - 8, preferredLeft));
      return { top: Math.round(r.bottom + 5), left: Math.round(left) };
    },
    [isFa]
  );

  // Close topbar fixed popovers on outside pointer down or window resize
  useEffect(() => {
    if (!shapeMenuOpen && !drcOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const tNode = e.target as Node | null;
      if (
        shapeMenuOpen &&
        !shapeBtnRef.current?.contains(tNode) &&
        !shapePopoverRef.current?.contains(tNode)
      ) {
        setShapeMenuOpen(false);
      }
      if (
        drcOpen &&
        !drcBtnRef.current?.contains(tNode) &&
        !drcPopoverRef.current?.contains(tNode)
      ) {
        setDrcOpen(false);
      }
    };
    const onResize = () => {
      if (shapeMenuOpen) {
        setShapePopoverPos(computeFixedPopoverPos(shapeBtnRef.current, 212));
      }
      if (drcOpen) {
        setDrcPopoverPos(computeFixedPopoverPos(drcBtnRef.current, 316));
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [computeFixedPopoverPos, drcOpen, shapeMenuOpen]);

  const hasBoard = doc.footprints.length > 0 || doc.editorMode === 'manual';
  const hasParts = doc.footprints.length > 0;

  // Global Ctrl+Z / Ctrl+Y undo/redo, P library open & Esc modal dismissal inside PCB Studio
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape') {
        if (traceDatasheetId) {
          e.preventDefault();
          setTraceDatasheetId(null);
          return;
        }
        if (libraryModalOpen) {
          e.preventDefault();
          setLibraryModalOpen(false);
          return;
        }
        if (preview3dFootprint) {
          e.preventDefault();
          setPreview3dFootprint(null);
          return;
        }
        if (shapeMenuOpen) {
          e.preventDefault();
          setShapeMenuOpen(false);
          return;
        }
        if (drcOpen) {
          e.preventDefault();
          setDrcOpen(false);
          return;
        }
      }
      if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey && hasBoard) {
        e.preventDefault();
        setActiveTab('2d');
        setLibraryModalTab('parts');
        setLibraryModalOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        pcbUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))
      ) {
        e.preventDefault();
        pcbRedo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        activeTab === '2d' &&
        !libraryModalOpen &&
        !traceDatasheetId &&
        e.code === 'KeyC'
      ) {
        const hasSelectedText = Boolean(window.getSelection?.()?.toString()?.trim());
        const selFp = doc.footprints.find((f) => f.id === selectedFootprintId);
        if (!hasSelectedText && selFp) {
          e.preventDefault();
          pcbClipboardRef.current = {
            catalogId: selFp.catalogId,
            value: selFp.value,
            xMm: selFp.xMm,
            yMm: selFp.yMm,
            rotationDeg: selFp.rotationDeg,
            pasteCount: 0,
          };
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        activeTab === '2d' &&
        !libraryModalOpen &&
        !traceDatasheetId &&
        e.code === 'KeyV'
      ) {
        const clip = pcbClipboardRef.current;
        if (clip && hasBoard) {
          e.preventDefault();
          const step = clip.pasteCount + 1;
          const margin = 4;
          const nextX = Math.max(
            margin,
            Math.min(doc.widthMm - margin, clip.xMm + 5 * step)
          );
          const nextY = Math.max(
            margin,
            Math.min(doc.heightMm - margin, clip.yMm + 5 * step)
          );
          const addedId = pcbAddPart(clip.catalogId, nextX, nextY, clip.rotationDeg, {
            value: clip.value,
          });
          if (addedId) {
            clip.pasteCount = step;
            setSelectedFootprintId(addedId);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    doc.heightMm,
    doc.widthMm,
    doc.footprints,
    drcOpen,
    hasBoard,
    libraryModalOpen,
    pcbAddPart,
    pcbRedo,
    pcbUndo,
    preview3dFootprint,
    selectedFootprintId,
    shapeMenuOpen,
    traceDatasheetId,
  ]);

  // Close 2D-only overlays cleanly when switching into pure 3D Output view (Single WebGL2 Context)
  useEffect(() => {
    if (activeTab === '3d') {
      if (preview3dFootprint) setPreview3dFootprint(null);
      if (libraryModalOpen) setLibraryModalOpen(false);
      if (traceDatasheetId) setTraceDatasheetId(null);
      if (shapeMenuOpen) setShapeMenuOpen(false);
    }
  }, [activeTab, libraryModalOpen, preview3dFootprint, shapeMenuOpen, traceDatasheetId]);

  // Mount dedicated PcbEngine3D ONLY while pure 3D Output tab is active
  useEffect(() => {
    if (activeTab !== '3d' || !hasBoard) return;
    const host = stage3dHostRef.current;
    if (!host) return;

    const engine = new PcbEngine3D();
    engine3dRef.current = engine;
    engine.mount(host, theme);
    engine.setDocument(doc);
    engine.showFullBoard();
    engine.setShowCopperXray(copperXray);
    engine.setCameraPreset(cameraPreset);

    return () => {
      engine.dispose();
      engine3dRef.current = null;
    };
    // Mount/unmount cleanly on tab switch or empty->populated transition; doc/theme/xray synced below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, hasBoard]);

  // Sync updated PCB document to 3D Output engine
  useEffect(() => {
    const engine = engine3dRef.current;
    if (!engine || activeTab !== '3d' || !hasBoard) return;
    engine.setDocument(doc);
    engine.showFullBoard();
  }, [doc, activeTab, hasBoard]);

  useEffect(() => {
    engine3dRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    engine3dRef.current?.setShowCopperXray(copperXray);
  }, [copperXray]);

  // ==================== BOARD & TOOLBAR ACTIONS ====================

  const handleSyncFromWorkbench = useCallback(() => {
    syncPcbFromWorkbench();
    setSelectedFootprintId(null);
    setSelectedTraceId(null);
    setSelectedViaId(null);
    setHighlightedNetId(null);
    setPlacingCatalogId(null);
    setPreview3dFootprint(null);
  }, [syncPcbFromWorkbench]);

  const handleNewBlankPcb = useCallback(() => {
    newBlankPcb({
      widthMm: 80,
      heightMm: 60,
      soldermask: doc.soldermask,
      thicknessMm: doc.thicknessMm,
      fabSpec: doc.fabSpec,
    });
    setActiveTab('2d');
    setSelectedFootprintId(null);
    setSelectedTraceId(null);
    setSelectedViaId(null);
    setHighlightedNetId(null);
    setPlacingCatalogId(null);
    setPreview3dFootprint(null);
  }, [doc.fabSpec, doc.soldermask, doc.thicknessMm, newBlankPcb]);

  const handleOpenLibrary = useCallback(
    (tab: PcbLibraryModalTab = 'parts') => {
      if (!hasBoard) {
        handleNewBlankPcb();
      }
      setActiveTab('2d');
      setPreview3dFootprint(null);
      setLibraryModalTab(tab);
      setLibraryModalOpen(true);
    },
    [handleNewBlankPcb, hasBoard]
  );

  const handleOptimizePcb = useCallback(() => {
    if (!hasParts) return;
    pcbAutoPlace();
  }, [hasParts, pcbAutoPlace]);

  const handleAutoRoute = useCallback(() => {
    if (!hasParts) return;
    pcbAutoRoute();
  }, [hasParts, pcbAutoRoute]);

  const handleClearTraces = useCallback(() => {
    pcbClearTraces();
    setSelectedTraceId(null);
    setSelectedViaId(null);
  }, [pcbClearTraces]);

  const handleToggleGndPour = useCallback(() => {
    pcbUpdateFabSpec({ showGndPour: !doc.showGndPour });
  }, [doc.showGndPour, pcbUpdateFabSpec]);

  const handleSetSoldermask = useCallback(
    (color: PcbSoldermaskColor) => {
      pcbUpdateFabSpec({ soldermask: color });
    },
    [pcbUpdateFabSpec]
  );

  const handleMoveFootprint = useCallback(
    (footprintId: string, xMm: number, yMm: number) => {
      pcbMovePart(footprintId, xMm, yMm, true);
    },
    [pcbMovePart]
  );

  const handleMoveVia = useCallback(
    (viaId: string, xMm: number, yMm: number) => {
      const nextVias = doc.vias.map((v) =>
        v.id === viaId
          ? {
              ...v,
              xMm: Number(Math.max(1.5, Math.min(doc.widthMm - 1.5, xMm)).toFixed(2)),
              yMm: Number(Math.max(1.5, Math.min(doc.heightMm - 1.5, yMm)).toFixed(2)),
            }
          : v
      );
      setPcbDocWithHistory({ ...doc, vias: nextVias }, true);
    },
    [doc, setPcbDocWithHistory]
  );

  const handleRotateFootprint = useCallback(
    (footprintId: string, dir: 'cw' | 'ccw' = 'cw') => {
      pcbRotatePart(footprintId, dir, true);
    },
    [pcbRotatePart]
  );

  const handlePlacePart = useCallback(
    (catalogId: string, xMm: number, yMm: number, rot: 0 | 90 | 180 | 270) => {
      const addedId = pcbAddPart(catalogId, xMm, yMm, rot);
      if (addedId) {
        setSelectedFootprintId(addedId);
        setSelectedTraceId(null);
        setSelectedViaId(null);
      }
    },
    [pcbAddPart]
  );

  const handleCommitRoute = useCallback(
    (
      netId: string,
      segments: PcbManualRouteSegmentRun[],
      viasMm: Array<{ x: number; y: number }>
    ) => {
      setPcbDocWithHistory(addManualPcbRoute(doc, netId, segments, viasMm), true);
    },
    [doc, setPcbDocWithHistory]
  );

  const handleApplyIpcToNet = useCallback(
    (netId: string, widthMm: number, currentAmps: number) => {
      pcbSetNetWidthOverride(netId, widthMm);
      pcbSetNetCurrentAmps(netId, currentAmps);
      setManualTraceWidthMm(widthMm);
    },
    [pcbSetNetCurrentAmps, pcbSetNetWidthOverride]
  );

  const handleFocusDrcViolation = useCallback((xMm: number, yMm: number) => {
    setActiveTab('2d');
    setDrcOpen(false);
    setFocusTargetMm({ xMm, yMm, nonce: Date.now() });
  }, []);

  const handleToggleLayerVis = useCallback((key: keyof PcbLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSelectCopperLayer = useCallback(
    (layer: PcbLayer) => {
      if (canvas2dRef.current) {
        canvas2dRef.current.switchLayerWithAutoVia(layer);
      } else {
        setActiveLayer(layer);
        if (layer === 'F.Cu' && !layers.fCu) handleToggleLayerVis('fCu');
        if (layer === 'B.Cu' && !layers.bCu) handleToggleLayerVis('bCu');
      }
    },
    [handleToggleLayerVis, layers.bCu, layers.fCu]
  );

  const handleSelectCameraPreset = useCallback((preset: PcbCameraPreset) => {
    setCameraPreset(preset);
    engine3dRef.current?.setCameraPreset(preset);
  }, []);

  const handleSave3dPng = useCallback(() => {
    const dataUrl = engine3dRef.current?.capturePngDataUrl();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `circuitloft-pcb-3d-${Math.round(doc.widthMm)}x${Math.round(doc.heightMm)}mm.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, [doc.heightMm, doc.widthMm]);

  const handleOpenSave3dModal = useCallback(() => {
    const defaultName =
      doc.boardName?.trim() ||
      (isFa
        ? `برد ${Math.round(doc.widthMm)}×${Math.round(doc.heightMm)}`
        : `PCB ${Math.round(doc.widthMm)}x${Math.round(doc.heightMm)}`);
    setSave3dName(defaultName);
    setSave3dRenderMode('board-3d');
    setSavedPcbDef(null);
    setSave3dModalOpen(true);
  }, [doc.boardName, doc.heightMm, doc.widthMm, isFa]);

  const save3dMcuCheck = useMemo(() => checkSavedPcbUnsupportedMcus(doc), [doc]);

  const previewSavedPcbDef = useMemo(
    () =>
      save3dModalOpen && !save3dMcuCheck.blocked
        ? buildSavedPcbBlackBoxDefinition({
            name: save3dName || doc.boardName || 'Custom PCB',
            doc,
            renderMode: save3dRenderMode,
            sourceComponents: useStudioStore.getState().components,
          })
        : null,
    [doc, save3dMcuCheck.blocked, save3dModalOpen, save3dName, save3dRenderMode]
  );

  const handleConfirmSave3d = useCallback(() => {
    if (save3dMcuCheck.blocked) return;
    const trimmed = save3dName.trim();
    if (!trimmed) return;
    const def = buildSavedPcbBlackBoxDefinition({
      name: trimmed,
      doc,
      renderMode: save3dRenderMode,
      sourceComponents: useStudioStore.getState().components,
    });
    const saved = saveBlackBoxDefinition(def);
    setSavedPcbDef(saved);
  }, [doc, save3dMcuCheck.blocked, save3dName, save3dRenderMode, saveBlackBoxDefinition]);

  const handleGoTo3dAndPlace = useCallback(() => {
    if (!savedPcbDef) return;
    const targetId = savedPcbDef.id;
    setSave3dModalOpen(false);
    exitPcbMode();
    startPlacingDevice(targetId);
  }, [exitPcbMode, savedPcbDef, startPlacingDevice]);

  const drcErrors = useMemo(
    () => doc.drcViolations.filter((v) => v.severity === 'error'),
    [doc.drcViolations]
  );
  const drcWarnings = useMemo(
    () => doc.drcViolations.filter((v) => v.severity === 'warning'),
    [doc.drcViolations]
  );

  const selectedFootprint = useMemo(
    () => doc.footprints.find((f) => f.id === selectedFootprintId) ?? null,
    [doc.footprints, selectedFootprintId]
  );
  const selectedTrace = useMemo(
    () => doc.traces.find((tr) => tr.id === selectedTraceId) ?? null,
    [doc.traces, selectedTraceId]
  );
  const selectedVia = useMemo(
    () => doc.vias.find((v) => v.id === selectedViaId) ?? null,
    [doc.vias, selectedViaId]
  );
  const fabSpec = useMemo(() => getPcbFabSpec(doc), [doc]);
  const fabMatMeta = PCB_MATERIAL_SPECS[fabSpec.material];
  const quality = useMemo(() => computePcbQualityMetrics(doc), [doc]);

  return (
    <div
      className={`vc-pcb-shell ${theme === 'light' ? 'light' : 'dark'}`}
      data-testid="pcb-studio-view"
    >
      {/* ==================== ORCAD / PSPICE-STYLE SLIM SINGLE-ROW PCB TOPBAR (~40px) ==================== */}
      <header
        className={`vc-slim-cad-bar vc-pcb-slim-bar ${activeTab === '3d' ? 'vc-pcb-3d-topbar' : ''}`}
        role="banner"
        data-testid="pcb-single-topbar"
      >
        {activeTab === '3d' ? (
          /* ==================== DEDICATED 3D OUTPUT TOPBAR (4 CLEAN BOXES: COLOR&VIEW, X-RAY, PHOTO, SAVE-TO-3D) ==================== */
          <>
            {/* BOX 1: Color & View (Soldermask Swatches + Camera Presets) */}
            <div className="vc-pcb-3d-box" data-testid="pcb-3d-box-color-view">
              <span className="vc-pcb-3d-box-label">
                <Palette size={12} />
                <span>{isFa ? 'رنگ و نما' : 'Color & View'}</span>
              </span>
              <div
                className="vc-pcb-mask-swatches"
                role="radiogroup"
                aria-label={t.pcbSoldermask}
                data-testid="pcb-3d-soldermask-swatches"
              >
                {SOLDERMASK_SWATCHES.map((sw) => (
                  <button
                    key={`3d-mask-${sw.id}`}
                    type="button"
                    role="radio"
                    aria-checked={doc.soldermask === sw.id}
                    className={`vc-pcb-mask-dot ${doc.soldermask === sw.id ? 'active' : ''}`}
                    style={{ backgroundColor: sw.hex }}
                    onClick={() => handleSetSoldermask(sw.id)}
                    title={`${t.pcbSoldermask}: ${isFa ? sw.labelFa : sw.labelEn}`}
                    aria-label={sw.labelEn}
                  />
                ))}
              </div>
              <span className="vc-pcb-3d-box-sep" />
              {(
                [
                  { id: 'hero', label: t.pcbCamHero },
                  { id: 'top', label: t.pcbCamTop },
                  { id: 'bottom', label: t.pcbCamBottom },
                  { id: 'side', label: t.pcbCamSide },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  className={`vc-slim-btn ${cameraPreset === cam.id ? 'active' : ''}`}
                  onClick={() => handleSelectCameraPreset(cam.id)}
                  data-testid={`pcb-cam-${cam.id}`}
                >
                  <span>{cam.label}</span>
                </button>
              ))}
            </div>

            {/* BOX 2: Copper X-Ray */}
            <div className="vc-pcb-3d-box" data-testid="pcb-3d-box-xray">
              <button
                type="button"
                className={`vc-slim-btn ${copperXray ? 'active' : ''}`}
                aria-pressed={copperXray}
                onClick={() => setCopperXray((v) => !v)}
                title={t.pcbCopperXray}
                data-testid="pcb-xray-btn"
              >
                <ScanEye size={13} style={{ color: '#34d399' }} />
                <span>{isFa ? 'ایکس‌ری مس' : 'X-Ray'}</span>
              </button>
            </div>

            {/* BOX 3: Photo / PNG Screenshot */}
            <div className="vc-pcb-3d-box" data-testid="pcb-3d-box-photo">
              <button
                type="button"
                className="vc-slim-btn"
                onClick={handleSave3dPng}
                title={isFa ? 'گرفتن عکس PNG از برد سه‌بعدی' : 'Capture 3D PCB PNG Photo'}
                data-testid="pcb-3d-save-png-btn"
              >
                <Camera size={13} style={{ color: '#38bdf8' }} />
                <span>{isFa ? 'عکس PNG' : 'Photo'}</span>
              </button>
            </div>

            {/* BOX 4: Save Board to 3D Workbench Library */}
            <div className="vc-pcb-3d-box" data-testid="pcb-3d-box-save">
              <button
                type="button"
                className={`vc-slim-btn vc-pcb-3d-save-btn ${save3dMcuCheck.blocked ? 'is-mcu-blocked' : ''}`}
                disabled={!hasBoard}
                onClick={handleOpenSave3dModal}
                title={
                  save3dMcuCheck.blocked
                    ? isFa
                      ? save3dMcuCheck.reasonFa
                      : save3dMcuCheck.reasonEn
                    : isFa
                      ? 'ذخیره این برد PCB برای استفاده مستقیم در بردبورد سه‌بعدی'
                      : 'Save this PCB board for direct use on the 3D breadboard'
                }
                data-testid="pcb-3d-save-module-btn"
              >
                {save3dMcuCheck.blocked ? <ShieldAlert size={13} /> : <Save size={13} />}
                <span>{isFa ? 'ذخیره در ۳بعدی' : 'Save to 3D'}</span>
              </button>
            </div>

            {/* END GROUP: Back to 2D Editor + Theme + Lang */}
            <div className="vc-slim-group vc-slim-end-group">
              <button
                type="button"
                className="vc-slim-btn vc-slim-cta-3d active"
                onClick={() => setActiveTab('2d')}
                data-testid="pcb-3d-back-2d-btn"
              >
                <ArrowLeft size={13} />
                <span>{isFa ? 'بازگشت به ۲بعدی' : 'Back to 2D'}</span>
              </button>

              <button
                type="button"
                className="vc-slim-icon-btn"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                title={theme === 'dark' ? t.themeLight : t.themeDark}
                aria-label="Toggle Theme"
                data-testid="pcb-theme-toggle"
              >
                {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
              </button>
              <button
                type="button"
                className="vc-slim-icon-btn eng-ltr"
                style={{ width: 'auto', paddingInline: 5, fontSize: 10, fontWeight: 800 }}
                onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
                data-testid="pcb-lang-toggle"
              >
                {lang === 'fa' ? 'EN' : 'FA'}
              </button>
            </div>
          </>
        ) : (
          /* ==================== 2D PCB LAYOUT TOPBAR ==================== */
          <>
        {/* GROUP 1: Sync Bench | Blank PCB | Undo / Redo */}
        <div className="vc-slim-group">
          <button
            type="button"
            className="vc-slim-btn"
            onClick={handleSyncFromWorkbench}
            title={t.pcbSyncFromBench}
            data-testid="pcb-sync-btn"
          >
            <RefreshCw size={12.5} style={{ color: '#38bdf8' }} />
            <span>{isFa ? 'همگام' : 'Sync'}</span>
          </button>

          <button
            type="button"
            className="vc-slim-btn"
            onClick={handleNewBlankPcb}
            title={isFa ? 'ساخت برد PCB خالی' : 'Create Blank PCB'}
            data-testid="pcb-new-blank-btn"
          >
            <FilePlus2 size={12.5} style={{ color: '#a78bfa' }} />
            <span>{isFa ? 'خالی' : 'Blank'}</span>
          </button>

          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!canPcbUndo}
            onClick={() => pcbUndo()}
            title={isFa ? 'بازگشت (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
            aria-label="PCB Undo"
            data-testid="pcb-undo-btn"
          >
            <Undo2 size={12.5} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!canPcbRedo}
            onClick={() => pcbRedo()}
            title={isFa ? 'تکرار (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
            aria-label="PCB Redo"
            data-testid="pcb-redo-btn"
          >
            <Redo2 size={12.5} />
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 2: Prominent PCB Parts & Elements Library Modal Trigger */}
        <div className="vc-slim-group">
          <button
            type="button"
            className={`vc-slim-btn vc-slim-cta-accent ${libraryModalOpen ? 'active' : ''}`}
            onClick={() => handleOpenLibrary('parts')}
            title={isFa ? 'انتخاب قطعات PCB، عناصر برد و تنظیمات ساخت (P)' : 'Pick PCB Parts, Elements & Fab (P)'}
            data-testid="pcb-open-library-btn"
          >
            <PackagePlus size={12.5} />
            <span>{isFa ? 'قطعات PCB' : 'PCB Parts'}</span>
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 3: Quick Tools (Select | Route | Shape | Via | Auto-Place | Auto-Route | Clear) */}
        <div className="vc-slim-group">
          <button
            type="button"
            className={`vc-slim-btn ${activeTool === 'select' && activeTab === '2d' ? 'active' : ''}`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => {
              setPlacingCatalogId(null);
              setActiveTool('select');
            }}
            title={`${t.pcbToolSelect} (S)`}
            data-testid="pcb-tool-select"
          >
            <MousePointer2 size={12.5} />
            <span>{isFa ? 'انتخاب' : 'Select'}</span>
            <kbd className="vc-slim-kbd eng-ltr">S</kbd>
          </button>

          <button
            ref={shapeBtnRef}
            type="button"
            className={`vc-slim-btn ${activeTool === 'route' && activeTab === '2d' ? 'active' : ''} ${
              traceShapeMode === 'meander' ? 'meander-active' : ''
            }`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => {
              setPlacingCatalogId(null);
              const nextOpen = activeTool !== 'route' ? true : !shapeMenuOpen;
              setActiveTool('route');
              if (nextOpen) {
                setShapePopoverPos(computeFixedPopoverPos(shapeBtnRef.current, 212));
                setDrcOpen(false);
              }
              setShapeMenuOpen(nextOpen);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setPlacingCatalogId(null);
              setActiveTool('route');
              setTraceShapeMode((cur) => cyclePcbTraceShape(cur));
            }}
            aria-expanded={shapeMenuOpen}
            title={
              isFa
                ? `${t.pcbToolRoute} (W) · ${getPcbTraceShapeLabel(traceShapeMode, lang).full} (Shift+Space تغییر سریع)`
                : `${t.pcbToolRoute} (W) · ${getPcbTraceShapeLabel(traceShapeMode, lang).full} (Shift+Space cycle)`
            }
            data-testid="pcb-tool-route"
          >
            <Route size={12.5} style={{ color: traceShapeMode === 'meander' ? '#fbbf24' : '#ef4444' }} />
            <span>{isFa ? 'مسیر دستی' : 'Manual Route'}</span>
            <kbd className="vc-slim-kbd eng-ltr">W</kbd>
            <ChevronDown
              size={10.5}
              style={{
                opacity: 0.72,
                transform: shapeMenuOpen ? 'rotate(180deg)' : undefined,
                transition: 'transform 0.14s ease',
              }}
            />
          </button>

          <button
            type="button"
            className={`vc-slim-btn ${activeTool === 'via' && activeTab === '2d' ? 'active' : ''}`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => {
              setPlacingCatalogId(null);
              setActiveTool('via');
            }}
            title={isFa ? 'ویا (V)' : 'Via (V)'}
            data-testid="pcb-tool-via"
          >
            <CircleDot size={13} style={{ color: '#facc15' }} />
            <span>{isFa ? 'ویا' : 'Via'}</span>
            <kbd className="vc-slim-kbd eng-ltr">V</kbd>
          </button>

          <button
            type="button"
            className="vc-slim-btn"
            disabled={!hasParts}
            onClick={handleOptimizePcb}
            title={t.pcbAutoPlace}
            data-testid="pcb-autoplace-btn"
          >
            <LayoutGrid size={12.5} style={{ color: '#38bdf8' }} />
            <span>{isFa ? 'چیدمان' : 'Place'}</span>
          </button>

          <button
            type="button"
            className="vc-slim-btn"
            disabled={!hasParts}
            onClick={handleAutoRoute}
            title={t.pcbAutoRoute}
            data-testid="pcb-autoroute-btn"
          >
            <Sparkles size={12.5} style={{ color: '#34d399' }} />
            <span>{isFa ? 'مسیریابی خودکار' : 'Auto-Route'}</span>
          </button>

          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!hasBoard || doc.traces.length === 0}
            onClick={handleClearTraces}
            title={isFa ? 'پاک‌کردن مسیرها' : 'Clear Traces'}
            aria-label="Clear Traces"
            data-testid="pcb-clear-traces-btn"
          >
            <Eraser size={13} style={{ color: '#fbbf24' }} />
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 4: Quick Layer Toggles (F.Cu / B.Cu / Silk / Ratsnest / GND Pour) + Live DRC */}
        <div className="vc-slim-group">
          <button
            type="button"
            className={`vc-slim-layer-pill fcu ${layers.fCu ? 'visible' : 'hidden'} ${
              activeLayer === 'F.Cu' ? 'active-draw' : ''
            }`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => handleSelectCopperLayer('F.Cu')}
            onDoubleClick={() => handleToggleLayerVis('fCu')}
            title={isFa ? 'لایه مس رو (دابل‌کلیک برای مخفی‌سازی)' : 'Top Copper F.Cu (double-click to toggle visibility)'}
            data-testid="pcb-layer-fcu"
          >
            <span className="vc-pcb-layer-dot" style={{ background: '#ef4444' }} />
            <span className="eng-ltr">F.Cu</span>
            <span
              className="vc-pcb-layer-eye"
              role="checkbox"
              aria-checked={layers.fCu}
              onClick={(ev) => {
                ev.stopPropagation();
                handleToggleLayerVis('fCu');
              }}
            >
              {layers.fCu ? '●' : '○'}
            </span>
          </button>

          <button
            type="button"
            className={`vc-slim-layer-pill bcu ${layers.bCu ? 'visible' : 'hidden'} ${
              activeLayer === 'B.Cu' ? 'active-draw' : ''
            }`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => handleSelectCopperLayer('B.Cu')}
            onDoubleClick={() => handleToggleLayerVis('bCu')}
            title={isFa ? 'لایه مس زیر (دابل‌کلیک برای مخفی‌سازی)' : 'Bottom Copper B.Cu (double-click to toggle visibility)'}
            data-testid="pcb-layer-bcu"
          >
            <span className="vc-pcb-layer-dot" style={{ background: '#38bdf8' }} />
            <span className="eng-ltr">B.Cu</span>
            <span
              className="vc-pcb-layer-eye"
              role="checkbox"
              aria-checked={layers.bCu}
              onClick={(ev) => {
                ev.stopPropagation();
                handleToggleLayerVis('bCu');
              }}
            >
              {layers.bCu ? '●' : '○'}
            </span>
          </button>

          <button
            type="button"
            className={`vc-slim-layer-pill ${layers.silkscreen ? 'visible' : 'hidden'}`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => handleToggleLayerVis('silkscreen')}
            data-testid="pcb-layer-silk"
          >
            <span className="vc-pcb-layer-dot" style={{ background: '#f8fafc' }} />
            <span>{isFa ? 'سیلک' : 'Silk'}</span>
          </button>

          <button
            type="button"
            className={`vc-slim-layer-pill ${layers.ratsnest ? 'visible' : 'hidden'}`}
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => handleToggleLayerVis('ratsnest')}
            data-testid="pcb-layer-ratsnest"
          >
            <span className="vc-pcb-layer-dot" style={{ background: '#fbbf24' }} />
            <span>{isFa ? 'راهنما' : 'Rats'}</span>
          </button>

          <button
            type="button"
            className={`vc-slim-layer-pill ${doc.showGndPour ? 'visible active-pour' : 'hidden'}`}
            disabled={!hasBoard}
            onClick={handleToggleGndPour}
            aria-pressed={doc.showGndPour}
            title={t.pcbGndPour}
            data-testid="pcb-gnd-pour-btn"
          >
            <Layers size={11} style={{ color: '#34d399' }} />
            <span className="eng-ltr">GND</span>
          </button>

          <button
            ref={drcBtnRef}
            type="button"
            className={`vc-pcb-drc-badge ${
              drcErrors.length > 0
                ? 'error'
                : drcWarnings.length > 0
                  ? 'warn'
                  : 'clean'
            }`}
            onClick={() => {
              if (!drcOpen) {
                setDrcPopoverPos(computeFixedPopoverPos(drcBtnRef.current, 316));
                setShapeMenuOpen(false);
              }
              setDrcOpen((v) => !v);
            }}
            data-testid="pcb-drc-badge"
          >
            {drcErrors.length > 0 ? (
              <ShieldAlert size={12} />
            ) : drcWarnings.length > 0 ? (
              <AlertTriangle size={12} />
            ) : (
              <CheckCircle2 size={12} />
            )}
            <span>
              {drcErrors.length > 0
                ? `${drcErrors.length} DRC`
                : drcWarnings.length > 0
                  ? `${drcWarnings.length} ${isFa ? 'هشدار' : 'Warn'}`
                  : 'DRC'}
            </span>
            {hasBoard && (
              <span className="vc-pcb-drc-nets eng-ltr">
                {doc.routedNetCount}/{doc.totalRoutableNets}
              </span>
            )}
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 5: Zoom (+ / - / Fit) + Pure 3D Output CTA + Theme / Lang */}
        <div className="vc-slim-group vc-slim-end-group">
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => canvas2dRef.current?.zoomIn()}
            title={isFa ? 'بزرگ‌نمایی (+)' : 'Zoom In (+)'}
            aria-label="Zoom In"
            data-testid="pcb-zoom-in-btn"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => canvas2dRef.current?.zoomOut()}
            title={isFa ? 'کوچک‌نمایی (−)' : 'Zoom Out (−)'}
            aria-label="Zoom Out"
            data-testid="pcb-zoom-out-btn"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!hasBoard || activeTab !== '2d'}
            onClick={() => canvas2dRef.current?.fitBoard()}
            title={isFa ? 'تنظیم نما (F)' : 'Fit Board (F)'}
            aria-label="Fit Board"
            data-testid="pcb-zoom-fit-btn"
          >
            <Maximize2 size={13} />
          </button>

          <button
            type="button"
            className={`vc-slim-btn ${fabDrawerOpen ? 'active' : ''}`}
            disabled={!hasBoard}
            onClick={() => setFabDrawerOpen((v) => !v)}
            title={isFa ? 'مشخصات برد، ابعاد، ضخامت مس و IPC-2221' : 'Board Size, Substrate, Copper Weight & Fab Spec'}
            data-testid="pcb-fab-drawer-btn"
          >
            <Sliders size={12.5} style={{ color: '#a78bfa' }} />
            <span>{isFa ? 'برد و ساخت' : 'Fab Spec'}</span>
          </button>

          <button
            type="button"
            className="vc-slim-btn vc-slim-cta-3d"
            disabled={!hasBoard}
            onClick={() => setActiveTab('3d')}
            data-testid="pcb-tab-3d"
          >
            <Sparkles size={13} />
            <span>{t.pcbTab3D}</span>
          </button>

          <button
            type="button"
            className="vc-slim-icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? t.themeLight : t.themeDark}
            aria-label="Toggle Theme"
            data-testid="pcb-theme-toggle"
          >
            {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn eng-ltr"
            style={{ width: 'auto', paddingInline: 5, fontSize: 10, fontWeight: 800 }}
            onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
            data-testid="pcb-lang-toggle"
          >
            {lang === 'fa' ? 'EN' : 'FA'}
          </button>
        </div>
          </>
        )}
      </header>

      {/* ==================== MAIN WORKSPACE STAGE (100% UNOBSTRUCTED, ZERO FLOATING BOXES) ==================== */}
      <div className="vc-pcb-body">
        {!hasBoard ? (
          /* CLEAN EMPTY-BOARD STARTER (NO SAMPLE BOARDS CLUTTER) */
          <div className="vc-pcb-empty-stage" data-testid="pcb-empty-starter">
            <div className="vc-pcb-empty-card">
              <div className="vc-pcb-empty-icon">
                <CircuitBoard size={30} />
              </div>
              <h2>{isFa ? 'محیط طراحی PCB دو‌لایه' : '2-Layer Commercial PCB Designer'}</h2>
              <p>
                {isFa
                  ? 'مدار بردبورد ۳بعدی خود را مستقیماً به PCB تبدیل کنید یا یک برد خالی حرفه‌ای از صفر طراحی نمایید.'
                  : 'Sync your 3D breadboard circuit directly to PCB or start a blank commercial 2-layer PCB from scratch.'}
              </p>

              <div className="vc-pcb-empty-actions">
                <button
                  type="button"
                  className="vc-pcb-sample-card blank-hero"
                  onClick={() => {
                    handleNewBlankPcb();
                    setLibraryModalTab('parts');
                    setLibraryModalOpen(true);
                  }}
                  data-testid="pcb-empty-new-blank-btn"
                >
                  <div className="vc-pcb-sample-head">
                    <FilePlus2 size={16} style={{ color: '#a855f7' }} />
                    <strong>
                      {isFa
                        ? 'طراحی دستی PCB خالی (از صفر)'
                        : 'Design Blank Commercial PCB'}
                    </strong>
                  </div>
                  <span className="vc-pcb-sample-meta eng-ltr">
                    FR-4 / MCPCB / Rogers · ENIG / HASL · IPC-2221
                  </span>
                  <span className="vc-pcb-sample-desc">
                    {isFa
                      ? 'ابعاد، جنس برد، وزن مس و قطعات واقعی را انتخاب کرده و مسیرکشی ۲لایه انجام دهید.'
                      : 'Choose board size, substrate, copper weight & real footprints, and route 2-layer traces.'}
                  </span>
                </button>

                <button
                  type="button"
                  className="vc-pcb-sample-card"
                  disabled={benchComponentsCount === 0}
                  onClick={handleSyncFromWorkbench}
                  data-testid="pcb-empty-sync-btn"
                >
                  <div className="vc-pcb-sample-head">
                    <RefreshCw size={16} style={{ color: '#38bdf8' }} />
                    <strong>
                      {isFa ? 'همگام‌سازی از بردبورد ۳بعدی' : 'Sync from 3D Breadboard'}
                    </strong>
                  </div>
                  <span className="vc-pcb-sample-meta">
                    {benchComponentsCount > 0 ? (
                      <>
                        <span className="eng-ltr-inline">{benchComponentsCount}</span>{' '}
                        {isFa
                          ? 'قطعه آماده روی بردبورد'
                          : benchComponentsCount === 1
                            ? 'part ready on bench'
                            : 'parts ready on bench'}
                      </>
                    ) : isFa ? (
                      'بردبورد فعلاً خالی است'
                    ) : (
                      'Workbench is currently empty'
                    )}
                  </span>
                  <span className="vc-pcb-sample-desc">
                    {isFa
                      ? 'تبدیل خودکار کل مدار بردبورد به فوترپرینت واقعی PCB، چیدمان هوشمند و مسیریابی.'
                      : 'Convert your entire 3D breadboard circuit into real PCB footprints and routed traces.'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : activeTab === '2d' ? (
          /* ==================== 2D PCB LAYOUT WORKSPACE (100% UNOBSTRUCTED CANVAS) ==================== */
          <main className="vc-pcb-stage-col" style={{ position: 'relative' }}>
            <PcbCanvas2D
              doc={doc}
              lang={lang}
              theme={theme}
              actionRef={canvas2dRef}
              selectedFootprintId={selectedFootprintId}
              selectedTraceId={selectedTraceId}
              selectedViaId={selectedViaId}
              highlightedNetId={highlightedNetId}
              activeTool={activeTool}
              activeLayer={activeLayer}
              traceShapeMode={traceShapeMode}
              meanderSpec={meanderSpec}
              layers={layers}
              placingCatalogId={placingCatalogId}
              manualTraceWidthMm={manualTraceWidthMm}
              focusTargetMm={focusTargetMm}
              onSelectFootprint={setSelectedFootprintId}
              onSelectTrace={setSelectedTraceId}
              onSelectVia={setSelectedViaId}
              onHighlightNet={setHighlightedNetId}
              onChangeTool={setActiveTool}
              onChangeLayer={setActiveLayer}
              onChangeTraceShapeMode={setTraceShapeMode}
              onChangeMeanderSpec={setMeanderSpec}
              onChangeManualTraceWidth={setManualTraceWidthMm}
              onToggleLayerVis={handleToggleLayerVis}
              onMoveFootprint={handleMoveFootprint}
              onMoveFootprintLabel={pcbMoveFootprintLabel}
              onSetFootprintLabelHidden={pcbSetFootprintLabelHidden}
              onMoveVia={handleMoveVia}
              onRotateFootprint={handleRotateFootprint}
              onDeleteFootprint={pcbDeletePart}
              onDeleteTrace={pcbDeleteTrace}
              onDeleteNetTraces={pcbDeleteNetTraces}
              onDeleteVia={pcbDeleteVia}
              onFlipTraceLayer={pcbFlipTraceLayer}
              onChangeTraceWidth={(traceId, wMm) => pcbSetTraceWidth(traceId, wMm, true)}
              onOpenTraceDatasheet={setTraceDatasheetId}
              onConvertTraceToMeander={(traceId, patch, targetLen) => {
                const res = pcbConvertTraceToMeander(traceId, patch, targetLen);
                if (res) setSelectedTraceId(res.traceId);
                return res;
              }}
              onStraightenTrace={(traceId) => {
                const nextId = pcbStraightenTrace(traceId);
                if (nextId) setSelectedTraceId(nextId);
              }}
              onAutoRoute={handleAutoRoute}
              onPreviewFootprint3D={(fp) => setPreview3dFootprint(fp)}
              onAddVia={pcbAddVia}
              onPlacePart={handlePlacePart}
              onCancelPlacePart={() => setPlacingCatalogId(null)}
              onCommitRoute={handleCommitRoute}
              onCommitManualRoute={pcbCommitManualRoute}
            />

            {/* Direct Board & Fab Spec Drawer (accessible in 1 click without opening Parts Library) */}
            {fabDrawerOpen && hasBoard && (
              <aside
                className="vc-pcb-fab-drawer vc-scroll"
                role="complementary"
                aria-label={isFa ? 'مشخصات برد و ساخت PCB' : 'Board & Fab Spec'}
                data-testid="pcb-fab-drawer"
              >
                <div className="vc-pcb-fab-drawer-head">
                  <div className="vc-pcb-panel-title">
                    <Sliders size={13} style={{ color: '#a78bfa' }} />
                    <span>{isFa ? 'مشخصات برد و ساخت (Fab Spec)' : 'Board & Fab Spec'}</span>
                  </div>
                  <button
                    type="button"
                    className="vc-btn vc-btn-icon"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setFabDrawerOpen(false)}
                    aria-label={isFa ? 'بستن مشخصات برد' : 'Close Fab Spec'}
                    data-testid="pcb-fab-drawer-close"
                  >
                    <X size={12} />
                  </button>
                </div>
                <PcbFabPanel
                  doc={doc}
                  lang={lang}
                  highlightedNetId={highlightedNetId}
                  manualTraceWidthMm={manualTraceWidthMm}
                  onChangeManualTraceWidth={setManualTraceWidthMm}
                  onResizeBoard={pcbResizeBoard}
                  onUpdateFabSpec={pcbUpdateFabSpec}
                  onApplyWidthToNet={handleApplyIpcToNet}
                />
              </aside>
            )}

            {/* On-Demand Right-Click 3D Footprint Preview & Pinout Card */}
            {preview3dFootprint && (
              <div
                className="vc-pcb-fp-3d-popover"
                role="dialog"
                aria-label="3D Footprint Preview"
                data-testid="pcb-footprint-3d-popover"
              >
                <div className="vc-pcb-fp-3d-pop-head">
                  <div className="vc-pcb-panel-title">
                    <Box size={13} style={{ color: '#38bdf8' }} />
                    <span className="eng-ltr">
                      {preview3dFootprint.designator} · {preview3dFootprint.partNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="vc-btn vc-btn-icon"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setPreview3dFootprint(null)}
                    aria-label="Close 3D preview"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="vc-pcb-fp-3d-pop-stage">
                  <div className="vc-pcb-fp-3d-pop-canvas">
                    <Model3DPreviewCanvas
                      catalogId={preview3dFootprint.catalogId}
                      partNumber={preview3dFootprint.partNumber}
                      glbPath={preview3dFootprint.glbPath}
                      theme={theme}
                    />
                  </div>
                  <div className="vc-pcb-fp-3d-pop-pinout">
                    <MiniPcbOrientationDiagram fp={preview3dFootprint} />
                  </div>
                </div>
              </div>
            )}
          </main>
        ) : (
          /* ==================== PURE 3D OUTPUT VIEWER (FULL-SCREEN FINISHED BOARD, ZERO FLOATING BARS) ==================== */
          <main className="vc-pcb-3d-stage-col vc-pcb-3d-pure-output" data-testid="pcb-3d-pure-output">
            <div className="vc-pcb-3d-canvas-wrap">
              <div
                ref={stage3dHostRef}
                className="vc-pcb-3d-canvas-host"
                data-testid="pcb-3d-canvas-host"
              />
            </div>
          </main>
        )}
      </div>

      {/* SHARED BOTTOM DOCUMENT TABS & PCB TELEMETRY STATUS BAR */}
      <WorkspaceBottomBar
        activeMode="pcb"
        statusText={
          !hasBoard
            ? isFa
              ? 'آماده (همگام‌سازی یا ساخت PCB خالی)'
              : 'Ready (Sync Bench or Blank PCB)'
            : selectedFootprint
              ? `${selectedFootprint.designator} · ${selectedFootprint.packageName} · ${selectedFootprint.rotationDeg}°`
              : selectedTrace
                ? `${selectedTrace.netId} · ${selectedTrace.layer} · ${selectedTrace.widthMm.toFixed(2)} mm`
                : selectedVia
                  ? `VIA · ${selectedVia.netId}`
                  : drcErrors.length > 0
                    ? isFa
                      ? `${drcErrors.length} خطای DRC`
                      : `${drcErrors.length} DRC Errors`
                    : `${t.pcbDrcClean} (${doc.routedNetCount}/${doc.totalRoutableNets})`
        }
        statusKind={!hasBoard ? 'ready' : drcErrors.length > 0 ? 'error' : 'live'}
        specsText={
          hasBoard ? (
            isFa ? (
              <>
                <span className="eng-ltr-inline">
                  {doc.widthMm.toFixed(0)}×{doc.heightMm.toFixed(0)} mm
                </span>{' '}
                · <span className="eng-ltr-inline">{quality.efficiencyScore}/100</span> ·{' '}
                <span className="eng-ltr-inline">{doc.footprints.length}</span> قطعه ·{' '}
                <span className="eng-ltr-inline">{quality.viaCount}</span> ویا
              </>
            ) : (
              <span className="eng-ltr-inline">
                {doc.widthMm.toFixed(0)}×{doc.heightMm.toFixed(0)} mm · {quality.efficiencyScore}/100 ·{' '}
                {doc.footprints.length} {doc.footprints.length === 1 ? 'part' : 'parts'} ·{' '}
                {quality.viaCount} {quality.viaCount === 1 ? 'via' : 'vias'}
              </span>
            )
          ) : isFa ? (
            <>
              گرید <span className="eng-ltr-inline">1.27 mm</span> ·{' '}
              <span className="eng-ltr-inline">FR-4 1.6 mm</span>
            </>
          ) : (
            <span className="eng-ltr-inline">Grid 1.27 mm · FR-4 1.6 mm</span>
          )
        }
        modeTag={`${fabMatMeta.shortLabel} 2-Layer`}
      />

      {/* FIXED-ANCHOR TOPBAR POPOVERS (rendered outside overflow-x:auto bar so they are NEVER clipped) */}
      {shapeMenuOpen && activeTab === '2d' && shapePopoverPos && (
        <div
          ref={shapePopoverRef}
          className="vc-pcb-shape-popover vc-pcb-fixed-popover"
          style={{
            top: `${shapePopoverPos.top}px`,
            left: `${shapePopoverPos.left}px`,
            right: 'auto',
          }}
          role="menu"
          data-testid="pcb-trace-shape-popover"
        >
          <div className="vc-pcb-shape-pop-head">
            <span>{isFa ? 'شکل مسیرکشی' : 'Trace Shape'}</span>
            <span className="vc-ctx-kbd eng-ltr">Shift+Space</span>
          </div>
          {PCB_TRACE_SHAPE_ORDER.map((sm) => {
            const lbl = getPcbTraceShapeLabel(sm, lang);
            return (
              <button
                key={sm}
                type="button"
                className={`vc-pcb-shape-opt ${traceShapeMode === sm ? 'active' : ''}`}
                onClick={() => {
                  setTraceShapeMode(sm);
                  setPlacingCatalogId(null);
                  setActiveTool('route');
                  setShapeMenuOpen(false);
                }}
                data-testid={`pcb-shape-opt-${sm}`}
              >
                <span className="eng-ltr vc-pcb-shape-tag">{lbl.short}</span>
                <span>{lbl.full}</span>
              </button>
            );
          })}
          {traceShapeMode === 'meander' && (
            <div className="vc-pcb-shape-meander-row">
              <span className="vc-pcb-shape-sub">
                {isFa ? 'نوع مارپیچ:' : 'Meander:'}
              </span>
              <div className="vc-pcb-shape-mini-chips">
                {PCB_MEANDER_STYLE_ORDER.map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    className={`vc-ctx-chip ${meanderSpec.style === ms ? 'active' : ''}`}
                    onClick={() => setMeanderSpec((cur) => ({ ...cur, style: ms }))}
                    data-testid={`pcb-meander-style-${ms}`}
                  >
                    {ms === 'rounded'
                      ? isFa
                        ? 'قوسی'
                        : 'Arc'
                      : ms === 'chamfered'
                        ? '45°'
                        : '90°'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {drcOpen && drcPopoverPos && (
        <div
          ref={drcPopoverRef}
          className="vc-pcb-drc-popover vc-pcb-fixed-popover vc-glass"
          style={{
            top: `${drcPopoverPos.top}px`,
            left: `${drcPopoverPos.left}px`,
            right: 'auto',
          }}
          role="dialog"
          data-testid="pcb-drc-popover"
        >
          <div className="vc-pcb-drc-pop-head">
            <strong>{isFa ? 'گزارش قوانین طراحی (DRC)' : 'Design Rule Check (DRC)'}</strong>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 22, height: 22 }}
              onClick={() => setDrcOpen(false)}
              aria-label="Close DRC"
            >
              <X size={12} />
            </button>
          </div>
          {doc.drcViolations.length === 0 ? (
            <div className="vc-pcb-drc-empty">
              <CheckCircle2 size={16} style={{ color: '#34d399' }} />
              <span>
                {isFa
                  ? 'هیچ اتصال کوتاه، تداخل فاصله یا خطای مرزی وجود ندارد!'
                  : 'Zero shorts, clearance errors, or courtyard overlaps!'}
              </span>
            </div>
          ) : (
            <div className="vc-pcb-drc-list vc-scroll">
              {doc.drcViolations.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`vc-pcb-drc-item clickable ${v.severity}`}
                  onClick={() => handleFocusDrcViolation(v.xMm, v.yMm)}
                  title={isFa ? 'کلیک برای زوم روی خطا' : 'Click to zoom to violation'}
                >
                  <span className="vc-pcb-drc-kind eng-ltr">{v.kind.toUpperCase()}</span>
                  <span>{isFa ? v.messageFa : v.messageEn}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FULL-PAGE PCB PARTS, ELEMENTS & BOARD FAB / IPC-2221 MODAL */}
      <PcbPartsLibraryModal
        open={libraryModalOpen}
        initialTab={libraryModalTab}
        lang={lang}
        theme={theme}
        doc={doc}
        placingCatalogId={placingCatalogId}
        activeTool={activeTool}
        activeLayer={activeLayer}
        highlightedNetId={highlightedNetId}
        manualTraceWidthMm={manualTraceWidthMm}
        previewPaused={Boolean(preview3dFootprint) || activeTab === '3d'}
        onStartPlacePart={(cid) => {
          setPlacingCatalogId(cid);
          setActiveTool('select');
          setActiveTab('2d');
        }}
        onActivateTool={(nextTool) => {
          setPlacingCatalogId(null);
          setActiveTool(nextTool);
          setActiveTab('2d');
        }}
        onSelectCopperLayer={handleSelectCopperLayer}
        onChangeManualTraceWidth={setManualTraceWidthMm}
        onResizeBoard={pcbResizeBoard}
        onUpdateFabSpec={pcbUpdateFabSpec}
        onSetSoldermask={handleSetSoldermask}
        onApplyIpcToNet={handleApplyIpcToNet}
        onHighlightNet={setHighlightedNetId}
        onDeleteNetTraces={pcbDeleteNetTraces}
        onClose={() => setLibraryModalOpen(false)}
      />

      {/* PCB COPPER TRACE DATASHEET & MEANDER LENGTH-TUNING MODAL */}
      {traceDatasheetId && (() => {
        const tr = doc.traces.find((item) => item.id === traceDatasheetId);
        if (!tr) return null;
        const fab = getPcbFabSpec(doc);
        const groupSegs = tr.shapeGroupId
          ? doc.traces.filter((item) => item.shapeGroupId === tr.shapeGroupId)
          : [tr];
        const segLenMm = groupSegs.reduce((acc, s) => acc + computePcbTraceAutoLengthMm(s), 0);
        const baseEndpoints = tr.baseEndpoints ?? [
          [groupSegs[0].x1, groupSegs[0].y1],
          [groupSegs[groupSegs.length - 1].x2, groupSegs[groupSegs.length - 1].y2],
        ];
        const straightLengthMm = Math.hypot(
          baseEndpoints[1][0] - baseEndpoints[0][0],
          baseEndpoints[1][1] - baseEndpoints[0][1]
        );
        const netLenMm = computePcbNetAutoLengthMm(doc.traces, tr.netId);
        return (
          <WireDatasheetModal
            lang={lang}
            mode="pcb-trace"
            titleCode={`${tr.netId} · ${tr.layer}`}
            subtitle={`${tr.widthMm.toFixed(2)} mm · ${tr.copperOzOverride ?? fab.copperOz}oz`}
            autoLengthMm={segLenMm}
            netAutoLengthMm={netLenMm}
            pcbTrace={{
              id: tr.id,
              netId: tr.netId,
              layer: tr.layer,
              widthMm: tr.widthMm,
              copperOz: tr.copperOzOverride ?? fab.copperOz,
              conductorMaterial: tr.conductorMaterial ?? DEFAULT_WIRE_MATERIAL,
              customLengthMm: tr.customLengthMm ?? null,
            }}
            pcbMeander={{
              shapeMode: tr.shapeMode ?? 'miter45',
              meanderSpec: tr.meanderSpec,
              straightLengthMm,
              er: fabMatMeta.er,
              boardThicknessMm: doc.thicknessMm,
              minClearanceMm: fab.minClearanceMm,
              onApplyMeander: (patch, targetLen) => {
                const res = pcbConvertTraceToMeander(tr.id, patch, targetLen);
                if (res) {
                  setTraceDatasheetId(res.traceId);
                  setSelectedTraceId(res.traceId);
                }
              },
              onStraightenTrace: () => {
                const nextId = pcbStraightenTrace(tr.id);
                if (nextId) {
                  setTraceDatasheetId(nextId);
                  setSelectedTraceId(nextId);
                }
              },
            }}
            onUpdatePcbTrace={(patch, scope) => pcbUpdateTraceDatasheet(tr.id, patch, scope)}
            onClose={() => setTraceDatasheetId(null)}
          />
        );
      })()}

      {/* SAVE PCB BOARD TO 3D WORKBENCH LIBRARY MODAL */}
      {save3dModalOpen && (
        <div
          className="vc-pcb-save-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSave3dModalOpen(false);
          }}
        >
          <div
            className="vc-pcb-save-modal"
            role="dialog"
            aria-modal="true"
            aria-label={isFa ? 'ذخیره برد PCB برای بخش سه‌بعدی' : 'Save PCB Board for 3D Workbench'}
            data-testid="pcb-save-3d-modal"
          >
            <div className="vc-pcb-save-head">
              <div className="vc-pcb-panel-title">
                <Save size={15} style={{ color: '#34d399' }} />
                <span>
                  {isFa
                    ? 'ذخیره برد PCB در کتابخانه ۳بعدی'
                    : 'Save PCB Board to 3D Workbench'}
                </span>
              </div>
              <button
                type="button"
                className="vc-btn vc-btn-icon"
                style={{ width: 24, height: 24 }}
                onClick={() => setSave3dModalOpen(false)}
                aria-label="Close"
              >
                <X size={13} />
              </button>
            </div>

            <div className="vc-pcb-save-body">
              <div className="vc-pcb-save-summary">
                <span className="vc-pcb-save-chip">
                  <span
                    className="vc-pcb-layer-dot"
                    style={{
                      background:
                        SOLDERMASK_SWATCHES.find((s) => s.id === doc.soldermask)?.hex ?? '#0e6b3d',
                    }}
                  />
                  <span className="eng-ltr">
                    {Math.round(doc.widthMm)}×{Math.round(doc.heightMm)} mm
                  </span>
                </span>
                <span className="vc-pcb-save-chip">
                  <span className="eng-ltr-inline">{doc.footprints.length}</span>{' '}
                  {isFa ? 'قطعه' : doc.footprints.length === 1 ? 'part' : 'parts'}
                </span>
                <span className="vc-pcb-save-chip">
                  <span className="eng-ltr-inline">{previewSavedPcbDef?.pins.length ?? 4}</span>{' '}
                  {isFa
                    ? 'پایه'
                    : (previewSavedPcbDef?.pins.length ?? 4) === 1
                      ? 'pin'
                      : 'pins'}
                </span>
              </div>

              {save3dMcuCheck.blocked ? (
                <>
                  <div
                    className="vc-pcb-save-mcu-blocked"
                    role="alert"
                    data-testid="pcb-save-3d-mcu-blocked"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      background: 'rgba(245, 158, 11, 0.11)',
                      color: 'var(--text-primary)',
                      lineHeight: 1.65,
                      fontSize: 12.5,
                    }}
                  >
                    <ShieldAlert size={18} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong style={{ display: 'block', marginBottom: 4, color: '#fbbf24' }}>
                        {isFa
                          ? 'امکان انتقال بردهای دارای Arduino Uno یا ESP32 به فضای سه‌بعدی وجود ندارد'
                          : 'PCBs with Arduino Uno or ESP32 cannot be imported to 3D Workbench'}
                      </strong>
                      <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                        {isFa ? save3dMcuCheck.reasonFa : save3dMcuCheck.reasonEn}
                      </p>
                      {save3dMcuCheck.designators.length > 0 && (
                        <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {isFa ? 'میکروکنترلرهای شناسایی‌شده روی برد: ' : 'Detected MCU parts on board: '}
                          <span className="eng-ltr-inline" style={{ color: '#fbbf24', fontWeight: 700 }}>
                            {save3dMcuCheck.designators.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="vc-pcb-save-actions">
                    <button
                      type="button"
                      className="vc-slim-btn vc-pcb-3d-save-btn"
                      disabled
                      data-testid="pcb-save-3d-confirm-btn"
                    >
                      <ShieldAlert size={13} />
                      <span>
                        {isFa ? 'ذخیره در ۳بعدی غیرفعال است' : 'Save to 3D Disabled'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="vc-slim-btn"
                      onClick={() => setSave3dModalOpen(false)}
                    >
                      <span>{isFa ? 'متوجه شدم' : 'Close'}</span>
                    </button>
                  </div>
                </>
              ) : !savedPcbDef ? (
                <>
                  <div className="vc-pcb-save-field">
                    <span>
                      {isFa
                        ? 'حالت نمایش و جاگذاری در محیط سه‌بعدی:'
                        : '3D Workbench Display & Placement Mode:'}
                    </span>
                    <div
                      className="vc-pcb-save-mode-grid"
                      role="radiogroup"
                      aria-label={isFa ? 'انتخاب حالت نمایش برد' : 'Select 3D display mode'}
                      data-testid="pcb-save-mode-selector"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={save3dRenderMode === 'board-3d'}
                        className={`vc-pcb-save-mode-card ${save3dRenderMode === 'board-3d' ? 'active' : ''}`}
                        onClick={() => setSave3dRenderMode('board-3d')}
                        data-testid="pcb-save-mode-board-3d"
                      >
                        <div className="vc-pcb-save-mode-head">
                          <CircuitBoard size={15} style={{ color: '#34d399', flexShrink: 0 }} />
                          <strong>
                            {isFa ? 'برد PCB واقعی روی میز کار' : 'Real 3D PCB Board'}
                          </strong>
                          <span className="vc-pcb-save-mode-badge">
                            {isFa ? 'پیشنهادی' : 'Recommended'}
                          </span>
                        </div>
                        <p className="vc-pcb-save-mode-desc">
                          {isFa
                            ? 'همان برد طراحی‌شده با همه قطعات سه‌بعدی واقعی (سون‌سگمنت، LED، آی‌سی و مسیر مس) زنده روی میز کار قرار می‌گیرد.'
                            : 'Places your exact physical 3D PCB with live 7-segment displays, LEDs, ICs, and copper traces directly on the bench.'}
                        </p>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={save3dRenderMode === 'dip-ic'}
                        className={`vc-pcb-save-mode-card ${save3dRenderMode === 'dip-ic' ? 'active' : ''}`}
                        onClick={() => setSave3dRenderMode('dip-ic')}
                        data-testid="pcb-save-mode-dip-ic"
                      >
                        <div className="vc-pcb-save-mode-head">
                          <Cpu size={15} style={{ color: '#38bdf8', flexShrink: 0 }} />
                          <strong>
                            {isFa ? 'ماژول آی‌سی DIP (بردبورد)' : 'Compact DIP IC'}
                          </strong>
                        </div>
                        <p className="vc-pcb-save-mode-desc">
                          {isFa
                            ? 'بسته‌بندی فشرده به شکل آی‌سی بلک‌باکس برای نصب مستقیم روی ردیف‌های بردبورد.'
                            : 'Sealed black-box DIP IC chip package that plugs directly across breadboard rows.'}
                        </p>
                      </button>
                    </div>
                  </div>

                  <label className="vc-pcb-save-field">
                    <span>
                      {isFa
                        ? 'نام برد ذخیره‌شده (در کتابخانه ۳بعدی نمایش داده می‌شود):'
                        : 'Saved PCB Name (shown in 3D Pick Devices):'}
                    </span>
                    <input
                      type="text"
                      className="vc-pcb-save-input"
                      value={save3dName}
                      onChange={(e) => setSave3dName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmSave3d();
                        if (e.key === 'Escape') setSave3dModalOpen(false);
                      }}
                      placeholder={isFa ? 'مثلاً: درایور ماسفت ۵ ولت' : 'e.g. 5V MOSFET Driver'}
                      autoFocus
                      data-testid="pcb-save-3d-name-input"
                    />
                  </label>

                  {previewSavedPcbDef && (
                    <div className="vc-pcb-save-pins">
                      {previewSavedPcbDef.pins.map((p) => (
                        <span key={p.id} className="vc-pcb-save-pin-tag eng-ltr">
                          P{p.pinNumber}: {p.label}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="vc-pcb-save-actions">
                    <button
                      type="button"
                      className="vc-slim-btn vc-pcb-3d-save-btn"
                      disabled={!save3dName.trim()}
                      onClick={handleConfirmSave3d}
                      data-testid="pcb-save-3d-confirm-btn"
                    >
                      <Save size={13} />
                      <span>
                        {isFa ? 'ذخیره در کتابخانه ۳بعدی' : 'Save to 3D Library'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="vc-slim-btn"
                      onClick={() => setSave3dModalOpen(false)}
                    >
                      <span>{isFa ? 'انصراف' : 'Cancel'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="vc-pcb-save-success" data-testid="pcb-save-3d-success">
                    <CheckCircle2 size={16} style={{ color: '#34d399', flexShrink: 0 }} />
                    <div>
                      <strong>
                        {isFa
                          ? `«${savedPcbDef.nameFa}» با موفقیت ذخیره شد!`
                          : `"${savedPcbDef.nameEn}" saved successfully!`}
                      </strong>
                      <p>
                        {savedPcbDef.pcbModuleSpec?.renderMode === 'board-3d'
                          ? isFa
                            ? 'این برد اکنون به شکل PCB سه‌بعدی واقعی (با همه قطعات و نمایشگرهای زنده) در بخش «بلک‌باکس‌ها و بردهای PCB من» آماده قرارگیری روی میز کار و سیم‌کشی است.'
                            : 'This board is saved as a real 3D PCB (with all live mounted parts & displays) under "My Black Boxes & Saved PCBs", ready to place directly on the 3D workbench.'
                          : isFa
                            ? 'این برد اکنون به شکل آی‌سی فشرده DIP در بخش «بلک‌باکس‌ها و بردهای PCB من» آماده نصب روی بردبورد و شبیه‌سازی زنده است.'
                            : 'This PCB is saved as a compact DIP IC under "My Black Boxes & Saved PCBs" for breadboard placement and live simulation.'}
                      </p>
                    </div>
                  </div>

                  <div className="vc-pcb-save-actions">
                    <button
                      type="button"
                      className="vc-slim-btn vc-pcb-3d-save-btn"
                      onClick={handleGoTo3dAndPlace}
                      data-testid="pcb-save-3d-place-btn"
                    >
                      <Box size={13} />
                      <span>
                        {savedPcbDef.pcbModuleSpec?.renderMode === 'board-3d'
                          ? isFa
                            ? 'رفتن به ۳بعدی و قرار دادن روی میز'
                            : 'Go to 3D & Place on Bench'
                          : isFa
                            ? 'رفتن به ۳بعدی و نصب روی بردبورد'
                            : 'Go to 3D & Plug on Breadboard'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="vc-slim-btn"
                      onClick={() => setSave3dModalOpen(false)}
                    >
                      <span>{isFa ? 'بستن' : 'Close'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PcbStudioView;
