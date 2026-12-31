/**
 * CircuitLoft — Phase 34 Interactive 2D PCB Layout & 2-Layer Routing Canvas
 *
 * Authentic KiCad/Altium-grade millimeter-grid SVG editor (`(0,0) -> (widthMm, heightMm)`):
 * - Smooth cursor-centered wheel zoom & canvas drag pan + Fit-to-Board control
 * - Full layer visibility controls (F.Cu red, B.Cu blue, Silkscreen, Ratsnest, GND Pour)
 * - Drag-to-move footprints snapped to 1.27 mm grid + `R` 90° rotation
 * - Interactive manual trace routing (`W`): click start pad -> click waypoints / end pad on F.Cu or B.Cu
 * - Live net highlighting on hover/selection + interactive DRC violation markers
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CircleDot,
  Eye,
  FileText,
  Layers,
  Maximize2,
  Move,
  MoveHorizontal,
  RotateCcw,
  RotateCw,
  Route,
  Sparkles,
  Spline,
  Trash2,
} from 'lucide-react';
import {
  buildPreviewFootprintFromCatalog,
  buildRoutedTracePoints,
  checkFootprintLiveDragCollision,
  computeMicrostripPropagationDelayPs,
  computePolylineLengthMm,
  computeSafeMeanderPitchMm,
  cyclePcbMeanderStyle,
  cyclePcbTraceShape,
  DEFAULT_MEANDER_SPEC,
  generateMeanderPolyline,
  getPcbCornerRadiusMm,
  getPcbFabSpec,
  getPcbTraceShapeLabel,
  PCB_EDGE_CLEARANCE_MM,
  PCB_FINISH_SPECS,
  PCB_MATERIAL_SPECS,
  PCB_SILKSCREEN_HEX,
  PCB_VIA_DIAMETER_MM,
  PCB_VIA_DRILL_MM,
  resolveSilkscreenLabels,
  type PcbBoardDocument,
  type PcbDrcViolation,
  type PcbFootprint,
  type PcbLayer,
  type PcbMeanderSide,
  type PcbMeanderSpec,
  type PcbPad,
  type PcbSoldermaskColor,
  type PcbTraceShapeMode,
  type PcbVisualMode,
} from '../core/pcb';
import type { LiveSimulationResult } from '../core/contracts';
import type { StudioLang } from '../core/types';
import { resolveUnifiedRightClickAction } from '../core/wirePhysics';
import { clampContextMenuPosition } from './contextMenuClamp';
import { PcbFootprintSilkscreenMarks } from './PcbOrientationGraphics';
import {
  classifyLabBoardNetRole,
  computePerimeterStitchVias,
  PcbRealisticBody,
} from './PcbRealisticBodies';

export type PcbTool2D = 'select' | 'route' | 'via' | 'delete';

export interface PcbLayerVisibility {
  fCu: boolean;
  bCu: boolean;
  silkscreen: boolean;
  ratsnest: boolean;
}

export interface PcbManualRouteSegmentRun {
  layer: PcbLayer;
  pointsMm: Array<{ x: number; y: number }>;
  widthMm?: number;
}

export interface PcbCanvas2DHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitBoard: () => void;
  switchLayerWithAutoVia: (layer: PcbLayer) => void;
}

export interface PcbCanvas2DProps {
  doc: PcbBoardDocument;
  lang: StudioLang;
  theme: 'dark' | 'light';
  /** 2D display mode: classic Altium CAD layers vs Live Realistic ENIG Digital Lab Board */
  visualMode?: PcbVisualMode;
  /** Optional live simulation result powering animated 7-segment, LED, and signal-state traces in Lab Board view */
  simResult?: LiveSimulationResult | null;
  /** Imperative ref allowing the top CST ribbon to invoke Zoom, Fit, and mid-route Layer+Via switching */
  actionRef?: React.MutableRefObject<PcbCanvas2DHandle | null>;
  selectedFootprintId: string | null;
  selectedTraceId?: string | null;
  selectedViaId?: string | null;
  highlightedNetId: string | null;
  activeTool: PcbTool2D;
  activeLayer: PcbLayer;
  traceShapeMode?: PcbTraceShapeMode;
  meanderSpec?: PcbMeanderSpec;
  layers: PcbLayerVisibility;
  placingCatalogId?: string | null;
  manualTraceWidthMm?: number;
  focusTargetMm?: { xMm: number; yMm: number; nonce: number } | null;
  onSelectFootprint: (id: string | null) => void;
  onSelectTrace?: (id: string | null) => void;
  onSelectVia?: (id: string | null) => void;
  onHighlightNet: (netId: string | null) => void;
  onChangeTool: (tool: PcbTool2D) => void;
  onChangeLayer: (layer: PcbLayer) => void;
  onChangeTraceShapeMode?: (mode: PcbTraceShapeMode) => void;
  onChangeMeanderSpec?: (spec: PcbMeanderSpec) => void;
  onChangeManualTraceWidth?: (wMm: number) => void;
  onToggleLayerVis: (key: keyof PcbLayerVisibility) => void;
  onMoveFootprint: (footprintId: string, xMm: number, yMm: number) => void;
  onMoveFootprintLabel?: (
    footprintId: string,
    offsetMm: { dx: number; dy: number } | undefined
  ) => void;
  onSetFootprintLabelHidden?: (footprintId: string, hidden: boolean) => void;
  onMoveVia?: (viaId: string, xMm: number, yMm: number) => void;
  onRotateFootprint: (footprintId: string, dir?: 'cw' | 'ccw') => void;
  onDeleteFootprint?: (footprintId: string) => void;
  onDeleteTrace?: (traceId: string) => void;
  onDeleteNetTraces?: (netId: string) => void;
  onDeleteVia?: (viaId: string) => void;
  onFlipTraceLayer?: (traceId: string) => void;
  onChangeTraceWidth?: (traceId: string, widthMm: number) => void;
  onOpenTraceDatasheet?: (traceId: string) => void;
  onConvertTraceToMeander?: (
    traceId: string,
    specPatch: Partial<PcbMeanderSpec>,
    targetLengthMm?: number
  ) => { traceId: string; groupId: string; totalLengthMm: number; addedLengthMm: number } | null;
  onStraightenTrace?: (traceId: string) => void;
  onAutoRoute?: () => void;
  onPreviewFootprint3D?: (footprint: PcbFootprint) => void;
  onAddVia?: (xMm: number, yMm: number, netId?: string | null) => void;
  onPlacePart?: (
    catalogId: string,
    xMm: number,
    yMm: number,
    rot: 0 | 90 | 180 | 270
  ) => void;
  onCancelPlacePart?: () => void;
  onCommitRoute: (
    netId: string,
    segments: PcbManualRouteSegmentRun[],
    viasMm: Array<{ x: number; y: number }>
  ) => void;
  onCommitManualRoute?: (options: {
    startPad?: { footprintId: string; padId: string } | null;
    endPad?: { footprintId: string; padId: string } | null;
    explicitNetId?: string | null;
    segments: Array<{
      layer: PcbLayer;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      shapeMode?: PcbTraceShapeMode;
      meanderSpec?: PcbMeanderSpec;
      shapeGroupId?: string;
      baseEndpoints?: [[number, number], [number, number]];
    }>;
    vias?: Array<{ xMm: number; yMm: number }>;
    widthMm?: number;
    shapeMode?: PcbTraceShapeMode;
    meanderSpec?: PcbMeanderSpec;
  }) => { assignedNetId: string | null; blockedReasonFa?: string; blockedReasonEn?: string };
}

interface InteractiveMeanderTuneState {
  traceId: string;
  netId: string;
  layer: PcbLayer;
  widthMm: number;
  start: { x: number; y: number };
  end: { x: number; y: number };
  spec: PcbMeanderSpec;
}

interface ViewBoxState {
  cx: number;
  cy: number;
  /** Screen pixels per millimeter */
  pxPerMm: number;
}

interface TraceDraftSegment {
  layer: PcbLayer;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  shapeMode?: PcbTraceShapeMode;
  meanderSpec?: PcbMeanderSpec;
  shapeGroupId?: string;
  baseEndpoints?: [[number, number], [number, number]];
}

interface TraceDraft {
  netId: string | null;
  layer: PcbLayer;
  startPadKey: string;
  startPadRef: { footprintId: string; padId: string };
  points: Array<{ x: number; y: number }>;
  committedSegments: TraceDraftSegment[];
  vias: Array<{ x: number; y: number }>;
}

interface DragFootprintState {
  footprintId: string;
  /** Non-null during press-and-drag; null during click-to-place Move Mode (`M` / right-click Move) */
  pointerId: number | null;
  offsetXMm: number;
  offsetYMm: number;
  origXMm: number;
  origYMm: number;
  liveXMm: number;
  liveYMm: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface DragLabelState {
  footprintId: string;
  /** Non-null during press-and-drag; null during click-to-place Move Mode (`M` / right-click Move Label) */
  pointerId: number | null;
  startBoardX: number;
  startBoardY: number;
  origDx: number;
  origDy: number;
  liveDx: number;
  liveDy: number;
}

interface MovingViaState {
  viaId: string;
  origXMm: number;
  origYMm: number;
  liveXMm: number;
  liveYMm: number;
}

interface PanState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startCx: number;
  startCy: number;
}

const SNAP_GRID_MM = 1.27;

const SOLDERMASK_BOARD_FILL: Record<PcbSoldermaskColor, { fill: string; pour: string; border: string }> = {
  green: { fill: '#0b4a2b', pour: '#10623a', border: '#1c8c54' },
  teal: { fill: '#0b4a56', pour: '#0f6474', border: '#14b8a6' },
  blue: { fill: '#0f2d68', pour: '#163f8c', border: '#38bdf8' },
  black: { fill: '#151922', pour: '#202634', border: '#475569' },
  red: { fill: '#6c131d', pour: '#8d1b28', border: '#f87171' },
  purple: { fill: '#3e1a66', pour: '#55248a', border: '#c084fc' },
};

const MONO_STYLE: React.CSSProperties = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  direction: 'ltr',
  unicodeBidi: 'bidi-override',
};

function snapToGrid(mm: number): number {
  return Math.round(mm / SNAP_GRID_MM) * SNAP_GRID_MM;
}

function getPadWorldMm(fp: PcbFootprint, pad: PcbPad): { x: number; y: number } {
  const rad = (fp.rotationDeg * Math.PI) / 180;
  const c = Math.round(Math.cos(rad));
  const s = Math.round(Math.sin(rad));
  return {
    x: fp.xMm + pad.localXMm * c - pad.localYMm * s,
    y: fp.yMm + pad.localXMm * s + pad.localYMm * c,
  };
}

function isPowerNetName(netId: string | null): boolean {
  if (!netId) return false;
  const u = netId.toUpperCase();
  return (
    u.includes('GND') ||
    u.includes('VCC') ||
    u.includes('VDD') ||
    u.includes('5V') ||
    u.includes('12V') ||
    u.includes('3V3') ||
    u.includes('VIN') ||
    u.includes('PWR')
  );
}

function pointsToDraftSegments(
  layer: PcbLayer,
  pts: Array<{ x: number; y: number }>,
  meta?: {
    shapeMode?: PcbTraceShapeMode;
    meanderSpec?: PcbMeanderSpec;
    shapeGroupId?: string;
    baseEndpoints?: [[number, number], [number, number]];
  }
): TraceDraftSegment[] {
  const out: TraceDraftSegment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.02) continue;
    out.push({
      layer,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      ...(meta?.shapeMode ? { shapeMode: meta.shapeMode } : {}),
      ...(meta?.meanderSpec ? { meanderSpec: meta.meanderSpec } : {}),
      ...(meta?.shapeGroupId ? { shapeGroupId: meta.shapeGroupId } : {}),
      ...(meta?.baseEndpoints ? { baseEndpoints: meta.baseEndpoints } : {}),
    });
  }
  return out;
}

function draftSegmentsToRuns(
  segs: TraceDraftSegment[],
  widthMm: number
): PcbManualRouteSegmentRun[] {
  const runs: PcbManualRouteSegmentRun[] = [];
  for (const s of segs) {
    const prev = runs[runs.length - 1];
    if (prev && prev.layer === s.layer) {
      const last = prev.pointsMm[prev.pointsMm.length - 1];
      if (Math.hypot(last.x - s.x1, last.y - s.y1) < 0.02) {
        prev.pointsMm.push({ x: s.x2, y: s.y2 });
        continue;
      }
    }
    runs.push({
      layer: s.layer,
      pointsMm: [
        { x: s.x1, y: s.y1 },
        { x: s.x2, y: s.y2 },
      ],
      widthMm,
    });
  }
  return runs;
}

