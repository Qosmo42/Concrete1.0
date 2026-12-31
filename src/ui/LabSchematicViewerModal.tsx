/**
 * CircuitLoft 3.5 — Phase 17 Fullscreen Strictly Read-Only Interactive Lab Schematic Viewer
 *
 * Renders the exact auto-extracted, obstacle-free 12-color IEEE 2D schematic (including
 * textbook rectangular Graetz bridge rectifiers on Lab #08 & Lab #30) for any of the 40 labs:
 * - Native non-passive `{ passive: false }` mouse-wheel cursor-centered zoom (0.35×..4.5×)
 * - Smooth click-drag pan + `+` / `−` / `Fit View` buttons
 * - Wire hover highlighting with exact pin-to-pin traceability (`fromLabel → toLabel • netName`)
 * - STRICTLY READ-ONLY: zero editing, zero node dragging, copy/cut/paste blocked, no transfer-to-2D
 * - Lazily dynamically imports `../core/schematic` & `./SchematicCanvasSymbols` to keep
 *   `schematic-studio` 100% strictly unpreloaded (`LAZY_PRELOADS = 0/5`).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, Lock, Maximize2, Minus, Plus, X } from 'lucide-react';
import { materializeLabPreset, type LabDefinition } from '../core/labs';
import { compileNetlist } from '../core/netlist';
import type { SchematicDocument, SchematicSymbolNode, SchematicWireEdge } from '../core/schematic/types';
import { WIRE_COLORS } from '../core/types';
import { useStudioStore } from '../store/useStudioStore';
import { MathText } from './MathText';

type SchematicCoreModule = typeof import('../core/schematic');
type SchematicCanvasModule = typeof import('./SchematicCanvasSymbols');

interface ViewerRuntime {
  core: SchematicCoreModule;
  canvas: SchematicCanvasModule;
}

interface ViewerWireItem {
  id: string;
  points: Array<[number, number]>;
  pointsStr: string;
  stroke: string;
  fromLabel: string;
  toLabel: string;
  netName: string;
}

interface CachedViewerSchematic {
  doc: SchematicDocument;
  wires: ViewerWireItem[];
  junctions: Array<{ x: number; y: number }>;
  connectedPinKeys: Set<string>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const WIRE_HEX_BY_ID: Record<string, string> = Object.fromEntries(
  WIRE_COLORS.map((c) => [c.id, c.hex])
);

/** Keep Phase 17's 12-color palette vivid and high-contrast on warm blueprint graph paper (#faf6ec) */
function resolveViewerWireStroke(color?: string): string {
  if (!color) return '#1d4ed8';
  const trimmed = color.trim();
  if (trimmed.startsWith('#')) {
    const lowHex = trimmed.toLowerCase();
    // Darken very bright yellows/cyans slightly for razor contrast on cream paper
    if (lowHex === '#facc15' || lowHex === '#eab308' || lowHex === '#fde047') return '#b45309';
    if (lowHex === '#ffffff' || lowHex === '#f8fafc') return '#475569';
    return trimmed;
  }
  const low = trimmed.toLowerCase();
  if (low === 'white' || low === 'yellow') return '#b45309';
  if (low === 'black') return '#1e293b';
  if (low === 'red') return '#dc2626';
  if (low === 'blue') return '#2563eb';
  if (low === 'green') return '#15803d';
  if (low === 'orange') return '#ea580c';
  if (low === 'purple') return '#7c3aed';
  if (low === 'grey' || low === 'gray') return '#475569';
  return WIRE_HEX_BY_ID[low] ?? '#1d4ed8';
}

function resolveEndpointLabel(
  explicit: string | undefined,
  nodeId: string | undefined,
  pinId: string | undefined,
  nodeById: Map<string, SchematicSymbolNode>
): string {
  if (explicit && explicit.trim().length > 0) return explicit;
  if (!nodeId) return 'NET';
  const node = nodeById.get(nodeId);
  const desig = node?.designator ?? nodeId;
  return pinId ? `${desig}.${pinId}` : desig;
}

let runtimeCache: ViewerRuntime | null = null;
let runtimePromise: Promise<ViewerRuntime> | null = null;
const viewerSchematicCache = new Map<string, CachedViewerSchematic>();

function loadViewerRuntime(): Promise<ViewerRuntime> {
  if (runtimeCache) return Promise.resolve(runtimeCache);
  if (!runtimePromise) {
    runtimePromise = Promise.all([
      import('../core/schematic'),
      import('./SchematicCanvasSymbols'),
    ]).then(([core, canvas]) => {
      runtimeCache = { core, canvas };
      return runtimeCache;
    });
  }
  return runtimePromise;
}

function buildViewerSchematic(
  lab: LabDefinition,
  core: SchematicCoreModule
): CachedViewerSchematic {
  const existing = viewerSchematicCache.get(lab.id);
  if (existing) return existing;

  const snap = materializeLabPreset(lab.id, lab.buildPreset());
  const netlist = compileNetlist({
    modules: snap.modules,
    components: snap.components,
    wires: snap.wires,
    instruments: snap.instruments,
    rigol: snap.rigol,
  });

  const doc = core.extractSchematicFromWorkbench({
    components: snap.components,
    instruments: snap.instruments,
    netlist,
    psu: snap.psu,
    acSource: snap.acSource,
    rigol: snap.rigol,
    multimeter: snap.multimeter,
  });

  const topo = core.compileSchematicTopology(doc);
  const connectedPinKeys = new Set<string>();
  for (const [k, deg] of Object.entries(topo.pinDegreeByKey)) {
    if (deg > 0) connectedPinKeys.add(k);
  }

  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const wires: ViewerWireItem[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of doc.nodes) {
    const b = core.getSchematicNodeBounds(n);
    const hasLeftSourceLabel =
      n.sourceKind === 'ac-source' || n.sourceKind === 'dc-psu';
    minX = Math.min(minX, b.minX - (hasLeftSourceLabel ? 140 : 40));
    maxX = Math.max(maxX, b.maxX + 44);
    minY = Math.min(minY, b.minY - 34);
    maxY = Math.max(maxY, b.maxY + 26);
  }

  for (const w of doc.wires as SchematicWireEdge[]) {
    const pts = core.getWirePolyline(w, nodeById);
    if (pts.length < 2) continue;
    for (const [x, y] of pts) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const fromLabel = resolveEndpointLabel(w.fromLabel, w.fromNodeId, w.fromPinId, nodeById);
    const toLabel = resolveEndpointLabel(w.toLabel, w.toNodeId, w.toPinId, nodeById);
    wires.push({
      id: w.id,
      points: pts,
      pointsStr: pts.map(([x, y]) => `${x},${y}`).join(' '),
      stroke: resolveViewerWireStroke(w.color),
      fromLabel,
      toLabel,
      netName: w.netName?.trim() || `${fromLabel}–${toLabel}`,
    });
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 640;
    maxY = 360;
  }

  const built: CachedViewerSchematic = {
    doc,
    wires,
    junctions: topo.junctionPoints,
    connectedPinKeys,
    bounds: {
      minX: Math.round(minX - 48),
      minY: Math.round(minY - 40),
      maxX: Math.round(maxX + 48),
      maxY: Math.round(maxY + 40),
    },
  };

  viewerSchematicCache.set(lab.id, built);
  return built;
}

export interface LabSchematicViewerModalProps {
  lab: LabDefinition | null;
  onClose: () => void;
}