export const PcbCanvas2D: React.FC<PcbCanvas2DProps> = ({
  doc,
  lang,
  theme,
  visualMode = 'cad',
  simResult = null,
  actionRef,
  selectedFootprintId,
  selectedTraceId = null,
  selectedViaId = null,
  highlightedNetId,
  activeTool,
  activeLayer,
  traceShapeMode = 'miter45',
  meanderSpec = DEFAULT_MEANDER_SPEC,
  layers,
  placingCatalogId = null,
  manualTraceWidthMm = 0.32,
  focusTargetMm = null,
  onSelectFootprint,
  onSelectTrace,
  onSelectVia,
  onHighlightNet,
  onChangeTool,
  onChangeLayer,
  onChangeTraceShapeMode,
  onChangeMeanderSpec,
  onToggleLayerVis,
  onMoveFootprint,
  onMoveFootprintLabel,
  onSetFootprintLabelHidden,
  onMoveVia,
  onRotateFootprint,
  onDeleteFootprint,
  onDeleteTrace,
  onDeleteNetTraces,
  onDeleteVia,
  onFlipTraceLayer,
  onChangeTraceWidth,
  onOpenTraceDatasheet,
  onConvertTraceToMeander,
  onStraightenTrace,
  onAutoRoute,
  onPreviewFootprint3D,
  onAddVia,
  onPlacePart,
  onCancelPlacePart,
  onCommitRoute,
  onCommitManualRoute,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const warningTimerRef = useRef<number | null>(null);

  const [hostSize, setHostSize] = useState<{ w: number; h: number }>({ w: 960, h: 580 });
  const [view, setView] = useState<ViewBoxState>({
    cx: doc.widthMm / 2,
    cy: doc.heightMm / 2,
    pxPerMm: 8.2,
  });

  const [dragFp, setDragFp] = useState<DragFootprintState | null>(null);
  const [selectedLabelFpId, setSelectedLabelFpId] = useState<string | null>(null);
  const [dragLabel, setDragLabel] = useState<DragLabelState | null>(null);
  const [movingVia, setMovingVia] = useState<MovingViaState | null>(null);
  const [panState, setPanState] = useState<PanState | null>(null);
  const [traceDraft, setTraceDraft] = useState<TraceDraft | null>(null);
  const [flipKnee, setFlipKnee] = useState<boolean>(false);
  const [meanderTune, setMeanderTune] = useState<InteractiveMeanderTuneState | null>(null);
  const [ghostRot, setGhostRot] = useState<0 | 90 | 180 | 270>(0);
  const [routeWarning, setRouteWarning] = useState<string | null>(null);
  const [cursorMm, setCursorMm] = useState<{ x: number; y: number } | null>(null);
  const [hoveredPadInfo, setHoveredPadInfo] = useState<{
    fpDesignator: string;
    pinName: string;
    netId: string | null;
    xMm: number;
    yMm: number;
  } | null>(null);
  const [hoveredDrc, setHoveredDrc] = useState<PcbDrcViolation | null>(null);
  const [pcbCtxMenu, setPcbCtxMenu] = useState<{
    x: number;
    y: number;
    target:
      | { kind: 'footprint'; id: string }
      | { kind: 'label'; id: string }
      | { kind: 'trace'; id: string }
      | { kind: 'via'; id: string }
      | { kind: 'canvas' };
  } | null>(null);
  const pcbCtxMenuRef = useRef<HTMLDivElement | null>(null);
  const rightDownPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!pcbCtxMenu) return;
    const onOutsidePointer = (ev: PointerEvent) => {
      if (pcbCtxMenuRef.current && pcbCtxMenuRef.current.contains(ev.target as Node)) return;
      setPcbCtxMenu(null);
    };
    window.addEventListener('pointerdown', onOutsidePointer, true);
    return () => window.removeEventListener('pointerdown', onOutsidePointer, true);
  }, [pcbCtxMenu]);

  const fabSpec = useMemo(() => getPcbFabSpec(doc), [doc]);
  const materialMeta = PCB_MATERIAL_SPECS[fabSpec.material];
  const finishMeta = PCB_FINISH_SPECS[fabSpec.surfaceFinish];
  const silkColorHex = PCB_SILKSCREEN_HEX[fabSpec.silkscreenColor];
  // Altium 2D dark view uses crisp golden-yellow silkscreen when 'white' (classic Top Overlay)
  const altiumSilkHex =
    theme === 'dark' && fabSpec.silkscreenColor === 'white' ? '#eab308' : silkColorHex;
  const cornerRadiusMm = getPcbCornerRadiusMm(doc);

  const computeDraftLegPoints = useCallback(
    (from: { x: number; y: number }, to: { x: number; y: number }) =>
      buildRoutedTracePoints(from, to, traceShapeMode, {
        flipKnee,
        meanderSpec,
        traceWidthMm: manualTraceWidthMm,
        minClearanceMm: fabSpec.minClearanceMm,
      }),
    [fabSpec.minClearanceMm, flipKnee, manualTraceWidthMm, meanderSpec, traceShapeMode]
  );

  const startInteractiveMeanderTune = useCallback(
    (traceId: string) => {
      const tr = doc.traces.find((item) => item.id === traceId);
      if (!tr) return;
      const groupSegs = tr.shapeGroupId
        ? doc.traces.filter((item) => item.shapeGroupId === tr.shapeGroupId)
        : [tr];
      const baseEndpoints = tr.baseEndpoints ?? [
        [groupSegs[0].x1, groupSegs[0].y1],
        [groupSegs[groupSegs.length - 1].x2, groupSegs[groupSegs.length - 1].y2],
      ];
      const start = { x: baseEndpoints[0][0], y: baseEndpoints[0][1] };
      const end = { x: baseEndpoints[1][0], y: baseEndpoints[1][1] };
      if (Math.hypot(end.x - start.x, end.y - start.y) < 1.2) return;
      setTraceDraft(null);
      setPcbCtxMenu(null);
      setMeanderTune({
        traceId: tr.id,
        netId: tr.netId,
        layer: tr.layer,
        widthMm: tr.widthMm,
        start,
        end,
        spec: { ...(tr.meanderSpec ?? meanderSpec) },
      });
    },
    [doc.traces, meanderSpec]
  );

  const startMovingFootprint = useCallback(
    (footprintId: string) => {
      const fp = doc.footprints.find((f) => f.id === footprintId);
      if (!fp) return;
      onCancelPlacePart?.();
      setTraceDraft(null);
      setMeanderTune(null);
      setMovingVia(null);
      setDragLabel(null);
      setSelectedLabelFpId(null);
      setPcbCtxMenu(null);
      if (activeTool !== 'select') onChangeTool('select');
      onSelectFootprint(fp.id);
      onSelectTrace?.(null);
      onSelectVia?.(null);
      const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
      const rotHalfW = (isRot90 ? fp.heightMm : fp.widthMm) / 2;
      const rotHalfH = (isRot90 ? fp.widthMm : fp.heightMm) / 2;
      const minX = rotHalfW + PCB_EDGE_CLEARANCE_MM;
      const maxX = Math.max(minX, doc.widthMm - rotHalfW - PCB_EDGE_CLEARANCE_MM);
      const minY = rotHalfH + PCB_EDGE_CLEARANCE_MM;
      const maxY = Math.max(minY, doc.heightMm - rotHalfH - PCB_EDGE_CLEARANCE_MM);
      setDragFp({
        footprintId: fp.id,
        pointerId: null,
        offsetXMm: 0,
        offsetYMm: 0,
        origXMm: fp.xMm,
        origYMm: fp.yMm,
        liveXMm: fp.xMm,
        liveYMm: fp.yMm,
        minX,
        maxX,
        minY,
        maxY,
      });
    },
    [
      activeTool,
      doc.footprints,
      doc.heightMm,
      doc.widthMm,
      onCancelPlacePart,
      onChangeTool,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
    ]
  );

  const startMovingVia = useCallback(
    (viaId: string) => {
      const via = doc.vias.find((v) => v.id === viaId);
      if (!via) return;
      onCancelPlacePart?.();
      setTraceDraft(null);
      setMeanderTune(null);
      setDragFp(null);
      setDragLabel(null);
      setSelectedLabelFpId(null);
      setPcbCtxMenu(null);
      if (activeTool !== 'select') onChangeTool('select');
      onSelectFootprint(null);
      onSelectTrace?.(null);
      onSelectVia?.(via.id);
      setMovingVia({
        viaId: via.id,
        origXMm: via.xMm,
        origYMm: via.yMm,
        liveXMm: via.xMm,
        liveYMm: via.yMm,
      });
    },
    [
      activeTool,
      doc.vias,
      onCancelPlacePart,
      onChangeTool,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
    ]
  );

  const startMovingLabel = useCallback(
    (footprintId: string) => {
      const fp = doc.footprints.find((f) => f.id === footprintId);
      if (!fp || fp.labelHidden) return;
      onCancelPlacePart?.();
      setTraceDraft(null);
      setMeanderTune(null);
      setDragFp(null);
      setMovingVia(null);
      setPcbCtxMenu(null);
      if (activeTool !== 'select') onChangeTool('select');
      onSelectFootprint(null);
      onSelectTrace?.(null);
      onSelectVia?.(null);
      setSelectedLabelFpId(fp.id);
      const origDx = fp.labelOffsetMm?.dx ?? 0;
      const origDy = fp.labelOffsetMm?.dy ?? 0;
      const anchorX = cursorMm ? cursorMm.x : fp.xMm + origDx;
      const anchorY = cursorMm ? cursorMm.y : fp.yMm + origDy;
      setDragLabel({
        footprintId: fp.id,
        pointerId: null,
        startBoardX: anchorX,
        startBoardY: anchorY,
        origDx,
        origDy,
        liveDx: origDx,
        liveDy: origDy,
      });
    },
    [
      activeTool,
      cursorMm,
      doc.footprints,
      onCancelPlacePart,
      onChangeTool,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
    ]
  );

  const ghostFootprint = useMemo(
    () => (placingCatalogId ? buildPreviewFootprintFromCatalog(placingCatalogId, 'NEW') : null),
    [placingCatalogId]
  );

  // Reset ghost rotation when picking a new part from the library
  useEffect(() => {
    setGhostRot(0);
  }, [placingCatalogId]);

  // Smooth zoom/center when clicking a DRC violation marker in the inspector
  useEffect(() => {
    if (!focusTargetMm) return;
    setView((prev) => ({
      cx: focusTargetMm.xMm,
      cy: focusTargetMm.yMm,
      pxPerMm: Math.max(prev.pxPerMm, 14),
    }));
  }, [focusTargetMm]);

  const clearRouteWarning = useCallback(() => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    setRouteWarning(null);
  }, []);

  const showRouteWarning = useCallback((msg: string) => {
    if (warningTimerRef.current !== null) {
      window.clearTimeout(warningTimerRef.current);
    }
    setRouteWarning(msg);
    warningTimerRef.current = window.setTimeout(() => {
      warningTimerRef.current = null;
      setRouteWarning(null);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (warningTimerRef.current !== null) {
        window.clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const fitBoard = useCallback(
    (sizeOverride?: { w: number; h: number }) => {
      const sz = sizeOverride ?? hostSize;
      // Clean unobstructed full-canvas margins (all 2D tools, layers & zoom live in the top CST Ribbon!)
      const padLeftPx = 44;
      const padRightPx = 44;
      const padTopPx = 30;
      const padBottomPx = 48;
      const availW = Math.max(180, sz.w - padLeftPx - padRightPx);
      const availH = Math.max(150, sz.h - padTopPx - padBottomPx);

      // Fit full board + outer millimeter rulers (x in [-5.5, width+2], y in [-4.5, height+5.5])
      const minXMm = -5.5;
      const maxXMm = doc.widthMm + 2;
      const minYMm = -4.5;
      const maxYMm = doc.heightMm + 5.5;
      const spanWMm = Math.max(20, maxXMm - minXMm);
      const spanHMm = Math.max(20, maxYMm - minYMm);

      const scale = Math.min(availW / spanWMm, availH / spanHMm);
      const pxPerMm = Math.max(2.0, Math.min(28, scale));

      const openCenterX = (padLeftPx + (sz.w - padRightPx)) / 2;
      const openCenterY = (padTopPx + (sz.h - padBottomPx)) / 2;
      const shiftXMm = (sz.w / 2 - openCenterX) / pxPerMm;
      const shiftYMm = (sz.h / 2 - openCenterY) / pxPerMm;

      setView({
        cx: (minXMm + maxXMm) / 2 + shiftXMm,
        cy: (minYMm + maxYMm) / 2 + shiftYMm,
        pxPerMm,
      });
    },
    [doc.widthMm, doc.heightMm, hostSize, lang]
  );

  // Track canvas host dimensions cleanly
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setHostSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      ro?.disconnect();
    };
  }, []);

  // Auto-fit when board dimensions, language direction, or measured viewport size changes
  const prevBoardDimsRef = useRef<string>('');
  useEffect(() => {
    const key = `${doc.widthMm.toFixed(1)}x${doc.heightMm.toFixed(1)}:${lang}:${Math.round(hostSize.w)}x${Math.round(hostSize.h)}`;
    if (prevBoardDimsRef.current !== key && hostSize.w > 40 && hostSize.h > 40) {
      prevBoardDimsRef.current = key;
      fitBoard(hostSize);
    }
  }, [doc.widthMm, doc.heightMm, hostSize, lang, fitBoard]);

  // Convert client pointer position to board millimeter coordinates
  const clientToBoardMm = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: doc.widthMm / 2, y: doc.heightMm / 2 };
      const rect = svg.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const halfWMm = rect.width / (2 * view.pxPerMm);
      const halfHMm = rect.height / (2 * view.pxPerMm);
      return {
        x: view.cx - halfWMm + sx / view.pxPerMm,
        y: view.cy - halfHMm + sy / view.pxPerMm,
      };
    },
    [doc.widthMm, doc.heightMm, view]
  );

  // Mid-route layer switching with clean segment commit + automatic plated via insertion
  const switchLayerWithAutoVia = useCallback(
    (nextLayer: PcbLayer, allowCursorWaypoint: boolean) => {
      onChangeLayer(nextLayer);
      clearRouteWarning();
      if (nextLayer === 'F.Cu' && !layers.fCu) onToggleLayerVis('fCu');
      if (nextLayer === 'B.Cu' && !layers.bCu) onToggleLayerVis('bCu');

      setTraceDraft((cur) => {
        if (!cur || cur.layer === nextLayer) return cur;

        let activePts = cur.points;
        const lastPt = activePts[activePts.length - 1];
        if (
          allowCursorWaypoint &&
          cursorMm &&
          cursorMm.x >= 0.5 &&
          cursorMm.x <= doc.widthMm - 0.5 &&
          cursorMm.y >= 0.5 &&
          cursorMm.y <= doc.heightMm - 0.5
        ) {
          const snapped = {
            x: Math.max(1.5, Math.min(doc.widthMm - 1.5, snapToGrid(cursorMm.x))),
            y: Math.max(1.5, Math.min(doc.heightMm - 1.5, snapToGrid(cursorMm.y))),
          };
          if (Math.hypot(snapped.x - lastPt.x, snapped.y - lastPt.y) >= 0.05) {
            activePts = [...activePts, ...computeDraftLegPoints(lastPt, snapped).slice(1)];
          }
        }

        const newSegs = pointsToDraftSegments(cur.layer, activePts, {
          shapeMode: traceShapeMode,
          meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
        });
        const transitionPt = activePts[activePts.length - 1];
        const nextCommitted = [...cur.committedSegments, ...newSegs];

        // Drop a plated via at the transition point once copper has left the start through-hole pad
        let nextVias = cur.vias;
        if (nextCommitted.length > 0) {
          const alreadyHasVia = cur.vias.some(
            (v) => Math.hypot(v.x - transitionPt.x, v.y - transitionPt.y) < 0.05
          );
          if (!alreadyHasVia) {
            nextVias = [...cur.vias, { x: transitionPt.x, y: transitionPt.y }];
          }
        }

        return {
          ...cur,
          layer: nextLayer,
          points: [transitionPt],
          committedSegments: nextCommitted,
          vias: nextVias,
        };
      });
    },
    [
      clearRouteWarning,
      computeDraftLegPoints,
      cursorMm,
      doc.heightMm,
      doc.widthMm,
      layers.bCu,
      layers.fCu,
      meanderSpec,
      onChangeLayer,
      onToggleLayerVis,
      traceShapeMode,
    ]
  );

  // Expose Zoom / Fit / Mid-Route Layer+Via actions cleanly to the top CST Ribbon
  useEffect(() => {
    if (!actionRef) return;
    actionRef.current = {
      zoomIn: () => setView((v) => ({ ...v, pxPerMm: Math.min(36, v.pxPerMm * 1.2) })),
      zoomOut: () => setView((v) => ({ ...v, pxPerMm: Math.max(2.0, v.pxPerMm / 1.2) })),
      fitBoard: () => fitBoard(),
      switchLayerWithAutoVia: (layer: PcbLayer) => switchLayerWithAutoVia(layer, false),
    };
    return () => {
      actionRef.current = null;
    };
  }, [actionRef, fitBoard, switchLayerWithAutoVia]);

  const computeInteractiveTuneResult = useCallback(
    (tune: InteractiveMeanderTuneState, cursor: { x: number; y: number } | null) => {
      const dx = tune.end.x - tune.start.x;
      const dy = tune.end.y - tune.start.y;
      const straightLen = Math.hypot(dx, dy);
      if (straightLen < 0.5) return null;
      const ux = dx / straightLen;
      const uy = dy / straightLen;
      const nx = -uy;
      const ny = ux;
      let amp = tune.spec.amplitudeMm;
      const side: PcbMeanderSide = tune.spec.side;
      if (cursor) {
        const px = cursor.x - tune.start.x;
        const py = cursor.y - tune.start.y;
        const perp = px * nx + py * ny;
        amp = Math.max(0.5, Math.min(12.0, Number(Math.abs(perp).toFixed(2))));
      }
      const nextSpec: PcbMeanderSpec = {
        ...tune.spec,
        amplitudeMm: amp,
        side,
      };
      const res = generateMeanderPolyline(
        tune.start,
        tune.end,
        nextSpec,
        tune.widthMm,
        fabSpec.minClearanceMm
      );
      const delayPs = computeMicrostripPropagationDelayPs(
        res.totalLengthMm,
        materialMeta.er,
        tune.widthMm,
        doc.thicknessMm
      ).delayPs;
      return { ...res, delayPs };
    },
    [doc.thicknessMm, fabSpec.minClearanceMm, materialMeta.er]
  );

  // Keyboard shortcuts inside 2D PCB canvas (`Shift+Space` cycle shape, `Space` flip knee / style, `[`/`]` amp, `-`/`=` pitch, `M` tune, `R`/`W`/`V`/`S`/`L`/`F`/`Esc`)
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
        if (pcbCtxMenu) {
          e.preventDefault();
          setPcbCtxMenu(null);
          return;
        }
        if (dragFp) {
          e.preventDefault();
          setDragFp(null);
          return;
        }
        if (dragLabel) {
          e.preventDefault();
          setDragLabel(null);
          return;
        }
        if (movingVia) {
          e.preventDefault();
          setMovingVia(null);
          return;
        }
        if (meanderTune) {
          e.preventDefault();
          setMeanderTune(null);
          return;
        }
        if (placingCatalogId) {
          e.preventDefault();
          onCancelPlacePart?.();
          return;
        }
        if (traceDraft) {
          e.preventDefault();
          setTraceDraft(null);
          clearRouteWarning();
          return;
        }
        onHighlightNet(null);
        onSelectFootprint(null);
        onSelectTrace?.(null);
        onSelectVia?.(null);
        setSelectedLabelFpId(null);
        return;
      }
      // Shift+Space: cycle through all 5 trace shape modes (`45° -> 90° -> Arc -> Meander -> Free`)
      if (e.code === 'Space' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onChangeTraceShapeMode?.(cyclePcbTraceShape(traceShapeMode));
        return;
      }
      // Space (no shift): flip elbow knee while routing OR cycle Meander style (`Rounded -> 45° -> 90°`)
      if (e.code === 'Space' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        if (meanderTune) {
          e.preventDefault();
          setMeanderTune((cur) =>
            cur
              ? { ...cur, spec: { ...cur.spec, style: cyclePcbMeanderStyle(cur.spec.style) } }
              : null
          );
          return;
        }
        if (traceDraft || activeTool === 'route') {
          e.preventDefault();
          if (traceShapeMode === 'meander') {
            onChangeMeanderSpec?.({
              ...meanderSpec,
              style: cyclePcbMeanderStyle(meanderSpec.style),
            });
          } else {
            setFlipKnee((v) => !v);
          }
          return;
        }
      }
      // Live Meander Amplitude (`[` / `]`) & Pitch (`-` / `=`) tuning during routing or interactive tune
      if ((e.key === '[' || e.key === ']') && !e.ctrlKey && !e.metaKey) {
        const delta = e.key === ']' ? 0.3 : -0.3;
        if (meanderTune) {
          e.preventDefault();
          setMeanderTune((cur) =>
            cur
              ? {
                  ...cur,
                  spec: {
                    ...cur.spec,
                    amplitudeMm: Number(
                      Math.max(0.5, Math.min(12.0, cur.spec.amplitudeMm + delta)).toFixed(2)
                    ),
                  },
                }
              : null
          );
          return;
        }
        if (traceShapeMode === 'meander') {
          e.preventDefault();
          onChangeMeanderSpec?.({
            ...meanderSpec,
            amplitudeMm: Number(
              Math.max(0.5, Math.min(12.0, meanderSpec.amplitudeMm + delta)).toFixed(2)
            ),
          });
          return;
        }
      }
      if ((e.key === '-' || e.key === '=' || e.key === '+') && !e.ctrlKey && !e.metaKey) {
        const delta = e.key === '-' ? -0.15 : 0.15;
        if (meanderTune) {
          e.preventDefault();
          const safeFloor = computeSafeMeanderPitchMm(0.01, meanderTune.widthMm, fabSpec.minClearanceMm);
          setMeanderTune((cur) =>
            cur
              ? {
                  ...cur,
                  spec: {
                    ...cur.spec,
                    pitchMm: Number(Math.max(safeFloor, Math.min(8.0, cur.spec.pitchMm + delta)).toFixed(2)),
                  },
                }
              : null
          );
          return;
        }
        if (traceShapeMode === 'meander' && (traceDraft || activeTool === 'route')) {
          e.preventDefault();
          const safeFloor = computeSafeMeanderPitchMm(0.01, manualTraceWidthMm, fabSpec.minClearanceMm);
          onChangeMeanderSpec?.({
            ...meanderSpec,
            pitchMm: Number(Math.max(safeFloor, Math.min(8.0, meanderSpec.pitchMm + delta)).toFixed(2)),
          });
          return;
        }
      }
      if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !traceDraft) {
        if (selectedLabelFpId && onMoveFootprintLabel) {
          e.preventDefault();
          startMovingLabel(selectedLabelFpId);
          return;
        }
        if (selectedFootprintId) {
          e.preventDefault();
          startMovingFootprint(selectedFootprintId);
          return;
        }
        if (selectedViaId && onMoveVia) {
          e.preventDefault();
          startMovingVia(selectedViaId);
          return;
        }
        if (selectedTraceId) {
          e.preventDefault();
          startInteractiveMeanderTune(selectedTraceId);
          return;
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey) {
        if (selectedLabelFpId && onSetFootprintLabelHidden) {
          e.preventDefault();
          onSetFootprintLabelHidden(selectedLabelFpId, true);
          setSelectedLabelFpId(null);
          return;
        }
        if (selectedFootprintId && onDeleteFootprint) {
          e.preventDefault();
          onDeleteFootprint(selectedFootprintId);
          onSelectFootprint(null);
          return;
        }
        if (selectedTraceId && onDeleteTrace) {
          e.preventDefault();
          onDeleteTrace(selectedTraceId);
          onSelectTrace?.(null);
          return;
        }
        if (selectedViaId && onDeleteVia) {
          e.preventDefault();
          onDeleteVia(selectedViaId);
          onSelectVia?.(null);
          return;
        }
      }
      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        if (placingCatalogId) {
          e.preventDefault();
          setGhostRot((cur) => (((cur + (e.shiftKey ? 270 : 90)) % 360) as 0 | 90 | 180 | 270));
          return;
        }
        if (selectedFootprintId) {
          e.preventDefault();
          onRotateFootprint(selectedFootprintId, e.shiftKey ? 'ccw' : 'cw');
        }
        return;
      }
      if (e.code === 'KeyW' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onCancelPlacePart?.();
        setMeanderTune(null);
        onChangeTool(activeTool === 'route' ? 'select' : 'route');
        setTraceDraft(null);
        clearRouteWarning();
        return;
      }
      if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onCancelPlacePart?.();
        setMeanderTune(null);
        onChangeTool('select');
        setTraceDraft(null);
        clearRouteWarning();
        return;
      }
      if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onCancelPlacePart?.();
        setMeanderTune(null);
        onChangeTool(activeTool === 'via' ? 'select' : 'via');
        setTraceDraft(null);
        clearRouteWarning();
        return;
      }
      if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        switchLayerWithAutoVia(activeLayer === 'F.Cu' ? 'B.Cu' : 'F.Cu', true);
        return;
      }
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        fitBoard();
        return;
      }
      if (e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && selectedTraceId && onOpenTraceDatasheet) {
        e.preventDefault();
        onOpenTraceDatasheet(selectedTraceId);
        return;
      }
      if (e.key === 'Enter' && traceDraft) {
        const tailSegs = pointsToDraftSegments(traceDraft.layer, traceDraft.points, {
          shapeMode: traceShapeMode,
          meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
        });
        const allSegs = [...traceDraft.committedSegments, ...tailSegs];
        if (allSegs.length > 0) {
          e.preventDefault();
          const netName = traceDraft.netId ?? '';
          const widthMm =
            manualTraceWidthMm > 0
              ? manualTraceWidthMm
              : isPowerNetName(netName)
                ? 0.65
                : 0.32;
          if (onCommitManualRoute) {
            const res = onCommitManualRoute({
              startPad: traceDraft.startPadRef,
              explicitNetId: traceDraft.netId,
              segments: allSegs,
              vias: traceDraft.vias.map((v) => ({ xMm: v.x, yMm: v.y })),
              widthMm,
              shapeMode: traceShapeMode,
              meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
            });
            if (res.assignedNetId) onHighlightNet(res.assignedNetId);
          } else if (traceDraft.netId) {
            onCommitRoute(traceDraft.netId, draftSegmentsToRuns(allSegs, widthMm), traceDraft.vias);
          }
          setTraceDraft(null);
          clearRouteWarning();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeLayer,
    activeTool,
    clearRouteWarning,
    dragFp,
    dragLabel,
    fabSpec.minClearanceMm,
    fitBoard,
    manualTraceWidthMm,
    meanderSpec,
    meanderTune,
    movingVia,
    onCancelPlacePart,
    onChangeMeanderSpec,
    onChangeTool,
    onChangeTraceShapeMode,
    onCommitManualRoute,
    onCommitRoute,
    onDeleteFootprint,
    onDeleteTrace,
    onDeleteVia,
    onHighlightNet,
    onMoveFootprintLabel,
    onMoveVia,
    onOpenTraceDatasheet,
    onRotateFootprint,
    onSelectFootprint,
    onSelectTrace,
    onSelectVia,
    onSetFootprintLabelHidden,
    pcbCtxMenu,
    placingCatalogId,
    selectedFootprintId,
    selectedLabelFpId,
    selectedTraceId,
    selectedViaId,
    startInteractiveMeanderTune,
    startMovingFootprint,
    startMovingLabel,
    startMovingVia,
    switchLayerWithAutoVia,
    traceDraft,
    traceShapeMode,
  ]);

  // Cancel trace draft if tool changes away from route
  useEffect(() => {
    if (activeTool !== 'route' && traceDraft) {
      setTraceDraft(null);
      clearRouteWarning();
    }
  }, [activeTool, clearRouteWarning, traceDraft]);

  // Native non-passive wheel zoom around pointer (eliminates Chrome passive preventDefault warning!)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const before = clientToBoardMm(e.clientX, e.clientY);
      setView((prev) => {
        const nextScale = Math.max(2.0, Math.min(36, prev.pxPerMm * factor));
        const rect = svg.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const nextHalfW = rect.width / (2 * nextScale);
        const nextHalfH = rect.height / (2 * nextScale);
        return {
          pxPerMm: nextScale,
          cx: before.x - sx / nextScale + nextHalfW,
          cy: before.y - sy / nextScale + nextHalfH,
        };
      });
    };
    svg.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onNativeWheel);
  }, [clientToBoardMm]);

  const handleSvgPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      // Click-to-place Footprint Move Mode (`M` / right-click Move) commit on left-click
      if (e.button === 0 && dragFp && dragFp.pointerId === null) {
        onMoveFootprint(dragFp.footprintId, dragFp.liveXMm, dragFp.liveYMm);
        setDragFp(null);
        return;
      }

      // Click-to-place Silkscreen Label Move Mode (`M` / right-click Move Label) commit on left-click
      if (e.button === 0 && dragLabel && dragLabel.pointerId === null) {
        onMoveFootprintLabel?.(dragLabel.footprintId, {
          dx: dragLabel.liveDx,
          dy: dragLabel.liveDy,
        });
        setDragLabel(null);
        return;
      }

      // Click-to-place Via Move Mode (`M` / right-click Move Via) commit on left-click
      if (e.button === 0 && movingVia) {
        onMoveVia?.(movingVia.viaId, movingVia.liveXMm, movingVia.liveYMm);
        setMovingVia(null);
        return;
      }

      // Interactive Perpendicular Meander Tuning commit on left-click
      if (e.button === 0 && meanderTune && onConvertTraceToMeander) {
        const pt = clientToBoardMm(e.clientX, e.clientY);
        const tuned = computeInteractiveTuneResult(meanderTune, pt);
        if (tuned) {
          onConvertTraceToMeander(meanderTune.traceId, tuned.spec);
        }
        setMeanderTune(null);
        return;
      }

      // Ghost part placement on left-click
      if (e.button === 0 && placingCatalogId && onPlacePart) {
        const pt = clientToBoardMm(e.clientX, e.clientY);
        const sx = snapToGrid(pt.x);
        const sy = snapToGrid(pt.y);
        onPlacePart(placingCatalogId, sx, sy, ghostRot);
        return;
      }

      // Standalone Via tool on left-click
      if (e.button === 0 && activeTool === 'via' && onAddVia) {
        const pt = clientToBoardMm(e.clientX, e.clientY);
        onAddVia(snapToGrid(pt.x), snapToGrid(pt.y), highlightedNetId);
        return;
      }

      // When right-clicking while moving a footprint/label/via, tuning meander, or placing a part,
      // don't hijack into panState so right-click ALWAYS exits the active mode cleanly!
      if (e.button === 2 && (dragFp || dragLabel || movingVia || meanderTune || placingCatalogId)) {
        rightDownPosRef.current = null;
        return;
      }

      // Middle or right click pans in any tool; left click on empty canvas pans in select/delete mode
      if (
        e.button === 1 ||
        e.button === 2 ||
        (e.button === 0 && (activeTool === 'select' || activeTool === 'delete'))
      ) {
        if (e.button === 2) {
          rightDownPosRef.current = { x: e.clientX, y: e.clientY };
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        setPanState({
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startCx: view.cx,
          startCy: view.cy,
        });
        if (e.button === 0) {
          onSelectFootprint(null);
          onSelectTrace?.(null);
          onSelectVia?.(null);
          setSelectedLabelFpId(null);
          onHighlightNet(null);
        }
        return;
      }

      // Left click in route mode while drafting adds a snapped waypoint using the active Trace Shape mode!
      if (e.button === 0 && activeTool === 'route' && traceDraft) {
        clearRouteWarning();
        const pt = clientToBoardMm(e.clientX, e.clientY);
        const snapped = {
          x: Math.max(1.5, Math.min(doc.widthMm - 1.5, snapToGrid(pt.x))),
          y: Math.max(1.5, Math.min(doc.heightMm - 1.5, snapToGrid(pt.y))),
        };
        const last = traceDraft.points[traceDraft.points.length - 1];
        const segPts = computeDraftLegPoints(last, snapped).slice(1);
        setTraceDraft({
          ...traceDraft,
          points: [...traceDraft.points, ...segPts],
        });
      }
    },
    [
      activeTool,
      clearRouteWarning,
      clientToBoardMm,
      computeDraftLegPoints,
      computeInteractiveTuneResult,
      doc.heightMm,
      doc.widthMm,
      dragFp,
      dragLabel,
      ghostRot,
      highlightedNetId,
      meanderTune,
      movingVia,
      onAddVia,
      onConvertTraceToMeander,
      onHighlightNet,
      onMoveFootprint,
      onMoveFootprintLabel,
      onMoveVia,
      onPlacePart,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
      placingCatalogId,
      traceDraft,
      view.cx,
      view.cy,
    ]
  );

  const handleSvgPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const mm = clientToBoardMm(e.clientX, e.clientY);
      setCursorMm(mm);

      if (dragFp && (dragFp.pointerId === null || e.pointerId === dragFp.pointerId)) {
        const nextX = Math.max(
          dragFp.minX,
          Math.min(dragFp.maxX, snapToGrid(mm.x - dragFp.offsetXMm))
        );
        const nextY = Math.max(
          dragFp.minY,
          Math.min(dragFp.maxY, snapToGrid(mm.y - dragFp.offsetYMm))
        );
        if (nextX !== dragFp.liveXMm || nextY !== dragFp.liveYMm) {
          setDragFp((cur) => (cur ? { ...cur, liveXMm: nextX, liveYMm: nextY } : null));
        }
        return;
      }

      if (dragLabel && (dragLabel.pointerId === null || e.pointerId === dragLabel.pointerId)) {
        const nextDx = Number((dragLabel.origDx + (mm.x - dragLabel.startBoardX)).toFixed(2));
        const nextDy = Number((dragLabel.origDy + (mm.y - dragLabel.startBoardY)).toFixed(2));
        if (nextDx !== dragLabel.liveDx || nextDy !== dragLabel.liveDy) {
          setDragLabel((cur) => (cur ? { ...cur, liveDx: nextDx, liveDy: nextDy } : null));
        }
        return;
      }

      if (movingVia) {
        const nextX = Math.max(1.5, Math.min(doc.widthMm - 1.5, snapToGrid(mm.x)));
        const nextY = Math.max(1.5, Math.min(doc.heightMm - 1.5, snapToGrid(mm.y)));
        if (nextX !== movingVia.liveXMm || nextY !== movingVia.liveYMm) {
          setMovingVia((cur) => (cur ? { ...cur, liveXMm: nextX, liveYMm: nextY } : null));
        }
        return;
      }

      if (panState && e.pointerId === panState.pointerId) {
        const dxPx = e.clientX - panState.startClientX;
        const dyPx = e.clientY - panState.startClientY;
        setView((prev) => ({
          ...prev,
          cx: panState.startCx - dxPx / prev.pxPerMm,
          cy: panState.startCy - dyPx / prev.pxPerMm,
        }));
      }
    },
    [clientToBoardMm, doc.heightMm, doc.widthMm, dragFp, dragLabel, movingVia, panState]
  );

  const handleSvgPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (dragFp && dragFp.pointerId !== null && e.pointerId === dragFp.pointerId) {
        const moved =
          Math.abs(dragFp.liveXMm - dragFp.origXMm) > 0.05 ||
          Math.abs(dragFp.liveYMm - dragFp.origYMm) > 0.05;
        if (moved) {
          onMoveFootprint(dragFp.footprintId, dragFp.liveXMm, dragFp.liveYMm);
        }
        setDragFp(null);
      }
      if (dragLabel && dragLabel.pointerId !== null && e.pointerId === dragLabel.pointerId) {
        const moved =
          Math.abs(dragLabel.liveDx - dragLabel.origDx) > 0.08 ||
          Math.abs(dragLabel.liveDy - dragLabel.origDy) > 0.08;
        if (moved) {
          onMoveFootprintLabel?.(dragLabel.footprintId, {
            dx: dragLabel.liveDx,
            dy: dragLabel.liveDy,
          });
        }
        setDragLabel(null);
      }
      if (panState && e.pointerId === panState.pointerId) {
        setPanState(null);
      }
    },
    [dragFp, dragLabel, onMoveFootprint, onMoveFootprintLabel, panState]
  );

  const handleFootprintPointerDown = useCallback(
    (e: React.PointerEvent<SVGGElement>, fp: PcbFootprint) => {
      if (e.button === 0 && dragFp && dragFp.pointerId === null) {
        e.stopPropagation();
        onMoveFootprint(dragFp.footprintId, dragFp.liveXMm, dragFp.liveYMm);
        setDragFp(null);
        return;
      }
      if (e.button === 0 && dragLabel && dragLabel.pointerId === null) {
        e.stopPropagation();
        onMoveFootprintLabel?.(dragLabel.footprintId, {
          dx: dragLabel.liveDx,
          dy: dragLabel.liveDy,
        });
        setDragLabel(null);
        return;
      }
      if (e.button === 0 && movingVia) {
        e.stopPropagation();
        onMoveVia?.(movingVia.viaId, movingVia.liveXMm, movingVia.liveYMm);
        setMovingVia(null);
        return;
      }
      if (e.button !== 0 || placingCatalogId) return;
      if (activeTool === 'delete' && onDeleteFootprint) {
        e.stopPropagation();
        onDeleteFootprint(fp.id);
        onSelectFootprint(null);
        return;
      }
      if (activeTool !== 'select') return;
      e.stopPropagation();
      setSelectedLabelFpId(null);
      onSelectFootprint(fp.id);
      onSelectTrace?.(null);
      onSelectVia?.(null);
      const mm = clientToBoardMm(e.clientX, e.clientY);
      const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
      const rotHalfW = (isRot90 ? fp.heightMm : fp.widthMm) / 2;
      const rotHalfH = (isRot90 ? fp.widthMm : fp.heightMm) / 2;
      const minX = rotHalfW + PCB_EDGE_CLEARANCE_MM;
      const maxX = Math.max(minX, doc.widthMm - rotHalfW - PCB_EDGE_CLEARANCE_MM);
      const minY = rotHalfH + PCB_EDGE_CLEARANCE_MM;
      const maxY = Math.max(minY, doc.heightMm - rotHalfH - PCB_EDGE_CLEARANCE_MM);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDragFp({
        footprintId: fp.id,
        pointerId: e.pointerId,
        offsetXMm: mm.x - fp.xMm,
        offsetYMm: mm.y - fp.yMm,
        origXMm: fp.xMm,
        origYMm: fp.yMm,
        liveXMm: fp.xMm,
        liveYMm: fp.yMm,
        minX,
        maxX,
        minY,
        maxY,
      });
    },
    [
      activeTool,
      clientToBoardMm,
      doc.heightMm,
      doc.widthMm,
      dragFp,
      movingVia,
      onDeleteFootprint,
      onMoveFootprint,
      onMoveFootprintLabel,
      onMoveVia,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
      placingCatalogId,
      dragLabel,
    ]
  );

  const handleLabelPointerDown = useCallback(
    (e: React.PointerEvent<SVGGElement>, fp: PcbFootprint) => {
      if (e.button === 0 && dragLabel && dragLabel.pointerId === null) {
        e.stopPropagation();
        onMoveFootprintLabel?.(dragLabel.footprintId, {
          dx: dragLabel.liveDx,
          dy: dragLabel.liveDy,
        });
        setDragLabel(null);
        return;
      }
      if (e.button !== 0 || placingCatalogId) return;
      if (activeTool === 'delete' && onSetFootprintLabelHidden) {
        e.stopPropagation();
        onSetFootprintLabelHidden(fp.id, true);
        setSelectedLabelFpId(null);
        return;
      }
      if (activeTool !== 'select') return;
      e.stopPropagation();
      onSelectFootprint(null);
      onSelectTrace?.(null);
      onSelectVia?.(null);
      setSelectedLabelFpId(fp.id);
      const mm = clientToBoardMm(e.clientX, e.clientY);
      const origDx = fp.labelOffsetMm?.dx ?? 0;
      const origDy = fp.labelOffsetMm?.dy ?? 0;
      svgRef.current?.setPointerCapture(e.pointerId);
      setDragLabel({
        footprintId: fp.id,
        pointerId: e.pointerId,
        startBoardX: mm.x,
        startBoardY: mm.y,
        origDx,
        origDy,
        liveDx: origDx,
        liveDy: origDy,
      });
    },
    [
      activeTool,
      clientToBoardMm,
      dragLabel,
      onMoveFootprintLabel,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
      onSetFootprintLabelHidden,
      placingCatalogId,
    ]
  );

  const handlePadClick = useCallback(
    (e: React.MouseEvent<SVGGElement>, fp: PcbFootprint, pad: PcbPad) => {
      e.stopPropagation();
      if (placingCatalogId) return;
      if (activeTool === 'delete' && onDeleteFootprint) {
        onDeleteFootprint(fp.id);
        return;
      }
      if (activeTool !== 'route') {
        if (pad.netId) onHighlightNet(pad.netId);
        onSelectFootprint(fp.id);
        onSelectTrace?.(null);
        onSelectVia?.(null);
        return;
      }
      const pos = getPadWorldMm(fp, pad);
      const padKey = `${fp.id}:${pad.id}`;

      if (!traceDraft) {
        const net = pad.netId;
        if (net) onHighlightNet(net);
        clearRouteWarning();
        setTraceDraft({
          netId: net,
          layer: activeLayer,
          startPadKey: padKey,
          startPadRef: { footprintId: fp.id, padId: pad.id },
          points: [pos],
          committedSegments: [],
          vias: [],
        });
        return;
      }

      if (padKey === traceDraft.startPadKey) {
        setTraceDraft(null);
        clearRouteWarning();
        return;
      }

      // Foreign-net short guard: prevent accidental short circuits between two distinct assigned nets
      if (traceDraft.netId && pad.netId && pad.netId !== traceDraft.netId) {
        onHighlightNet(traceDraft.netId);
        showRouteWarning(
          lang === 'fa'
            ? `اتصال به نت متفاوت (${pad.netId}) مجاز نیست`
            : `Cannot connect to different net ${pad.netId}`
        );
        return;
      }

      // Finish trace cleanly on valid destination pad using the active 5-shape routing mode!
      const last = traceDraft.points[traceDraft.points.length - 1];
      const legPts = computeDraftLegPoints(last, pos);
      const finalPoints = [...traceDraft.points, ...legPts.slice(1)];
      const shapeGroupId =
        traceShapeMode === 'meander' || traceShapeMode === 'curved'
          ? `grp_${Date.now().toString(36)}`
          : undefined;
      const baseEndpoints: [[number, number], [number, number]] | undefined =
        shapeGroupId && finalPoints.length >= 2
          ? [
              [finalPoints[0].x, finalPoints[0].y],
              [pos.x, pos.y],
            ]
          : undefined;
      const allSegs = [
        ...traceDraft.committedSegments,
        ...pointsToDraftSegments(traceDraft.layer, finalPoints, {
          shapeMode: traceShapeMode,
          meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
          shapeGroupId,
          baseEndpoints,
        }),
      ];
      if (allSegs.length > 0) {
        const resolvedNetName = traceDraft.netId ?? pad.netId ?? '';
        const widthMm =
          manualTraceWidthMm > 0
            ? manualTraceWidthMm
            : isPowerNetName(resolvedNetName)
              ? 0.65
              : 0.32;
        if (onCommitManualRoute) {
          const res = onCommitManualRoute({
            startPad: traceDraft.startPadRef,
            endPad: { footprintId: fp.id, padId: pad.id },
            explicitNetId: resolvedNetName || null,
            segments: allSegs,
            vias: traceDraft.vias.map((v) => ({ xMm: v.x, yMm: v.y })),
            widthMm,
            shapeMode: traceShapeMode,
            meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
          });
          if (res.blockedReasonEn) {
            showRouteWarning(lang === 'fa' ? res.blockedReasonFa ?? res.blockedReasonEn : res.blockedReasonEn);
            return;
          }
          if (res.assignedNetId) onHighlightNet(res.assignedNetId);
        } else {
          const fallbackNet = resolvedNetName || `NET_${fp.designator}_${pad.pinName}`;
          onCommitRoute(fallbackNet, draftSegmentsToRuns(allSegs, widthMm), traceDraft.vias);
        }
      }
      setTraceDraft(null);
      clearRouteWarning();
    },
    [
      activeLayer,
      activeTool,
      clearRouteWarning,
      computeDraftLegPoints,
      lang,
      manualTraceWidthMm,
      meanderSpec,
      onCommitManualRoute,
      onCommitRoute,
      onDeleteFootprint,
      onHighlightNet,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
      placingCatalogId,
      showRouteWarning,
      traceDraft,
      traceShapeMode,
    ]
  );

  const maskPalette = SOLDERMASK_BOARD_FILL[doc.soldermask] ?? SOLDERMASK_BOARD_FILL.green;
  const activeNet = traceDraft?.netId ?? highlightedNetId ?? hoveredPadInfo?.netId ?? null;

  const halfWMm = hostSize.w / (2 * view.pxPerMm);
  const halfHMm = hostSize.h / (2 * view.pxPerMm);
  const vbMinX = view.cx - halfWMm;
  const vbMinY = view.cy - halfHMm;
  const vbW = halfWMm * 2;
  const vbH = halfHMm * 2;

  const bottomTraces = useMemo(
    () => doc.traces.filter((tr) => tr.layer === 'B.Cu'),
    [doc.traces]
  );
  const topTraces = useMemo(
    () => doc.traces.filter((tr) => tr.layer === 'F.Cu'),
    [doc.traces]
  );

  const silkscreenLabels = useMemo(() => {
    const overrides = dragFp
      ? new Map([[dragFp.footprintId, { xMm: dragFp.liveXMm, yMm: dragFp.liveYMm }]])
      : undefined;
    return resolveSilkscreenLabels(doc, overrides);
  }, [doc, dragFp]);

  const livePreviewData = useMemo(() => {
    if (!traceDraft || !cursorMm) return null;
    const snapped = {
      x: Math.max(1.5, Math.min(doc.widthMm - 1.5, snapToGrid(cursorMm.x))),
      y: Math.max(1.5, Math.min(doc.heightMm - 1.5, snapToGrid(cursorMm.y))),
    };
    const last = traceDraft.points[traceDraft.points.length - 1];
    const legPts = computeDraftLegPoints(last, snapped);
    const allPts = [...traceDraft.points, ...legPts.slice(1)];
    const committedLen = traceDraft.committedSegments.reduce(
      (acc, s) => acc + Math.hypot(s.x2 - s.x1, s.y2 - s.y1),
      0
    );
    const activeLen = computePolylineLengthMm(allPts);
    const totalLengthMm = committedLen + activeLen;
    const legLenMm = computePolylineLengthMm(legPts);
    const straightLegMm = Math.hypot(snapped.x - last.x, snapped.y - last.y);
    const addedLengthMm = Math.max(0, legLenMm - straightLegMm);
    const angleDeg =
      straightLegMm > 0.05
        ? Math.round((Math.atan2(snapped.y - last.y, snapped.x - last.x) * 180) / Math.PI)
        : 0;
    const delayPs = computeMicrostripPropagationDelayPs(
      totalLengthMm,
      materialMeta.er,
      manualTraceWidthMm,
      doc.thicknessMm
    ).delayPs;
    return {
      polyline: allPts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
      endPt: snapped,
      totalLengthMm,
      addedLengthMm,
      angleDeg,
      delayPs,
    };
  }, [
    computeDraftLegPoints,
    cursorMm,
    doc.heightMm,
    doc.thicknessMm,
    doc.widthMm,
    manualTraceWidthMm,
    materialMeta.er,
    traceDraft,
  ]);

  const liveMeanderTunePreview = useMemo(() => {
    if (!meanderTune) return null;
    const res = computeInteractiveTuneResult(meanderTune, cursorMm);
    if (!res) return null;
    return {
      ...res,
      polyline: res.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
      midPt: {
        x: (meanderTune.start.x + meanderTune.end.x) * 0.5,
        y: (meanderTune.start.y + meanderTune.end.y) * 0.5,
      },
    };
  }, [computeInteractiveTuneResult, cursorMm, meanderTune]);

  // Flatten all footprint pads in board world coordinates (used by Altium Copper Pour anti-pad masks & GND thermal reliefs)
  const allPadsWorld = useMemo(() => {
    const list: Array<{
      key: string;
      x: number;
      y: number;
      diameterMm: number;
      shape: PcbPad['shape'];
      isPin1: boolean;
      isGnd: boolean;
      rotationDeg: number;
    }> = [];
    for (const fp of doc.footprints) {
      const isDragging = dragFp?.footprintId === fp.id;
      const fx = isDragging ? dragFp.liveXMm : fp.xMm;
      const fy = isDragging ? dragFp.liveYMm : fp.yMm;
      const rad = (fp.rotationDeg * Math.PI) / 180;
      const c = Math.round(Math.cos(rad));
      const s = Math.round(Math.sin(rad));
      fp.pads.forEach((pad, padIdx) => {
        const wx = fx + pad.localXMm * c - pad.localYMm * s;
        const wy = fy + pad.localXMm * s + pad.localYMm * c;
        list.push({
          key: `${fp.id}:${pad.id}`,
          x: wx,
          y: wy,
          diameterMm: pad.diameterMm,
          shape: pad.shape,
          isPin1: padIdx === 0 || pad.shape === 'rect',
          isGnd: pad.netId !== null && pad.netId === doc.gndNetId,
          rotationDeg: fp.rotationDeg,
        });
      });
    }
    return list;
  }, [doc.footprints, doc.gndNetId, dragFp]);

  // Altium-style Net Name labels printed directly along copper tracks (`-15V`, `+5V`, `GND`, ...)
  const traceNetLabels = useMemo(() => {
    const out: Array<{
      id: string;
      netId: string;
      layer: PcbLayer;
      x: number;
      y: number;
      angleDeg: number;
      fontSize: number;
    }> = [];
    const seenGroups = new Set<string>();
    const normalizeUprightDeg = (dx: number, dy: number): number => {
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      while (deg > 90) deg -= 180;
      while (deg <= -90) deg += 180;
      return deg;
    };
    // Avoid overlapping trace net names underneath power/AC terminals & IC courtyards
    const insideAnyFootprint = (x: number, y: number): boolean => {
      for (const fp of doc.footprints) {
        const rot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
        const hw = (rot90 ? fp.heightMm : fp.widthMm) * 0.5 + 1.1;
        const hh = (rot90 ? fp.widthMm : fp.heightMm) * 0.5 + 1.1;
        if (Math.abs(x - fp.xMm) <= hw && Math.abs(y - fp.yMm) <= hh) {
          return true;
        }
      }
      return false;
    };
    for (const tr of doc.traces) {
      if (tr.layer === 'F.Cu' && !layers.fCu) continue;
      if (tr.layer === 'B.Cu' && !layers.bCu) continue;
      if (tr.shapeGroupId) {
        if (seenGroups.has(tr.shapeGroupId)) continue;
        seenGroups.add(tr.shapeGroupId);
        const ep = tr.baseEndpoints;
        if (!ep) continue;
        const dx = ep[1][0] - ep[0][0];
        const dy = ep[1][1] - ep[0][1];
        const len = Math.hypot(dx, dy);
        if (len < 4.5) continue;
        const mx = (ep[0][0] + ep[1][0]) * 0.5;
        const my = (ep[0][1] + ep[1][1]) * 0.5;
        if (insideAnyFootprint(mx, my)) continue;
        out.push({
          id: `nl-${tr.shapeGroupId}`,
          netId: tr.netId,
          layer: tr.layer,
          x: mx,
          y: my,
          angleDeg: normalizeUprightDeg(dx, dy),
          fontSize: Math.min(1.05, Math.max(0.62, tr.widthMm * 0.95)),
        });
        continue;
      }
      const dx = tr.x2 - tr.x1;
      const dy = tr.y2 - tr.y1;
      const len = Math.hypot(dx, dy);
      if (len < 4.2) continue;
      const mx = (tr.x1 + tr.x2) * 0.5;
      const my = (tr.y1 + tr.y2) * 0.5;
      if (insideAnyFootprint(mx, my)) continue;
      out.push({
        id: `nl-${tr.id}`,
        netId: tr.netId,
        layer: tr.layer,
        x: mx,
        y: my,
        angleDeg: normalizeUprightDeg(dx, dy),
        fontSize: Math.min(1.05, Math.max(0.55, tr.widthMm * 0.85)),
      });
    }
    return out;
  }, [doc.traces, doc.footprints, layers.bCu, layers.fCu]);

  const dragConflict = useMemo(() => {
    if (!dragFp) return null;
    const fp = doc.footprints.find((f) => f.id === dragFp.footprintId);
    if (!fp) return null;
    const res = checkFootprintLiveDragCollision(
      doc,
      fp,
      dragFp.liveXMm,
      dragFp.liveYMm,
      fp.rotationDeg,
      fp.id
    );
    return res.hasConflict ? res : null;
  }, [doc, dragFp]);

  const ghostConflict = useMemo(() => {
    if (!ghostFootprint || !cursorMm) return null;
    const sx = snapToGrid(cursorMm.x);
    const sy = snapToGrid(cursorMm.y);
    const res = checkFootprintLiveDragCollision(doc, ghostFootprint, sx, sy, ghostRot, null);
    return res.hasConflict ? res : null;
  }, [cursorMm, doc, ghostFootprint, ghostRot]);

  const rulerTicksX = useMemo(() => {
    const out: number[] = [];
    for (let x = 0; x <= doc.widthMm; x += 10) out.push(x);
    return out;
  }, [doc.widthMm]);

  const rulerTicksY = useMemo(() => {
    const out: number[] = [];
    for (let y = 0; y <= doc.heightMm; y += 10) out.push(y);
    return out;
  }, [doc.heightMm]);

  const handlePcbRightClick = useCallback(
    (
      e: React.MouseEvent,
      target:
        | { kind: 'canvas' }
        | { kind: 'trace'; id: string; netId: string }
        | { kind: 'via'; id: string; netId: string }
        | { kind: 'footprint'; id: string }
        | { kind: 'label'; id: string }
    ) => {
      e.preventDefault();
      e.stopPropagation();

      // Suppress menu/mode-exit if the right mouse button was dragged to pan the board
      const downPos = rightDownPosRef.current;
      rightDownPosRef.current = null;
      const hasCancelableMode =
        Boolean(traceDraft) ||
        Boolean(placingCatalogId) ||
        activeTool !== 'select' ||
        Boolean(dragFp || dragLabel || movingVia) ||
        Boolean(meanderTune);
      const maxDragPx = hasCancelableMode ? 12 : 5;
      if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) >= maxDragPx) {
        return;
      }

      const action = resolveUnifiedRightClickAction({
        hasActiveDraft: Boolean(traceDraft),
        isPlacing: Boolean(placingCatalogId),
        activeTool,
        isMovingOrDragging: Boolean(dragFp || dragLabel || movingVia),
        hasActiveViewOrSpecialMode: Boolean(meanderTune),
      });

      if (action === 'finish-or-cancel-draft') {
        if (traceDraft) {
          const tailSegs = pointsToDraftSegments(traceDraft.layer, traceDraft.points, {
            shapeMode: traceShapeMode,
            meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
          });
          const allSegs = [...traceDraft.committedSegments, ...tailSegs];
          if (allSegs.length > 0) {
            const netName = traceDraft.netId ?? '';
            const widthMm =
              manualTraceWidthMm > 0
                ? manualTraceWidthMm
                : isPowerNetName(netName)
                  ? 0.65
                  : 0.32;
            if (onCommitManualRoute) {
              const res = onCommitManualRoute({
                startPad: traceDraft.startPadRef,
                explicitNetId: traceDraft.netId,
                segments: allSegs,
                vias: traceDraft.vias.map((v) => ({ xMm: v.x, yMm: v.y })),
                widthMm,
                shapeMode: traceShapeMode,
                meanderSpec: traceShapeMode === 'meander' ? meanderSpec : undefined,
              });
              if (res.assignedNetId) onHighlightNet(res.assignedNetId);
            } else if (traceDraft.netId) {
              onCommitRoute(
                traceDraft.netId,
                draftSegmentsToRuns(allSegs, widthMm),
                traceDraft.vias
              );
            }
          }
        }
        setTraceDraft(null);
        clearRouteWarning();
        setPcbCtxMenu(null);
        return;
      }

      if (action === 'exit-active-mode') {
        if (meanderTune) setMeanderTune(null);
        if (dragFp) setDragFp(null);
        if (dragLabel) setDragLabel(null);
        if (movingVia) setMovingVia(null);
        if (placingCatalogId) onCancelPlacePart?.();
        if (activeTool !== 'select') onChangeTool('select');
        setPcbCtxMenu(null);
        return;
      }

      if (target.kind === 'trace') {
        setSelectedLabelFpId(null);
        onSelectFootprint(null);
        onSelectVia?.(null);
        onSelectTrace?.(target.id);
        onHighlightNet(target.netId);
        setPcbCtxMenu({ x: e.clientX, y: e.clientY, target: { kind: 'trace', id: target.id } });
      } else if (target.kind === 'via') {
        setSelectedLabelFpId(null);
        onSelectFootprint(null);
        onSelectTrace?.(null);
        onSelectVia?.(target.id);
        onHighlightNet(target.netId);
        setPcbCtxMenu({ x: e.clientX, y: e.clientY, target: { kind: 'via', id: target.id } });
      } else if (target.kind === 'label') {
        onSelectFootprint(null);
        onSelectTrace?.(null);
        onSelectVia?.(null);
        setSelectedLabelFpId(target.id);
        setPcbCtxMenu({ x: e.clientX, y: e.clientY, target: { kind: 'label', id: target.id } });
      } else if (target.kind === 'footprint') {
        setSelectedLabelFpId(null);
        onSelectTrace?.(null);
        onSelectVia?.(null);
        onSelectFootprint(target.id);
        setPcbCtxMenu({ x: e.clientX, y: e.clientY, target: { kind: 'footprint', id: target.id } });
      } else {
        setPcbCtxMenu({ x: e.clientX, y: e.clientY, target: { kind: 'canvas' } });
      }
    },
    [
      activeTool,
      clearRouteWarning,
      dragFp,
      dragLabel,
      manualTraceWidthMm,
      meanderSpec,
      meanderTune,
      movingVia,
      onCancelPlacePart,
      onChangeTool,
      onCommitManualRoute,
      onCommitRoute,
      onHighlightNet,
      onSelectFootprint,
      onSelectTrace,
      onSelectVia,
      placingCatalogId,
      traceDraft,
      traceShapeMode,
    ]
  );

  const isLabBoard = false;
  const labStitchVias = useMemo(
    () =>
      isLabBoard
        ? computePerimeterStitchVias(
            doc.widthMm,
            doc.heightMm,
            doc.footprints,
            doc.mountingHolesMm,
            doc.traces
          )
        : [],
    [isLabBoard, doc.widthMm, doc.heightMm, doc.footprints, doc.mountingHolesMm, doc.traces]
  );
  const labDrcErrorCount = useMemo(
    () => doc.drcViolations.filter((v) => v.severity === 'error').length,
    [doc.drcViolations]
  );

  return (
    <div
      ref={wrapRef}
      className={`vc-pcb-2d-wrap ${theme === 'light' ? 'light' : 'dark'} ${
        isLabBoard ? 'lab-board-mode' : ''
      }`}
      data-visual-mode={visualMode}
      data-testid="pcb-canvas-2d-wrap"
    >
      {/* Main Millimeter-Grid SVG Canvas (100% Unobstructed — Tools, Layers & Zoom live in Top CST Ribbon!) */}
      <svg
        ref={svgRef}
        className={`vc-pcb-2d-svg ${activeTool === 'route' ? 'routing' : ''} ${
          panState ? 'panning' : ''
        }`}
        style={(dragFp && dragFp.pointerId === null) || movingVia ? { cursor: 'grabbing' } : undefined}
        viewBox={`${vbMinX.toFixed(3)} ${vbMinY.toFixed(3)} ${vbW.toFixed(3)} ${vbH.toFixed(3)}`}
        direction="ltr"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onContextMenu={(e) => handlePcbRightClick(e, { kind: 'canvas' })}
        data-testid="pcb-canvas-2d-svg"
      >
        <defs>
          {/* Rich Emerald FR-4 ENIG Lab Board Radial Vignette */}
          <radialGradient id="vcPcbLabFr4Grad" cx="50%" cy="46%" r="64%">
            <stop offset="0%" stopColor="#0f3b2c" />
            <stop offset="68%" stopColor="#0b2d21" />
            <stop offset="100%" stopColor="#072118" />
          </radialGradient>
          {/* Altium-style subtle dotted 1.27 mm minor grid + 2.54 mm faint major dot grid */}
          <pattern id="vcPcbGridMinor" width="1.27" height="1.27" patternUnits="userSpaceOnUse">
            <circle cx="0.635" cy="0.635" r="0.06" fill="rgba(148, 163, 184, 0.24)" />
          </pattern>
          <pattern id="vcPcbGridMajor" width="2.54" height="2.54" patternUnits="userSpaceOnUse">
            <circle cx="0" cy="0" r="0.095" fill="rgba(148, 163, 184, 0.28)" />
          </pattern>
          {/* Altium Real Dual-Layer Copper Polygon Pour Masks (Black Clearance Cutouts / Anti-Pads + 4-Spoke GND Thermal Reliefs) */}
          {doc.showGndPour && (() => {
            const clr = Math.max(fabSpec.minClearanceMm, 0.28);
            const pourInset = 0.85;
            const pourRx = Math.max(0.4, cornerRadiusMm - pourInset * 0.7);
            const renderSharedCutouts = () => (
              <>
                {allPadsWorld.map((p) => {
                  const r = p.diameterMm / 2 + clr * 1.15;
                  return (
                    <g key={`cut-pad-${p.key}`} transform={`translate(${p.x}, ${p.y})`}>
                      {p.isPin1 ? (
                        <rect
                          x={-r}
                          y={-r}
                          width={r * 2}
                          height={r * 2}
                          rx={0.28}
                          fill="#000000"
                          transform={`rotate(${p.rotationDeg})`}
                        />
                      ) : (
                        <circle r={r} fill="#000000" />
                      )}
                      {/* 4-Spoke Thermal Relief Bridges back to GND Copper Pour! */}
                      {p.isGnd && (
                        <>
                          <line
                            x1={-(r + 0.35)}
                            y1={0}
                            x2={r + 0.35}
                            y2={0}
                            stroke="#ffffff"
                            strokeWidth={0.34}
                          />
                          <line
                            x1={0}
                            y1={-(r + 0.35)}
                            x2={0}
                            y2={r + 0.35}
                            stroke="#ffffff"
                            strokeWidth={0.34}
                          />
                        </>
                      )}
                    </g>
                  );
                })}
                {doc.mountingHolesMm.map((mh, idx) => (
                  <circle
                    key={`cut-mh-${idx}`}
                    cx={mh.x}
                    cy={mh.y}
                    r={mh.drillMm * 0.86 + clr * 1.4}
                    fill="#000000"
                  />
                ))}
              </>
            );
            return (
              <>
                <mask
                  id="vcPcbPourMaskBot"
                  maskUnits="userSpaceOnUse"
                  x={0}
                  y={0}
                  width={doc.widthMm}
                  height={doc.heightMm}
                >
                  <rect
                    x={pourInset}
                    y={pourInset}
                    width={Math.max(2, doc.widthMm - pourInset * 2)}
                    height={Math.max(2, doc.heightMm - pourInset * 2)}
                    rx={pourRx}
                    ry={pourRx}
                    fill="#ffffff"
                  />
                  {bottomTraces
                    .filter((tr) => tr.netId !== doc.gndNetId)
                    .map((tr) => (
                      <line
                        key={`cut-b-${tr.id}`}
                        x1={tr.x1}
                        y1={tr.y1}
                        x2={tr.x2}
                        y2={tr.y2}
                        stroke="#000000"
                        strokeWidth={Math.max(0.25, tr.widthMm) + clr * 2.1}
                        strokeLinecap="round"
                      />
                    ))}
                  {doc.vias
                    .filter((v) => v.netId !== doc.gndNetId)
                    .map((v) => (
                      <circle
                        key={`cut-vb-${v.id}`}
                        cx={v.xMm}
                        cy={v.yMm}
                        r={v.diameterMm / 2 + clr * 1.15}
                        fill="#000000"
                      />
                    ))}
                  {renderSharedCutouts()}
                </mask>
                <mask
                  id="vcPcbPourMaskTop"
                  maskUnits="userSpaceOnUse"
                  x={0}
                  y={0}
                  width={doc.widthMm}
                  height={doc.heightMm}
                >
                  <rect
                    x={pourInset}
                    y={pourInset}
                    width={Math.max(2, doc.widthMm - pourInset * 2)}
                    height={Math.max(2, doc.heightMm - pourInset * 2)}
                    rx={pourRx}
                    ry={pourRx}
                    fill="#ffffff"
                  />
                  {topTraces
                    .filter((tr) => tr.netId !== doc.gndNetId)
                    .map((tr) => (
                      <line
                        key={`cut-t-${tr.id}`}
                        x1={tr.x1}
                        y1={tr.y1}
                        x2={tr.x2}
                        y2={tr.y2}
                        stroke="#000000"
                        strokeWidth={Math.max(0.25, tr.widthMm) + clr * 2.1}
                        strokeLinecap="round"
                      />
                    ))}
                  {doc.vias
                    .filter((v) => v.netId !== doc.gndNetId)
                    .map((v) => (
                      <circle
                        key={`cut-vt-${v.id}`}
                        cx={v.xMm}
                        cy={v.yMm}
                        r={v.diameterMm / 2 + clr * 1.15}
                        fill="#000000"
                      />
                    ))}
                  {renderSharedCutouts()}
                </mask>
              </>
            );
          })()}
        </defs>

        {/* Infinite Altium Dotted Grid Backdrop */}
        <rect
          x={vbMinX - 40}
          y={vbMinY - 40}
          width={vbW + 80}
          height={vbH + 80}
          fill="url(#vcPcbGridMajor)"
          pointerEvents="none"
        />

        {/* Millimeter Rulers along Top & Left edges */}
        <g pointerEvents="none" opacity={0.75}>
          {rulerTicksX.map((x) => (
            <g key={`rx-${x}`} transform={`translate(${x}, -1.8)`}>
              <line x1={0} y1={0} x2={0} y2={1.2} stroke="#94a3b8" strokeWidth={0.14} />
              <text
                x={0}
                y={-0.6}
                textAnchor="middle"
                fontSize={1.7}
                fill="#94a3b8"
                style={MONO_STYLE}
              >
                {x}
              </text>
            </g>
          ))}
          {rulerTicksY.map((y) => (
            <g key={`ry-${y}`} transform={`translate(-1.8, ${y})`}>
              <line x1={0} y1={0} x2={1.2} y2={0} stroke="#94a3b8" strokeWidth={0.14} />
              <text
                x={-0.8}
                y={0.55}
                textAnchor="end"
                fontSize={1.7}
                fill="#94a3b8"
                style={MONO_STYLE}
              >
                {y}
              </text>
            </g>
          ))}
          <text
            x={doc.widthMm}
            y={doc.heightMm + 3.6}
            textAnchor="end"
            fontSize={1.75}
            fontWeight={700}
            fill="#cbd5e1"
            style={MONO_STYLE}
            data-testid="pcb-board-spec-label"
          >
            {doc.widthMm.toFixed(0)}×{doc.heightMm.toFixed(0)} mm · R{cornerRadiusMm.toFixed(1)} ·{' '}
            {doc.thicknessMm} mm {materialMeta.shortLabel} · {fabSpec.copperOz}oz ·{' '}
            {finishMeta.shortLabel}
          </text>
        </g>

        {/* Board Interior (Altium Jet-Black in CAD mode OR Rich Emerald FR-4 ENIG in Digital Lab Board mode) */}
        <rect
          x={0}
          y={0}
          width={doc.widthMm}
          height={doc.heightMm}
          rx={cornerRadiusMm}
          ry={cornerRadiusMm}
          fill={isLabBoard ? 'url(#vcPcbLabFr4Grad)' : theme === 'dark' ? '#05070a' : '#080e16'}
          stroke={isLabBoard ? '#d4a32c' : theme === 'dark' ? '#eab308' : maskPalette.border}
          strokeWidth={isLabBoard ? 0.46 : 0.36}
          data-testid="pcb-board-outline"
        />

        {/* Copper Polygon Pour (Altium Cobalt/Crimson in CAD mode; subtle emerald copper plane in Lab Board mode) */}
        {doc.showGndPour && layers.bCu && (
          <rect
            x={0.85}
            y={0.85}
            width={Math.max(2, doc.widthMm - 1.7)}
            height={Math.max(2, doc.heightMm - 1.7)}
            rx={Math.max(0.4, cornerRadiusMm - 0.6)}
            ry={Math.max(0.4, cornerRadiusMm - 0.6)}
            fill={isLabBoard ? '#114433' : '#1d4ed8'}
            fillOpacity={isLabBoard ? 0.36 : 0.78}
            mask="url(#vcPcbPourMaskBot)"
            pointerEvents="none"
            data-testid="pcb-copper-pour-bot"
          />
        )}
        {doc.showGndPour && layers.fCu && (
          <rect
            x={0.85}
            y={0.85}
            width={Math.max(2, doc.widthMm - 1.7)}
            height={Math.max(2, doc.heightMm - 1.7)}
            rx={Math.max(0.4, cornerRadiusMm - 0.6)}
            ry={Math.max(0.4, cornerRadiusMm - 0.6)}
            fill={isLabBoard ? '#14533e' : '#dc2626'}
            fillOpacity={isLabBoard ? 0.32 : 0.74}
            mask="url(#vcPcbPourMaskTop)"
            pointerEvents="none"
            data-testid="pcb-copper-pour-top"
          />
        )}

        {/* Fine 1.27 mm Snap Dot Grid on Board Surface */}
        <rect
          x={0}
          y={0}
          width={doc.widthMm}
          height={doc.heightMm}
          rx={cornerRadiusMm}
          ry={cornerRadiusMm}
          fill="url(#vcPcbGridMinor)"
          opacity={isLabBoard ? 0.38 : 1}
          pointerEvents="none"
        />

        {/* Perimeter Gold Stitching Vias & Bottom ENIG Board Legend (Digital Lab Board View) */}
        {isLabBoard && (
          <g pointerEvents="none" data-testid="pcb-lab-board-chrome">
            {labStitchVias.map((sv, idx) => (
              <g key={`stitch-${idx}`} transform={`translate(${sv.x.toFixed(2)}, ${sv.y.toFixed(2)})`}>
                <circle r={0.72} fill="#d4a32c" stroke="#fde68a" strokeWidth={0.14} />
                <circle r={0.34} fill="#071a13" />
              </g>
            ))}
            {doc.widthMm >= 34 && doc.heightMm >= 22 && (
              <>
                <text
                  x={Math.max(6.8, cornerRadiusMm + 3.8)}
                  y={doc.heightMm - 4.4}
                  textAnchor="start"
                  fontSize={1.45}
                  fontWeight={700}
                  fill="#cbe2d7"
                  opacity={0.88}
                  style={MONO_STYLE}
                  data-testid="pcb-lab-board-title"
                >
                  CIRCUITLOFT {(doc.boardName || 'DIGITAL LAB BOARD').toUpperCase().slice(0, 22)} · 2-LAYER FR-4
                </text>
                <text
                  x={doc.widthMm - Math.max(6.8, cornerRadiusMm + 3.8)}
                  y={doc.heightMm - 4.4}
                  textAnchor="end"
                  fontSize={1.45}
                  fontWeight={800}
                  fill={labDrcErrorCount === 0 ? '#eab308' : '#f87171'}
                  opacity={0.94}
                  style={MONO_STYLE}
                  data-testid="pcb-lab-board-drc"
                >
                  ENIG · {labDrcErrorCount === 0 ? 'DRC PASS' : `${labDrcErrorCount} DRC`}
                </text>
              </>
            )}
          </g>
        )}

        {/* 4× Metallic M3 Corner Mounting Holes (Gold ENIG Annular Ring in Lab Board mode) */}
        {doc.mountingHolesMm.map((mh, idx) => (
          <g
            key={`mh-${idx}`}
            transform={`translate(${mh.x}, ${mh.y})`}
            pointerEvents="none"
            data-testid="pcb-mounting-hole"
          >
            <circle
              r={mh.drillMm * 0.84}
              fill={isLabBoard ? '#ca8a04' : theme === 'dark' ? '#64748b' : '#eab308'}
              stroke={isLabBoard ? '#fde047' : theme === 'dark' ? '#cbd5e1' : '#fef08a'}
              strokeWidth={isLabBoard ? 0.24 : 0.18}
            />
            <circle
              r={mh.drillMm * 0.5}
              fill={isLabBoard ? '#06150f' : '#05070a'}
              stroke={isLabBoard ? '#a16207' : '#94a3b8'}
              strokeWidth={0.12}
            />
          </g>
        ))}

        {/* BOTTOM COPPER LAYER (B.Cu — Cobalt Blue in CAD / Signal-Color-Coded in Lab Board View) */}
        {layers.bCu && (
          <g data-testid="pcb-layer-group-bcu">
            {bottomTraces.map((tr) => {
              const isSel =
                selectedTraceId === tr.id ||
                (selectedTraceId !== null &&
                  tr.shapeGroupId !== undefined &&
                  doc.traces.find((x) => x.id === selectedTraceId)?.shapeGroupId === tr.shapeGroupId);
              const isHi = isSel || (activeNet !== null && tr.netId === activeNet);
              const isDim = !isSel && activeNet !== null && tr.netId !== activeNet;
              const labStyle = isLabBoard
                ? classifyLabBoardNetRole(
                    tr.netId,
                    doc.gndNetId,
                    simResult?.nodeVoltagesV?.[tr.netId],
                    tr.isPowerNet
                  )
                : null;
              const strokeCol = isSel
                ? '#fde047'
                : labStyle
                  ? isHi
                    ? '#fef08a'
                    : labStyle.stroke
                  : isHi
                    ? '#60a5fa'
                    : '#2563eb';
              const strokeW =
                (isLabBoard ? Math.max(0.42, tr.widthMm) : Math.max(0.25, tr.widthMm)) +
                (isSel ? 0.22 : isHi ? 0.12 : 0);
              return (
                <g key={tr.id}>
                  {labStyle?.glow && !isDim && (
                    <line
                      x1={tr.x1}
                      y1={tr.y1}
                      x2={tr.x2}
                      y2={tr.y2}
                      stroke={labStyle.glow}
                      strokeWidth={strokeW + 0.55}
                      strokeLinecap="round"
                      opacity={0.22}
                      pointerEvents="none"
                    />
                  )}
                  <line
                    x1={tr.x1}
                    y1={tr.y1}
                    x2={tr.x2}
                    y2={tr.y2}
                    stroke={strokeCol}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isDim ? 0.24 : isLabBoard ? 0.88 : 0.96}
                    style={{ cursor: activeTool === 'delete' ? 'not-allowed' : 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPcbCtxMenu(null);
                      if (activeTool === 'delete' && onDeleteTrace) {
                        onDeleteTrace(tr.id);
                        return;
                      }
                      onSelectFootprint(null);
                      onSelectVia?.(null);
                      onSelectTrace?.(tr.id);
                      onHighlightNet(tr.netId);
                    }}
                    onContextMenu={(e) =>
                      handlePcbRightClick(e, { kind: 'trace', id: tr.id, netId: tr.netId })
                    }
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* TOP COPPER LAYER (F.Cu — Crimson Red in CAD / Live Signal-Color-Coded in Lab Board View) */}
        {layers.fCu && (
          <g data-testid="pcb-layer-group-fcu">
            {topTraces.map((tr) => {
              const isSel =
                selectedTraceId === tr.id ||
                (selectedTraceId !== null &&
                  tr.shapeGroupId !== undefined &&
                  doc.traces.find((x) => x.id === selectedTraceId)?.shapeGroupId === tr.shapeGroupId);
              const isHi = isSel || (activeNet !== null && tr.netId === activeNet);
              const isDim = !isSel && activeNet !== null && tr.netId !== activeNet;
              const labStyle = isLabBoard
                ? classifyLabBoardNetRole(
                    tr.netId,
                    doc.gndNetId,
                    simResult?.nodeVoltagesV?.[tr.netId],
                    tr.isPowerNet
                  )
                : null;
              const strokeCol = isSel
                ? '#fde047'
                : labStyle
                  ? isHi
                    ? '#fef08a'
                    : labStyle.stroke
                  : isHi
                    ? '#f87171'
                    : '#dc2626';
              const strokeW =
                (isLabBoard ? Math.max(0.46, tr.widthMm) : Math.max(0.25, tr.widthMm)) +
                (isSel ? 0.22 : isHi ? 0.12 : 0);
              return (
                <g key={tr.id}>
                  {labStyle?.glow && !isDim && (
                    <line
                      x1={tr.x1}
                      y1={tr.y1}
                      x2={tr.x2}
                      y2={tr.y2}
                      stroke={labStyle.glow}
                      strokeWidth={strokeW + 0.65}
                      strokeLinecap="round"
                      opacity={0.28}
                      pointerEvents="none"
                    />
                  )}
                  <line
                    x1={tr.x1}
                    y1={tr.y1}
                    x2={tr.x2}
                    y2={tr.y2}
                    stroke={strokeCol}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isDim ? 0.28 : labStyle ? labStyle.opacity : 0.98}
                    style={{ cursor: activeTool === 'delete' ? 'not-allowed' : 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPcbCtxMenu(null);
                      if (activeTool === 'delete' && onDeleteTrace) {
                        onDeleteTrace(tr.id);
                        return;
                      }
                      onSelectFootprint(null);
                      onSelectVia?.(null);
                      onSelectTrace?.(tr.id);
                      onHighlightNet(tr.netId);
                    }}
                    onContextMenu={(e) =>
                      handlePcbRightClick(e, { kind: 'trace', id: tr.id, netId: tr.netId })
                    }
                  />
                </g>
              );
            })}
          </g>
        )}

        {/* ALTIUM PRINTED NET NAMES DIRECTLY ALONG COPPER TRACKS (-15V, +5V, GND, ...) — shown in CAD mode */}
        {!isLabBoard && traceNetLabels.length > 0 && view.pxPerMm >= 4.5 && (
          <g pointerEvents="none" data-testid="pcb-trace-net-labels">
            {traceNetLabels.map((lbl) => (
              <text
                key={lbl.id}
                x={lbl.x}
                y={lbl.y}
                transform={`rotate(${lbl.angleDeg.toFixed(1)}, ${lbl.x.toFixed(2)}, ${lbl.y.toFixed(2)})`}
                direction="ltr"
                unicodeBidi="bidi-override"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={lbl.fontSize}
                fontWeight={700}
                fill={lbl.layer === 'F.Cu' ? '#fecaca' : '#dbeafe'}
                stroke="#05070a"
                strokeWidth={0.2}
                style={{ ...MONO_STYLE, paintOrder: 'stroke' }}
                opacity={activeNet && activeNet !== lbl.netId ? 0.28 : 0.92}
              >
                {lbl.netId}
              </text>
            ))}
          </g>
        )}

        {/* PLATED THROUGH-HOLE VIAS */}
        {(layers.fCu || layers.bCu) && (
          <g data-testid="pcb-vias-layer">
            {doc.vias.map((via) => {
              const isMovingThisVia = movingVia?.viaId === via.id;
              const drawViaX = isMovingThisVia ? movingVia.liveXMm : via.xMm;
              const drawViaY = isMovingThisVia ? movingVia.liveYMm : via.yMm;
              const isSel = selectedViaId === via.id || isMovingThisVia;
              const isHi = isSel || (activeNet !== null && via.netId === activeNet);
              return (
                <g
                  key={via.id}
                  transform={`translate(${drawViaX}, ${drawViaY})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragLabel && dragLabel.pointerId === null) {
                      onMoveFootprintLabel?.(dragLabel.footprintId, {
                        dx: dragLabel.liveDx,
                        dy: dragLabel.liveDy,
                      });
                      setDragLabel(null);
                      return;
                    }
                    if (movingVia) {
                      onMoveVia?.(movingVia.viaId, movingVia.liveXMm, movingVia.liveYMm);
                      setMovingVia(null);
                      return;
                    }
                    setPcbCtxMenu(null);
                    if (activeTool === 'delete' && onDeleteVia) {
                      onDeleteVia(via.id);
                      return;
                    }
                    onSelectFootprint(null);
                    onSelectTrace?.(null);
                    onSelectVia?.(via.id);
                    onHighlightNet(via.netId);
                  }}
                  onContextMenu={(e) =>
                    handlePcbRightClick(e, { kind: 'via', id: via.id, netId: via.netId })
                  }
                  style={{ cursor: activeTool === 'delete' ? 'not-allowed' : 'pointer' }}
                >
                  <circle
                    r={isLabBoard ? Math.max(0.68, via.diameterMm / 2) : via.diameterMm / 2}
                    fill={
                      isSel
                        ? '#38bdf8'
                        : isHi
                          ? '#fef08a'
                          : isLabBoard
                            ? '#eab308'
                            : finishMeta.padHex
                    }
                    stroke={
                      isSel
                        ? '#ffffff'
                        : isLabBoard
                          ? '#fef08a'
                          : finishMeta.padRingHex
                    }
                    strokeWidth={isSel ? 0.16 : isLabBoard ? 0.13 : 0.09}
                  />
                  <circle r={via.drillMm / 2} fill={isLabBoard ? '#06150f' : '#090e18'} />
                </g>
              );
            })}
          </g>
        )}

        {/* FOOTPRINTS: COURTYARDS, SILKSCREEN / REALISTIC BODIES & PLATED PADS */}
        <g data-testid="pcb-footprints-layer">
          {doc.footprints.map((fp) => {
            const isDragging = dragFp?.footprintId === fp.id;
            const drawX = isDragging ? dragFp.liveXMm : fp.xMm;
            const drawY = isDragging ? dragFp.liveYMm : fp.yMm;
            const isSelected = selectedFootprintId === fp.id;
            const halfW = fp.widthMm / 2;
            const halfH = fp.heightMm / 2;
            const cyHalfW = halfW + fp.courtyardPadMm;
            const cyHalfH = halfH + fp.courtyardPadMm;
            const isRot90 = fp.rotationDeg === 90 || fp.rotationDeg === 270;
            const rotHalfH = isRot90 ? halfW : halfH;
            const silkLbl = silkscreenLabels[fp.id];
            const labelX = silkLbl ? silkLbl.localX : 0;
            const labelY = silkLbl ? silkLbl.localY : Math.max(2.0, drawY - rotHalfH - 1.15) - drawY;
            const labelLines = silkLbl
              ? silkLbl.lines
              : [fp.value ? `${fp.designator} · ${fp.value}` : fp.designator];
            const labelFontSize = silkLbl ? silkLbl.fontSize : 1.75;
            const labelLineHeight = silkLbl ? silkLbl.lineHeight : 2.05;
            const pkgUpper = (fp.packageName || '').toUpperCase();

            return (
              <g
                key={fp.id}
                transform={`translate(${drawX}, ${drawY})`}
                onPointerDown={(e) => {
                  if (e.button === 2) return;
                  setPcbCtxMenu(null);
                  handleFootprintPointerDown(e, fp);
                }}
                onContextMenu={(e) =>
                  handlePcbRightClick(e, { kind: 'footprint', id: fp.id })
                }
                style={{ cursor: activeTool === 'select' ? 'grab' : 'default' }}
                data-testid={`pcb-fp-${fp.designator}`}
              >
                <g transform={`rotate(${fp.rotationDeg})`}>
                  {/* Courtyard boundary (hidden on idle footprints in Lab Board view for ultra-clean FR-4 presentation) */}
                  {(!isLabBoard || isSelected || isDragging) && (
                    <rect
                      x={-cyHalfW}
                      y={-cyHalfH}
                      width={cyHalfW * 2}
                      height={cyHalfH * 2}
                      rx={0.5}
                      fill={
                        isDragging && dragConflict
                          ? 'rgba(239, 68, 68, 0.26)'
                          : isSelected
                            ? 'rgba(56, 189, 248, 0.14)'
                            : 'transparent'
                      }
                      stroke={
                        isDragging && dragConflict
                          ? '#ef4444'
                          : isSelected
                            ? '#38bdf8'
                            : 'rgba(226, 232, 240, 0.24)'
                      }
                      strokeWidth={isDragging && dragConflict ? 0.36 : isSelected ? 0.28 : 0.14}
                      strokeDasharray="0.75 0.55"
                    />
                  )}

                  {/* CAD Silkscreen Wireframe OR Realistic 2D ENIG Physical Component Body */}
                  {isLabBoard ? (
                    <PcbRealisticBody fp={fp} simResult={simResult} isSelected={isSelected} />
                  ) : (
                    layers.silkscreen && (
                      <PcbFootprintSilkscreenMarks
                        fp={fp}
                        silkColor={altiumSilkHex}
                        showPinLabelsAlways={false}
                      />
                    )
                  )}

                  {/* Plated Through-Hole Pads (Altium Silver-Cyan in CAD / Luminous ENIG Gold in Lab Board) */}
                  {fp.pads.map((pad, padIdx) => {
                    const padKey = `${fp.id}:${pad.id}`;
                    const isPin1 = padIdx === 0 || pad.shape === 'rect';
                    const isNetHi = activeNet !== null && pad.netId === activeNet;
                    const isDraftStart = traceDraft?.startPadKey === padKey;
                    const isValidTarget =
                      traceDraft !== null &&
                      !isDraftStart &&
                      (pad.netId === null ||
                        traceDraft.netId === null ||
                        pad.netId === traceDraft.netId);
                    const padR = pad.diameterMm / 2;
                    const drillR = pad.drillMm / 2;
                    const defaultPadHex = isLabBoard
                      ? '#e5b63b'
                      : theme === 'dark'
                        ? '#94a3b8'
                        : finishMeta.padHex;
                    const padFill = isDraftStart
                      ? traceDraft?.layer === 'B.Cu'
                        ? '#38bdf8'
                        : '#ff2a2a'
                      : isValidTarget && pad.netId !== null && pad.netId === traceDraft?.netId
                        ? '#fde047'
                        : isNetHi
                          ? '#fde047'
                          : defaultPadHex;

                    return (
                      <g
                        key={pad.id}
                        transform={`translate(${pad.localXMm}, ${pad.localYMm})`}
                        onClick={(e) => handlePadClick(e, fp, pad)}
                        onMouseEnter={() => {
                          const wp = getPadWorldMm(fp, pad);
                          setHoveredPadInfo({
                            fpDesignator: fp.designator,
                            pinName: pad.pinName,
                            netId: pad.netId,
                            xMm: wp.x,
                            yMm: wp.y,
                          });
                        }}
                        onMouseLeave={() => setHoveredPadInfo(null)}
                        style={{ cursor: activeTool === 'route' ? 'crosshair' : 'pointer' }}
                        data-testid={`pcb-pad-${fp.designator}-${pad.pinId}`}
                        data-valid-target={isValidTarget ? 'true' : undefined}
                      >
                        {isValidTarget && (
                          <circle
                            r={padR + 0.65}
                            fill="rgba(34, 211, 238, 0.16)"
                            stroke="#22d3ee"
                            strokeWidth={0.32}
                            strokeDasharray="0.75 0.35"
                            pointerEvents="none"
                          />
                        )}
                        {isPin1 ? (
                          <rect
                            x={-padR}
                            y={-padR}
                            width={pad.diameterMm}
                            height={pad.diameterMm}
                            rx={0.22}
                            fill={padFill}
                            stroke={isNetHi ? '#ffffff' : isLabBoard ? '#fef08a' : '#fbbf24'}
                            strokeWidth={0.22}
                          />
                        ) : pad.shape === 'oval' ? (
                          <rect
                            x={-padR * 1.22}
                            y={-padR * 0.88}
                            width={pad.diameterMm * 1.22}
                            height={pad.diameterMm * 0.88}
                            rx={padR * 0.88}
                            fill={padFill}
                            stroke={isNetHi ? '#ffffff' : isLabBoard ? '#fde68a' : '#78350f'}
                            strokeWidth={0.14}
                          />
                        ) : (
                          <circle
                            r={padR}
                            fill={padFill}
                            stroke={isNetHi ? '#ffffff' : isLabBoard ? '#fde68a' : '#78350f'}
                            strokeWidth={0.14}
                          />
                        )}
                        <circle r={drillR} fill={isLabBoard ? '#06150f' : '#070c14'} pointerEvents="none" />
                        {!isLabBoard &&
                          view.pxPerMm >= 11 &&
                          !(
                            fp.pcbConnectorKind === 'screw-tb' ||
                            fp.pcbConnectorKind === 'jst-xh' ||
                            pkgUpper.includes('TO-220') ||
                            pkgUpper.includes('TO-92') ||
                            pkgUpper.includes('KF301')
                          ) &&
                          (() => {
                            const isDense = fp.pads.length >= 6;
                            const labelDy =
                              pad.localYMm > 0.4 ? -(padR + 0.55) : padR + 1.05;
                            const txtRot =
                              fp.rotationDeg === 180
                                ? `rotate(180, 0, ${labelDy.toFixed(2)})`
                                : undefined;
                            return (
                              <text
                                x={0}
                                y={labelDy}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={isDense ? 0.68 : 0.92}
                                fontWeight={700}
                                fill={isNetHi ? '#fef08a' : isPin1 ? '#fde68a' : '#e2e8f0'}
                                stroke="rgba(5, 7, 10, 0.9)"
                                strokeWidth={0.22}
                                style={{ ...MONO_STYLE, paintOrder: 'stroke' }}
                                transform={txtRot}
                                pointerEvents="none"
                              >
                                {pad.pinName.slice(0, isDense ? 4 : 6)}
                              </text>
                            );
                          })()}
                      </g>
                    );
                  })}
                </g>

                {/* Independently Selectable, Draggable & Deletable Silkscreen Designator + Value Label (Pin/pad labels remain strictly locked!) */}
                {layers.silkscreen && !fp.labelHidden && (() => {
                  const isDraggingThisLabel = dragLabel?.footprintId === fp.id;
                  const isLabelSel = selectedLabelFpId === fp.id || isDraggingThisLabel;
                  const offDx = isDraggingThisLabel
                    ? dragLabel.liveDx
                    : (fp.labelOffsetMm?.dx ?? 0);
                  const offDy = isDraggingThisLabel
                    ? dragLabel.liveDy
                    : (fp.labelOffsetMm?.dy ?? 0);
                  const finalX = labelX + offDx;
                  const finalY = labelY + offDy;
                  const maxChars = Math.max(...labelLines.map((l) => l.length), 3);
                  const boxW = maxChars * labelFontSize * 0.64 + 1.2;
                  const boxH = labelLines.length * labelLineHeight + 0.6;
                  const interactive = (activeTool === 'select' || activeTool === 'delete') && !placingCatalogId;
                  return (
                    <g
                      pointerEvents={interactive ? 'all' : 'none'}
                      style={{
                        cursor: isDraggingThisLabel
                          ? 'grabbing'
                          : activeTool === 'delete'
                            ? 'pointer'
                            : interactive
                              ? 'grab'
                              : 'default',
                      }}
                      onPointerDown={(e) => handleLabelPointerDown(e, fp)}
                      onContextMenu={(e) =>
                        handlePcbRightClick(e, { kind: 'label', id: fp.id })
                      }
                      data-testid={`pcb-fp-label-group-${fp.designator}`}
                      data-label-selected={isLabelSel ? 'true' : undefined}
                    >
                      <rect
                        x={finalX - boxW / 2}
                        y={finalY - labelFontSize - 0.15}
                        width={boxW}
                        height={boxH}
                        rx={0.4}
                        fill={isLabelSel ? 'rgba(56, 189, 248, 0.14)' : 'transparent'}
                        stroke={isLabelSel ? '#38bdf8' : 'none'}
                        strokeWidth={0.22}
                        strokeDasharray={isLabelSel ? '0.6 0.4' : undefined}
                      />
                      <text
                        x={finalX}
                        y={finalY}
                        textAnchor="middle"
                        fontSize={labelFontSize}
                        fontWeight={800}
                        fill={isSelected || isLabelSel ? '#38bdf8' : altiumSilkHex}
                        stroke={
                          fabSpec.silkscreenColor === 'black'
                            ? 'rgba(248, 250, 252, 0.85)'
                            : 'rgba(5, 7, 10, 0.92)'
                        }
                        strokeWidth={0.45}
                        strokeLinejoin="round"
                        style={{ ...MONO_STYLE, paintOrder: 'stroke' }}
                        data-testid={`pcb-fp-label-${fp.designator}`}
                      >
                        {labelLines.length === 1
                          ? labelLines[0]
                          : labelLines.map((ln, lIdx) => (
                              <tspan
                                key={lIdx}
                                x={finalX}
                                dy={lIdx === 0 ? 0 : labelLineHeight}
                              >
                                {ln}
                              </tspan>
                            ))}
                      </text>
                    </g>
                  );
                })()}
              </g>
            );
          })}
        </g>

        {/* GOLDEN RATSNEST AIRWIRES (UNROUTED CONNECTIONS) */}
        {layers.ratsnest && doc.ratsnest.length > 0 && (
          <g pointerEvents="none" data-testid="pcb-ratsnest-layer">
            {doc.ratsnest.map((edge, idx) => (
              <line
                key={`rn-${edge.netId}-${idx}`}
                x1={edge.fromX}
                y1={edge.fromY}
                x2={edge.toX}
                y2={edge.toY}
                stroke="#fbbf24"
                strokeWidth={0.22}
                strokeDasharray="1.1 0.8"
                opacity={0.85}
              />
            ))}
          </g>
        )}

        {/* ALTIUM LIVE HOLLOW OUTLINE TRACE PREVIEW + CLEARANCE ENVELOPE + CURSOR TELEMETRY */}
        {traceDraft && (() => {
          const drawW = Math.max(0.25, manualTraceWidthMm);
          const layerStroke = traceDraft.layer === 'F.Cu' ? '#ff3b3b' : '#38bdf8';
          const haloStroke =
            traceDraft.layer === 'F.Cu'
              ? 'rgba(239, 68, 68, 0.24)'
              : 'rgba(56, 189, 248, 0.24)';
          const invScale = 1 / Math.max(4, view.pxPerMm);
          const shapeTag = getPcbTraceShapeLabel(traceShapeMode, lang).short;
          return (
            <g pointerEvents="none" data-testid="pcb-trace-draft-preview">
              {traceDraft.committedSegments.map((seg, idx) => (
                <line
                  key={`draft-seg-${idx}`}
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke={seg.layer === 'F.Cu' ? '#ef4444' : '#38bdf8'}
                  strokeWidth={drawW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.95}
                />
              ))}
              {livePreviewData && (
                <g data-testid="pcb-hollow-route-preview">
                  {/* DRC Clearance Keepout Envelope Halo */}
                  <polyline
                    points={livePreviewData.polyline}
                    fill="none"
                    stroke={haloStroke}
                    strokeWidth={drawW + Math.max(fabSpec.minClearanceMm, 0.25) * 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Altium Hollow Outline Track (vivid outer rim + jet-black hollow core + fine centerline) */}
                  <polyline
                    points={livePreviewData.polyline}
                    fill="none"
                    stroke={layerStroke}
                    strokeWidth={drawW}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={livePreviewData.polyline}
                    fill="none"
                    stroke="#05070a"
                    strokeWidth={Math.max(0.08, drawW - 0.14)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={livePreviewData.polyline}
                    fill="none"
                    stroke={layerStroke}
                    strokeWidth={0.055}
                    strokeDasharray="0.55 0.35"
                    opacity={0.75}
                  />
                  {/* Live Floating Cursor Telemetry Pill (L mm · angle° · W mm · Shape · +ΔL / ps) */}
                  <g
                    transform={`translate(${livePreviewData.endPt.x + 1.4}, ${livePreviewData.endPt.y - 1.6}) scale(${invScale})`}
                    data-testid="pcb-route-cursor-telemetry"
                  >
                    <rect
                      x={0}
                      y={-22}
                      width={traceShapeMode === 'meander' ? 245 : 178}
                      height={22}
                      rx={5}
                      fill="rgba(5, 7, 10, 0.94)"
                      stroke={layerStroke}
                      strokeWidth={1.1}
                    />
                    <text
                      x={8}
                      y={-7.5}
                      fontSize={10}
                      fontWeight={700}
                      fill="#f8fafc"
                      style={MONO_STYLE}
                    >
                      {traceShapeMode === 'meander'
                        ? `L ${livePreviewData.totalLengthMm.toFixed(1)}mm (+${livePreviewData.addedLengthMm.toFixed(1)}) · ${livePreviewData.delayPs.toFixed(0)}ps · ${meanderSpec.style}`
                        : `L ${livePreviewData.totalLengthMm.toFixed(1)}mm · ${livePreviewData.angleDeg}° · W ${drawW.toFixed(2)} · ${shapeTag}`}
                    </text>
                  </g>
                </g>
              )}
              {traceDraft.vias.map((via, idx) => (
                <g
                  key={`draft-via-${idx}`}
                  transform={`translate(${via.x}, ${via.y})`}
                  data-testid="pcb-draft-via"
                >
                  <circle
                    r={PCB_VIA_DIAMETER_MM / 2 + 0.14}
                    fill="rgba(250, 204, 21, 0.25)"
                    stroke="#fde047"
                    strokeWidth={0.14}
                  />
                  <circle
                    r={PCB_VIA_DIAMETER_MM / 2}
                    fill="#facc15"
                    stroke="#713f12"
                    strokeWidth={0.1}
                  />
                  <circle r={PCB_VIA_DRILL_MM / 2} fill="#090e18" />
                </g>
              ))}
            </g>
          );
        })()}

        {/* INTERACTIVE PERPENDICULAR MEANDER LENGTH TUNING PREVIEW (Altium Interactive Length Tuning!) */}
        {meanderTune && liveMeanderTunePreview && (() => {
          const w = Math.max(0.25, meanderTune.widthMm);
          const invScale = 1 / Math.max(4, view.pxPerMm);
          const tuneStroke = '#fbbf24';
          return (
            <g pointerEvents="none" data-testid="pcb-interactive-meander-preview">
              {/* Clearance Envelope */}
              <polyline
                points={liveMeanderTunePreview.polyline}
                fill="none"
                stroke="rgba(251, 191, 36, 0.22)"
                strokeWidth={w + Math.max(fabSpec.minClearanceMm, 0.25) * 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Hollow Golden Serpentine Preview */}
              <polyline
                points={liveMeanderTunePreview.polyline}
                fill="none"
                stroke={tuneStroke}
                strokeWidth={w}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={liveMeanderTunePreview.polyline}
                fill="none"
                stroke="#05070a"
                strokeWidth={Math.max(0.08, w - 0.14)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Live Tuning HUD Badge */}
              <g
                transform={`translate(${liveMeanderTunePreview.midPt.x}, ${liveMeanderTunePreview.midPt.y - 2.8}) scale(${invScale})`}
              >
                <rect
                  x={-135}
                  y={-24}
                  width={270}
                  height={24}
                  rx={6}
                  fill="rgba(5, 7, 10, 0.95)"
                  stroke="#fbbf24"
                  strokeWidth={1.2}
                />
                <text
                  x={0}
                  y={-8.5}
                  textAnchor="middle"
                  fontSize={10.2}
                  fontWeight={700}
                  fill="#fef08a"
                  style={MONO_STYLE}
                >
                  {`MEANDER (${liveMeanderTunePreview.spec.style}) · L ${liveMeanderTunePreview.totalLengthMm.toFixed(1)}mm (+${liveMeanderTunePreview.addedLengthMm.toFixed(1)}) · ${liveMeanderTunePreview.delayPs.toFixed(0)}ps`}
                </text>
              </g>
            </g>
          );
        })()}

        {/* GHOST FOOTPRINT PREVIEW WHILE PLACING FROM REAL PARTS LIBRARY (Full Orientation + Upright Helper Badge) */}
        {ghostFootprint && cursorMm && (() => {
          const gx = snapToGrid(cursorMm.x);
          const gy = snapToGrid(cursorMm.y);
          const isRot90 = ghostRot === 90 || ghostRot === 270;
          const rotHalfH =
            (isRot90 ? ghostFootprint.widthMm : ghostFootprint.heightMm) / 2 +
            ghostFootprint.courtyardPadMm;
          const invScale = 1 / Math.max(4, view.pxPerMm);
          const ghostHintText =
            lang === 'fa'
              ? `${ghostRot}° · R چرخش · کلیک چپ: قرارگیری · راست‌کلیک/Esc: لغو`
              : `${ghostRot}° · R Rotate · Left-Click: Place · Right-Click/Esc: Cancel`;
          const pillW = Math.max(245, ghostHintText.length * 6.4);
          return (
            <g
              transform={`translate(${gx}, ${gy})`}
              pointerEvents="none"
              data-testid="pcb-place-ghost"
            >
              <g transform={`rotate(${ghostRot})`} opacity={0.9}>
                <rect
                  x={-(ghostFootprint.widthMm / 2 + ghostFootprint.courtyardPadMm)}
                  y={-(ghostFootprint.heightMm / 2 + ghostFootprint.courtyardPadMm)}
                  width={ghostFootprint.widthMm + ghostFootprint.courtyardPadMm * 2}
                  height={ghostFootprint.heightMm + ghostFootprint.courtyardPadMm * 2}
                  rx={0.5}
                  fill={ghostConflict ? 'rgba(239, 68, 68, 0.24)' : 'rgba(56, 189, 248, 0.16)'}
                  stroke={ghostConflict ? '#ef4444' : '#38bdf8'}
                  strokeWidth={0.32}
                  strokeDasharray="0.9 0.5"
                />
                <PcbFootprintSilkscreenMarks
                  fp={ghostFootprint}
                  silkColor={ghostConflict ? '#fca5a5' : '#e0f2fe'}
                  isGhost={true}
                  showPinLabelsAlways={true}
                />
                {ghostFootprint.pads.map((pad, padIdx) => {
                  const isPin1 = padIdx === 0 || pad.shape === 'rect';
                  const padR = pad.diameterMm / 2;
                  return (
                    <g key={pad.id} transform={`translate(${pad.localXMm}, ${pad.localYMm})`}>
                      {isPin1 ? (
                        <rect
                          x={-padR}
                          y={-padR}
                          width={pad.diameterMm}
                          height={pad.diameterMm}
                          rx={0.22}
                          fill={finishMeta.padHex}
                          stroke="#fbbf24"
                          strokeWidth={0.22}
                        />
                      ) : (
                        <circle
                          r={padR}
                          fill={finishMeta.padHex}
                          stroke="#0f172a"
                          strokeWidth={0.12}
                        />
                      )}
                      <circle r={pad.drillMm / 2} fill="#070c14" />
                    </g>
                  );
                })}
              </g>
              {/* Upright Ghost Angle & Shortcut Pill */}
              <g
                transform={`translate(0, ${-(rotHalfH + 2.2)}) scale(${invScale})`}
                data-testid="pcb-place-ghost-badge"
              >
                <rect
                  x={-pillW / 2}
                  y={-22}
                  width={pillW}
                  height={22}
                  rx={6}
                  fill="rgba(15, 23, 42, 0.94)"
                  stroke={ghostConflict ? '#f87171' : '#38bdf8'}
                  strokeWidth={1.2}
                />
                <text
                  x={0}
                  y={-7.5}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fill={ghostConflict ? '#fecaca' : '#e0f2fe'}
                  style={{
                    fontFamily:
                      lang === 'fa'
                        ? "'Vazirmatn', system-ui, sans-serif"
                        : "'Inter', system-ui, sans-serif",
                  }}
                >
                  {ghostHintText}
                </text>
              </g>
            </g>
          );
        })()}

        {/* DRC VIOLATION MARKERS */}
        {doc.drcViolations.length > 0 && (
          <g data-testid="pcb-drc-markers">
            {doc.drcViolations.map((v) => (
              <g
                key={v.id}
                transform={`translate(${v.xMm}, ${v.yMm})`}
                onMouseEnter={() => setHoveredDrc(v)}
                onMouseLeave={() => setHoveredDrc(null)}
                style={{ cursor: 'help' }}
              >
                <circle
                  r={1.6}
                  fill={v.severity === 'error' ? 'rgba(239, 68, 68, 0.28)' : 'rgba(245, 158, 11, 0.28)'}
                  stroke={v.severity === 'error' ? '#f87171' : '#fbbf24'}
                  strokeWidth={0.28}
                />
                <path
                  d="M -0.65 -0.65 L 0.65 0.65 M 0.65 -0.65 L -0.65 0.65"
                  stroke={v.severity === 'error' ? '#fecaca' : '#fef08a'}
                  strokeWidth={0.26}
                  strokeLinecap="round"
                />
              </g>
            ))}
          </g>
        )}
      </svg>

      {/* Bottom Compact Status & Coordinate HUD */}
      <div className="vc-pcb-2d-statusbar">
        <span className="eng-ltr">
          {cursorMm
            ? `X: ${cursorMm.x.toFixed(2)} mm   Y: ${cursorMm.y.toFixed(2)} mm`
            : `${doc.widthMm}×${doc.heightMm} mm`}
        </span>
        <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
        <span>
          {lang === 'fa' ? 'شبکه گرید:' : 'Grid:'}{' '}
          <span className="eng-ltr-inline">1.27 mm</span>
        </span>
        {activeNet && (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontSize: 10 }}>
              NET: {activeNet}
            </span>
          </>
        )}
        {hoveredPadInfo && (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span className="eng-ltr">
              {hoveredPadInfo.fpDesignator}.{hoveredPadInfo.pinName}
            </span>
          </>
        )}
        {dragConflict || ghostConflict ? (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span className="vc-pcb-route-warning" role="alert" data-testid="pcb-live-collision-warning">
              <AlertTriangle size={12} />
              <span>
                {lang === 'fa'
                  ? (dragConflict ?? ghostConflict)?.reasonFa
                  : (dragConflict ?? ghostConflict)?.reasonEn}
              </span>
            </span>
          </>
        ) : routeWarning ? (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span className="vc-pcb-route-warning" role="alert" data-testid="pcb-route-warning">
              <AlertTriangle size={12} />
              <span>{routeWarning}</span>
            </span>
          </>
        ) : meanderTune ? (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span style={{ color: '#fbbf24', fontWeight: 700 }}>
              {lang === 'fa'
                ? 'تنظیم تعاملی مارپیچ: حرکت ماوس عمودی · Space نوع · [/] دامنه · کلیک چپ ثبت · راست‌کلیک/Esc لغو'
                : 'Interactive Meander Tune: Drag perp · Space style · [/] amp · Left-Click commit · Esc cancel'}
            </span>
          </>
        ) : traceDraft ? (
          <>
            <span className="vc-pcb-status-sep" aria-hidden="true">·</span>
            <span
              className="vc-badge eng-ltr"
              style={{
                fontSize: 10,
                color: traceDraft.layer === 'F.Cu' ? '#fca5a5' : '#7dd3fc',
                borderColor: traceDraft.layer === 'F.Cu' ? 'rgba(239,68,68,0.5)' : 'rgba(56,189,248,0.5)',
              }}
              data-testid="pcb-draft-layer-badge"
            >
              {traceDraft.layer} · {getPcbTraceShapeLabel(traceShapeMode, lang).short}
              {traceDraft.vias.length > 0
                ? ` · ${traceDraft.vias.length} ${traceDraft.vias.length === 1 ? 'via' : 'vias'}`
                : ''}
            </span>
            <span style={{ color: '#fbbf24', fontWeight: 700 }}>
              {lang === 'fa'
                ? 'Shift+Space شکل مسیر · Space جهت زانو · L لایه/ویا · راست‌کلیک پایان'
                : 'Shift+Space shape · Space flip knee · L layer+via · Right-click finish'}
            </span>
          </>
        ) : null}
      </div>

      {/* Hover Tooltip for DRC Marker */}
      {hoveredDrc && (
        <div className="vc-pcb-drc-tooltip" role="status">
          <AlertTriangle size={13} />
          <span>{lang === 'fa' ? hoveredDrc.messageFa : hoveredDrc.messageEn}</span>
        </div>
      )}

      {/* CST-Style 2D PCB Right-Click Context Menu (Footprint / Trace / Via / Canvas) */}
      {pcbCtxMenu && (() => {
        const isRtl = lang === 'fa';
        const menuTarget = pcbCtxMenu.target;
        const fpTarget =
          menuTarget.kind === 'footprint'
            ? doc.footprints.find((f) => f.id === menuTarget.id) ?? null
            : null;
        const labelTarget =
          menuTarget.kind === 'label'
            ? doc.footprints.find((f) => f.id === menuTarget.id) ?? null
            : null;
        const traceTarget =
          menuTarget.kind === 'trace'
            ? doc.traces.find((tr) => tr.id === menuTarget.id) ?? null
            : null;
        const viaTarget =
          menuTarget.kind === 'via'
            ? doc.vias.find((v) => v.id === menuTarget.id) ?? null
            : null;
        const estimatedHeight =
          fpTarget ? 260 : labelTarget ? 148 : traceTarget ? 245 : viaTarget ? 148 : 165;
        const pos = clampContextMenuPosition(
          pcbCtxMenu.x,
          pcbCtxMenu.y,
          188,
          estimatedHeight,
          typeof window !== 'undefined' ? window.innerWidth : 1280,
          typeof window !== 'undefined' ? window.innerHeight : 720,
          8,
          isRtl
        );
        const closeMenu = () => setPcbCtxMenu(null);

        return (
          <div
            ref={pcbCtxMenuRef}
            className="vc-ctx-menu"
            style={{
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              direction: isRtl ? 'rtl' : 'ltr',
            }}
            role="menu"
            data-testid="pcb-context-menu"
            onContextMenu={(e) => e.preventDefault()}
          >
            {fpTarget ? (
              <>
                <div className="vc-ctx-header">
                  <span className="vc-ctx-header-code eng-ltr">
                    {fpTarget.partNumber}
                  </span>
                </div>

                <div className="vc-ctx-body">
                  <button
                    type="button"
                    className="vc-ctx-item vc-ctx-item-primary"
                    role="menuitem"
                    data-testid="pcb-ctx-move"
                    onClick={() => {
                      startMovingFootprint(fpTarget.id);
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <Move size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'جابه‌جایی قطعه' : 'Move Component'}</span>
                    </span>
                    <span className="vc-ctx-kbd">M</span>
                  </button>

                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-rotate-cw"
                    onClick={() => {
                      onRotateFootprint(fpTarget.id, 'cw');
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <RotateCw size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'چرخش ۹۰° ساعتگرد' : 'Rotate 90° CW'}</span>
                    </span>
                    <span className="vc-ctx-kbd">R</span>
                  </button>

                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-rotate-ccw"
                    onClick={() => {
                      onRotateFootprint(fpTarget.id, 'ccw');
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <RotateCcw size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'چرخش ۹۰° پادساعتگرد' : 'Rotate 90° CCW'}</span>
                    </span>
                    <span className="vc-ctx-kbd">Shift+R</span>
                  </button>

                  {onPreviewFootprint3D && (
                    <button
                      type="button"
                      className="vc-ctx-item"
                      role="menuitem"
                      data-testid="pcb-ctx-preview-3d"
                      onClick={() => {
                        onPreviewFootprint3D(fpTarget);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Box size={12} className="vc-ctx-ico" />
                        <span>
                          {lang === 'fa' ? 'پیش‌نمایش ۳بعدی و پایه‌ها' : '3D Preview & Pinout'}
                        </span>
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-highlight-net"
                    onClick={() => {
                      const firstNet = fpTarget.pads.find((p) => p.netId)?.netId ?? null;
                      onHighlightNet(firstNet);
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <Eye size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'برجسته‌سازی نت‌های متصل' : 'Highlight Connected Net'}</span>
                    </span>
                  </button>

                  {fpTarget.labelHidden && onSetFootprintLabelHidden && (
                    <button
                      type="button"
                      className="vc-ctx-item"
                      role="menuitem"
                      data-testid="pcb-ctx-restore-label"
                      onClick={() => {
                        onSetFootprintLabelHidden(fpTarget.id, false);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Eye size={12} className="vc-ctx-ico" />
                        <span>
                          {lang === 'fa' ? 'نمایش دوباره متن قطعه' : 'Restore Component Text'}
                        </span>
                      </span>
                    </button>
                  )}

                  {onDeleteFootprint && (
                    <>
                      <div className="vc-ctx-sep" />
                      <button
                        type="button"
                        className="vc-ctx-item danger"
                        role="menuitem"
                        data-testid="pcb-ctx-delete-fp"
                        onClick={() => {
                          onDeleteFootprint(fpTarget.id);
                          onSelectFootprint(null);
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <Trash2 size={12} className="vc-ctx-ico" />
                          <span>{lang === 'fa' ? 'حذف قطعه' : 'Delete Footprint'}</span>
                        </span>
                        <span className="vc-ctx-kbd">Del</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : labelTarget ? (
              <>
                <div className="vc-ctx-header">
                  <span className="vc-ctx-header-code eng-ltr">
                    {labelTarget.value
                      ? `${labelTarget.designator} · ${labelTarget.value}`
                      : labelTarget.designator}
                  </span>
                </div>

                <div className="vc-ctx-body">
                  {onMoveFootprintLabel && (
                    <button
                      type="button"
                      className="vc-ctx-item vc-ctx-item-primary"
                      role="menuitem"
                      data-testid="pcb-ctx-move-label"
                      onClick={() => {
                        startMovingLabel(labelTarget.id);
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Move size={12} className="vc-ctx-ico" />
                        <span>{lang === 'fa' ? 'جابه‌جایی متن' : 'Move Text'}</span>
                      </span>
                      <span className="vc-ctx-kbd">M</span>
                    </button>
                  )}

                  {labelTarget.labelOffsetMm && onMoveFootprintLabel && (
                    <button
                      type="button"
                      className="vc-ctx-item"
                      role="menuitem"
                      data-testid="pcb-ctx-reset-label"
                      onClick={() => {
                        onMoveFootprintLabel(labelTarget.id, undefined);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <RotateCcw size={12} className="vc-ctx-ico" />
                        <span>{lang === 'fa' ? 'بازنشانی محل متن' : 'Reset Text Position'}</span>
                      </span>
                    </button>
                  )}

                  {onSetFootprintLabelHidden && (
                    <>
                      <div className="vc-ctx-sep" />
                      <button
                        type="button"
                        className="vc-ctx-item danger"
                        role="menuitem"
                        data-testid="pcb-ctx-delete-label"
                        onClick={() => {
                          onSetFootprintLabelHidden(labelTarget.id, true);
                          setSelectedLabelFpId(null);
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <Trash2 size={12} className="vc-ctx-ico" />
                          <span>{lang === 'fa' ? 'حذف متن' : 'Delete Text'}</span>
                        </span>
                        <span className="vc-ctx-kbd">Del</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : traceTarget ? (
              <>
                <div className="vc-ctx-header">
                  <div className="vc-ctx-title-row">
                    <span className="vc-ctx-title eng-ltr">
                      {traceTarget.layer} · {traceTarget.widthMm.toFixed(2)} mm
                    </span>
                    <span className="vc-ctx-badge eng-ltr">{traceTarget.netId}</span>
                  </div>
                  <div className="vc-ctx-header-sub">
                    {lang === 'fa' ? 'مسیر مس PCB' : 'PCB Copper Trace'}
                  </div>
                </div>

                <div className="vc-ctx-body">
                  {onOpenTraceDatasheet && (
                    <button
                      type="button"
                      className="vc-ctx-item vc-ctx-item-primary"
                      role="menuitem"
                      data-testid="pcb-ctx-trace-datasheet"
                      onClick={() => {
                        onOpenTraceDatasheet(traceTarget.id);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <FileText size={12} className="vc-ctx-ico" />
                        <span>
                          {lang === 'fa' ? 'مشخصات و دیتاشیت مسیر' : 'Trace Datasheet'}
                        </span>
                      </span>
                      <span className="vc-ctx-kbd">I</span>
                    </button>
                  )}

                  {onConvertTraceToMeander && (
                    <>
                      <button
                        type="button"
                        className="vc-ctx-item"
                        role="menuitem"
                        data-testid="pcb-ctx-trace-meander"
                        onClick={() => {
                          const res =
                            traceTarget.shapeMode === 'meander'
                              ? null
                              : onConvertTraceToMeander(traceTarget.id, meanderSpec);
                          if (onOpenTraceDatasheet) {
                            onOpenTraceDatasheet(res?.traceId ?? traceTarget.id);
                          }
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <Spline size={12} className="vc-ctx-ico" style={{ color: '#fbbf24' }} />
                          <span>
                            {lang === 'fa'
                              ? 'تبدیل به سیم مارپیچ / تنظیم طول'
                              : 'Convert to Meander / Tune'}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        className="vc-ctx-item"
                        role="menuitem"
                        data-testid="pcb-ctx-trace-interactive-tune"
                        onClick={() => {
                          startInteractiveMeanderTune(traceTarget.id);
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <MoveHorizontal size={12} className="vc-ctx-ico" style={{ color: '#38bdf8' }} />
                          <span>
                            {lang === 'fa'
                              ? 'تنظیم تعاملی طول با ماوس'
                              : 'Interactive Length Tune'}
                          </span>
                        </span>
                        <span className="vc-ctx-kbd">M</span>
                      </button>
                    </>
                  )}

                  {onStraightenTrace &&
                    (traceTarget.shapeMode === 'meander' || traceTarget.shapeGroupId) && (
                      <button
                        type="button"
                        className="vc-ctx-item"
                        role="menuitem"
                        data-testid="pcb-ctx-trace-straighten"
                        onClick={() => {
                          onStraightenTrace(traceTarget.id);
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <RotateCcw size={12} className="vc-ctx-ico" />
                          <span>
                            {lang === 'fa' ? 'صاف‌کردن مسیر مارپیچ' : 'Straighten Meander'}
                          </span>
                        </span>
                      </button>
                    )}

                  {onFlipTraceLayer && (
                    <button
                      type="button"
                      className="vc-ctx-item"
                      role="menuitem"
                      data-testid="pcb-ctx-flip-layer"
                      onClick={() => {
                        onFlipTraceLayer(traceTarget.id);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Layers size={12} className="vc-ctx-ico" />
                        <span>
                          {lang === 'fa'
                            ? `انتقال به ${traceTarget.layer === 'F.Cu' ? 'B.Cu (زیر)' : 'F.Cu (رو)'}`
                            : `Move to ${traceTarget.layer === 'F.Cu' ? 'B.Cu' : 'F.Cu'}`}
                        </span>
                      </span>
                    </button>
                  )}

                  {onChangeTraceWidth && (
                    <div className="vc-ctx-inline-row" data-testid="pcb-ctx-width-row">
                      <span className="vc-ctx-inline-label">
                        {lang === 'fa' ? 'ضخامت مسیر (mm):' : 'Width (mm):'}
                      </span>
                      <div className="vc-ctx-chip-group">
                        {[0.25, 0.35, 0.6, 1.0].map((w) => (
                          <button
                            key={w}
                            type="button"
                            className={`vc-ctx-chip eng-ltr ${
                              Math.abs(traceTarget.widthMm - w) < 0.03 ? 'active' : ''
                            }`}
                            onClick={() => {
                              onChangeTraceWidth(traceTarget.id, w);
                              closeMenu();
                            }}
                            data-testid={`pcb-ctx-width-${w}`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="vc-ctx-sep" />

                  {onDeleteTrace && (
                    <button
                      type="button"
                      className="vc-ctx-item danger"
                      role="menuitem"
                      data-testid="pcb-ctx-delete-trace"
                      onClick={() => {
                        onDeleteTrace(traceTarget.id);
                        onSelectTrace?.(null);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Trash2 size={12} className="vc-ctx-ico" />
                        <span>{lang === 'fa' ? 'حذف این سگمنت' : 'Delete Segment'}</span>
                      </span>
                      <span className="vc-ctx-kbd">Del</span>
                    </button>
                  )}

                  {onDeleteNetTraces && (
                    <button
                      type="button"
                      className="vc-ctx-item danger"
                      role="menuitem"
                      data-testid="pcb-ctx-delete-net-traces"
                      onClick={() => {
                        onDeleteNetTraces(traceTarget.netId);
                        onSelectTrace?.(null);
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Trash2 size={12} className="vc-ctx-ico" />
                        <span>
                          {lang === 'fa'
                            ? `حذف نت ${traceTarget.netId}`
                            : `Rip ${traceTarget.netId} Net`}
                        </span>
                      </span>
                    </button>
                  )}
                </div>
              </>
            ) : viaTarget ? (
              <>
                <div className="vc-ctx-header">
                  <div className="vc-ctx-title-row">
                    <span className="vc-ctx-title eng-ltr">
                      VIA · ⌀{viaTarget.diameterMm.toFixed(2)} mm
                    </span>
                    <span className="vc-ctx-badge eng-ltr">{viaTarget.netId}</span>
                  </div>
                </div>
                <div className="vc-ctx-body">
                  {onMoveVia && (
                    <button
                      type="button"
                      className="vc-ctx-item vc-ctx-item-primary"
                      role="menuitem"
                      data-testid="pcb-ctx-move-via"
                      onClick={() => {
                        startMovingVia(viaTarget.id);
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Move size={12} className="vc-ctx-ico" />
                        <span>{lang === 'fa' ? 'جابه‌جایی Via' : 'Move Via'}</span>
                      </span>
                      <span className="vc-ctx-kbd">M</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      onHighlightNet(viaTarget.netId);
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <Eye size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'برجسته‌سازی نت' : 'Highlight Net'}</span>
                    </span>
                  </button>
                  {onDeleteVia && (
                    <>
                      <div className="vc-ctx-sep" />
                      <button
                        type="button"
                        className="vc-ctx-item danger"
                        role="menuitem"
                        data-testid="pcb-ctx-delete-via"
                        onClick={() => {
                          onDeleteVia(viaTarget.id);
                          onSelectVia?.(null);
                          closeMenu();
                        }}
                      >
                        <span className="vc-ctx-item-left">
                          <Trash2 size={12} className="vc-ctx-ico" />
                          <span>{lang === 'fa' ? 'حذف Via' : 'Delete Via'}</span>
                        </span>
                        <span className="vc-ctx-kbd">Del</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="vc-ctx-header">
                  <div className="vc-ctx-title-row">
                    <span className="vc-ctx-title">
                      {lang === 'fa' ? 'بوم PCB ۲بعدی' : '2D PCB Canvas'}
                    </span>
                    <span className="vc-ctx-badge eng-ltr">
                      {doc.widthMm}×{doc.heightMm}
                    </span>
                  </div>
                </div>

                <div className="vc-ctx-body">
                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-tool-route"
                    onClick={() => {
                      onChangeTool('route');
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <Route size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'رسم مسیر مس' : 'Route Trace'}</span>
                    </span>
                    <span className="vc-ctx-kbd">W</span>
                  </button>
                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-tool-via"
                    onClick={() => {
                      onChangeTool('via');
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <CircleDot size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'افزودن Via' : 'Add Via'}</span>
                    </span>
                    <span className="vc-ctx-kbd">V</span>
                  </button>
                  {onAutoRoute && (
                    <button
                      type="button"
                      className="vc-ctx-item"
                      role="menuitem"
                      data-testid="pcb-ctx-autoroute"
                      onClick={() => {
                        onAutoRoute();
                        closeMenu();
                      }}
                    >
                      <span className="vc-ctx-item-left">
                        <Sparkles size={12} className="vc-ctx-ico" />
                        <span>{lang === 'fa' ? 'مسیریابی خودکار' : 'Auto-Route'}</span>
                      </span>
                    </button>
                  )}
                  <div className="vc-ctx-sep" />
                  <button
                    type="button"
                    className="vc-ctx-item"
                    role="menuitem"
                    data-testid="pcb-ctx-fit"
                    onClick={() => {
                      fitBoard();
                      closeMenu();
                    }}
                  >
                    <span className="vc-ctx-item-left">
                      <Maximize2 size={12} className="vc-ctx-ico" />
                      <span>{lang === 'fa' ? 'فیت کردن برد' : 'Fit Board'}</span>
                    </span>
                    <span className="vc-ctx-kbd">F</span>
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
};