export const LabSchematicViewerModal: React.FC<LabSchematicViewerModalProps> = ({
  lab,
  onClose,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const [runtime, setRuntime] = useState<ViewerRuntime | null>(runtimeCache);
  const [data, setData] = useState<CachedViewerSchematic | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [view, setView] = useState<{ cx: number; cy: number; zoom: number }>({
    cx: 400,
    cy: 220,
    zoom: 1,
  });
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 1080, h: 620 });
  const [isPanning, setIsPanning] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
    zoom: number;
  } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const canvasSizeRef = useRef(canvasSize);
  canvasSizeRef.current = canvasSize;

  // Load schematic core + symbol renderer lazily when opened
  useEffect(() => {
    if (!lab) return;
    if (runtime) return;
    let alive = true;
    void loadViewerRuntime().then((rt) => {
      if (alive) setRuntime(rt);
    });
    return () => {
      alive = false;
    };
  }, [lab, runtime]);

  const computeFitView = useCallback(
    (bounds: { minX: number; minY: number; maxX: number; maxY: number }, w: number, h: number) => {
      const bw = Math.max(240, bounds.maxX - bounds.minX);
      const bh = Math.max(160, bounds.maxY - bounds.minY);
      const scaleX = (Math.max(320, w) - 48) / bw;
      const scaleY = (Math.max(240, h) - 48) / bh;
      const zoom = Math.max(0.35, Math.min(2.2, Math.min(scaleX, scaleY)));
      return {
        cx: (bounds.minX + bounds.maxX) / 2,
        cy: (bounds.minY + bounds.maxY) / 2,
        zoom,
      };
    },
    []
  );

  // Extract & auto-fit whenever lab or runtime becomes ready
  useEffect(() => {
    if (!lab || !runtime) {
      setData(null);
      setHoveredWireId(null);
      return;
    }
    const built = buildViewerSchematic(lab, runtime.core);
    setData(built);
    setHoveredWireId(null);
    const rect = stageRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 100 ? rect.width : canvasSizeRef.current.w;
    const h = rect && rect.height > 100 ? rect.height : canvasSizeRef.current.h;
    setCanvasSize({ w, h });
    setView(computeFitView(built.bounds, w, h));
  }, [lab, runtime, computeFitView]);

  // Track responsive stage dimensions
  useEffect(() => {
    if (!lab) return;
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 50 && r.height > 50) {
        setCanvasSize({ w: r.width, h: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lab]);

  // Native non-passive wheel zoom (cursor-centered!)
  useEffect(() => {
    if (!lab) return;
    const el = stageRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const cur = viewRef.current;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextZoom = Math.max(0.35, Math.min(4.5, cur.zoom * factor));
      if (Math.abs(nextZoom - cur.zoom) < 1e-4) return;

      // Cursor offset relative to canvas center
      const dxScreen = e.clientX - rect.left - rect.width / 2;
      const dyScreen = e.clientY - rect.top - rect.height / 2;
      const worldUnderCursorX = cur.cx + dxScreen / cur.zoom;
      const worldUnderCursorY = cur.cy + dyScreen / cur.zoom;

      setView({
        cx: worldUnderCursorX - dxScreen / nextZoom,
        cy: worldUnderCursorY - dyScreen / nextZoom,
        zoom: nextZoom,
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [lab]);

  // Escape closes ONLY this viewer modal (capturing phase so parent LabsModal stays open)
  useEffect(() => {
    if (!lab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'v'].includes(e.key.toLowerCase())) {
        // Enforce strict read-only blueprint protection
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lab, onClose]);

  const handleFitView = useCallback(() => {
    if (!data) return;
    const rect = stageRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 50 ? rect.width : canvasSizeRef.current.w;
    const h = rect && rect.height > 50 ? rect.height : canvasSizeRef.current.h;
    setView(computeFitView(data.bounds, w, h));
  }, [data, computeFitView]);

  const handleStepZoom = useCallback((mult: number) => {
    setView((cur) => ({
      ...cur,
      zoom: Math.max(0.35, Math.min(4.5, cur.zoom * mult)),
    }));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startCx: viewRef.current.cx,
      startCy: viewRef.current.cy,
      zoom: viewRef.current.zoom,
    };
    setIsPanning(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan) return;
    const dx = (e.clientX - pan.startX) / pan.zoom;
    const dy = (e.clientY - pan.startY) / pan.zoom;
    setView((cur) => ({
      ...cur,
      cx: pan.startCx - dx,
      cy: pan.startCy - dy,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current) {
      panRef.current = null;
      setIsPanning(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  if (!lab) return null;

  const labNumStr = String(lab.number).padStart(2, '0');
  const title = lang === 'fa' ? lab.titleFa : lab.titleEn;
  const hoveredWire = hoveredWireId
    ? data?.wires.find((w) => w.id === hoveredWireId) ?? null
    : null;

  const viewW = canvasSize.w / view.zoom;
  const viewH = canvasSize.h / view.zoom;
  const vbX = view.cx - viewW / 2;
  const vbY = view.cy - viewH / 2;

  const SchematicSymbolSvg = runtime?.canvas.SchematicSymbolSvg;
  const zoomPct = Math.round(view.zoom * 100);

  return (
    <div
      className="vc-lab-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'fa' ? `شماتیک مداری آزمایش ${labNumStr}` : `Lab #${labNumStr} Schematic`}
      data-testid="lab-schematic-viewer-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onPaste={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <section
        className="vc-lab-viewer-shell"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* TOP TOOLBAR */}
        <header className="vc-lab-viewer-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
            <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontWeight: 800, flexShrink: 0 }}>
              <Eye size={12} style={{ marginInlineEnd: 4 }} />
              LAB #{labNumStr}
            </span>
            <span className="vc-lab-viewer-title" title={title}>
              <MathText text={title} />
            </span>
            <span
              className="vc-lab-viewer-readonly-pill"
              data-testid="lab-viewer-readonly-badge"
            >
              <Lock size={11} />
              <span>{lang === 'fa' ? 'فقط مشاهده (Read-Only)' : 'Read-Only Blueprint'}</span>
            </span>
          </div>

          <div className="vc-lab-viewer-controls" dir="ltr">
            {data && (
              <span className="vc-badge eng-ltr" style={{ fontSize: 10.5 }}>
                {data.doc.nodes.length} NODES · {data.wires.length} WIRES
              </span>
            )}
            <div className="vc-tool-pill-group">
              <button
                type="button"
                className="vc-btn vc-btn-icon"
                onClick={() => handleStepZoom(1 / 1.2)}
                title={lang === 'fa' ? 'کوچک‌نمایی' : 'Zoom Out'}
                aria-label="Zoom Out"
                data-testid="lab-viewer-zoom-out-btn"
              >
                <Minus size={14} />
              </button>
              <span className="vc-lab-viewer-zoom-pct eng-ltr" data-testid="lab-viewer-zoom-pct">
                {zoomPct}%
              </span>
              <button
                type="button"
                className="vc-btn vc-btn-icon"
                onClick={() => handleStepZoom(1.2)}
                title={lang === 'fa' ? 'بزرگ‌نمایی' : 'Zoom In'}
                aria-label="Zoom In"
                data-testid="lab-viewer-zoom-in-btn"
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 28, paddingInline: 9, fontSize: 11 }}
                onClick={handleFitView}
                title={lang === 'fa' ? 'نمایش کامل شماتیک' : 'Fit Schematic to View'}
                data-testid="lab-viewer-fit-btn"
              >
                <Maximize2 size={12} />
                <span>{lang === 'fa' ? 'نمایش کامل' : 'Fit View'}</span>
              </button>
            </div>

            <button
              type="button"
              className="vc-btn vc-btn-icon"
              onClick={onClose}
              aria-label={lang === 'fa' ? 'بستن' : 'Close'}
              data-testid="lab-viewer-close-btn"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* FULLSCREEN INTERACTIVE ZOOM/PAN BLUEPRINT STAGE */}
        <div
          ref={stageRef}
          className={`vc-lab-viewer-stage ${isPanning ? 'panning' : ''}`}
          dir="ltr"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          data-testid="lab-viewer-canvas-stage"
        >
          {!data || !SchematicSymbolSvg ? (
            <div className="vc-lab-viewer-loading">
              {lang === 'fa'
                ? 'در حال استخراج نقشه مهندسی IEEE...'
                : 'Extracting IEEE engineering blueprint...'}
            </div>
          ) : (
            <svg
              viewBox={`${vbX} ${vbY} ${viewW} ${viewH}`}
              width="100%"
              height="100%"
              className="vc-lab-viewer-svg eng-ltr"
              direction="ltr"
              style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
              role="img"
              aria-label={`Read-Only IEEE Circuit Schematic for ${lab.titleEn}`}
              data-testid="lab-viewer-svg"
              data-node-count={data.doc.nodes.length}
              data-wire-count={data.wires.length}
            >
              <defs>
                <pattern
                  id={`viewer-grid-minor-${lab.number}`}
                  width={20}
                  height={20}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 20 0 L 0 0 0 20"
                    fill="none"
                    stroke="rgba(15, 118, 110, 0.085)"
                    strokeWidth={0.75}
                  />
                </pattern>
                <pattern
                  id={`viewer-grid-major-${lab.number}`}
                  width={100}
                  height={100}
                  patternUnits="userSpaceOnUse"
                >
                  <rect
                    width={100}
                    height={100}
                    fill={`url(#viewer-grid-minor-${lab.number})`}
                  />
                  <path
                    d="M 100 0 L 0 0 0 100"
                    fill="none"
                    stroke="rgba(180, 125, 45, 0.20)"
                    strokeWidth={1.05}
                  />
                </pattern>
              </defs>

              {/* Infinite Warm Millimeter Paper Backdrop */}
              <rect
                x={vbX - 2000}
                y={vbY - 2000}
                width={viewW + 4000}
                height={viewH + 4000}
                fill="#faf6ec"
              />
              <rect
                x={vbX - 2000}
                y={vbY - 2000}
                width={viewW + 4000}
                height={viewH + 4000}
                fill={`url(#viewer-grid-major-${lab.number})`}
              />

              {/* Obstacle-Free 12-Color Orthogonal Wires with Interactive Hover Highlight */}
              <g>
                {data.wires.map((w) => {
                  const isHovered = hoveredWireId === w.id;
                  const dimmed = hoveredWireId !== null && !isHovered;
                  return (
                    <g key={w.id}>
                      {/* Glow backing when hovered */}
                      {isHovered && (
                        <polyline
                          points={w.pointsStr}
                          fill="none"
                          stroke={w.stroke}
                          strokeWidth={7.5}
                          strokeOpacity={0.26}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      )}
                      {/* Visible crisp wire stroke */}
                      <polyline
                        points={w.pointsStr}
                        fill="none"
                        stroke={w.stroke}
                        strokeWidth={isHovered ? 3.5 : 2.1}
                        strokeOpacity={dimmed ? 0.26 : 0.96}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pointerEvents="none"
                      />
                      {/* Endpoint dots on active hovered wire */}
                      {isHovered && w.points.length >= 2 && (
                        <>
                          <circle
                            cx={w.points[0][0]}
                            cy={w.points[0][1]}
                            r={4.2}
                            fill={w.stroke}
                            stroke="#ffffff"
                            strokeWidth={1.4}
                            pointerEvents="none"
                          />
                          <circle
                            cx={w.points[w.points.length - 1][0]}
                            cy={w.points[w.points.length - 1][1]}
                            r={4.2}
                            fill={w.stroke}
                            stroke="#ffffff"
                            strokeWidth={1.4}
                            pointerEvents="none"
                          />
                        </>
                      )}
                      {/* Generous invisible hit corridor for effortless wire hover traceability */}
                      <polyline
                        points={w.pointsStr}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ cursor: 'crosshair' }}
                        onMouseEnter={() => setHoveredWireId(w.id)}
                        onMouseLeave={() =>
                          setHoveredWireId((cur) => (cur === w.id ? null : cur))
                        }
                        data-testid={`lab-viewer-wire-${w.id}`}
                      />
                    </g>
                  );
                })}

                {/* Cohesive T-Junction Dots */}
                {data.junctions.map((pt, idx) => (
                  <circle
                    key={`vj-${idx}-${pt.x}-${pt.y}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={3.2}
                    fill="#059669"
                    stroke="#faf6ec"
                    strokeWidth={0.95}
                    pointerEvents="none"
                  />
                ))}
              </g>

              {/* Authentic IEEE Light-Theme Schematic Symbols (Strictly Read-Only: pointerEvents="none") */}
              <g pointerEvents="none">
                {data.doc.nodes.map((node) => (
                  <SchematicSymbolSvg
                    key={node.id}
                    node={node}
                    theme="light"
                    selected={false}
                    wireMode={false}
                    hoveredPinKey={null}
                    activeWireStartKey={null}
                    connectedPinKeys={data.connectedPinKeys}
                  />
                ))}
              </g>
            </svg>
          )}

          {/* WIRE HOVER TRACEABILITY FLOATING PILL */}
          {hoveredWire && (
            <div
              className="vc-lab-viewer-trace-pill eng-ltr"
              dir="ltr"
              data-testid="lab-viewer-wire-trace"
            >
              <span
                className="vc-lab-viewer-trace-swatch"
                style={{ backgroundColor: hoveredWire.stroke }}
              />
              <strong>{hoveredWire.fromLabel}</strong>
              <span style={{ opacity: 0.7 }}>→</span>
              <strong>{hoveredWire.toLabel}</strong>
              <span style={{ opacity: 0.45 }}>•</span>
              <span style={{ color: '#7dd3fc' }}>{hoveredWire.netName}</span>
            </div>
          )}

          {/* BOTTOM INTERACTION HINT BAR */}
          <div className="vc-lab-viewer-footer-hint">
            <span>
              {lang === 'fa'
                ? 'اسکرول ماوس: بزرگنمایی • کشیدن (Drag): جابجایی صفحه • قرار دادن ماوس روی هر سیم: نمایش مسیر دقیق پایه‌ها'
                : 'Mouse Wheel: Zoom • Click-Drag: Pan • Hover any wire: Trace exact start → end pins'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
