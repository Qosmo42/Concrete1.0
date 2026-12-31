/**
 * CircuitLoft — Phase 13 Interactive 2D Schematic CAD Studio
 *
 * Strictly code-split into Vite's lazy `'schematic-studio'` chunk (0 bytes on boot,
 * 0 WebGL2 contexts while active!).
 *
 * Features:
 *  - Uniform tiny pin terminal dots (filled emerald when connected, hollow when open) + matching T-junction dots
 *  - True Free-Form Wire Drawing (`W`): start/end on any lead, mid-wire T-junction, or empty grid
 *  - Pure hardware-style 2D RIGOL DS1054Z Oscilloscope & 2D ROLLS MU118 Multimeter (Simulink click-to-open!)
 *  - Click-anywhere miniature PSpice Probe Markers (V/I/W) with exact floating-pin open-circuit physics
 *  - General-workflow-only layout-independent shortcuts (`S/W/R/D/V/I/P/F/Ctrl+Z/Y/Enter/Esc/?`)
 *  - 30-step 2D Undo/Redo + isolated pinch/wheel zoom + zero-overlap `1280×720` TopBar
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  Binary,
  Bold,
  Cable,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Cpu,
  Eye,
  FilePlus2,
  FileText,
  FlipHorizontal2,
  Gauge,
  Grid,
  Italic,
  Keyboard,
  Maximize2,
  Minus,
  Moon,
  MousePointer2,
  Move,
  PackagePlus,
  Pencil,
  Pin,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  Waves,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getCatalogDevice,
  getLibraryCatalogDevices,
  type CatalogDevice,
} from '../core/catalog';
import {
  SCHEMATIC_ANNOTATION_SIZE_PRESETS,
  SCHEMATIC_FONT_FAMILIES,
  SCHEMATIC_FONT_ORDER,
  SCHEMATIC_GRID,
  SCHEMATIC_PALETTE_ITEMS,
  VIRTUAL_SCHEMATIC_IDS,
  compileSchematicTopology,
  computeSmartLabelPlacement,
  getSchematicNodeBounds,
  getSchematicPinWorldPos,
  getSchematicSymbolDef,
  getWirePolyline,
  makeSchematicPinKey,
  pointOnPolyline,
  resolveSchematicSymbolKind,
  snapToSchematicGrid,
  type PSpiceAnalysisKind,
  type SchematicFontFamily,
  type SchematicPaletteItem,
  type SchematicPinSpec,
  type SchematicProbeMarker,
  type SchematicSymbolNode,
  type SchematicTextAnnotation,
  type SchematicWireEdge,
  type SmartLabelPlacement,
} from '../core/schematic';
import { WIRE_COLORS } from '../core/types';
import {
  computeSchematicWireAutoLengthMm,
  resolveUnifiedRightClickAction,
} from '../core/wirePhysics';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import { PSpiceProbeDrawer } from './PSpiceProbeDrawer';
import { SchematicDmmModal } from './SchematicDmmModal';
import { WireDatasheetModal } from './WireDatasheetModal';
import { WorkspaceBottomBar } from './WorkspaceBottomBar';
import { clampContextMenuPosition } from './contextMenuClamp';
import {
  SCHEMATIC_PALETTES,
  SchematicPaletteIcon,
  SchematicSymbolSvg,
} from './SchematicCanvasSymbols';

export const SCHEMATIC_MIN_ZOOM = 0.08;
export const SCHEMATIC_MAX_ZOOM = 3.0;

type SchematicTool = 'select' | 'wire' | 'text' | 'probe-v' | 'probe-vdiff' | 'probe-i' | 'probe-w';

interface TextAnnotationEditState {
  /** Existing annotation ID being edited, or null when creating a new note */
  id: string | null;
  x: number;
  y: number;
  draft: string;
  fontFamily: SchematicFontFamily;
  fontSizePx: number;
  color?: string;
  bold: boolean;
  italic: boolean;
  framed: boolean;
}

const ANNOTATION_COLOR_SWATCHES: Array<{
  id: string;
  hex?: string;
  swatchDark: string;
  swatchLight: string;
  labelFa: string;
  labelEn: string;
}> = [
  { id: 'auto', hex: undefined, swatchDark: '#e2ecf8', swatchLight: '#182230', labelFa: 'خودکار', labelEn: 'Auto' },
  { id: 'blue', hex: '#38bdf8', swatchDark: '#38bdf8', swatchLight: '#0284c7', labelFa: 'آبی', labelEn: 'Blue' },
  { id: 'green', hex: '#34d399', swatchDark: '#34d399', swatchLight: '#059669', labelFa: 'سبز', labelEn: 'Green' },
  { id: 'yellow', hex: '#facc15', swatchDark: '#facc15', swatchLight: '#ca8a04', labelFa: 'زرد', labelEn: 'Yellow' },
  { id: 'red', hex: '#f87171', swatchDark: '#f87171', swatchLight: '#dc2626', labelFa: 'قرمز', labelEn: 'Red' },
  { id: 'gray', hex: '#94a3b8', swatchDark: '#94a3b8', swatchLight: '#64748b', labelFa: 'خاکستری', labelEn: 'Gray' },
];

function isRtlText(text: string): boolean {
  return /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

function measureAnnotationBox(ann: {
  text: string;
  fontSizePx: number;
  fontFamily: SchematicFontFamily;
}): { width: number; height: number; lineHeight: number; lines: string[] } {
  const lines = (ann.text || ' ').split('\n');
  const charFactor =
    ann.fontFamily === 'mono' ? 0.62 : ann.fontFamily === 'cad' ? 0.56 : 0.59;
  const maxChars = Math.max(2, ...lines.map((l) => l.length));
  const lineHeight = Math.round(ann.fontSizePx * 1.38);
  const width = Math.max(36, Math.round(maxChars * ann.fontSizePx * charFactor) + 12);
  const height = Math.max(lineHeight, lines.length * lineHeight);
  return { width, height, lineHeight, lines };
}

export interface SchematicAnnotationSvgProps {
  annotation: SchematicTextAnnotation;
  selected: boolean;
  theme: 'dark' | 'light';
  ink: string;
  inkMuted: string;
  fill: string;
  selectedGlow: string;
  cursor?: string;
  onPointerDown?: (e: React.PointerEvent<SVGGElement>) => void;
  onDoubleClick?: (e: React.MouseEvent<SVGGElement>) => void;
  onContextMenu?: (e: React.MouseEvent<SVGGElement>) => void;
}

export const SchematicAnnotationSvg: React.FC<SchematicAnnotationSvgProps> = React.memo(
  ({
    annotation: ann,
    selected: isSel,
    theme,
    ink,
    inkMuted,
    fill,
    selectedGlow,
    cursor = 'move',
    onPointerDown,
    onDoubleClick,
    onContextMenu,
  }) => {
    const box = measureAnnotationBox(ann);
    const rtl = isRtlText(ann.text);
    const fontCss =
      SCHEMATIC_FONT_FAMILIES[ann.fontFamily]?.css ??
      SCHEMATIC_FONT_FAMILIES.sans.css;
    const resolvedColor = ann.color || ink;
    const padX = ann.framed ? 8 : 4;
    const padY = ann.framed ? 6 : 3;
    const rectX = -padX;
    const rectY = -padY;
    const rectW = box.width + padX * 2;
    const rectH = box.height + padY * 2;

    return (
      <g
        transform={`translate(${ann.x}, ${ann.y})`}
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        data-testid={`sch-annotation-${ann.id}`}
        data-font-family={ann.fontFamily}
        data-font-size={ann.fontSizePx}
      >
        {/* Optional Engineering Note Frame OR transparent hit box */}
        <rect
          x={rectX}
          y={rectY}
          width={rectW}
          height={rectH}
          rx={ann.framed ? 5 : 3}
          fill={
            ann.framed
              ? theme === 'dark'
                ? 'rgba(15, 23, 42, 0.88)'
                : 'rgba(255, 253, 245, 0.94)'
              : isSel
                ? 'rgba(56, 189, 248, 0.08)'
                : 'transparent'
          }
          stroke={
            isSel
              ? selectedGlow
              : ann.framed
                ? ann.color || inkMuted
                : 'none'
          }
          strokeWidth={isSel ? 1.35 : ann.framed ? 1.15 : 0}
          strokeDasharray={isSel && !ann.framed ? '4 2.5' : undefined}
        />
        <text
          x={rtl ? box.width - 4 : 4}
          y={ann.fontSizePx * 0.92}
          textAnchor={rtl ? 'end' : 'start'}
          direction={rtl ? 'rtl' : 'ltr'}
          fontSize={ann.fontSizePx}
          fontWeight={ann.bold ? 700 : 500}
          fontStyle={ann.italic ? 'italic' : 'normal'}
          fill={resolvedColor}
          stroke={ann.framed ? 'none' : fill}
          strokeWidth={ann.framed ? 0 : 2.6}
          strokeLinejoin="round"
          style={{
            fontFamily: fontCss,
            paintOrder: 'stroke',
            unicodeBidi: 'plaintext',
            userSelect: 'none',
          }}
        >
          {box.lines.map((ln, idx) => (
            <tspan
              key={idx}
              x={rtl ? box.width - 4 : 4}
              dy={idx === 0 ? 0 : box.lineHeight}
            >
              {ln || ' '}
            </tspan>
          ))}
        </text>
      </g>
    );
  }
);

interface DiffProbeAnchor {
  nodeId: string;
  pinId?: string;
  wireId?: string;
  netId?: string;
  label: string;
  x: number;
  y: number;
}

interface InlineValueEditState {
  nodeId: string;
  designator: string;
  isSource: boolean;
  draft: string;
  worldX: number;
  worldY: number;
  textAnchor: 'start' | 'middle' | 'end';
  invalid: boolean;
}

function renderInlineHtmlDesignator(text: string): React.ReactNode {
  if (!text) return text;
  const underscore = text.match(/^([A-Za-z]+)_(?:\{([^}]+)\}|([A-Za-z0-9]+))$/);
  if (underscore) {
    return (
      <>
        {underscore[1]}
        <sub className="vc-sch-inline-sub">{underscore[2] ?? underscore[3]}</sub>
      </>
    );
  }
  const simple = text.match(/^([A-Za-z]{1,4})(\d+)$/);
  if (simple && simple[1].toUpperCase() !== 'CH' && simple[1].toUpperCase() !== 'GND') {
    return (
      <>
        {simple[1]}
        <sub className="vc-sch-inline-sub">{simple[2]}</sub>
      </>
    );
  }
  return text;
}

interface FreeWireDraft {
  points: Array<[number, number]>;
  fromNodeId?: string;
  fromPinId?: string;
}

interface WireSnapTarget {
  kind: 'pin' | 'wire' | 'grid';
  x: number;
  y: number;
  nodeId?: string;
  pinId?: string;
  wireId?: string;
  label?: string;
}

interface ViewState {
  cx: number;
  cy: number;
  zoom: number;
}

interface BiasBadgeItem {
  id: string;
  kind: 'v' | 'i' | 'w';
  x: number;
  y: number;
  text: string;
  color: string;
  bgDark: string;
  bgLight: string;
}

function simplifyOrthogonalPolyline(pts: Array<[number, number]>): Array<[number, number]> {
  const dedup: Array<[number, number]> = [];
  for (const pt of pts) {
    const prev = dedup[dedup.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
      dedup.push([pt[0], pt[1]]);
    }
  }
  if (dedup.length <= 2) return dedup;
  const out: Array<[number, number]> = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const sameX = a[0] === b[0] && b[0] === c[0];
    const sameY = a[1] === b[1] && b[1] === c[1];
    if (!sameX && !sameY) out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

function appendOrthogonalSegment(
  existing: Array<[number, number]>,
  tx: number,
  ty: number
): Array<[number, number]> {
  if (existing.length === 0) return [[tx, ty]];
  const last = existing[existing.length - 1];
  if (last[0] === tx && last[1] === ty) return existing;
  if (last[0] === tx || last[1] === ty) {
    return simplifyOrthogonalPolyline([...existing, [tx, ty]]);
  }
  // Clean horizontal-then-vertical L-bend (or vertical-then-horizontal if prev segment was horizontal)
  const prev = existing.length >= 2 ? existing[existing.length - 2] : null;
  const prevWasHorizontal = prev ? prev[1] === last[1] && prev[0] !== last[0] : false;
  const corner: [number, number] = prevWasHorizontal ? [last[0], ty] : [tx, last[1]];
  return simplifyOrthogonalPolyline([...existing, corner, [tx, ty]]);
}

const WIRE_HEX_BY_NAME: Record<string, string> = Object.fromEntries(
  WIRE_COLORS.map((c) => [c.id, c.hex])
);

function resolveWireStroke(
  wire: SchematicWireEdge,
  selected: boolean,
  theme: 'dark' | 'light'
): string {
  if (selected) return theme === 'dark' ? '#38bdf8' : '#0284c7';
  if (wire.color) {
    if (wire.color.startsWith('#')) return wire.color;
    const mapped = WIRE_HEX_BY_NAME[wire.color];
    if (mapped) {
      if (wire.color === 'black' && theme === 'dark') return '#94a3b8';
      return mapped;
    }
  }
  return theme === 'dark' ? '#34d399' : '#0f766e';
}

function formatVoltagePill(v: number): string {
  const abs = Math.abs(v);
  if (abs < 0.005) return '0.00 V';
  if (abs < 10) return `${v.toFixed(2)} V`;
  return `${v.toFixed(1)} V`;
}

function formatCurrentPill(amps: number): string {
  const abs = Math.abs(amps);
  if (abs < 1e-6) return '0 mA';
  if (abs < 1e-3) return `${(abs * 1e6).toFixed(0)}µA`;
  if (abs < 1) return `${(abs * 1e3).toFixed(1)}mA`;
  return `${abs.toFixed(2)}A`;
}

function formatPowerPill(watts: number): string {
  const abs = Math.abs(watts);
  if (abs < 1e-5) return '0 mW';
  if (abs < 1) return `${(abs * 1e3).toFixed(1)}mW`;
  return `${abs.toFixed(2)}W`;
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

export const SchematicStudioView: React.FC = () => {
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const schematicDoc = useStudioStore((s) => s.schematicDoc);
  const schematicSim = useStudioStore((s) => s.schematicSim);
  const schematicShowV = useStudioStore((s) => s.schematicShowV);
  const schematicShowI = useStudioStore((s) => s.schematicShowI);
  const schematicShowW = useStudioStore((s) => s.schematicShowW);
  const schematicSimRun = useStudioStore((s) => s.schematicSimRun);
  const schematicSimStale = useStudioStore((s) => s.schematicSimStale);
  const schematicInstrumentView = useStudioStore((s) => s.schematicInstrumentView);
  const components3DCount = useStudioStore((s) => s.components.length);
  const blackBoxDefs = useStudioStore((s) => s.blackBoxDefs);
  const blackBoxVersion = useStudioStore((s) => s.blackBoxVersion);
  const openBlackBoxModal = useStudioStore((s) => s.openBlackBoxModal);
  const exitSchematicMode = useStudioStore((s) => s.exitSchematicMode);
  const topbarScrollRef = useRef<HTMLDivElement | null>(null);
  const [topbarOverflow, setTopbarOverflow] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });

  const refreshTopbarOverflow = useCallback(() => {
    const el = topbarScrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 4) {
      setTopbarOverflow((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const sl = Math.abs(el.scrollLeft);
    const hasStart = sl > 4;
    const hasEnd = sl < maxScroll - 4;
    setTopbarOverflow((prev) =>
      prev.left === hasStart && prev.right === hasEnd ? prev : { left: hasStart, right: hasEnd }
    );
  }, []);

  useEffect(() => {
    refreshTopbarOverflow();
    const onResize = () => refreshTopbarOverflow();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [refreshTopbarOverflow, lang]);

  const syncSchematicFromWorkbench = useStudioStore((s) => s.syncSchematicFromWorkbench);
  const applySchematicToWorkbench = useStudioStore((s) => s.applySchematicToWorkbench);
  const addSchematicNode = useStudioStore((s) => s.addSchematicNode);
  const moveSchematicNode = useStudioStore((s) => s.moveSchematicNode);
  const rotateSchematicNode = useStudioStore((s) => s.rotateSchematicNode);
  const mirrorSchematicNode = useStudioStore((s) => s.mirrorSchematicNode);
  const duplicateSchematicNode = useStudioStore((s) => s.duplicateSchematicNode);
  const openSchematicDatasheetModal = useStudioStore((s) => s.openSchematicDatasheetModal);
  const pspiceProfile = useStudioStore((s) => s.pspiceProfile);
  const setPspiceProfile = useStudioStore((s) => s.setPspiceProfile);
  const runPspiceAnalysis = useStudioStore((s) => s.runPspiceAnalysis);
  const updateSchematicNodeValue = useStudioStore((s) => s.updateSchematicNodeValue);
  const updateSchematicNodeProps = useStudioStore((s) => s.updateSchematicNodeProps);
  const removeSchematicNode = useStudioStore((s) => s.removeSchematicNode);
  const addSchematicWire = useStudioStore((s) => s.addSchematicWire);
  const removeSchematicWire = useStudioStore((s) => s.removeSchematicWire);
  const updateSchematicWireConductor = useStudioStore((s) => s.updateSchematicWireConductor);
  const addSchematicAnnotation = useStudioStore((s) => s.addSchematicAnnotation);
  const updateSchematicAnnotation = useStudioStore((s) => s.updateSchematicAnnotation);
  const moveSchematicAnnotation = useStudioStore((s) => s.moveSchematicAnnotation);
  const duplicateSchematicAnnotation = useStudioStore((s) => s.duplicateSchematicAnnotation);
  const removeSchematicAnnotation = useStudioStore((s) => s.removeSchematicAnnotation);
  const autoLayoutSchematic = useStudioStore((s) => s.autoLayoutSchematic);
  const clearSchematic = useStudioStore((s) => s.clearSchematic);
  const runSchematicSimulation = useStudioStore((s) => s.runSchematicSimulation);
  const stopSchematicSimulation = useStudioStore((s) => s.stopSchematicSimulation);
  const toggleSchematicShowV = useStudioStore((s) => s.toggleSchematicShowV);
  const toggleSchematicShowI = useStudioStore((s) => s.toggleSchematicShowI);
  const toggleSchematicShowW = useStudioStore((s) => s.toggleSchematicShowW);
  const dismissSchematicBiasBadge = useStudioStore((s) => s.dismissSchematicBiasBadge);
  const restoreSchematicBiasBadges = useStudioStore((s) => s.restoreSchematicBiasBadges);
  const addSchematicProbe = useStudioStore((s) => s.addSchematicProbe);
  const updateSchematicProbe = useStudioStore((s) => s.updateSchematicProbe);
  const removeSchematicProbe = useStudioStore((s) => s.removeSchematicProbe);
  const openSchematicInstrument = useStudioStore((s) => s.openSchematicInstrument);
  const closeSchematicInstrument = useStudioStore((s) => s.closeSchematicInstrument);
  const setVisualMode = useStudioStore((s) => s.setSchematicVisualMode);
  const visualMode: 'ieee' | 'physical' = schematicDoc.visualMode ?? 'ieee';
  const schematicUndo = useStudioStore((s) => s.schematicUndo);
  const schematicRedo = useStudioStore((s) => s.schematicRedo);
  const canSchematicUndo = useStudioStore((s) => s.canSchematicUndo);
  const canSchematicRedo = useStudioStore((s) => s.canSchematicRedo);
  const setTheme = useStudioStore((s) => s.setTheme);
  const setLang = useStudioStore((s) => s.setLang);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const quickSearchWrapRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const formatBarRef = useRef<HTMLDivElement | null>(null);

  const [viewportPx, setViewportPx] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [view, setView] = useState<ViewState>({ cx: 420, cy: 260, zoom: 1.05 });
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [gridSnapEnabled, setGridSnapEnabled] = useState<boolean>(true);
  const [tool, setTool] = useState<SchematicTool>('select');
  const [quickSearch, setQuickSearch] = useState('');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [expandedPaletteGroups, setExpandedPaletteGroups] = useState<
    Record<'sources' | 'electronics' | 'logic' | 'iot' | 'blackbox', boolean>
  >({
    sources: true,
    electronics: true,
    logic: true,
    iot: false,
    blackbox: true,
  });
  const [placingItem, setPlacingItem] = useState<SchematicPaletteItem | null>(null);
  const [placingRot, setPlacingRot] = useState<0 | 90 | 180 | 270>(0);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedLabelNodeId, setSelectedLabelNodeId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [selectedBiasId, setSelectedBiasId] = useState<string | null>(null);
  const [selectedProbeId, setSelectedProbeId] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [textEdit, setTextEdit] = useState<TextAnnotationEditState | null>(null);
  const [textDefaults, setTextDefaults] = useState<{
    fontFamily: SchematicFontFamily;
    fontSizePx: number;
    color?: string;
    bold: boolean;
    italic: boolean;
    framed: boolean;
  }>({
    fontFamily: 'sans',
    fontSizePx: 13,
    color: undefined,
    bold: false,
    italic: false,
    framed: false,
  });
  const [wireDraft, setWireDraft] = useState<FreeWireDraft | null>(null);
  const [wireSnap, setWireSnap] = useState<WireSnapTarget | null>(null);
  const [diffProbeAnchor, setDiffProbeAnchor] = useState<DiffProbeAnchor | null>(null);
  const [probeNotice, setProbeNotice] = useState<{ kind: 'error' | 'warn'; text: string } | null>(null);
  const probeNoticeTimerRef = useRef<number | null>(null);
  const showProbeNotice = useCallback((kind: 'error' | 'warn', text: string) => {
    setProbeNotice({ kind, text });
    if (probeNoticeTimerRef.current !== null) {
      window.clearTimeout(probeNoticeTimerRef.current);
    }
    probeNoticeTimerRef.current = window.setTimeout(() => {
      setProbeNotice(null);
      probeNoticeTimerRef.current = null;
    }, 3800);
  }, []);
  const [inlineEdit, setInlineEdit] = useState<InlineValueEditState | null>(null);
  const [hoveredPin, setHoveredPin] = useState<{ key: string; label: string } | null>(null);
  const [hoverProbe, setHoverProbe] = useState<{ x: number; y: number; text: string; color: string } | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number }>({ x: 320, y: 240 });
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [schCtxMenu, setSchCtxMenu] = useState<{
    x: number;
    y: number;
    target:
      | { kind: 'node'; id: string }
      | { kind: 'label'; id: string }
      | { kind: 'wire'; id: string; worldX: number; worldY: number }
      | { kind: 'annotation'; id: string }
      | { kind: 'probe'; id: string }
      | { kind: 'canvas'; worldX: number; worldY: number };
  } | null>(null);
  const schCtxMenuRef = useRef<HTMLDivElement | null>(null);
  const [movingTarget, setMovingTarget] = useState<
    | { kind: 'node'; id: string; origX: number; origY: number }
    | { kind: 'label'; id: string; baseX: number; baseY: number; origOffset?: { dx: number; dy: number } }
    | { kind: 'annotation'; id: string; origX: number; origY: number }
    | {
        kind: 'probe';
        id: string;
        probeKind: SchematicProbeMarker['kind'];
        origSnapshot: SchematicProbeMarker;
      }
    | null
  >(null);
  const [wireDatasheetId, setWireDatasheetId] = useState<string | null>(null);
  const [schClipboard, setSchClipboard] = useState<
    | { kind: 'node'; node: SchematicSymbolNode; pasteCount: number }
    | { kind: 'annotation'; annotation: SchematicTextAnnotation; pasteCount: number }
    | null
  >(null);

  // Pointer drag refs (pan, node, label offset, text annotation, or probe drag-to-attach)
  const dragRef = useRef<
    | { kind: 'pan'; startClientX: number; startClientY: number; origCx: number; origCy: number }
    | {
        kind: 'node';
        nodeId: string;
        offsetX: number;
        offsetY: number;
        startClientX: number;
        startClientY: number;
        moved: boolean;
      }
    | {
        kind: 'label';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        origDx: number;
        origDy: number;
        labelWorldX: number;
        labelWorldY: number;
        labelAnchor: 'start' | 'middle' | 'end';
        moved: boolean;
      }
    | {
        kind: 'annotation';
        annId: string;
        offsetX: number;
        offsetY: number;
        startClientX: number;
        startClientY: number;
        moved: boolean;
      }
    | {
        kind: 'probe';
        probeId: string;
        probeKind: SchematicProbeMarker['kind'];
        startClientX: number;
        startClientY: number;
        moved: boolean;
      }
    | null
  >(null);

  const hasAutoFittedRef = useRef(false);

  const simActive = schematicSimRun && !schematicSimStale && Boolean(schematicSim);

  // Close quick search dropdown on outside click
  useEffect(() => {
    if (!quickSearchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (quickSearchWrapRef.current?.contains(e.target as Node)) return;
      setQuickSearchOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [quickSearchOpen]);

  // Auto-focus inline value editor input when opened via double-click
  useEffect(() => {
    if (!inlineEdit) return;
    const timer = window.setTimeout(() => {
      const el = inlineInputRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }, 10);
    return () => window.clearTimeout(timer);
  }, [inlineEdit?.nodeId]);

  // Auto-focus inline multiline text annotation editor when opened
  useEffect(() => {
    if (!textEdit) return;
    const timer = window.setTimeout(() => {
      const el = textAreaRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }, 10);
    return () => window.clearTimeout(timer);
  }, [textEdit?.id, textEdit?.x, textEdit?.y]);

  const snapCoord = useCallback(
    (v: number) => (gridSnapEnabled ? snapToSchematicGrid(v) : Math.round(v / 5) * 5),
    [gridSnapEnabled]
  );

  // Measure SVG container cleanly via ResizeObserver + bind native non-passive wheel zoom (0 passive errors)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const updateSize = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setViewportPx({ w: rect.width, h: rect.height });
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const step = e.ctrlKey
        ? Math.min(1.18, 1 + Math.min(Math.abs(e.deltaY), 60) * 0.008)
        : 1.12;
      const factor = e.deltaY < 0 ? step : 1 / step;
      setView((prev) => {
        const nextZoom = Math.max(SCHEMATIC_MIN_ZOOM, Math.min(SCHEMATIC_MAX_ZOOM, prev.zoom * factor));
        const curVbW = rect.width / prev.zoom;
        const curVbH = rect.height / prev.zoom;
        const beforeX = prev.cx - curVbW / 2 + (sx / rect.width) * curVbW;
        const beforeY = prev.cy - curVbH / 2 + (sy / rect.height) * curVbH;
        const ratio = prev.zoom / nextZoom;
        return {
          cx: beforeX - (beforeX - prev.cx) * ratio,
          cy: beforeY - (beforeY - prev.cy) * ratio,
          zoom: nextZoom,
        };
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(svg);
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      svg.removeEventListener('wheel', onWheel);
    };
  }, []);

  /** Calibrated framing supporting huge 35+ part schematics all the way down to 8% zoom */
  const fitViewToNodes = useCallback(
    (nodes: SchematicSymbolNode[]) => {
      if (nodes.length === 0) {
        setView({ cx: 400, cy: 260, zoom: 1.05 });
        return;
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        const b = getSchematicNodeBounds(n, visualMode);
        minX = Math.min(minX, b.minX - 42);
        maxX = Math.max(maxX, b.maxX + 42);
        minY = Math.min(minY, b.minY - 46);
        maxY = Math.max(maxY, b.maxY + 42);
      }
      const spanW = Math.max(240, maxX - minX);
      const spanH = Math.max(170, maxY - minY);
      const rawZoom = Math.min((viewportPx.w * 0.84) / spanW, (viewportPx.h * 0.78) / spanH);
      const clampedZoom = Math.max(SCHEMATIC_MIN_ZOOM, Math.min(1.18, rawZoom));
      setView({
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        zoom: clampedZoom,
      });
    },
    [viewportPx.w, viewportPx.h, visualMode]
  );

  // Route global trackpad pinch / Ctrl+Wheel / Ctrl+±/0 zoom events strictly into the 2D SVG canvas
  useEffect(() => {
    const onCanvasPinchZoom = (ev: Event) => {
      const detail =
        (ev as CustomEvent<{
          deltaY?: number;
          factor?: number;
          reset?: boolean;
        }>).detail ?? {};
      if (detail.reset) {
        fitViewToNodes(useStudioStore.getState().schematicDoc.nodes);
        return;
      }
      const factor =
        typeof detail.factor === 'number'
          ? detail.factor
          : typeof detail.deltaY === 'number'
            ? detail.deltaY < 0
              ? Math.min(1.18, 1 + Math.min(Math.abs(detail.deltaY), 80) * 0.006)
              : 1 / Math.min(1.18, 1 + Math.min(Math.abs(detail.deltaY), 80) * 0.006)
            : 1;
      if (factor === 1) return;
      setView((v) => ({
        ...v,
        zoom: Math.max(SCHEMATIC_MIN_ZOOM, Math.min(SCHEMATIC_MAX_ZOOM, v.zoom * factor)),
      }));
    };
    window.addEventListener('vc-canvas-pinch-zoom', onCanvasPinchZoom);
    return () => window.removeEventListener('vc-canvas-pinch-zoom', onCanvasPinchZoom);
  }, [fitViewToNodes]);

  // Clear floating hover probe readout & differential anchor whenever probe mode is deactivated
  useEffect(() => {
    if (tool !== 'probe-v' && tool !== 'probe-vdiff' && tool !== 'probe-i' && tool !== 'probe-w') {
      setHoverProbe(null);
    }
    if (tool !== 'probe-vdiff') {
      setDiffProbeAnchor(null);
    }
  }, [tool]);

  // Auto-fit once when entering schematic mode with extracted 3D nodes
  useEffect(() => {
    if (!hasAutoFittedRef.current && schematicDoc.nodes.length > 0 && viewportPx.w > 200) {
      hasAutoFittedRef.current = true;
      fitViewToNodes(schematicDoc.nodes);
    }
  }, [schematicDoc.nodes, viewportPx.w, fitViewToNodes]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: view.cx, y: view.cy };
      const rect = svg.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const vbW = viewportPx.w / view.zoom;
      const vbH = viewportPx.h / view.zoom;
      const vbX = view.cx - vbW / 2;
      const vbY = view.cy - vbH / 2;
      return {
        x: vbX + (sx / Math.max(1, rect.width)) * vbW,
        y: vbY + (sy / Math.max(1, rect.height)) * vbH,
      };
    },
    [view, viewportPx]
  );

  const clearAllSelections = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedLabelNodeId(null);
    setSelectedWireId(null);
    setSelectedBiasId(null);
    setSelectedProbeId(null);
    setSelectedAnnotationId(null);
  }, []);

  const startMovingTarget = useCallback(
    (kind: 'node' | 'label' | 'annotation' | 'probe', id: string) => {
      setSchCtxMenu(null);
      setPlacingItem(null);
      setWireDraft(null);
      setWireSnap(null);
      setInlineEdit(null);
      setTextEdit(null);
      setTool('select');
      clearAllSelections();
      if (kind === 'node') {
        const node = schematicDoc.nodes.find((n) => n.id === id);
        if (!node) return;
        setSelectedNodeId(node.id);
        setMovingTarget({ kind: 'node', id: node.id, origX: node.x, origY: node.y });
      } else if (kind === 'label') {
        const node = schematicDoc.nodes.find((n) => n.id === id);
        if (!node || node.labelHidden) return;
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        const base = computeSmartLabelPlacement(node, def, schematicDoc.wires, schematicDoc.nodes, visualMode);
        setSelectedLabelNodeId(node.id);
        setMovingTarget({
          kind: 'label',
          id: node.id,
          baseX: node.x + base.x,
          baseY: node.y + base.y,
          origOffset: node.labelOffset ? { ...node.labelOffset } : undefined,
        });
      } else if (kind === 'annotation') {
        const ann = (schematicDoc.annotations ?? []).find((a) => a.id === id);
        if (!ann) return;
        setSelectedAnnotationId(ann.id);
        setMovingTarget({ kind: 'annotation', id: ann.id, origX: ann.x, origY: ann.y });
      } else {
        const probe = (schematicDoc.probes ?? []).find((p) => p.id === id);
        if (!probe) return;
        setSelectedProbeId(probe.id);
        setMovingTarget({
          kind: 'probe',
          id: probe.id,
          probeKind: probe.kind,
          origSnapshot: { ...probe },
        });
      }
    },
    [schematicDoc.nodes, schematicDoc.wires, schematicDoc.annotations, schematicDoc.probes, visualMode, clearAllSelections]
  );

  const cancelMovingTarget = useCallback(() => {
    if (!movingTarget) return;
    if (movingTarget.kind === 'node') {
      moveSchematicNode(movingTarget.id, movingTarget.origX, movingTarget.origY);
    } else if (movingTarget.kind === 'label') {
      updateSchematicNodeProps(movingTarget.id, { labelOffset: movingTarget.origOffset });
    } else if (movingTarget.kind === 'annotation') {
      moveSchematicAnnotation(movingTarget.id, movingTarget.origX, movingTarget.origY);
    } else {
      const snap = movingTarget.origSnapshot;
      updateSchematicProbe(movingTarget.id, {
        nodeId: snap.nodeId,
        pinId: snap.pinId,
        wireId: snap.wireId,
        netId: snap.netId,
        anchorX: snap.anchorX,
        anchorY: snap.anchorY,
        x: snap.x,
        y: snap.y,
        label: snap.label,
        attached: snap.attached,
      });
    }
    setMovingTarget(null);
  }, [movingTarget, moveSchematicNode, updateSchematicNodeProps, moveSchematicAnnotation, updateSchematicProbe]);

  const pasteSchematicClipboard = useCallback(
    (targetPt?: { x: number; y: number }): boolean => {
      if (!schClipboard) return false;
      const step = schClipboard.pasteCount + 1;
      if (schClipboard.kind === 'node') {
        const src = schClipboard.node;
        const prefix = src.designator.replace(/\d+$/, '') || 'U';
        const px = targetPt ? targetPt.x : src.x + 40 * step;
        const py = targetPt ? targetPt.y : src.y + 40 * step;
        const created = addSchematicNode({
          catalogId: src.catalogId,
          x: px,
          y: py,
          rotationDeg: src.rotationDeg,
          designatorPrefix: prefix,
          value: src.value,
          numericValue: src.numericValue,
          ledColor: src.ledColor,
          sourceKind: src.sourceKind,
          voltageV: src.voltageV,
          freqHz: src.freqHz,
          waveform: src.waveform,
          switchClosed: src.switchClosed,
        });
        if (src.mirrored) {
          mirrorSchematicNode(created.id);
        }
        if (src.params15 || src.datasheetEdited) {
          updateSchematicNodeProps(created.id, {
            ...(src.params15 ? { params15: { ...src.params15 } } : {}),
            ...(src.datasheetEdited !== undefined
              ? { datasheetEdited: src.datasheetEdited }
              : {}),
          });
        }
        clearAllSelections();
        setSelectedNodeId(created.id);
        setSchClipboard((prev) => (prev ? { ...prev, pasteCount: prev.pasteCount + 1 } : prev));
        return true;
      }
      if (schClipboard.kind === 'annotation') {
        const src = schClipboard.annotation;
        const created = addSchematicAnnotation({
          text: src.text,
          x: targetPt ? targetPt.x : src.x + 28 * step,
          y: targetPt ? targetPt.y : src.y + 28 * step,
          fontFamily: src.fontFamily,
          fontSizePx: src.fontSizePx,
          color: src.color,
          bold: src.bold,
          italic: src.italic,
          framed: src.framed,
        });
        clearAllSelections();
        setSelectedAnnotationId(created.id);
        setSchClipboard((prev) => (prev ? { ...prev, pasteCount: prev.pasteCount + 1 } : prev));
        return true;
      }
      return false;
    },
    [
      schClipboard,
      addSchematicNode,
      mirrorSchematicNode,
      updateSchematicNodeProps,
      addSchematicAnnotation,
      clearAllSelections,
    ]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedLabelNodeId) {
      updateSchematicNodeProps(selectedLabelNodeId, { labelHidden: true });
      setSelectedLabelNodeId(null);
    } else if (selectedAnnotationId) {
      removeSchematicAnnotation(selectedAnnotationId);
      setSelectedAnnotationId(null);
    } else if (selectedProbeId) {
      const targetProbe = (schematicDoc.probes ?? []).find((p) => p.id === selectedProbeId);
      removeSchematicProbe(selectedProbeId);
      setSelectedProbeId(null);
      if (targetProbe?.kind === 'voltage-diff') {
        showProbeNotice(
          'warn',
          lang === 'fa'
            ? 'پراب تفاضلی V± یک جفت است: هر دو سر مثبت (+) و منفی (−) با هم حذف شدند.'
            : 'Differential V± probe pair: both (+) and (−) leads were removed together.'
        );
      }
    } else if (selectedBiasId) {
      dismissSchematicBiasBadge(selectedBiasId);
      setSelectedBiasId(null);
    } else if (selectedNodeId) {
      removeSchematicNode(selectedNodeId);
      setSelectedNodeId(null);
    } else if (selectedWireId) {
      removeSchematicWire(selectedWireId);
      setSelectedWireId(null);
    }
  }, [
    selectedLabelNodeId,
    selectedAnnotationId,
    selectedProbeId,
    selectedBiasId,
    selectedNodeId,
    selectedWireId,
    updateSchematicNodeProps,
    removeSchematicAnnotation,
    removeSchematicProbe,
    dismissSchematicBiasBadge,
    removeSchematicNode,
    removeSchematicWire,
    schematicDoc.probes,
    showProbeNotice,
    lang,
  ]);

  // Pin-Aware & Wire-Aware Smart Label Placement map for every component node on the sheet
  const smartLabelByNodeId = useMemo(() => {
    const map = new Map<string, SmartLabelPlacement>();
    for (const node of schematicDoc.nodes) {
      const def = getSchematicSymbolDef(node.catalogId, visualMode);
      map.set(
        node.id,
        computeSmartLabelPlacement(node, def, schematicDoc.wires, schematicDoc.nodes, visualMode)
      );
    }
    return map;
  }, [schematicDoc.nodes, schematicDoc.wires, visualMode]);

  const openNewTextAt = useCallback(
    (worldX: number, worldY: number) => {
      clearAllSelections();
      setPlacingItem(null);
      setWireDraft(null);
      setInlineEdit(null);
      setTextEdit({
        id: null,
        x: snapCoord(worldX),
        y: snapCoord(worldY),
        draft: '',
        fontFamily: textDefaults.fontFamily,
        fontSizePx: textDefaults.fontSizePx,
        color: textDefaults.color,
        bold: textDefaults.bold,
        italic: textDefaults.italic,
        framed: textDefaults.framed,
      });
    },
    [clearAllSelections, snapCoord, textDefaults]
  );

  const openEditAnnotation = useCallback(
    (ann: SchematicTextAnnotation) => {
      clearAllSelections();
      setSelectedAnnotationId(ann.id);
      setPlacingItem(null);
      setWireDraft(null);
      setInlineEdit(null);
      setTextEdit({
        id: ann.id,
        x: ann.x,
        y: ann.y,
        draft: ann.text,
        fontFamily: ann.fontFamily,
        fontSizePx: ann.fontSizePx,
        color: ann.color,
        bold: Boolean(ann.bold),
        italic: Boolean(ann.italic),
        framed: Boolean(ann.framed),
      });
    },
    [clearAllSelections]
  );

  const commitTextEdit = useCallback(() => {
    if (!textEdit) return;
    const cleaned = textEdit.draft.replace(/\r\n/g, '\n');
    if (!cleaned.trim()) {
      if (textEdit.id) {
        removeSchematicAnnotation(textEdit.id);
        setSelectedAnnotationId(null);
      }
      setTextEdit(null);
      return;
    }
    if (textEdit.id) {
      updateSchematicAnnotation(textEdit.id, {
        text: cleaned,
        fontFamily: textEdit.fontFamily,
        fontSizePx: textEdit.fontSizePx,
        color: textEdit.color,
        bold: textEdit.bold,
        italic: textEdit.italic,
        framed: textEdit.framed,
      });
      setSelectedAnnotationId(textEdit.id);
    } else {
      const created = addSchematicAnnotation({
        text: cleaned,
        x: textEdit.x,
        y: textEdit.y,
        fontFamily: textEdit.fontFamily,
        fontSizePx: textEdit.fontSizePx,
        color: textEdit.color,
        bold: textEdit.bold,
        italic: textEdit.italic,
        framed: textEdit.framed,
      });
      setSelectedAnnotationId(created.id);
    }
    setTextEdit(null);
  }, [textEdit, addSchematicAnnotation, updateSchematicAnnotation, removeSchematicAnnotation]);

  const applyAnnotationStylePatch = useCallback(
    (
      patch: Partial<{
        fontFamily: SchematicFontFamily;
        fontSizePx: number;
        color?: string;
        bold: boolean;
        italic: boolean;
        framed: boolean;
      }>
    ) => {
      const normalizedSize =
        patch.fontSizePx !== undefined
          ? Math.max(8, Math.min(64, Math.round(patch.fontSizePx)))
          : undefined;
      const finalPatch =
        normalizedSize !== undefined ? { ...patch, fontSizePx: normalizedSize } : patch;

      setTextDefaults((prev) => ({
        ...prev,
        ...finalPatch,
      }));

      if (textEdit) {
        setTextEdit((prev) => (prev ? { ...prev, ...finalPatch } : null));
        if (textEdit.id) {
          updateSchematicAnnotation(textEdit.id, finalPatch, { skipHistory: true });
        }
      } else if (selectedAnnotationId) {
        updateSchematicAnnotation(selectedAnnotationId, finalPatch);
      }
    },
    [textEdit, selectedAnnotationId, updateSchematicAnnotation]
  );

  // Clear floating wire snap when leaving wire mode
  useEffect(() => {
    if (tool !== 'wire' && !wireDraft) {
      setWireSnap(null);
    }
  }, [tool, wireDraft]);

  // Resolved wire geometries via true geometric `getWirePolyline` + T-junction dots strictly from `schematicSim.junctionPoints`
  const renderedWires = useMemo(() => {
    const nodeById = new Map(schematicDoc.nodes.map((n) => [n.id, n]));
    const wiresOut: Array<{
      wire: SchematicWireEdge;
      points: Array<[number, number]>;
      pointsStr: string;
    }> = [];
    for (const wire of schematicDoc.wires) {
      const pts = getWirePolyline(wire, nodeById, visualMode);
      if (pts.length < 2) continue;
      wiresOut.push({
        wire,
        points: pts,
        pointsStr: pts.map(([x, y]) => `${x},${y}`).join(' '),
      });
    }
    return wiresOut;
  }, [schematicDoc.nodes, schematicDoc.wires, visualMode]);

  const compiledTopology = useMemo(
    () => compileSchematicTopology(schematicDoc),
    [schematicDoc]
  );

  const connectedPinKeys = useMemo<ReadonlySet<string>>(() => {
    const set = new Set<string>();
    for (const [k, deg] of Object.entries(compiledTopology.pinDegreeByKey)) {
      if (deg > 0) set.add(k);
    }
    return set;
  }, [compiledTopology]);

  const junctionPoints = useMemo(
    () => schematicSim?.junctionPoints ?? compiledTopology.junctionPoints,
    [schematicSim?.junctionPoints, compiledTopology.junctionPoints]
  );

  // Magnetic snap resolver for true Free-Form Wire Drawing: pin (<=12px) > mid-wire T-junction (<=10px) > 20px grid
  const resolveMagneticSnap = useCallback(
    (wx: number, wy: number): WireSnapTarget => {
      // 1. Check component leads (<= 12px magnetic snap)
      let bestPinDist = 12.01;
      let bestPinTarget: WireSnapTarget | null = null;
      for (const node of schematicDoc.nodes) {
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        for (const pin of def.pins) {
          const wp = getSchematicPinWorldPos(node, pin.pinId, visualMode);
          if (!wp) continue;
          const d = Math.hypot(wx - wp.x, wy - wp.y);
          if (d < bestPinDist) {
            bestPinDist = d;
            bestPinTarget = {
              kind: 'pin',
              x: wp.x,
              y: wp.y,
              nodeId: node.id,
              pinId: pin.pinId,
              label: `${node.designator}.${pin.label}`,
            };
          }
        }
      }
      if (bestPinTarget) return bestPinTarget;

      // 2. Check ANY point along ANY existing wire segment (<= 10px T-junction snap)
      let bestWireDist = 10.01;
      let bestWireTarget: WireSnapTarget | null = null;
      for (const rw of renderedWires) {
        const hit = pointOnPolyline(wx, wy, rw.points, 10);
        if (hit.hit && hit.dist < bestWireDist && hit.segIdx >= 0) {
          bestWireDist = hit.dist;
          const p1 = rw.points[hit.segIdx];
          const p2 = rw.points[hit.segIdx + 1];
          let sx = Math.round(hit.projX);
          let sy = Math.round(hit.projY);
          if (p1 && p2) {
            if (p1[1] === p2[1]) {
              // Horizontal wire: stay exact Y, snap X cleanly on 20px grid within segment span
              sy = p1[1];
              const minX = Math.min(p1[0], p2[0]);
              const maxX = Math.max(p1[0], p2[0]);
              sx = Math.max(minX, Math.min(maxX, snapToSchematicGrid(hit.projX)));
            } else if (p1[0] === p2[0]) {
              // Vertical wire: stay exact X, snap Y cleanly on 20px grid within segment span
              sx = p1[0];
              const minY = Math.min(p1[1], p2[1]);
              const maxY = Math.max(p1[1], p2[1]);
              sy = Math.max(minY, Math.min(maxY, snapToSchematicGrid(hit.projY)));
            }
          }
          bestWireTarget = {
            kind: 'wire',
            x: sx,
            y: sy,
            wireId: rw.wire.id,
          };
        }
      }
      if (bestWireTarget) return bestWireTarget;

      // 3. Empty 20px grid point (free wire / bus rail)
      return {
        kind: 'grid',
        x: snapToSchematicGrid(wx),
        y: snapToSchematicGrid(wy),
      };
    },
    [schematicDoc.nodes, renderedWires, visualMode]
  );

  const hasAcSource = useMemo(
    () => schematicDoc.nodes.some((n) => n.sourceKind === 'ac-source'),
    [schematicDoc.nodes]
  );

  // Live probe snap resolver (pin -> wire -> component body) so probes turn from GRAY to BRIGHT YELLOW on contact!
  const resolveProbeSnapTarget = useCallback(
    (
      wx: number,
      wy: number,
      probeKind: SchematicProbeMarker['kind']
    ): {
      x: number;
      y: number;
      nodeId: string;
      pinId?: string;
      wireId?: string;
      netId?: string;
      label: string;
      liveText: string;
      color: string;
    } | null => {
      const litColor =
        probeKind === 'voltage-diff'
          ? '#38bdf8'
          : probeKind === 'current'
            ? '#34d399'
            : probeKind === 'power'
              ? '#fb923c'
              : '#facc15';

      // 1. Check component leads (<= 14px)
      let bestPinDist = 14.01;
      let bestPinMatch: { node: SchematicSymbolNode; pinId: string; x: number; y: number } | null = null;
      for (const node of schematicDoc.nodes) {
        if (
          (probeKind === 'current' || probeKind === 'power') &&
          (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm')
        ) {
          continue;
        }
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        for (const pin of def.pins) {
          const wp = getSchematicPinWorldPos(node, pin.pinId, visualMode);
          if (!wp) continue;
          const d = Math.hypot(wx - wp.x, wy - wp.y);
          if (d < bestPinDist) {
            bestPinDist = d;
            bestPinMatch = { node, pinId: pin.pinId, x: wp.x, y: wp.y };
          }
        }
      }
      if (bestPinMatch) {
        const { node, pinId, x, y } = bestPinMatch;
        if (probeKind === 'current' || probeKind === 'power') {
          const label = probeKind === 'current' ? `I(${node.designator})` : `W(${node.designator})`;
          const val =
            probeKind === 'current'
              ? formatCurrentPill(schematicSim?.componentCurrentsA[node.id] ?? 0)
              : formatPowerPill(schematicSim?.componentPowerW?.[node.id] ?? 0);
          return {
            x,
            y,
            nodeId: node.id,
            label,
            liveText: simActive ? val : label,
            color: litColor,
          };
        }
        const pKey = makeSchematicPinKey(node.id, pinId);
        const netId = schematicSim?.pinNetIds?.[pKey];
        const netName = schematicSim?.netNamesByPin[pKey] ?? netId;
        const label =
          netName && netName !== 'GND' && netName !== '0'
            ? `V(${netName})`
            : `V(${node.designator}.${pinId})`;
        const v = schematicSim?.nodeVoltagesByPin[pKey];
        const liveText =
          simActive && typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)
            ? formatVoltagePill(v)
            : label;
        return { x, y, nodeId: node.id, pinId, netId, label, liveText, color: litColor };
      }

      // 2. Check existing wires (<= 12px)
      let bestWireDist = 12.01;
      let bestWireMatch: { wire: SchematicWireEdge; x: number; y: number } | null = null;
      for (const rw of renderedWires) {
        const hit = pointOnPolyline(wx, wy, rw.points, 12);
        if (hit.hit && hit.dist < bestWireDist) {
          bestWireDist = hit.dist;
          bestWireMatch = { wire: rw.wire, x: Math.round(hit.projX), y: Math.round(hit.projY) };
        }
      }
      if (bestWireMatch) {
        const { wire, x, y } = bestWireMatch;
        const pKey =
          wire.fromNodeId && wire.fromPinId
            ? makeSchematicPinKey(wire.fromNodeId, wire.fromPinId)
            : wire.toNodeId && wire.toPinId
              ? makeSchematicPinKey(wire.toNodeId, wire.toPinId)
              : '';
        const netId = pKey ? schematicSim?.pinNetIds?.[pKey] : undefined;
        const netName = (pKey ? schematicSim?.netNamesByPin[pKey] : undefined) ?? netId ?? wire.netName;
        const prefix =
          probeKind === 'voltage-diff' ? 'V±' : probeKind === 'current' ? 'I' : probeKind === 'power' ? 'W' : 'V';
        const label = `${prefix}(${netName || wire.fromPinId || 'wire'})`;
        let liveText = label;
        if (simActive) {
          if (probeKind === 'voltage' || probeKind === 'voltage-diff') {
            const v =
              schematicSim?.wireVoltagesV?.[wire.id] ??
              (pKey ? schematicSim?.nodeVoltagesByPin[pKey] : undefined);
            if (typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)) {
              liveText = formatVoltagePill(v);
            }
          } else if (probeKind === 'current') {
            const a = schematicSim?.wireCurrentsA?.[wire.id];
            if (typeof a === 'number' && Number.isFinite(a)) liveText = formatCurrentPill(a);
          } else {
            const v = schematicSim?.wireVoltagesV?.[wire.id] ?? 0;
            const a = schematicSim?.wireCurrentsA?.[wire.id] ?? 0;
            if (Number.isFinite(v * a)) liveText = formatPowerPill(Math.abs(v * a));
          }
        }
        return {
          x,
          y,
          nodeId: wire.fromNodeId ?? wire.toNodeId ?? wire.id,
          pinId: wire.fromPinId ?? wire.toPinId,
          wireId: wire.id,
          netId,
          label,
          liveText,
          color: litColor,
        };
      }

      // 3. Check component bodies (<= 26px)
      let bestNodeDist = 26.01;
      let bestNodeMatch: SchematicSymbolNode | null = null;
      for (const node of schematicDoc.nodes) {
        if (
          (probeKind === 'current' || probeKind === 'power') &&
          (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm')
        ) {
          continue;
        }
        const d = Math.hypot(wx - node.x, wy - node.y);
        if (d < bestNodeDist) {
          bestNodeDist = d;
          bestNodeMatch = node;
        }
      }
      if (bestNodeMatch) {
        const node = bestNodeMatch;
        if (probeKind === 'current' || probeKind === 'power') {
          const label = probeKind === 'current' ? `I(${node.designator})` : `W(${node.designator})`;
          const val =
            probeKind === 'current'
              ? formatCurrentPill(schematicSim?.componentCurrentsA[node.id] ?? 0)
              : formatPowerPill(schematicSim?.componentPowerW?.[node.id] ?? 0);
          return {
            x: node.x,
            y: node.y,
            nodeId: node.id,
            label,
            liveText: simActive ? val : label,
            color: litColor,
          };
        }
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        let bestPin = def.pins[0]?.pinId;
        for (const p of def.pins) {
          const pk = makeSchematicPinKey(node.id, p.pinId);
          if (schematicSim?.floatingPinKeys?.[pk]) continue;
          const net = schematicSim?.netNamesByPin[pk] ?? '';
          if (net && net !== 'GND' && net !== '0') {
            bestPin = p.pinId;
            break;
          }
        }
        if (bestPin) {
          const wp = getSchematicPinWorldPos(node, bestPin, visualMode);
          const pKey = makeSchematicPinKey(node.id, bestPin);
          const netId = schematicSim?.pinNetIds?.[pKey];
          const netName = schematicSim?.netNamesByPin[pKey] ?? netId;
          const label =
            netName && netName !== 'GND' && netName !== '0'
              ? `V(${netName})`
              : `V(${node.designator}.${bestPin})`;
          const v = schematicSim?.nodeVoltagesByPin[pKey];
          const liveText =
            simActive && typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)
              ? formatVoltagePill(v)
              : label;
          return {
            x: wp?.x ?? node.x,
            y: wp?.y ?? node.y,
            nodeId: node.id,
            pinId: bestPin,
            netId,
            label,
            liveText,
            color: litColor,
          };
        }
      }

      return null;
    },
    [schematicDoc.nodes, renderedWires, schematicSim, simActive, hasAcSource, visualMode]
  );

  // Commit active free-form wire draft if it has at least 2 distinct points
  const commitWireDraft = useCallback(
    (draft: FreeWireDraft, endTarget?: { toNodeId?: string; toPinId?: string }) => {
      const clean = simplifyOrthogonalPolyline(draft.points);
      if (clean.length < 2) {
        setWireDraft(null);
        return;
      }
      addSchematicWire({
        points: clean,
        fromNodeId: draft.fromNodeId,
        fromPinId: draft.fromPinId,
        toNodeId: endTarget?.toNodeId,
        toPinId: endTarget?.toPinId,
      });
      setWireDraft(null);
    },
    [addSchematicWire]
  );

  // Proteus / PSpice-Inspired Layout-Independent Mnemonic Keyboard Shortcuts (FA & EN keyboards!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      // When a dedicated 2D instrument modal is open, let the modal own keyboard input
      if (schematicInstrumentView !== 'none') return;

      // Undo / Redo / Duplicate (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z / Ctrl+D)
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          schematicUndo();
          return;
        }
        if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
          e.preventDefault();
          schematicRedo();
          return;
        }
        if (e.code === 'KeyC' && !e.shiftKey) {
          const hasSelectedText = Boolean(window.getSelection?.()?.toString()?.trim());
          if (!hasSelectedText) {
            if (selectedNodeId) {
              const src = schematicDoc.nodes.find((n) => n.id === selectedNodeId);
              if (src) {
                e.preventDefault();
                setSchClipboard({
                  kind: 'node',
                  node: {
                    ...src,
                    ...(src.params15 ? { params15: { ...src.params15 } } : {}),
                  },
                  pasteCount: 0,
                });
                return;
              }
            }
            if (selectedAnnotationId) {
              const ann = (schematicDoc.annotations ?? []).find(
                (a) => a.id === selectedAnnotationId
              );
              if (ann) {
                e.preventDefault();
                setSchClipboard({ kind: 'annotation', annotation: { ...ann }, pasteCount: 0 });
                return;
              }
            }
          }
          return;
        }
        if (e.code === 'KeyV' && !e.shiftKey) {
          if (pasteSchematicClipboard()) {
            e.preventDefault();
          }
          return;
        }
        if (e.code === 'KeyD' && selectedAnnotationId) {
          e.preventDefault();
          const dupAnn = duplicateSchematicAnnotation(selectedAnnotationId);
          if (dupAnn) {
            clearAllSelections();
            setSelectedAnnotationId(dupAnn.id);
          }
          return;
        }
        if (e.code === 'KeyD' && selectedNodeId) {
          e.preventDefault();
          const dup = duplicateSchematicNode(selectedNodeId);
          if (dup) {
            clearAllSelections();
            setSelectedNodeId(dup.id);
          }
          return;
        }
        return;
      }

      if (e.altKey) return;

      // Horizontal Mirror Flip (`X`) for selected symbol
      if (e.code === 'KeyX' && selectedNodeId) {
        e.preventDefault();
        mirrorSchematicNode(selectedNodeId);
        return;
      }

      // Shortcuts Cheat-Sheet toggle (`?`)
      if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
        e.preventDefault();
        setHotkeysOpen((v) => !v);
        return;
      }

      // Rotate 90° (`R` or `Space`) — rotates active placing ghost OR selected symbol
      if (e.code === 'KeyR' || e.code === 'Space') {
        e.preventDefault();
        if (placingItem) {
          setPlacingRot((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
        } else if (selectedNodeId) {
          rotateSchematicNode(selectedNodeId, 90);
        }
        return;
      }

      // Enter: Finish free-form wire draft at current point
      if (e.key === 'Enter' && wireDraft) {
        e.preventDefault();
        const target = wireSnap ?? cursorWorld;
        const pts = appendOrthogonalSegment(wireDraft.points, target.x, target.y);
        commitWireDraft({ ...wireDraft, points: pts });
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (textEdit) {
          setTextEdit(null);
        } else if (inlineEdit) {
          setInlineEdit(null);
        } else if (wireDatasheetId) {
          setWireDatasheetId(null);
        } else if (schCtxMenu) {
          setSchCtxMenu(null);
        } else if (movingTarget) {
          cancelMovingTarget();
        } else if (quickSearchOpen) {
          setQuickSearchOpen(false);
        } else if (hotkeysOpen) {
          setHotkeysOpen(false);
        } else if (diffProbeAnchor) {
          setDiffProbeAnchor(null);
        } else if (wireDraft) {
          setWireDraft(null);
        } else if (placingItem) {
          setPlacingItem(null);
        } else if (tool !== 'select') {
          setTool('select');
        } else if (
          selectedLabelNodeId ||
          selectedAnnotationId ||
          selectedNodeId ||
          selectedWireId ||
          selectedBiasId ||
          selectedProbeId
        ) {
          clearAllSelections();
        }
        return;
      }

      // Delete (`D` / `Delete` / `Backspace`)
      if (e.code === 'KeyD' || e.key === 'Delete' || e.key === 'Backspace') {
        if (
          selectedLabelNodeId ||
          selectedAnnotationId ||
          selectedProbeId ||
          selectedBiasId ||
          selectedNodeId ||
          selectedWireId
        ) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      // Move Selected Element (`M`) — enters cursor-follow move mode
      if (e.code === 'KeyM' && !e.shiftKey) {
        if (selectedLabelNodeId) {
          e.preventDefault();
          startMovingTarget('label', selectedLabelNodeId);
          return;
        }
        if (selectedNodeId) {
          e.preventDefault();
          startMovingTarget('node', selectedNodeId);
          return;
        }
        if (selectedAnnotationId) {
          e.preventDefault();
          startMovingTarget('annotation', selectedAnnotationId);
          return;
        }
        if (selectedProbeId) {
          e.preventDefault();
          startMovingTarget('probe', selectedProbeId);
          return;
        }
      }

      // General Workflow Tools: S Select | W Wire | T Text Note | V Voltage Probe | I Current Probe | P Power Probe | F Fit View
      if (e.code === 'KeyS') {
        e.preventDefault();
        setMovingTarget(null);
        setTool('select');
        setPlacingItem(null);
        setWireDraft(null);
        return;
      }
      if (e.code === 'KeyW') {
        e.preventDefault();
        setMovingTarget(null);
        setTool('wire');
        setPlacingItem(null);
        return;
      }
      if (e.code === 'KeyT') {
        e.preventDefault();
        setMovingTarget(null);
        setTool((cur) => (cur === 'text' ? 'select' : 'text'));
        setPlacingItem(null);
        setWireDraft(null);
        return;
      }
      if (e.code === 'KeyV') {
        e.preventDefault();
        setMovingTarget(null);
        setTool((cur) => (cur === 'probe-v' ? 'select' : 'probe-v'));
        setPlacingItem(null);
        setWireDraft(null);
        return;
      }
      if (e.code === 'KeyI') {
        e.preventDefault();
        setMovingTarget(null);
        setTool((cur) => (cur === 'probe-i' ? 'select' : 'probe-i'));
        setPlacingItem(null);
        setWireDraft(null);
        return;
      }
      if (e.code === 'KeyP') {
        e.preventDefault();
        setMovingTarget(null);
        setTool((cur) => (cur === 'probe-w' ? 'select' : 'probe-w'));
        setPlacingItem(null);
        setWireDraft(null);
        return;
      }
      if (e.code === 'KeyE' && selectedAnnotationId) {
        e.preventDefault();
        const ann = (schematicDoc.annotations ?? []).find((a) => a.id === selectedAnnotationId);
        if (ann) openEditAnnotation(ann);
        return;
      }
      if (e.code === 'KeyE' && selectedWireId) {
        e.preventDefault();
        setWireDatasheetId(selectedWireId);
        return;
      }
      if (e.code === 'KeyE' && selectedNodeId) {
        e.preventDefault();
        const node = schematicDoc.nodes.find((n) => n.id === selectedNodeId);
        if (node) {
          if (node.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM || node.sourceKind === 'dmm') {
            openSchematicInstrument('dmm');
          } else if (node.sourceKind === 'rigol-probe') {
            openSchematicInstrument('scope');
          } else if (node.sourceKind !== 'gnd') {
            openSchematicDatasheetModal(node.id, 'datasheet');
          }
        }
        return;
      }
      if (e.code === 'KeyN' && selectedNodeId) {
        e.preventDefault();
        const node = schematicDoc.nodes.find((n) => n.id === selectedNodeId);
        if (
          node &&
          node.sourceKind !== 'gnd' &&
          node.sourceKind !== 'dmm' &&
          node.sourceKind !== 'rigol-probe' &&
          node.catalogId !== VIRTUAL_SCHEMATIC_IDS.DMM
        ) {
          openSchematicDatasheetModal(node.id, 'pinout');
        }
        return;
      }
      if (e.code === 'KeyF') {
        e.preventDefault();
        fitViewToNodes(useStudioStore.getState().schematicDoc.nodes);
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    schematicInstrumentView,
    textEdit,
    inlineEdit,
    wireDatasheetId,
    schCtxMenu,
    movingTarget,
    startMovingTarget,
    cancelMovingTarget,
    quickSearchOpen,
    hotkeysOpen,
    diffProbeAnchor,
    wireDraft,
    wireSnap,
    cursorWorld,
    placingItem,
    tool,
    selectedAnnotationId,
    selectedNodeId,
    selectedWireId,
    selectedBiasId,
    selectedProbeId,
    schematicDoc.nodes,
    schematicDoc.annotations,
    openSchematicInstrument,
    openSchematicDatasheetModal,
    openEditAnnotation,
    duplicateSchematicAnnotation,
    clearAllSelections,
    handleDeleteSelected,
    rotateSchematicNode,
    mirrorSchematicNode,
    duplicateSchematicNode,
    pasteSchematicClipboard,
    schematicUndo,
    schematicRedo,
    fitViewToNodes,
    commitWireDraft,
  ]);

  // Dismiss 2D Schematic right-click context menu on any outside pointerdown or scroll
  useEffect(() => {
    if (!schCtxMenu) return;
    const onOutsidePointer = (ev: PointerEvent) => {
      if (schCtxMenuRef.current && schCtxMenuRef.current.contains(ev.target as Node)) return;
      setSchCtxMenu(null);
    };
    window.addEventListener('pointerdown', onOutsidePointer, true);
    return () => window.removeEventListener('pointerdown', onOutsidePointer, true);
  }, [schCtxMenu]);

  // Individually Dismissible V / I / W Bias Badges
  const hiddenSet = useMemo(
    () => new Set(schematicDoc.hiddenBiasIds ?? []),
    [schematicDoc.hiddenBiasIds]
  );

  const biasBadges = useMemo<BiasBadgeItem[]>(() => {
    if (!schematicSim) return [];
    const items: BiasBadgeItem[] = [];
    const usedAnchors: Array<{ x: number; y: number }> = [];

    // 1. Node Voltage Badges (`V`)
    if (schematicShowV) {
      const seenNets = new Set<string>();
      for (const node of schematicDoc.nodes) {
        if (node.sourceKind === 'gnd') continue;
        const kind = resolveSchematicSymbolKind(node.catalogId);
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        const candidatePinIds = def.pins.map((p) => p.pinId);

        for (const pinId of candidatePinIds) {
          const pos = getSchematicPinWorldPos(node, pinId, visualMode);
          if (!pos) continue;
          const pKey = makeSchematicPinKey(node.id, pinId);
          // Never render phantom voltage badges on floating / unwired pins!
          if (schematicSim.floatingPinKeys?.[pKey]) continue;
          const v = schematicSim.nodeVoltagesByPin[pKey];
          if (typeof v !== 'number' || !Number.isFinite(v)) continue;
          const netName = schematicSim.netNamesByPin[pKey] ?? schematicSim.pinNetIds?.[pKey] ?? pKey;
          if (netName === 'GND' || netName === '0' || Math.abs(v) < 0.01) continue;
          if (seenNets.has(netName)) continue;
          seenNets.add(netName);

          const badgeId = `v:${netName}`;
          if (hiddenSet.has(badgeId)) continue;

          const bx = pos.x + (pos.side === 'left' ? -24 : pos.side === 'right' ? 24 : 20);
          const by = pos.y - (kind === 'dc-psu' || kind === 'ac-source' ? 18 : 16);
          if (usedAnchors.some((a) => Math.abs(a.x - bx) < 62 && Math.abs(a.y - by) < 20)) continue;

          usedAnchors.push({ x: bx, y: by });
          items.push({
            id: badgeId,
            kind: 'v',
            x: bx,
            y: by,
            text: formatVoltagePill(v),
            color: theme === 'dark' ? '#38bdf8' : '#0284c7',
            bgDark: '#0c1c33',
            bgLight: '#eff6ff',
          });
        }
      }
    }

    // 2. Component Current (`I`) & Power (`W`) Badges
    for (const node of schematicDoc.nodes) {
      if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm') continue;
      const def = getSchematicSymbolDef(node.catalogId, visualMode);
      if (def.pins.length > 3) continue;
      const swapped = node.rotationDeg === 90 || node.rotationDeg === 270;
      const visHalfH = swapped ? def.halfW : def.halfH;

      let stackY = node.y + visHalfH + 14;

      if (schematicShowI) {
        const amps = schematicSim.componentCurrentsA[node.id];
        const badgeId = `i:${node.id}`;
        if (
          typeof amps === 'number' &&
          Number.isFinite(amps) &&
          Math.abs(amps) >= 1e-5 &&
          !hiddenSet.has(badgeId)
        ) {
          items.push({
            id: badgeId,
            kind: 'i',
            x: node.x,
            y: stackY,
            text: formatCurrentPill(amps),
            color: theme === 'dark' ? '#34d399' : '#059669',
            bgDark: '#0b221c',
            bgLight: '#ecfdf5',
          });
          stackY += 17;
        }
      }

      if (schematicShowW) {
        const watts = schematicSim.componentPowerW?.[node.id];
        const badgeId = `w:${node.id}`;
        if (
          typeof watts === 'number' &&
          Number.isFinite(watts) &&
          Math.abs(watts) >= 1e-5 &&
          !hiddenSet.has(badgeId)
        ) {
          items.push({
            id: badgeId,
            kind: 'w',
            x: node.x,
            y: stackY,
            text: formatPowerPill(watts),
            color: theme === 'dark' ? '#fbbf24' : '#b45309',
            bgDark: '#261c0b',
            bgLight: '#fffbeb',
          });
        }
      }
    }

    return items;
  }, [
    schematicSim,
    schematicShowV,
    schematicShowI,
    schematicShowW,
    schematicDoc.nodes,
    hiddenSet,
    theme,
    visualMode,
  ]);

  // Resolved Probe Marker coordinates + live GRAY -> BRIGHT YELLOW connection state
  const resolvedProbes = useMemo(() => {
    const nodeById = new Map(schematicDoc.nodes.map((n) => [n.id, n]));
    const wireById = new Map(renderedWires.map((rw) => [rw.wire.id, rw]));
    return (schematicDoc.probes ?? []).map((probe) => {
      let px = typeof probe.anchorX === 'number' ? probe.anchorX : probe.x;
      let py = typeof probe.anchorY === 'number' ? probe.anchorY : probe.y;
      let pinSide: 'left' | 'right' | 'top' | 'bottom' = 'right';
      let liveVal = '';
      let isConnected = false;

      if (probe.attached === false) {
        isConnected = false;
      } else if (probe.wireId) {
        const rw = wireById.get(probe.wireId);
        if (rw) {
          isConnected = true;
          if (typeof probe.anchorX !== 'number' && rw.points.length > 0) {
            const mid = rw.points[Math.floor(rw.points.length / 2)];
            px = mid[0];
            py = mid[1];
          }
          if (probe.kind === 'voltage-diff') {
            const posV =
              schematicSim?.wireVoltagesV?.[probe.wireId] ??
              (probe.nodeId && probe.pinId
                ? schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(probe.nodeId, probe.pinId)]
                : undefined);
            const refV =
              probe.refNodeId && probe.refPinId
                ? schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(probe.refNodeId, probe.refPinId)]
                : probe.refNetId
                  ? schematicSim?.nodeNetList.find((n) => n.netId === probe.refNetId)?.voltageV
                  : undefined;
            if (typeof posV === 'number' && typeof refV === 'number') {
              liveVal = `Δ ${formatVoltagePill(posV - refV)}`;
            }
          } else if (probe.kind === 'voltage') {
            const v =
              schematicSim?.wireVoltagesV?.[probe.wireId] ??
              (probe.nodeId && probe.pinId
                ? schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(probe.nodeId, probe.pinId)]
                : undefined);
            if (typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)) {
              liveVal = formatVoltagePill(v);
            } else if (v === undefined && !hasAcSource && simActive) {
              liveVal = 'OPEN';
            }
          } else if (probe.kind === 'current') {
            const a = schematicSim?.wireCurrentsA?.[probe.wireId];
            if (typeof a === 'number' && Number.isFinite(a)) {
              liveVal = formatCurrentPill(a);
            } else if (simActive) {
              liveVal = '0 mA';
            }
          } else if (probe.kind === 'power') {
            const v = schematicSim?.wireVoltagesV?.[probe.wireId] ?? 0;
            const a = schematicSim?.wireCurrentsA?.[probe.wireId] ?? 0;
            if (simActive && Number.isFinite(v * a)) {
              liveVal = formatPowerPill(Math.abs(v * a));
            }
          }
        }
      } else if (probe.nodeId) {
        const node = nodeById.get(probe.nodeId);
        if (node) {
          isConnected = true;
          if (probe.kind === 'voltage-diff') {
            if (probe.pinId) {
              const wp = getSchematicPinWorldPos(node, probe.pinId, visualMode);
              if (wp) {
                px = wp.x;
                py = wp.y;
                pinSide = wp.side;
              }
            }
            const posV = probe.wireId
              ? schematicSim?.wireVoltagesV?.[probe.wireId]
              : probe.pinId
                ? schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(node.id, probe.pinId)]
                : undefined;
            const refV =
              probe.refNodeId && probe.refPinId
                ? schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(probe.refNodeId, probe.refPinId)]
                : probe.refNetId
                  ? schematicSim?.nodeNetList.find((n) => n.netId === probe.refNetId)?.voltageV
                  : undefined;
            if (typeof posV === 'number' && typeof refV === 'number') {
              liveVal = `Δ ${formatVoltagePill(posV - refV)}`;
            }
          } else if (probe.kind === 'voltage' && probe.pinId) {
            const wp = getSchematicPinWorldPos(node, probe.pinId, visualMode);
            if (wp) {
              px = wp.x;
              py = wp.y;
              pinSide = wp.side;
            }
            const pKey = makeSchematicPinKey(node.id, probe.pinId);
            if (schematicSim?.floatingPinKeys?.[pKey]) {
              liveVal = 'OPEN';
            } else {
              const v = schematicSim?.nodeVoltagesByPin[pKey];
              if (typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)) {
                liveVal = formatVoltagePill(v);
              }
            }
          } else {
            px = node.x;
            py = node.y;
            if (probe.kind === 'current') {
              const a = schematicSim?.componentCurrentsA[node.id] ?? 0;
              if (simActive) liveVal = formatCurrentPill(a);
            } else if (probe.kind === 'power') {
              const w = schematicSim?.componentPowerW?.[node.id] ?? 0;
              if (simActive) liveVal = formatPowerPill(w);
            }
          }
        }
      }
      const effectiveColor = isConnected ? probe.color : '#94a3b8';
      return { probe, px, py, pinSide, liveVal, isConnected, effectiveColor };
    });
  }, [schematicDoc.probes, schematicDoc.nodes, renderedWires, schematicSim, hasAcSource, simActive, visualMode]);

  const connectedProbeCount = useMemo(
    () => resolvedProbes.filter((rp) => rp.isConnected).length,
    [resolvedProbes]
  );

  // Phase 20: Real-Datasheet 2D Schematic Palette (powered by getLibraryCatalogDevices() + Virtual Sources + My Black Boxes!)
  const groupedPalette = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    const matchesSearch = (
      item: SchematicPaletteItem,
      extra?: { partNumber?: string; appFa?: string; appEn?: string; keywords?: string[] }
    ): boolean => {
      if (!q) return true;
      return (
        item.nameFa.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.catalogId.toLowerCase().includes(q) ||
        item.defaultValue.toLowerCase().includes(q) ||
        (extra?.partNumber?.toLowerCase().includes(q) ?? false) ||
        (extra?.appFa?.toLowerCase().includes(q) ?? false) ||
        (extra?.appEn?.toLowerCase().includes(q) ?? false) ||
        (extra?.keywords?.some((k) => k.toLowerCase().includes(q)) ?? false)
      );
    };

    const virtualSources = SCHEMATIC_PALETTE_ITEMS.filter(
      (i) => i.group === 'sources' && matchesSearch(i)
    );

    const LOGIC_IO_2D_IDS = new Set([
      'display-7seg-5161as',
      'display-7seg-bcd4',
      'sw-dip-4',
    ]);
    const NON_SCHEMATIC_CATS = new Set(['structure', 'instruments', 'scene-objects', 'blackbox']);

    const electronics: SchematicPaletteItem[] = [];
    const logic: SchematicPaletteItem[] = [];
    const iot: SchematicPaletteItem[] = [];

    const toPaletteItem = (d: CatalogDevice, group: SchematicPaletteItem['group']): SchematicPaletteItem => ({
      catalogId: d.id,
      group,
      nameFa: d.nameFa,
      nameEn: d.nameEn,
      designatorPrefix: d.designatorPrefix,
      defaultValue: d.parametricPassive ? d.defaultValue : d.partNumber || d.defaultValue,
      defaultNumericValue: d.defaultNumericValue,
      ledColor: d.defaultParams15.ledColor,
    });

    for (const dev of getLibraryCatalogDevices()) {
      if (NON_SCHEMATIC_CATS.has(dev.category)) continue;

      let bucket: 'electronics' | 'logic' | 'iot' = 'electronics';
      let group: SchematicPaletteItem['group'] = 'semiconductors';

      if (dev.category === 'logic' || LOGIC_IO_2D_IDS.has(dev.id)) {
        bucket = 'logic';
        group = 'logic';
      } else if (
        dev.category === 'mcu' ||
        dev.category === 'sensors' ||
        dev.category === 'displays' ||
        dev.category === 'actuators'
      ) {
        bucket = 'iot';
        group = 'iot';
      } else if (
        dev.category === 'resistors' ||
        dev.category === 'capacitors' ||
        dev.category === 'inductors' ||
        dev.category === 'electromechanical' ||
        dev.category === 'transformers'
      ) {
        bucket = 'electronics';
        group = 'passives';
      } else {
        bucket = 'electronics';
        group = 'semiconductors';
      }

      const item = toPaletteItem(dev, group);
      if (
        !matchesSearch(item, {
          partNumber: dev.partNumber,
          appFa: dev.applicationTagFa,
          appEn: dev.applicationTagEn,
          keywords: dev.keywords,
        })
      ) {
        continue;
      }

      if (bucket === 'logic') logic.push(item);
      else if (bucket === 'iot') iot.push(item);
      else electronics.push(item);
    }

    const bbxItems: SchematicPaletteItem[] = blackBoxDefs
      .map((def) => ({
        catalogId: def.id,
        group: 'logic' as const,
        nameFa: def.nameFa,
        nameEn: def.nameEn,
        designatorPrefix: 'U',
        defaultValue: def.partCode,
      }))
      .filter((item) => matchesSearch(item));

    return {
      sources: virtualSources,
      electronics,
      logic,
      iot,
      blackbox: bbxItems,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteSearch, blackBoxDefs, blackBoxVersion]);

  // Wire live probe readout helper for hover preview & click-anywhere pinning (supports free-form wires!)
  const getWireProbePreview = useCallback(
    (
      wire: SchematicWireEdge,
      kind: 'voltage' | 'voltage-diff' | 'current' | 'power'
    ): { text: string; color: string; netId?: string; label: string } => {
      const pKey =
        wire.fromNodeId && wire.fromPinId
          ? makeSchematicPinKey(wire.fromNodeId, wire.fromPinId)
          : wire.toNodeId && wire.toPinId
            ? makeSchematicPinKey(wire.toNodeId, wire.toPinId)
            : '';
      const netId = pKey ? schematicSim?.pinNetIds?.[pKey] : undefined;
      const netName = (pKey ? schematicSim?.netNamesByPin[pKey] : undefined) ?? netId;
      const v =
        schematicSim?.wireVoltagesV?.[wire.id] ??
        (pKey ? schematicSim?.nodeVoltagesByPin[pKey] : undefined);
      const a = schematicSim?.wireCurrentsA?.[wire.id];

      if (!simActive) {
        const prefix = kind === 'voltage-diff' ? 'V±' : kind === 'voltage' ? 'V' : kind === 'current' ? 'I' : 'W';
        const fallbackNet = wire.netName || wire.fromPinId || 'wire';
        return {
          text: lang === 'fa' ? '▶ اجرا را بزنید' : '▶ Click Run',
          color: '#fbbf24',
          netId,
          label: `${prefix}(${fallbackNet})`,
        };
      }

      if (kind === 'voltage' || kind === 'voltage-diff') {
        const label =
          netName && netName !== 'GND' && netName !== '0'
            ? `V(${netName})`
            : wire.fromPinId
              ? `V(${wire.fromPinId})`
              : 'V(wire)';
        const valText =
          typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)
            ? formatVoltagePill(v)
            : v === undefined && !hasAcSource
              ? 'OPEN'
              : label;
        return { text: valText, color: kind === 'voltage-diff' ? '#38bdf8' : '#facc15', netId, label };
      }
      if (kind === 'current') {
        const label = netName ? `I(${netName})` : 'I(wire)';
        const valText = typeof a === 'number' && Number.isFinite(a) ? formatCurrentPill(a) : '0 mA';
        return { text: valText, color: '#34d399', netId, label };
      }
      const pW = typeof v === 'number' && typeof a === 'number' ? Math.abs(v * a) : 0;
      const label = netName ? `W(${netName})` : 'W(wire)';
      return { text: formatPowerPill(pW), color: '#fb923c', netId, label };
    },
    [schematicSim, hasAcSource, simActive, lang]
  );

  // Plant a 2-click Differential Voltage Probe (`V±` = V(+) - V(-)) with validation & distinct pair colors
  const handleDifferentialProbeClick = useCallback(
    (anchor: DiffProbeAnchor) => {
      if (!diffProbeAnchor) {
        setDiffProbeAnchor(anchor);
        return;
      }
      const samePinOrWire =
        (Boolean(diffProbeAnchor.wireId) && diffProbeAnchor.wireId === anchor.wireId) ||
        (diffProbeAnchor.nodeId === anchor.nodeId &&
          (diffProbeAnchor.pinId ?? '') === (anchor.pinId ?? '')) ||
        (Boolean(diffProbeAnchor.netId) &&
          Boolean(anchor.netId) &&
          diffProbeAnchor.netId === anchor.netId) ||
        Math.hypot(diffProbeAnchor.x - anchor.x, diffProbeAnchor.y - anchor.y) < 8;
      if (samePinOrWire) {
        showProbeNotice(
          'error',
          lang === 'fa'
            ? 'خطا: سر مثبت (+) و سر منفی (−) پراب تفاضلی V± نمی‌توانند روی یک گره یکسان باشند!'
            : 'Error: Differential probe (+) and (−) leads cannot be placed on the same node!'
        );
        return;
      }
      const added = addSchematicProbe({
        kind: 'voltage-diff',
        nodeId: diffProbeAnchor.nodeId,
        pinId: diffProbeAnchor.pinId,
        wireId: diffProbeAnchor.wireId,
        netId: diffProbeAnchor.netId,
        refNodeId: anchor.nodeId,
        refPinId: anchor.pinId,
        refNetId: anchor.netId,
        refX: anchor.x,
        refY: anchor.y,
        anchorX: diffProbeAnchor.x,
        anchorY: diffProbeAnchor.y,
        label: `V(${diffProbeAnchor.label}−${anchor.label})`,
        x: diffProbeAnchor.x,
        y: diffProbeAnchor.y,
      });
      setDiffProbeAnchor(null);
      setSelectedProbeId(added.id);
      setSelectedNodeId(null);
      setSelectedWireId(null);
      setSelectedBiasId(null);
    },
    [diffProbeAnchor, addSchematicProbe, showProbeNotice, lang]
  );

  const handleRemoveProbeWithCheck = useCallback(
    (probe: SchematicProbeMarker, deletedSide: 'pos' | 'neg' = 'pos') => {
      removeSchematicProbe(probe.id);
      if (selectedProbeId === probe.id) setSelectedProbeId(null);
      if (probe.kind === 'voltage-diff') {
        showProbeNotice(
          'warn',
          lang === 'fa'
            ? deletedSide === 'neg'
              ? 'پراب تفاضلی V± یک جفت است: با حذف سر منفی (−)، سر مثبت (+) آن نیز حذف شد.'
              : 'پراب تفاضلی V± یک جفت است: با حذف سر مثبت (+)، سر منفی (−) آن نیز حذف شد.'
            : deletedSide === 'neg'
              ? 'Differential V± probe pair: removing (−) also removed its paired (+) lead.'
              : 'Differential V± probe pair: removing (+) also removed its paired (−) lead.'
        );
      }
    },
    [removeSchematicProbe, selectedProbeId, showProbeNotice, lang]
  );

  // Plant a PSpice Probe Marker directly on ANY clicked wire spot (V / V± / I / W)
  const plantWireProbe = useCallback(
    (wire: SchematicWireEdge, kind: 'voltage' | 'voltage-diff' | 'current' | 'power', ax: number, ay: number) => {
      const info = getWireProbePreview(wire, kind);
      if (kind === 'voltage-diff') {
        handleDifferentialProbeClick({
          nodeId: wire.fromNodeId ?? wire.toNodeId ?? wire.id,
          pinId: wire.fromPinId ?? wire.toPinId,
          wireId: wire.id,
          netId: info.netId,
          label: wire.netName || info.netId || wire.fromPinId || 'W',
          x: ax,
          y: ay,
        });
        return;
      }
      const added = addSchematicProbe({
        kind,
        nodeId: wire.fromNodeId ?? wire.toNodeId ?? wire.id,
        pinId: wire.fromPinId ?? wire.toPinId,
        wireId: wire.id,
        netId: info.netId,
        anchorX: ax,
        anchorY: ay,
        label: info.label,
        x: ax,
        y: ay,
      });
      setSelectedProbeId(added.id);
      setSelectedNodeId(null);
      setSelectedWireId(null);
      setSelectedBiasId(null);
    },
    [getWireProbePreview, addSchematicProbe, handleDifferentialProbeClick]
  );

  // Plant a PSpice Voltage Probe Marker on a pin
  const plantVoltageProbe = useCallback(
    (node: SchematicSymbolNode, pinId: string, anchorX?: number, anchorY?: number) => {
      const wp = getSchematicPinWorldPos(node, pinId, visualMode);
      const px = anchorX ?? wp?.x ?? node.x;
      const py = anchorY ?? wp?.y ?? node.y;
      const pKey = makeSchematicPinKey(node.id, pinId);
      const netId = schematicSim?.pinNetIds?.[pKey];
      const netName = schematicSim?.netNamesByPin[pKey] ?? netId;
      const label =
        netName && netName !== 'GND' && netName !== '0'
          ? `V(${netName})`
          : `V(${node.designator}.${pinId})`;
      const added = addSchematicProbe({
        kind: 'voltage',
        nodeId: node.id,
        pinId,
        netId,
        anchorX: px,
        anchorY: py,
        label,
        x: px,
        y: py,
      });
      setSelectedProbeId(added.id);
      setSelectedNodeId(null);
      setSelectedWireId(null);
      setSelectedBiasId(null);
    },
    [schematicSim, addSchematicProbe, visualMode]
  );

  const plantComponentProbe = useCallback(
    (node: SchematicSymbolNode, kind: 'current' | 'power', anchorX?: number, anchorY?: number) => {
      if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm') return;
      const px = anchorX ?? node.x;
      const py = anchorY ?? node.y;
      const label = kind === 'current' ? `I(${node.designator})` : `W(${node.designator})`;
      const added = addSchematicProbe({
        kind,
        nodeId: node.id,
        anchorX: px,
        anchorY: py,
        label,
        x: px,
        y: py,
      });
      setSelectedProbeId(added.id);
      setSelectedNodeId(null);
      setSelectedWireId(null);
      setSelectedBiasId(null);
    },
    [addSchematicProbe]
  );

  // Smart PSpice Double-Click on symbol body:
  //  - RIGOL -> 2D Oscilloscope | DMM -> 2D Multimeter | ANY component or DC/AC/9V source -> Full Datasheet Modal!
  const handleDoubleClickNode = useCallback(
    (_e: React.MouseEvent<SVGGElement>, node: SchematicSymbolNode) => {
      if (node.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM || node.sourceKind === 'dmm') {
        openSchematicInstrument('dmm');
      } else if (node.sourceKind === 'rigol-probe') {
        openSchematicInstrument('scope');
      } else if (node.sourceKind !== 'gnd') {
        openSchematicDatasheetModal(node.id, 'datasheet');
      }
    },
    [openSchematicInstrument, openSchematicDatasheetModal]
  );

  // Smart PSpice Double-Click directly on value label -> In-Place Inline Editor (`Enter` commit, `Esc` cancel)
  const handleDoubleClickValue = useCallback(
    (
      _e: React.MouseEvent<SVGTextElement>,
      node: SchematicSymbolNode,
      labelWorldPos: { x: number; y: number; textAnchor?: 'start' | 'middle' | 'end' }
    ) => {
      if (node.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM || node.sourceKind === 'dmm') {
        openSchematicInstrument('dmm');
        return;
      }
      if (node.sourceKind === 'rigol-probe') {
        openSchematicInstrument('scope');
        return;
      }
      if (node.sourceKind === 'gnd') return;
      const dev = getCatalogDevice(node.catalogId);
      const isEditableVal =
        node.sourceKind === 'dc-psu' ||
        node.sourceKind === 'ac-source' ||
        node.catalogId === 'battery-9v-6f22' ||
        node.catalogId === 'battery-box-dc' ||
        Boolean(dev?.parametricPassive || dev?.valueEditable);
      if (!isEditableVal) {
        openSchematicDatasheetModal(node.id, 'datasheet');
        return;
      }
      const initialDraft =
        node.sourceKind === 'dc-psu' ||
        node.sourceKind === 'ac-source' ||
        node.catalogId === 'battery-9v-6f22' ||
        node.catalogId === 'battery-box-dc'
          ? String(
              node.voltageV ??
                node.numericValue ??
                (node.catalogId === 'battery-9v-6f22'
                  ? 9
                  : node.catalogId === 'battery-box-dc'
                    ? 10
                    : 5)
            )
          : node.value;
      const isSrc =
        node.sourceKind === 'dc-psu' ||
        node.sourceKind === 'ac-source' ||
        node.catalogId === 'battery-9v-6f22' ||
        node.catalogId === 'battery-box-dc';
      setInlineEdit({
        nodeId: node.id,
        designator: node.designator,
        isSource: isSrc,
        draft: initialDraft,
        worldX: labelWorldPos.x,
        worldY: labelWorldPos.y,
        textAnchor: labelWorldPos.textAnchor ?? 'middle',
        invalid: false,
      });
    },
    [openSchematicInstrument, openSchematicDatasheetModal]
  );

  const commitInlineEdit = useCallback(() => {
    if (!inlineEdit) return;
    const trimmed = inlineEdit.draft.trim();
    if (!trimmed) {
      setInlineEdit(null);
      return;
    }
    const res = updateSchematicNodeValue(inlineEdit.nodeId, trimmed);
    if (res.valid) {
      setInlineEdit(null);
    } else {
      setInlineEdit((prev) => (prev ? { ...prev, invalid: true } : null));
    }
  }, [inlineEdit, updateSchematicNodeValue]);

  // Live floating hover probe preview when hovering components in Probe Mode
  const handleHoverNode = useCallback(
    (node: SchematicSymbolNode | null) => {
      if (!node || (tool !== 'probe-v' && tool !== 'probe-i' && tool !== 'probe-w')) {
        setHoverProbe(null);
        return;
      }
      if (!simActive) {
        setHoverProbe({
          x: node.x,
          y: node.y - 16,
          text: lang === 'fa' ? '▶ اجرا را بزنید' : '▶ Click Run',
          color: '#fbbf24',
        });
        return;
      }
      if (tool === 'probe-v') {
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        let bestPin = def.pins[0]?.pinId;
        for (const p of def.pins) {
          const net = schematicSim?.netNamesByPin[makeSchematicPinKey(node.id, p.pinId)] ?? '';
          if (net && net !== 'GND' && net !== '0') {
            bestPin = p.pinId;
            break;
          }
        }
        if (!bestPin) return;
        const pKey = makeSchematicPinKey(node.id, bestPin);
        const v = schematicSim?.nodeVoltagesByPin[pKey];
        const netName = schematicSim?.netNamesByPin[pKey] ?? bestPin;
        const txt =
          typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)
            ? formatVoltagePill(v)
            : `V(${netName})`;
        setHoverProbe({ x: node.x, y: node.y - 16, text: txt, color: '#facc15' });
      } else if (tool === 'probe-i') {
        if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm') return;
        const a = schematicSim?.componentCurrentsA[node.id] ?? 0;
        setHoverProbe({ x: node.x, y: node.y - 16, text: formatCurrentPill(a), color: '#34d399' });
      } else if (tool === 'probe-w') {
        if (node.sourceKind === 'gnd' || node.sourceKind === 'rigol-probe' || node.sourceKind === 'dmm') return;
        const w = schematicSim?.componentPowerW?.[node.id] ?? 0;
        setHoverProbe({ x: node.x, y: node.y - 16, text: formatPowerPill(w), color: '#fb923c' });
      }
    },
    [tool, schematicSim, hasAcSource, simActive, lang, visualMode]
  );

  // Handlers
  const handleSelectPaletteItem = (item: SchematicPaletteItem) => {
    setPlacingItem(item);
    setPlacingRot(0);
    setTool('select');
    setWireDraft(null);
    clearAllSelections();
  };

  const handleQuickInsertCenter = (item: SchematicPaletteItem) => {
    const offset = (schematicDoc.nodes.length % 5) * 40 - 80;
    const created = addSchematicNode({
      catalogId: item.catalogId,
      x: snapToSchematicGrid(view.cx + offset),
      y: snapToSchematicGrid(view.cy + (schematicDoc.nodes.length % 3) * 40 - 40),
      rotationDeg: 0,
      value: item.defaultValue,
      numericValue: item.defaultNumericValue,
      designatorPrefix: item.designatorPrefix,
      sourceKind: item.sourceKind,
      voltageV: item.voltageV,
      freqHz: item.freqHz,
      waveform: item.waveform,
      ledColor: item.ledColor,
    });
    setPlacingItem(null);
    clearAllSelections();
    setSelectedNodeId(created.id);
  };

  // Unified Free-Form Wire Drawing click handler (works on pins, mid-wire T-junctions, AND empty grid!)
  const handleWireCanvasClick = useCallback(
    (clientX: number, clientY: number, clickDetail: number) => {
      const pt = clientToWorld(clientX, clientY);
      const snap = resolveMagneticSnap(pt.x, pt.y);
      setWireSnap(snap);

      if (!wireDraft) {
        clearAllSelections();
        setWireDraft({
          points: [[snap.x, snap.y]],
          fromNodeId: snap.nodeId,
          fromPinId: snap.pinId,
        });
        return;
      }

      const lastPt = wireDraft.points[wireDraft.points.length - 1];
      const clickedSameLast = Boolean(lastPt && lastPt[0] === snap.x && lastPt[1] === snap.y);

      // Clicking the exact start point before moving cancels cleanly
      if (wireDraft.points.length === 1 && clickedSameLast) {
        setWireDraft(null);
        return;
      }

      const nextPts = appendOrthogonalSegment(wireDraft.points, snap.x, snap.y);

      // Clicking ANY component lead OR ANY existing wire segment commits immediately (forming automatic T-junctions!)
      if (snap.kind === 'pin' || snap.kind === 'wire') {
        commitWireDraft(
          { ...wireDraft, points: nextPts },
          snap.kind === 'pin' ? { toNodeId: snap.nodeId, toPinId: snap.pinId } : undefined
        );
        return;
      }

      // Clicking empty grid: double-click (or clicking the last waypoint again) finishes free bus/stub wire!
      if ((clickDetail >= 2 || clickedSameLast) && nextPts.length >= 2) {
        commitWireDraft({ ...wireDraft, points: nextPts });
        return;
      }

      // Single-click on empty grid adds a clean orthogonal bend waypoint and continues routing
      setWireDraft({ ...wireDraft, points: nextPts });
    },
    [clientToWorld, resolveMagneticSnap, wireDraft, clearAllSelections, commitWireDraft]
  );

  const handleClickPin = useCallback(
    (_e: React.MouseEvent<SVGGElement>, node: SchematicSymbolNode, pin: SchematicPinSpec) => {
      if (placingItem) return;

      // In Wire Mode, unified `handleWireCanvasClick` on `<svg onPointerDown>` handles all clicks cleanly
      if (tool === 'wire' || wireDraft) return;

      // PSpice Probe Tool clicks on pins
      if (tool === 'probe-v') {
        plantVoltageProbe(node, pin.pinId);
        return;
      }
      if (tool === 'probe-vdiff') {
        const wp = getSchematicPinWorldPos(node, pin.pinId, visualMode);
        const pKey = makeSchematicPinKey(node.id, pin.pinId);
        const netId = schematicSim?.pinNetIds?.[pKey];
        const netName = schematicSim?.netNamesByPin[pKey] ?? netId ?? `${node.designator}.${pin.pinId}`;
        handleDifferentialProbeClick({
          nodeId: node.id,
          pinId: pin.pinId,
          netId,
          label: netName,
          x: wp?.x ?? node.x,
          y: wp?.y ?? node.y,
        });
        return;
      }
      if (tool === 'probe-i') {
        plantComponentProbe(node, 'current');
        return;
      }
      if (tool === 'probe-w') {
        plantComponentProbe(node, 'power');
        return;
      }

      // Convenient quick-start wiring when clicking directly on a lead tip in Select Mode
      const worldPos = getSchematicPinWorldPos(node, pin.pinId, visualMode);
      if (!worldPos) return;
      setTool('wire');
      setWireDraft({
        points: [[worldPos.x, worldPos.y]],
        fromNodeId: node.id,
        fromPinId: pin.pinId,
      });
      clearAllSelections();
    },
    [
      placingItem,
      tool,
      wireDraft,
      schematicSim,
      clearAllSelections,
      plantVoltageProbe,
      handleDifferentialProbeClick,
      plantComponentProbe,
      visualMode,
    ]
  );

  const handlePointerDownNode = useCallback(
    (e: React.PointerEvent<SVGGElement>, node: SchematicSymbolNode) => {
      if (e.button === 1 || e.button === 2) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        activeEl !== inlineInputRef.current &&
        activeEl !== textAreaRef.current &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)
      ) {
        activeEl.blur();
      }
      if (movingTarget) {
        if (e.button === 0) {
          e.stopPropagation();
          setMovingTarget(null);
        }
        return;
      }
      if (placingItem || tool === 'wire' || wireDraft) return;

      // PSpice Probe placement when clicking directly on a component body
      if (tool === 'probe-v' || tool === 'probe-vdiff') {
        e.stopPropagation();
        const def = getSchematicSymbolDef(node.catalogId, visualMode);
        let bestPin = def.pins[0]?.pinId;
        for (const p of def.pins) {
          const pKey = makeSchematicPinKey(node.id, p.pinId);
          if (schematicSim?.floatingPinKeys?.[pKey]) continue;
          const net = schematicSim?.netNamesByPin[pKey] ?? '';
          if (net && net !== 'GND' && net !== '0') {
            bestPin = p.pinId;
            break;
          }
        }
        if (bestPin) {
          if (tool === 'probe-vdiff') {
            const wp = getSchematicPinWorldPos(node, bestPin, visualMode);
            const pKey = makeSchematicPinKey(node.id, bestPin);
            const netId = schematicSim?.pinNetIds?.[pKey];
            const netName = schematicSim?.netNamesByPin[pKey] ?? netId ?? `${node.designator}.${bestPin}`;
            handleDifferentialProbeClick({
              nodeId: node.id,
              pinId: bestPin,
              netId,
              label: netName,
              x: wp?.x ?? node.x,
              y: wp?.y ?? node.y,
            });
          } else {
            plantVoltageProbe(node, bestPin);
          }
        }
        return;
      }
      if (tool === 'probe-i') {
        e.stopPropagation();
        plantComponentProbe(node, 'current');
        return;
      }
      if (tool === 'probe-w') {
        e.stopPropagation();
        plantComponentProbe(node, 'power');
        return;
      }

      e.stopPropagation();
      clearAllSelections();
      setSelectedNodeId(node.id);
      const pt = clientToWorld(e.clientX, e.clientY);
      dragRef.current = {
        kind: 'node',
        nodeId: node.id,
        offsetX: pt.x - node.x,
        offsetY: pt.y - node.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
      };
      svgRef.current?.setPointerCapture?.(e.pointerId);
    },
    [
      movingTarget,
      placingItem,
      tool,
      wireDraft,
      schematicSim,
      plantVoltageProbe,
      plantComponentProbe,
      clearAllSelections,
      clientToWorld,
      visualMode,
    ]
  );

  // Click-to-edit value OR drag to manually fine-adjust a component's label offset
  const handlePointerDownLabel = useCallback(
    (
      e: React.PointerEvent<SVGTextElement>,
      node: SchematicSymbolNode,
      basePlacement: SmartLabelPlacement
    ) => {
      if (e.button !== 0 || placingItem || tool !== 'select' || wireDraft || movingTarget) return;
      e.stopPropagation();
      setSchCtxMenu(null);
      clearAllSelections();
      setSelectedLabelNodeId(node.id);
      const origDx = node.labelOffset?.dx ?? 0;
      const origDy = node.labelOffset?.dy ?? 0;
      dragRef.current = {
        kind: 'label',
        nodeId: node.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origDx,
        origDy,
        labelWorldX: node.x + basePlacement.x + origDx,
        labelWorldY: node.y + basePlacement.y + origDy,
        labelAnchor: basePlacement.textAnchor,
        moved: false,
      };
      svgRef.current?.setPointerCapture?.(e.pointerId);
    },
    [placingItem, tool, wireDraft, movingTarget, clearAllSelections]
  );

  // Drag handler for free-form 2D text annotations
  const handlePointerDownAnnotation = useCallback(
    (e: React.PointerEvent<SVGGElement>, ann: SchematicTextAnnotation) => {
      if (movingTarget) {
        if (e.button === 0) {
          e.stopPropagation();
          setMovingTarget(null);
        }
        return;
      }
      if (e.button !== 0 || placingItem || tool === 'wire' || wireDraft) return;
      if (tool === 'text') {
        e.stopPropagation();
        openEditAnnotation(ann);
        return;
      }
      if (tool !== 'select') return;
      e.stopPropagation();
      setSchCtxMenu(null);
      clearAllSelections();
      setSelectedAnnotationId(ann.id);
      const pt = clientToWorld(e.clientX, e.clientY);
      dragRef.current = {
        kind: 'annotation',
        annId: ann.id,
        offsetX: pt.x - ann.x,
        offsetY: pt.y - ann.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        moved: false,
      };
      svgRef.current?.setPointerCapture?.(e.pointerId);
    },
    [movingTarget, placingItem, tool, wireDraft, openEditAnnotation, clearAllSelections, clientToWorld]
  );

  const handleSchematicRightClick = useCallback(
    (
      e: React.MouseEvent,
      target:
        | { kind: 'canvas' }
        | { kind: 'wire'; wire: SchematicWireEdge }
        | { kind: 'node'; node: SchematicSymbolNode }
        | { kind: 'label'; node: SchematicSymbolNode }
        | { kind: 'annotation'; annotation: SchematicTextAnnotation }
        | { kind: 'probe'; probe: SchematicProbeMarker }
    ) => {
      e.preventDefault();
      e.stopPropagation();

      const action = resolveUnifiedRightClickAction({
        hasActiveDraft: Boolean(wireDraft),
        isPlacing: Boolean(placingItem),
        activeTool: tool,
        isMovingOrDragging:
          Boolean(movingTarget) ||
          dragRef.current?.kind === 'node' ||
          dragRef.current?.kind === 'label' ||
          dragRef.current?.kind === 'annotation' ||
          dragRef.current?.kind === 'probe',
        hasActiveViewOrSpecialMode: Boolean(textEdit || inlineEdit || diffProbeAnchor),
      });

      if (action === 'finish-or-cancel-draft') {
        if (wireDraft && wireDraft.points.length >= 2) {
          commitWireDraft(wireDraft);
        } else {
          setWireDraft(null);
        }
        setWireSnap(null);
        setSchCtxMenu(null);
        return;
      }

      if (action === 'exit-active-mode') {
        if (textEdit) {
          commitTextEdit();
        }
        if (inlineEdit) {
          setInlineEdit(null);
        }
        if (movingTarget) {
          cancelMovingTarget();
        }
        setPlacingItem(null);
        setDiffProbeAnchor(null);
        if (tool !== 'select') setTool('select');
        setWireSnap(null);
        setHoverProbe(null);
        setSchCtxMenu(null);
        return;
      }

      if (target.kind === 'wire') {
        const pt = clientToWorld(e.clientX, e.clientY);
        clearAllSelections();
        setSelectedWireId(target.wire.id);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: {
            kind: 'wire',
            id: target.wire.id,
            worldX: Math.round(pt.x),
            worldY: Math.round(pt.y),
          },
        });
      } else if (target.kind === 'node') {
        clearAllSelections();
        setSelectedNodeId(target.node.id);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: { kind: 'node', id: target.node.id },
        });
      } else if (target.kind === 'label') {
        clearAllSelections();
        setSelectedLabelNodeId(target.node.id);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: { kind: 'label', id: target.node.id },
        });
      } else if (target.kind === 'annotation') {
        clearAllSelections();
        setSelectedAnnotationId(target.annotation.id);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: { kind: 'annotation', id: target.annotation.id },
        });
      } else if (target.kind === 'probe') {
        clearAllSelections();
        setSelectedProbeId(target.probe.id);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: { kind: 'probe', id: target.probe.id },
        });
      } else {
        const pt = clientToWorld(e.clientX, e.clientY);
        setSchCtxMenu({
          x: e.clientX,
          y: e.clientY,
          target: { kind: 'canvas', worldX: Math.round(pt.x), worldY: Math.round(pt.y) },
        });
      }
    },
    [
      textEdit,
      inlineEdit,
      diffProbeAnchor,
      commitTextEdit,
      wireDraft,
      placingItem,
      movingTarget,
      cancelMovingTarget,
      tool,
      commitWireDraft,
      clientToWorld,
      clearAllSelections,
    ]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      activeEl &&
      activeEl !== inlineInputRef.current &&
      activeEl !== textAreaRef.current &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)
    ) {
      activeEl.blur();
    }
    if (inlineEdit) {
      commitInlineEdit();
      return;
    }
    if (e.button === 2) {
      e.preventDefault();
      return;
    }

    if (e.button === 0 && movingTarget) {
      setMovingTarget(null);
      return;
    }

    if (e.button === 0 && placingItem) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const created = addSchematicNode({
        catalogId: placingItem.catalogId,
        x: snapCoord(pt.x),
        y: snapCoord(pt.y),
        rotationDeg: placingRot,
        value: placingItem.defaultValue,
        numericValue: placingItem.defaultNumericValue,
        designatorPrefix: placingItem.designatorPrefix,
        sourceKind: placingItem.sourceKind,
        voltageV: placingItem.voltageV,
        freqHz: placingItem.freqHz,
        waveform: placingItem.waveform,
        ledColor: placingItem.ledColor,
      });
      clearAllSelections();
      setSelectedNodeId(created.id);
      setPlacingItem(null);
      return;
    }

    // Text Annotation Tool (`T`): left-click anywhere on canvas opens in-place multiline editor!
    if (e.button === 0 && tool === 'text') {
      const pt = clientToWorld(e.clientX, e.clientY);
      openNewTextAt(pt.x, pt.y);
      return;
    }

    // Free-form Wire Drawing: left-click ANYWHERE on canvas, wire, or pin!
    if (e.button === 0 && (tool === 'wire' || wireDraft)) {
      handleWireCanvasClick(e.clientX, e.clientY, e.detail);
      return;
    }

    // Active Probe Mode (`V`, `V±`, `I`, `W`): click near wire/pin/part to attach & light up BRIGHT YELLOW,
    // or click empty canvas to drop an unattached GRAY probe that can be dragged onto any wire/pin later!
    if (e.button === 0 && (tool === 'probe-v' || tool === 'probe-vdiff' || tool === 'probe-i' || tool === 'probe-w')) {
      const pt = clientToWorld(e.clientX, e.clientY);
      const kind: SchematicProbeMarker['kind'] =
        tool === 'probe-v'
          ? 'voltage'
          : tool === 'probe-vdiff'
            ? 'voltage-diff'
            : tool === 'probe-i'
              ? 'current'
              : 'power';
      const snap = resolveProbeSnapTarget(pt.x, pt.y, kind);
      if (snap) {
        if (kind === 'voltage-diff') {
          handleDifferentialProbeClick({
            nodeId: snap.nodeId,
            pinId: snap.pinId,
            wireId: snap.wireId,
            netId: snap.netId,
            label: snap.label.replace(/^V±?\((.*)\)$/, '$1'),
            x: snap.x,
            y: snap.y,
          });
        } else {
          const added = addSchematicProbe({
            kind,
            nodeId: snap.nodeId,
            pinId: snap.pinId,
            wireId: snap.wireId,
            netId: snap.netId,
            anchorX: snap.x,
            anchorY: snap.y,
            label: snap.label,
            x: snap.x,
            y: snap.y,
            attached: true,
          });
          clearAllSelections();
          setSelectedProbeId(added.id);
        }
      } else if (kind !== 'voltage-diff') {
        const sx = snapCoord(pt.x);
        const sy = snapCoord(pt.y);
        const symbol = kind === 'current' ? 'I' : kind === 'power' ? 'W' : 'V';
        const added = addSchematicProbe({
          kind,
          nodeId: '',
          label: `${symbol}(NC)`,
          x: sx,
          y: sy,
          anchorX: sx,
          anchorY: sy,
          attached: false,
        });
        clearAllSelections();
        setSelectedProbeId(added.id);
      }
      return;
    }

    if (e.button === 1 || e.button === 0) {
      if (e.button === 0) {
        clearAllSelections();
      }
      dragRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origCx: view.cx,
        origCy: view.cy,
      };
      svgRef.current?.setPointerCapture?.(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    const sx = snapToSchematicGrid(pt.x);
    const sy = snapToSchematicGrid(pt.y);
    setCursorWorld((prev) => (prev.x === sx && prev.y === sy ? prev : { x: sx, y: sy }));

    if (movingTarget) {
      if (movingTarget.kind === 'node') {
        moveSchematicNode(movingTarget.id, snapCoord(pt.x), snapCoord(pt.y));
      } else if (movingTarget.kind === 'label') {
        const nextDx = Math.round(pt.x - movingTarget.baseX);
        const nextDy = Math.round(pt.y - movingTarget.baseY);
        updateSchematicNodeProps(movingTarget.id, { labelOffset: { dx: nextDx, dy: nextDy } });
      } else if (movingTarget.kind === 'annotation') {
        const nextX = gridSnapEnabled ? Math.round(pt.x / 10) * 10 : Math.round(pt.x);
        const nextY = gridSnapEnabled ? Math.round(pt.y / 10) * 10 : Math.round(pt.y);
        moveSchematicAnnotation(movingTarget.id, nextX, nextY);
      } else {
        const snap = resolveProbeSnapTarget(pt.x, pt.y, movingTarget.probeKind);
        if (snap) {
          updateSchematicProbe(movingTarget.id, {
            nodeId: snap.nodeId,
            pinId: snap.pinId,
            wireId: snap.wireId,
            netId: snap.netId,
            anchorX: snap.x,
            anchorY: snap.y,
            x: snap.x,
            y: snap.y,
            label: snap.label,
            attached: true,
          });
        } else {
          const rx = Math.round(pt.x);
          const ry = Math.round(pt.y);
          const symbol =
            movingTarget.probeKind === 'current'
              ? 'I'
              : movingTarget.probeKind === 'power'
                ? 'W'
                : movingTarget.probeKind === 'voltage-diff'
                  ? 'V±'
                  : 'V';
          updateSchematicProbe(movingTarget.id, {
            nodeId: '',
            pinId: undefined,
            wireId: undefined,
            netId: undefined,
            anchorX: rx,
            anchorY: ry,
            x: rx,
            y: ry,
            label: `${symbol}(NC)`,
            attached: false,
          });
        }
      }
      return;
    }

    if (tool === 'wire' || wireDraft) {
      const snap = resolveMagneticSnap(pt.x, pt.y);
      setWireSnap((prev) =>
        prev && prev.kind === snap.kind && prev.x === snap.x && prev.y === snap.y ? prev : snap
      );
    } else if (tool === 'probe-v' || tool === 'probe-vdiff' || tool === 'probe-i' || tool === 'probe-w') {
      const pKind: SchematicProbeMarker['kind'] =
        tool === 'probe-v'
          ? 'voltage'
          : tool === 'probe-vdiff'
            ? 'voltage-diff'
            : tool === 'probe-i'
              ? 'current'
              : 'power';
      const snap = resolveProbeSnapTarget(pt.x, pt.y, pKind);
      if (snap) {
        setHoverProbe({ x: snap.x, y: snap.y, text: snap.liveText, color: snap.color });
      } else {
        setHoverProbe(null);
      }
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      const dx = (e.clientX - drag.startClientX) / view.zoom;
      const dy = (e.clientY - drag.startClientY) / view.zoom;
      setView((v) => ({
        ...v,
        cx: drag.origCx - dx,
        cy: drag.origCy - dy,
      }));
    } else if (drag.kind === 'node') {
      if (!drag.moved && Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 4) {
        drag.moved = true;
      }
      if (drag.moved) {
        moveSchematicNode(
          drag.nodeId,
          snapCoord(pt.x - drag.offsetX),
          snapCoord(pt.y - drag.offsetY)
        );
      }
    } else if (drag.kind === 'label') {
      if (!drag.moved && Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 4) {
        drag.moved = true;
      }
      if (drag.moved) {
        const nextDx = Math.round(drag.origDx + (e.clientX - drag.startClientX) / view.zoom);
        const nextDy = Math.round(drag.origDy + (e.clientY - drag.startClientY) / view.zoom);
        updateSchematicNodeProps(drag.nodeId, { labelOffset: { dx: nextDx, dy: nextDy } });
      }
    } else if (drag.kind === 'annotation') {
      if (!drag.moved && Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 3) {
        drag.moved = true;
      }
      if (drag.moved) {
        const rawX = pt.x - drag.offsetX;
        const rawY = pt.y - drag.offsetY;
        const nextX = gridSnapEnabled ? Math.round(rawX / 10) * 10 : Math.round(rawX);
        const nextY = gridSnapEnabled ? Math.round(rawY / 10) * 10 : Math.round(rawY);
        moveSchematicAnnotation(drag.annId, nextX, nextY);
      }
    } else if (drag.kind === 'probe') {
      if (!drag.moved && Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 3) {
        drag.moved = true;
      }
      if (drag.moved) {
        const snap = resolveProbeSnapTarget(pt.x, pt.y, drag.probeKind);
        if (snap) {
          updateSchematicProbe(drag.probeId, {
            nodeId: snap.nodeId,
            pinId: snap.pinId,
            wireId: snap.wireId,
            netId: snap.netId,
            anchorX: snap.x,
            anchorY: snap.y,
            x: snap.x,
            y: snap.y,
            label: snap.label,
            attached: true,
          });
        } else {
          const rx = Math.round(pt.x);
          const ry = Math.round(pt.y);
          const symbol =
            drag.probeKind === 'current'
              ? 'I'
              : drag.probeKind === 'power'
                ? 'W'
                : drag.probeKind === 'voltage-diff'
                  ? 'V±'
                  : 'V';
          updateSchematicProbe(drag.probeId, {
            nodeId: '',
            pinId: undefined,
            wireId: undefined,
            netId: undefined,
            anchorX: rx,
            anchorY: ry,
            x: rx,
            y: ry,
            label: `${symbol}(NC)`,
            attached: false,
          });
        }
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag) {
      dragRef.current = null;
      try {
        svgRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
      // Simulink-style click-to-open: clicking directly on placed Oscilloscope or Multimeter pops open its hardware front panel!
      if (drag.kind === 'node' && !drag.moved) {
        const clickedNode = schematicDoc.nodes.find((n) => n.id === drag.nodeId);
        if (clickedNode) {
          if (clickedNode.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM || clickedNode.sourceKind === 'dmm') {
            openSchematicInstrument('dmm');
          } else if (clickedNode.sourceKind === 'rigol-probe') {
            openSchematicInstrument('scope');
          }
        }
      } else if (drag.kind === 'label' && !drag.moved) {
        // Direct single-click on an editable component's value opens seamless zero-box inline edit;
        // on non-editable labels (e.g. IC part codes) keeps ONLY the label selected so Del/M/Drag work right away!
        const clickedNode = schematicDoc.nodes.find((n) => n.id === drag.nodeId);
        if (clickedNode) {
          const dev = getCatalogDevice(clickedNode.catalogId);
          const isValEditable =
            clickedNode.sourceKind === 'dc-psu' ||
            clickedNode.sourceKind === 'ac-source' ||
            clickedNode.catalogId === 'battery-9v-6f22' ||
            clickedNode.catalogId === 'battery-box-dc' ||
            Boolean(dev?.parametricPassive || dev?.valueEditable);
          if (isValEditable) {
            handleDoubleClickValue(
              e as unknown as React.MouseEvent<SVGTextElement>,
              clickedNode,
              { x: drag.labelWorldX, y: drag.labelWorldY, textAnchor: drag.labelAnchor }
            );
          }
        }
      }
    }
  };

  const handleSyncFrom3D = () => {
    syncSchematicFromWorkbench();
    clearAllSelections();
    setWireDraft(null);
    window.requestAnimationFrame(() => {
      fitViewToNodes(useStudioStore.getState().schematicDoc.nodes);
    });
  };

  const handleAutoLayout = () => {
    autoLayoutSchematic();
    window.requestAnimationFrame(() => {
      fitViewToNodes(useStudioStore.getState().schematicDoc.nodes);
    });
  };

  const t = getTranslations(lang);
  const isFa = lang === 'fa';
  const pal = SCHEMATIC_PALETTES[theme];
  const hiddenCount = (schematicDoc.hiddenBiasIds ?? []).length;

  const vbW = viewportPx.w / view.zoom;
  const vbH = viewportPx.h / view.zoom;
  const vbX = view.cx - vbW / 2;
  const vbY = view.cy - vbH / 2;

  const previewWirePoints = useMemo(() => {
    if (!wireDraft) return null;
    const target = wireSnap ?? cursorWorld;
    const pts = appendOrthogonalSegment(wireDraft.points, target.x, target.y);
    return pts.map(([x, y]) => `${x},${y}`).join(' ');
  }, [wireDraft, wireSnap, cursorWorld]);

  const ghostNode: SchematicSymbolNode | null = placingItem
    ? {
        id: '__ghost__',
        catalogId: placingItem.catalogId,
        designator: `${placingItem.designatorPrefix}?`,
        value: placingItem.defaultValue,
        x: cursorWorld.x,
        y: cursorWorld.y,
        rotationDeg: placingRot,
        ledColor: placingItem.ledColor,
        sourceKind: placingItem.sourceKind,
        voltageV: placingItem.voltageV,
      }
    : null;

  const activeProbeMode: 'voltage' | 'voltage-diff' | 'current' | 'power' | null =
    tool === 'probe-v'
      ? 'voltage'
      : tool === 'probe-vdiff'
        ? 'voltage-diff'
        : tool === 'probe-i'
          ? 'current'
          : tool === 'probe-w'
            ? 'power'
            : null;

  const activeToolHint = placingItem
    ? t.schPlaceHint
    : tool === 'text'
      ? isFa
        ? 'ابزار متن (T): روی هر نقطه از صفحه کلیک کنید • Shift+Enter خط جدید • Enter ثبت • راست‌کلیک/Esc خروج'
        : 'Text Tool (T): Click anywhere on canvas • Shift+Enter newline • Enter commit • Right-Click/Esc exit'
      : tool === 'wire' || wireDraft
      ? t.schFreeWireHint
      : tool === 'probe-vdiff'
        ? diffProbeAnchor
          ? isFa
            ? `پراب تفاضلی V±: نقطه منفی (−) را انتخاب کنید (مثبت: ${diffProbeAnchor.label})`
            : `Diff Probe V±: Click reference (−) node (Pos: ${diffProbeAnchor.label})`
          : isFa
            ? 'پراب تفاضلی V±: ابتدا نقطه مثبت (+) و سپس نقطه منفی (−) را کلیک کنید'
            : 'Diff Probe V±: Click positive (+) pin/wire, then negative (−) pin/wire'
        : activeProbeMode
          ? t.schProbeClickAnyHint
          : null;

  // OrCAD Topbar Quick Search results (searches virtual sources + real library catalog + Black Boxes)
  const quickSearchItems = useMemo<SchematicPaletteItem[]>(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    const all: SchematicPaletteItem[] = [
      ...groupedPalette.sources,
      ...groupedPalette.electronics,
      ...groupedPalette.logic,
      ...groupedPalette.iot,
      ...groupedPalette.blackbox,
    ];
    return all
      .filter(
        (item) =>
          item.nameFa.toLowerCase().includes(q) ||
          item.nameEn.toLowerCase().includes(q) ||
          item.catalogId.toLowerCase().includes(q) ||
          item.defaultValue.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [quickSearch, groupedPalette]);

  // Quick Essentials vertical rail items (OrCAD Capture CIS quick-place sidebar)
  const quickEssentials: Array<{
    id: string;
    labelFa: string;
    labelEn: string;
    short: string;
    accent: string;
    item: SchematicPaletteItem;
  }> = useMemo(
    () => [
      {
        id: 'gnd',
        labelFa: 'زمین (GND)',
        labelEn: 'Ground (GND)',
        short: 'GND',
        accent: '#94a3b8',
        item: {
          catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
          group: 'sources',
          nameFa: 'زمین مرجع (GND)',
          nameEn: 'Ground (GND)',
          designatorPrefix: 'GND',
          defaultValue: '0V',
          sourceKind: 'gnd',
        },
      },
      {
        id: 'dc-psu',
        labelFa: 'منبع DC (MATRIX)',
        labelEn: 'DC Source (MATRIX)',
        short: 'DC',
        accent: '#34d399',
        item: {
          catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
          group: 'sources',
          nameFa: 'منبع DC قابل‌تنظیم',
          nameEn: 'Adjustable DC PSU',
          designatorPrefix: 'V',
          defaultValue: '5 V',
          defaultNumericValue: 5,
          voltageV: 5,
          sourceKind: 'dc-psu',
        },
      },
      {
        id: 'ac-src',
        labelFa: 'منبع AC (APS)',
        labelEn: 'AC Source (APS)',
        short: 'AC',
        accent: '#38bdf8',
        item: {
          catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
          group: 'sources',
          nameFa: 'منبع AC / سیگنال',
          nameEn: 'AC Function Source',
          designatorPrefix: 'VAC',
          defaultValue: '5 Vrms / 1 kHz',
          defaultNumericValue: 5,
          voltageV: 5,
          freqHz: 1000,
          waveform: 'sine',
          sourceKind: 'ac-source',
        },
      },
      {
        id: 'bat-box-dc',
        labelFa: 'منبع ولتاژ / باتری V DC قابل‌تنظیم (9V / 10V / ...)',
        labelEn: 'Adjustable V DC / Battery Source (9V / 10V / ...)',
        short: 'V DC',
        accent: '#fbbf24',
        item: {
          catalogId: 'battery-box-dc',
          group: 'sources',
          nameFa: 'منبع ولتاژ V DC',
          nameEn: 'V DC Voltage Source',
          designatorPrefix: 'VDC',
          defaultValue: '10 V',
          defaultNumericValue: 10,
          voltageV: 10,
        },
      },
      {
        id: 'rigol',
        labelFa: 'پراب اسیلوسکوپ RIGOL',
        labelEn: 'RIGOL Scope Probe',
        short: 'OSC',
        accent: '#38bdf8',
        item: {
          catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
          group: 'sources',
          nameFa: 'اسیلوسکوپ RIGOL',
          nameEn: 'RIGOL Scope Probe',
          designatorPrefix: 'OSC',
          defaultValue: 'RIGOL',
          sourceKind: 'rigol-probe',
        },
      },
      {
        id: 'dmm',
        labelFa: 'مولتی‌متر DMM',
        labelEn: 'Multimeter (DMM)',
        short: 'DMM',
        accent: '#f59e0b',
        item: {
          catalogId: VIRTUAL_SCHEMATIC_IDS.DMM,
          group: 'sources',
          nameFa: 'مولتی‌متر دیجیتال DMM',
          nameEn: 'Digital Multimeter (DMM)',
          designatorPrefix: 'DMM',
          defaultValue: 'MU118',
          sourceKind: 'dmm',
        },
      },
      {
        id: 'res-quick',
        labelFa: 'مقاومت سریع (1kΩ)',
        labelEn: 'Quick Resistor (1kΩ)',
        short: 'R',
        accent: '#e2e8f0',
        item: {
          catalogId: 'res-family-carbon-025w',
          group: 'passives',
          nameFa: 'مقاومت ۱ کیلواهم',
          nameEn: 'Resistor 1 kΩ',
          designatorPrefix: 'R',
          defaultValue: '1 kΩ',
          defaultNumericValue: 1000,
        },
      },
      {
        id: 'cap-quick',
        labelFa: 'خازن سریع (100nF)',
        labelEn: 'Quick Capacitor (100nF)',
        short: 'C',
        accent: '#a78bfa',
        item: {
          catalogId: 'cap-family-mlcc-100n',
          group: 'passives',
          nameFa: 'خازن ۱۰۰ نانوفاراد',
          nameEn: 'Capacitor 100 nF',
          designatorPrefix: 'C',
          defaultValue: '100 nF',
          defaultNumericValue: 100e-9,
        },
      },
    ],
    []
  );

  const handleProfileChange = (nextKind: PSpiceAnalysisKind) => {
    setPspiceProfile({ kind: nextKind });
    if (simActive && schematicInstrumentView === 'analyzer') {
      runPspiceAnalysis(nextKind, 'analyzer');
    }
  };

  return (
    <div
      className={`vc-sch-shell vc-sch-theme-${theme}`}
      data-testid="schematic-studio-view"
    >
      {/* ==================== ORCAD CAPTURE CIS / PSPICE SLIM SINGLE-ROW TOPBAR (~40px) ==================== */}
      <header
        className="vc-slim-cad-bar vc-sch-slim-bar"
        role="banner"
        data-testid="schematic-single-topbar"
      >
        {topbarOverflow.left && (
          <button
            type="button"
            className="vc-slim-scroll-btn"
            onClick={() => topbarScrollRef.current?.scrollBy({ left: isFa ? 180 : -180, behavior: 'smooth' })}
            aria-label={isFa ? 'اسکرول نوار ابزار' : 'Scroll toolbar left'}
          >
            {isFa ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
          </button>
        )}
        <div
          ref={topbarScrollRef}
          className="vc-sch-topbar-scroll"
          onScroll={refreshTopbarOverflow}
        >
        {/* GROUP 1: File, Undo/Redo, Grid Snap, Auto-Layout */}
        <div className="vc-slim-group">
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={schematicDoc.nodes.length === 0}
            onClick={() => {
              clearSchematic();
              clearAllSelections();
              setWireDraft(null);
              setPlacingItem(null);
            }}
            title={isFa ? 'نقشه جدید / پاک‌کردن' : 'New / Clear Sheet'}
            aria-label="New Sheet"
            data-testid="schematic-clear-btn"
          >
            <FilePlus2 size={13} />
          </button>

          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!canSchematicUndo}
            onClick={() => schematicUndo()}
            title={`${t.schUndo} (Ctrl+Z)`}
            aria-label={t.schUndo}
            data-testid="schematic-undo-btn"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={!canSchematicRedo}
            onClick={() => schematicRedo()}
            title={`${t.schRedo} (Ctrl+Y)`}
            aria-label={t.schRedo}
            data-testid="schematic-redo-btn"
          >
            <Redo2 size={13} />
          </button>

          <button
            type="button"
            className={`vc-slim-icon-btn ${gridSnapEnabled ? 'active' : ''}`}
            onClick={() => setGridSnapEnabled((v) => !v)}
            title={isFa ? 'چسبندگی به شبکه گرید (Grid Snap)' : 'Toggle Grid Snap (20px)'}
            aria-pressed={gridSnapEnabled}
            data-testid="sch-grid-snap-btn"
          >
            <Grid size={13} />
          </button>

          <button
            type="button"
            className="vc-slim-icon-btn"
            disabled={schematicDoc.nodes.length === 0}
            onClick={handleAutoLayout}
            title={t.schAutoLayout}
            aria-label={t.schAutoLayout}
            data-testid="schematic-auto-layout-btn"
          >
            <Sparkles size={13} style={{ color: '#34d399' }} />
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 2: Quick Part Search + Parts Library Drawer Trigger */}
        <div className="vc-slim-group">
          <div ref={quickSearchWrapRef} className="vc-sch-quick-search-wrap">
            <Search size={12} className="vc-sch-qs-ico" />
            <input
              type="text"
              className="vc-sch-quick-search-input"
              value={quickSearch}
              onFocus={() => setQuickSearchOpen(true)}
              onChange={(e) => {
                setQuickSearch(e.target.value);
                setQuickSearchOpen(true);
              }}
              placeholder={isFa ? 'جستجوی سریع قطعه...' : 'Quick part...'}
              data-testid="sch-topbar-quick-search"
            />
            {quickSearch && (
              <button
                type="button"
                className="vc-sch-qs-clear"
                onClick={() => {
                  setQuickSearch('');
                  setQuickSearchOpen(false);
                }}
                aria-label="Clear quick search"
              >
                <X size={11} />
              </button>
            )}
            {quickSearchOpen && quickSearchItems.length > 0 && (
              <div className="vc-sch-qs-dropdown vc-scroll" role="listbox" data-testid="sch-quick-search-results">
                {quickSearchItems.map((item) => (
                  <button
                    key={item.catalogId}
                    type="button"
                    className="vc-sch-qs-row"
                    onClick={() => {
                      handleSelectPaletteItem(item);
                      setQuickSearch('');
                      setQuickSearchOpen(false);
                    }}
                  >
                    <SchematicPaletteIcon catalogId={item.catalogId} theme={theme} ledColor={item.ledColor} />
                    <div className="vc-sch-qs-row-meta">
                      <strong>{isFa ? item.nameFa : item.nameEn}</strong>
                      <span className="eng-ltr">{item.defaultValue}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`vc-slim-btn vc-slim-cta-accent ${paletteOpen ? 'active' : ''}`}
            onClick={() => setPaletteOpen((v) => !v)}
            title={isFa ? 'بازکردن کتابخانه کامل قطعات' : 'Toggle Full Parts Library'}
            data-testid="sch-toggle-palette-btn"
          >
            <Cpu size={13} />
            <span>{isFa ? 'قطعات' : 'Parts'}</span>
          </button>

          <button
            type="button"
            className={`vc-slim-icon-btn ${tool === 'text' ? 'active' : ''}`}
            onClick={() => {
              setTool((cur) => (cur === 'text' ? 'select' : 'text'));
              setPlacingItem(null);
              setWireDraft(null);
            }}
            title={isFa ? 'افزودن متن و یادداشت روی صفحه (T)' : 'Free Text & Note Tool (T)'}
            aria-label={isFa ? 'متن (T)' : 'Text (T)'}
            aria-pressed={tool === 'text'}
            data-testid="schematic-tool-text"
          >
            <Type size={13} style={{ color: '#fbbf24' }} />
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 3: Zoom In / Out / Fit All (8% .. 300%) */}
        <div className="vc-slim-group">
          <button
            type="button"
            className="vc-slim-icon-btn"
            onClick={() => setView((v) => ({ ...v, zoom: Math.min(SCHEMATIC_MAX_ZOOM, v.zoom * 1.2) }))}
            title={isFa ? 'بزرگ‌نمایی (+)' : 'Zoom In (+)'}
            aria-label="Zoom In"
            data-testid="sch-zoom-in-btn"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            onClick={() => setView((v) => ({ ...v, zoom: Math.max(SCHEMATIC_MIN_ZOOM, v.zoom / 1.2) }))}
            title={isFa ? 'کوچک‌نمایی (−)' : 'Zoom Out (−)'}
            aria-label="Zoom Out"
            data-testid="sch-zoom-out-btn"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            onClick={() => fitViewToNodes(schematicDoc.nodes)}
            title={`${t.schZoomFit} (F)`}
            aria-label="Fit All"
            data-testid="schematic-zoom-fit-btn"
          >
            <Maximize2 size={13} />
          </button>
        </div>

        <span className="vc-slim-sep" />

        {/* GROUP 4: PSpice Simulation Run/Stop + Profile + Color Probes (V, V±, I, W) + Bias Overlays + RIGOL / DMM */}
        <div className="vc-slim-group">
          <button
            type="button"
            className={`vc-slim-btn vc-slim-run-btn ${simActive ? 'running' : ''}`}
            disabled={schematicDoc.nodes.length === 0}
            onClick={() => {
              if (simActive) stopSchematicSimulation();
              else runSchematicSimulation();
            }}
            title={simActive ? (isFa ? 'توقف شبیه‌سازی' : 'Stop Simulation') : (isFa ? 'اجرای شبیه‌سازی' : 'Run Simulation')}
            data-testid="schematic-run-sim-btn"
          >
            {simActive ? <Square size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
            <span>{simActive ? (isFa ? 'توقف' : 'Stop') : isFa ? 'اجرا' : 'Run'}</span>
          </button>

          <select
            className="vc-slim-select eng-ltr"
            value={pspiceProfile.kind}
            onChange={(e) => handleProfileChange(e.target.value as PSpiceAnalysisKind)}
            title={isFa ? 'پروفایل تحلیل مدار' : 'Circuit Analysis Profile'}
            aria-label="Circuit Analysis Profile"
            data-testid="sch-profile-select"
          >
            <option value="bias">Bias (DC)</option>
            <option value="transient">Transient</option>
            <option value="ac-sweep">AC Sweep</option>
            <option value="harmonic">Harmonic (FFT)</option>
            <option value="step">Step Response</option>
            <option value="dc-sweep">DC Sweep</option>
          </select>

          {/* Interactive OrCAD-Style Probe Markers: V | V± | I | W (Gray unattached -> Bright Yellow/Color when connected) */}
          <div className="vc-slim-probe-cluster" role="group" aria-label="Circuit Probes">
            <button
              type="button"
              className={`vc-slim-probe-btn probe-v ${tool === 'probe-v' ? 'active' : ''}`}
              onClick={() => {
                setTool((cur) => (cur === 'probe-v' ? 'select' : 'probe-v'));
                setPlacingItem(null);
                setWireDraft(null);
              }}
              title={`${t.pspiceProbeV} (V)`}
              data-testid="pspice-tool-probe-v"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 13.5 L8.5 7.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                <circle cx="2.5" cy="13.5" r="1.4" fill="currentColor" />
                <circle cx="10.8" cy="5.2" r="3.4" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.22" />
              </svg>
              <span className="eng-ltr">V</span>
            </button>
            <button
              type="button"
              className={`vc-slim-probe-btn probe-vdiff ${tool === 'probe-vdiff' ? 'active' : ''}`}
              onClick={() => {
                setTool((cur) => (cur === 'probe-vdiff' ? 'select' : 'probe-vdiff'));
                setPlacingItem(null);
                setWireDraft(null);
              }}
              title={isFa ? 'پراب ولتاژ تفاضلی (V±)' : 'Differential Voltage Probe (V±)'}
              data-testid="pspice-tool-probe-vdiff"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 13.5 L8.2 7.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="2.5" cy="13.5" r="1.35" fill="currentColor" />
                <circle cx="10.8" cy="5.2" r="3.3" stroke="currentColor" strokeWidth="1.45" fill="currentColor" fillOpacity="0.22" />
              </svg>
              <span className="eng-ltr">V±</span>
            </button>
            <button
              type="button"
              className={`vc-slim-probe-btn probe-i ${tool === 'probe-i' ? 'active' : ''}`}
              onClick={() => {
                setTool((cur) => (cur === 'probe-i' ? 'select' : 'probe-i'));
                setPlacingItem(null);
                setWireDraft(null);
              }}
              title={`${t.pspiceProbeI} (I)`}
              data-testid="pspice-tool-probe-i"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 13.5 L8.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="2.5" cy="13.5" r="1.35" fill="currentColor" />
                <rect x="7.6" y="1.8" width="6.5" height="6.5" rx="2" stroke="currentColor" strokeWidth="1.45" fill="currentColor" fillOpacity="0.22" />
              </svg>
              <span className="eng-ltr">I</span>
            </button>
            <button
              type="button"
              className={`vc-slim-probe-btn probe-w ${tool === 'probe-w' ? 'active' : ''}`}
              onClick={() => {
                setTool((cur) => (cur === 'probe-w' ? 'select' : 'probe-w'));
                setPlacingItem(null);
                setWireDraft(null);
              }}
              title={`${t.pspiceProbeW} (P)`}
              data-testid="pspice-tool-probe-w"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 13.5 L8.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="2.5" cy="13.5" r="1.35" fill="currentColor" />
                <polygon points="10.8,1.5 14.3,5.2 10.8,8.8 7.3,5.2" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.22" />
              </svg>
              <span className="eng-ltr">W</span>
            </button>
          </div>

          {/* Dedicated Full-Page Waveform Analyzer & Math Calculator Button */}
          <button
            type="button"
            className={`vc-slim-btn vc-slim-plot-btn ${schematicInstrumentView === 'analyzer' ? 'active' : ''}`}
            disabled={schematicDoc.nodes.length === 0}
            onClick={() => {
              if (schematicInstrumentView === 'analyzer') {
                closeSchematicInstrument();
              } else {
                if (!simActive) runSchematicSimulation();
                openSchematicInstrument('analyzer');
              }
            }}
            title={
              isFa
                ? 'باز کردن صفحه کامل نمودار، تحلیل شکل‌موج و ماشین‌حساب فرمول‌ها (V÷I و ...)'
                : 'Open Full-Page Waveform Analyzer & Formula Calculator (V/I, V×I, ...)'
            }
            data-testid="sch-open-pspice-plot-btn"
          >
            <Waves size={13} style={{ color: '#facc15' }} />
            <span>{isFa ? 'نمودار و تحلیل' : 'Analyzer'}</span>
            {connectedProbeCount > 0 && (
              <span className="vc-probe-count-badge eng-ltr" data-testid="sch-probe-count-badge">
                {connectedProbeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`vc-slim-btn ${schematicInstrumentView === 'scope' ? 'active' : ''}`}
            disabled={schematicDoc.nodes.length === 0}
            onClick={() => {
              if (!simActive) runSchematicSimulation();
              openSchematicInstrument('scope');
            }}
            title={t.schScopeTitle}
            data-testid="sch-open-scope-btn"
          >
            <Activity size={13} style={{ color: '#38bdf8' }} />
            <span className="eng-ltr">RIGOL</span>
          </button>

          <button
            type="button"
            className={`vc-slim-btn ${schematicInstrumentView === 'dmm' ? 'active' : ''}`}
            disabled={schematicDoc.nodes.length === 0}
            onClick={() => {
              if (!simActive) runSchematicSimulation();
              openSchematicInstrument('dmm');
            }}
            title={t.schDmmTitle}
            data-testid="sch-open-dmm-btn"
          >
            <Gauge size={13} style={{ color: '#fbbf24' }} />
            <span className="eng-ltr">DMM</span>
          </button>

          <span className="vc-slim-sep" />

          {/* 2D Display Mode Switcher: IEEE Zigzag Resistor Icon <-> Physical 2D Striped Resistor Icon */}
          <div
            className="vc-sch-visual-seg"
            role="group"
            aria-label={isFa ? 'حالت نمایش ۲بعدی' : '2D Display Mode'}
            data-testid="sch-visual-mode-toggle"
          >
            <button
              type="button"
              className={`vc-sch-visual-btn vc-sch-visual-icon-btn ${visualMode === 'ieee' ? 'active' : ''}`}
              onClick={() => setVisualMode('ieee')}
              title={isFa ? 'نمای شماتیک استاندارد (IEEE)' : 'Standard IEEE Schematic Symbols'}
              aria-label={isFa ? 'شماتیک استاندارد IEEE' : 'Standard IEEE Schematic'}
              data-testid="sch-mode-ieee"
            >
              <svg width="24" height="14" viewBox="0 0 28 14" fill="none" aria-hidden="true">
                <path
                  d="M1.5 7 H6 L8 3 L11 11 L14 3 L17 11 L20 3 L22 7 H26.5"
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className={`vc-sch-visual-btn vc-sch-visual-icon-btn ${visualMode === 'physical' ? 'active' : ''}`}
              onClick={() => setVisualMode('physical')}
              title={isFa ? 'نمای فیزیکی ۲بعدی قطعات' : '2D Physical Component View'}
              aria-label={isFa ? 'نمای فیزیکی ۲بعدی' : '2D Physical Component View'}
              data-testid="sch-mode-physical"
            >
              <svg width="24" height="14" viewBox="0 0 28 14" fill="none" aria-hidden="true">
                <line x1="1.5" y1="7" x2="6" y2="7" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
                <line x1="22" y1="7" x2="26.5" y2="7" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
                <rect x="6" y="3" width="16" height="8" rx="3" fill="#d6b482" stroke="#926c3b" strokeWidth="1" />
                <rect x="8.6" y="3.3" width="1.9" height="7.4" fill="#b91c1c" />
                <rect x="11.6" y="3.3" width="1.9" height="7.4" fill="#18181b" />
                <rect x="14.6" y="3.3" width="1.9" height="7.4" fill="#dc2626" />
                <rect x="18.2" y="3.3" width="1.6" height="7.4" fill="#f59e0b" />
              </svg>
            </button>
          </div>
        </div>

        </div>
        {topbarOverflow.right && (
          <button
            type="button"
            className="vc-slim-scroll-btn"
            onClick={() => topbarScrollRef.current?.scrollBy({ left: isFa ? -180 : 180, behavior: 'smooth' })}
            aria-label={isFa ? 'اسکرول بیشتر نوار ابزار' : 'Scroll toolbar right'}
          >
            {isFa ? <ChevronLeft size={13} /> : <ChevronRight size={13} />}
          </button>
        )}

        {/* END: Back to 3D, Hotkeys, Theme, Lang (pinned, never clipped offscreen!) */}
        <div className="vc-slim-group vc-slim-end-group">
          <button
            type="button"
            className="vc-slim-btn"
            onClick={() => exitSchematicMode()}
            title={isFa ? 'بازگشت به بردبورد سه‌بعدی' : 'Back to 3D Workbench'}
            data-testid="schematic-back-to-3d-btn"
          >
            <span className="eng-ltr">3D</span>
          </button>
          <button
            type="button"
            className={`vc-slim-icon-btn ${hotkeysOpen ? 'active' : ''}`}
            onClick={() => setHotkeysOpen((v) => !v)}
            title={`${t.schHotkeysTitle} (?)`}
            aria-label="Hotkeys"
          >
            <Keyboard size={12.5} />
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? t.themeLight : t.themeDark}
            aria-label="Toggle Theme"
            data-testid="schematic-theme-toggle"
          >
            {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}
          </button>
          <button
            type="button"
            className="vc-slim-icon-btn eng-ltr"
            style={{ width: 'auto', paddingInline: 5, fontSize: 10, fontWeight: 800 }}
            onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
            data-testid="schematic-lang-toggle"
          >
            {lang === 'fa' ? 'EN' : 'FA'}
          </button>
        </div>
      </header>

      {/* ==================== MAIN WORKSPACE BODY ==================== */}
      <div className="vc-sch-workspace">
        {/* ORCAD-STYLE VERTICAL "QUICK ESSENTIALS" BAR (1-Click Select, Wire, GND, DC, AC, 9V, RIGOL, DMM, R, C) */}
        <aside
          className="vc-sch-essentials-rail vc-scroll"
          aria-label={isFa ? 'قطعات مهم و ابزار سریع' : 'Quick Essentials'}
          data-testid="sch-quick-essentials-rail"
        >
          <button
            type="button"
            className={`vc-sch-ess-btn ${tool === 'select' && !placingItem ? 'active' : ''}`}
            onClick={() => {
              setTool('select');
              setPlacingItem(null);
              setWireDraft(null);
            }}
            title={`${t.schToolSelect} (S)`}
            data-testid="schematic-tool-select"
          >
            <MousePointer2 size={14} />
            <span>{isFa ? 'انتخاب' : 'Select'}</span>
          </button>

          <button
            type="button"
            className={`vc-sch-ess-btn ${tool === 'wire' ? 'active' : ''}`}
            onClick={() => {
              setTool((cur) => (cur === 'wire' ? 'select' : 'wire'));
              setPlacingItem(null);
              setWireDraft(null);
            }}
            title={`${t.schToolWire} (W)`}
            data-testid="schematic-tool-wire"
          >
            <Cable size={14} style={{ color: '#38bdf8' }} />
            <span>{isFa ? 'سیم (W)' : 'Wire'}</span>
          </button>

          <button
            type="button"
            className={`vc-sch-ess-btn ${tool === 'text' ? 'active' : ''}`}
            onClick={() => {
              setTool((cur) => (cur === 'text' ? 'select' : 'text'));
              setPlacingItem(null);
              setWireDraft(null);
            }}
            title={isFa ? 'متن و یادداشت آزاد (T)' : 'Text Note (T)'}
            data-testid="sch-ess-text"
          >
            <Type size={14} style={{ color: '#fbbf24' }} />
            <span>{isFa ? 'متن (T)' : 'Text'}</span>
          </button>

          <div className="vc-sch-ess-sep" />

          {quickEssentials.map((ess) => {
            const isAct = placingItem?.catalogId === ess.item.catalogId;
            return (
              <button
                key={ess.id}
                type="button"
                className={`vc-sch-ess-btn ${isAct ? 'active' : ''}`}
                onClick={() => handleSelectPaletteItem(ess.item)}
                onDoubleClick={() => handleQuickInsertCenter(ess.item)}
                title={isFa ? ess.labelFa : ess.labelEn}
                data-testid={`sch-ess-${ess.id}`}
              >
                {ess.id === 'bat-box-dc' ? (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ color: ess.accent }}>
                    <line x1="8" y1="1.5" x2="8" y2="5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <line x1="3.5" y1="5.5" x2="12.5" y2="5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    <line x1="5.5" y1="9.2" x2="10.5" y2="9.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    <line x1="8" y1="9.2" x2="8" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : ess.id === 'gnd' ? (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ color: ess.accent }}>
                    <line x1="8" y1="2" x2="8" y2="8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    <line x1="2.5" y1="8" x2="13.5" y2="8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                    <line x1="4.5" y1="11" x2="11.5" y2="11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    <line x1="6.5" y1="13.8" x2="9.5" y2="13.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : ess.id === 'res-quick' ? (
                  <svg width="15" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true" style={{ color: ess.accent }}>
                    <path
                      d="M1 7 H4 L5.5 3 L7.5 11 L9.5 3 L11.5 11 L13.5 3 L14.8 7 H17"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : ess.id === 'cap-quick' ? (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ color: ess.accent }}>
                    <line x1="1.5" y1="8" x2="6.4" y2="8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    <line x1="6.4" y1="3.2" x2="6.4" y2="12.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    <line x1="9.6" y1="3.2" x2="9.6" y2="12.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    <line x1="9.6" y1="8" x2="14.5" y2="8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : ess.id === 'ac-src' ? (
                  <Waves size={14} style={{ color: ess.accent }} />
                ) : ess.id === 'dc-psu' ? (
                  <Zap size={14} style={{ color: ess.accent }} />
                ) : ess.id === 'rigol' ? (
                  <Activity size={14} style={{ color: ess.accent }} />
                ) : (
                  <Gauge size={14} style={{ color: ess.accent }} />
                )}
                <span className="eng-ltr">{ess.short}</span>
              </button>
            );
          })}
        </aside>

        {/* LEFT / START DOCK: TOGGLEABLE CATEGORIZED IEEE SYMBOL PALETTE */}
        {paletteOpen && (
          <aside className="vc-sch-palette" aria-label={t.schPaletteTitle} data-testid="schematic-palette">
            <div className="vc-sch-palette-head">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {t.schPaletteTitle}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="vc-btn vc-btn-bbx-cta"
                    style={{ height: 24, paddingInline: 7, fontSize: 10 }}
                    onClick={() => openBlackBoxModal()}
                    title={t.bbxModalTitle}
                    data-testid="sch-open-bbx-packager-btn"
                  >
                    <PackagePlus size={11} />
                    <span>{lang === 'fa' ? 'بلک‌باکس' : 'Black Box'}</span>
                  </button>
                  <button
                    type="button"
                    className="vc-pcb-lib-close"
                    onClick={() => setPaletteOpen(false)}
                    title={lang === 'fa' ? 'بستن پنل قطعات' : 'Close Parts Panel'}
                    aria-label="Close Parts Panel"
                    data-testid="sch-palette-close-btn"
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            <div className="vc-sch-search-wrap">
              <Search size={13} className="vc-sch-search-icon" />
              <input
                type="text"
                className="vc-sch-search-input"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                placeholder={t.schPaletteSearch}
                data-testid="schematic-palette-search"
              />
              {paletteSearch && (
                <button
                  type="button"
                  className="vc-btn vc-btn-icon"
                  style={{ width: 18, height: 18, position: 'absolute', insetInlineEnd: 4 }}
                  onClick={() => setPaletteSearch('')}
                  aria-label="Clear search"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>

          <div className="vc-sch-palette-body vc-scroll">
            {(
              [
                {
                  key: 'sources' as const,
                  title: lang === 'fa' ? 'منابع و تجهیزات' : 'Sources & Instruments',
                  accent: 'var(--emerald)',
                  items: groupedPalette.sources,
                },
                {
                  key: 'electronics' as const,
                  title: lang === 'fa' ? 'قطعات الکترونیکی' : 'Electronic Components',
                  accent: 'var(--accent)',
                  items: groupedPalette.electronics,
                },
                {
                  key: 'logic' as const,
                  title: lang === 'fa' ? 'گیت‌ها و آی‌سی‌های منطقی' : 'Logic Gates & Digital ICs',
                  accent: '#a78bfa',
                  items: groupedPalette.logic,
                },
                {
                  key: 'iot' as const,
                  title: lang === 'fa' ? 'میکروکنترلر و ماژول‌ها' : 'MCU & Smart Modules',
                  accent: '#f59e0b',
                  items: groupedPalette.iot,
                },
                {
                  key: 'blackbox' as const,
                  title: lang === 'fa' ? 'بلک‌باکس‌های من' : 'My Black Boxes',
                  accent: '#8b5cf6',
                  items: groupedPalette.blackbox,
                },
              ]
            ).map((grp) => {
              if (grp.items.length === 0 && grp.key !== 'blackbox') return null;
              const isOpen = paletteSearch.trim().length > 0 || expandedPaletteGroups[grp.key];
              return (
                <div key={grp.key} className={`vc-sch-palette-group ${isOpen ? 'open' : 'collapsed'}`}>
                  <button
                    type="button"
                    className="vc-sch-palette-accordion-btn"
                    onClick={() =>
                      setExpandedPaletteGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))
                    }
                    aria-expanded={isOpen}
                    data-testid={`sch-palette-group-${grp.key}`}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                      {isOpen ? (
                        <ChevronDown size={13} style={{ flexShrink: 0, color: grp.accent }} />
                      ) : lang === 'fa' ? (
                        <ChevronLeft size={13} style={{ flexShrink: 0, color: grp.accent }} />
                      ) : (
                        <ChevronRight size={13} style={{ flexShrink: 0, color: grp.accent }} />
                      )}
                      {grp.key === 'logic' ? (
                        <Binary size={12} style={{ color: grp.accent, flexShrink: 0 }} />
                      ) : grp.key === 'iot' ? (
                        <Cpu size={12} style={{ color: grp.accent, flexShrink: 0 }} />
                      ) : grp.key === 'blackbox' ? (
                        <PackagePlus size={12} style={{ color: grp.accent, flexShrink: 0 }} />
                      ) : grp.key === 'sources' ? (
                        <Zap size={12} style={{ color: grp.accent, flexShrink: 0 }} />
                      ) : null}
                      <span className="vc-sch-palette-group-label">{grp.title}</span>
                    </span>
                    <span className="vc-cat-count eng-ltr">{grp.items.length}</span>
                  </button>
                  {isOpen && grp.items.length === 0 && grp.key === 'blackbox' && (
                    <div style={{ padding: '8px 6px', textAlign: 'center', fontSize: 10.5, color: 'var(--text-muted)' }}>
                      {lang === 'fa'
                        ? 'هنوز بلک‌باکسی ذخیره نشده است.'
                        : 'No saved Black Boxes yet.'}
                    </div>
                  )}
                  {isOpen && grp.items.length > 0 && (
                    <div className="vc-sch-palette-grid">
                      {grp.items.map((item) => {
                        const isActive = placingItem?.catalogId === item.catalogId;
                        return (
                          <button
                            key={item.catalogId}
                            type="button"
                            className={`vc-sch-palette-item ${isActive ? 'active' : ''}`}
                            onClick={() => handleSelectPaletteItem(item)}
                            onDoubleClick={() => handleQuickInsertCenter(item)}
                            title={lang === 'fa' ? item.nameFa : item.nameEn}
                            data-testid={`sch-palette-${item.catalogId}`}
                          >
                            <SchematicPaletteIcon
                              catalogId={item.catalogId}
                              theme={theme}
                              ledColor={item.ledColor}
                            />
                            <div className="vc-sch-palette-item-text">
                              <span className="vc-sch-palette-item-name">
                                {lang === 'fa' ? item.nameFa : item.nameEn}
                              </span>
                              <span className="vc-sch-palette-item-val eng-ltr">
                                {item.defaultValue}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
        )}

        {/* FULL-HEIGHT INTERACTIVE SVG SCHEMATIC CANVAS (Instruments open as spacious dedicated modals!) */}
        <div className="vc-sch-canvas-stage">
          <svg
            ref={svgRef}
            className="vc-sch-svg eng-ltr"
            direction="ltr"
            viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
            style={{
              direction: 'ltr',
              unicodeBidi: 'isolate',
              cursor:
                movingTarget
                  ? 'grabbing'
                  : tool === 'text'
                    ? 'text'
                    : placingItem || tool !== 'select'
                      ? 'crosshair'
                      : 'default',
            }}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onMouseLeave={() => {
              setHoverProbe(null);
              setWireSnap(null);
            }}
            onContextMenu={(e) => handleSchematicRightClick(e, { kind: 'canvas' })}
            data-zoom={Math.round(view.zoom * 100)}
            data-testid="schematic-canvas"
          >
            <defs>
              <pattern
                id="vc-sch-grid-minor"
                width={SCHEMATIC_GRID}
                height={SCHEMATIC_GRID}
                patternUnits="userSpaceOnUse"
              >
                <path
                  d={`M ${SCHEMATIC_GRID} 0 L 0 0 0 ${SCHEMATIC_GRID}`}
                  fill="none"
                  stroke={theme === 'dark' ? 'rgba(56, 189, 248, 0.08)' : 'rgba(16, 128, 88, 0.11)'}
                  strokeWidth={0.8}
                />
              </pattern>
              <pattern
                id="vc-sch-grid-major"
                width={SCHEMATIC_GRID * 5}
                height={SCHEMATIC_GRID * 5}
                patternUnits="userSpaceOnUse"
              >
                <rect width={SCHEMATIC_GRID * 5} height={SCHEMATIC_GRID * 5} fill="url(#vc-sch-grid-minor)" />
                <path
                  d={`M ${SCHEMATIC_GRID * 5} 0 L 0 0 0 ${SCHEMATIC_GRID * 5}`}
                  fill="none"
                  stroke={theme === 'dark' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(180, 125, 45, 0.22)'}
                  strokeWidth={1.1}
                />
              </pattern>
            </defs>

            {/* Infinite Blueprint / Millimeter Graph Paper Background */}
            <rect
              x={vbX - 2000}
              y={vbY - 2000}
              width={vbW + 4000}
              height={vbH + 4000}
              fill="url(#vc-sch-grid-major)"
            />

            {/* Orthogonal Wires Layer — Click-Anywhere Probing & Free-Form T-Junction Wiring */}
            <g data-testid="schematic-wires-layer">
              {renderedWires.map(({ wire, pointsStr }) => {
                const isSel = wire.id === selectedWireId;
                const stroke = resolveWireStroke(wire, isSel, theme);
                const isWireTool = tool === 'wire' || Boolean(wireDraft);
                return (
                  <g
                    key={wire.id}
                    style={{ cursor: activeProbeMode || isWireTool ? 'crosshair' : 'pointer' }}
                    onPointerDown={(e) => {
                      // In Wire Mode, let the click bubble to `<svg>` unified free-form T-junction handler!
                      if (e.button === 0 && !placingItem && !isWireTool) {
                        e.stopPropagation();
                      }
                    }}
                    onMouseMove={(e) => {
                      if (!activeProbeMode) return;
                      const pt = clientToWorld(e.clientX, e.clientY);
                      const info = getWireProbePreview(wire, activeProbeMode);
                      setHoverProbe({ x: pt.x, y: pt.y, text: info.text, color: info.color });
                    }}
                    onMouseLeave={() => {
                      if (activeProbeMode) setHoverProbe(null);
                    }}
                    onClick={(e) => {
                      if (isWireTool) return;
                      e.stopPropagation();
                      if (activeProbeMode) {
                        const pt = clientToWorld(e.clientX, e.clientY);
                        plantWireProbe(wire, activeProbeMode, Math.round(pt.x), Math.round(pt.y));
                        return;
                      }
                      clearAllSelections();
                      setSelectedWireId(wire.id);
                    }}
                    onContextMenu={(e) => handleSchematicRightClick(e, { kind: 'wire', wire })}
                    data-testid={`sch-wire-${wire.id}`}
                  >
                    <polyline
                      points={pointsStr}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={13}
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={pointsStr}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSel ? 2.9 : 1.95}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}

              {/* Cohesive Tiny Filled Junction Dots at Real >=3-Branch T-Junctions */}
              {junctionPoints.map((pt, idx) => (
                <circle
                  key={`j-${idx}-${pt.x}-${pt.y}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={2.9}
                  fill={pal.emerald}
                  stroke={pal.fill}
                  strokeWidth={0.9}
                  pointerEvents="none"
                  data-testid="sch-junction-dot"
                />
              ))}

              {/* Active Manhattan Free-Form Preview Wire */}
              {previewWirePoints && (
                <polyline
                  points={previewWirePoints}
                  fill="none"
                  stroke={pal.amber}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* Subtle Magnetic Snap Crosshair STRICTLY under Cursor while Wiring (NO permanent circles!) */}
              {(tool === 'wire' || Boolean(wireDraft)) && wireSnap && wireSnap.kind !== 'grid' && (
                <g
                  transform={`translate(${wireSnap.x}, ${wireSnap.y})`}
                  pointerEvents="none"
                  data-testid="wire-snap-cursor"
                  data-snap-kind={wireSnap.kind}
                >
                  <rect
                    x={-4.5}
                    y={-4.5}
                    width={9}
                    height={9}
                    rx={1.5}
                    fill="none"
                    stroke={wireSnap.kind === 'wire' ? pal.amber : pal.emerald}
                    strokeWidth={1.5}
                  />
                  <path
                    d="M -7 0 L 7 0 M 0 -7 L 0 7"
                    stroke={wireSnap.kind === 'wire' ? pal.amber : pal.emerald}
                    strokeWidth={1.1}
                  />
                </g>
              )}
            </g>

            {/* Schematic Symbol Nodes Layer */}
            <g data-testid="schematic-nodes-layer" data-visual-mode={visualMode}>
              {schematicDoc.nodes.map((node) => (
                <SchematicSymbolSvg
                  key={node.id}
                  node={node}
                  theme={theme}
                  visualMode={visualMode}
                  selected={node.id === selectedNodeId}
                  wireMode={tool === 'wire' || Boolean(wireDraft)}
                  probeMode={activeProbeMode}
                  hoveredPinKey={hoveredPin?.key ?? null}
                  activeWireStartKey={
                    wireDraft?.fromNodeId && wireDraft.fromPinId
                      ? makeSchematicPinKey(wireDraft.fromNodeId, wireDraft.fromPinId)
                      : null
                  }
                  connectedPinKeys={connectedPinKeys}
                  ledBrightness={schematicSim?.ledBrightnessByNode[node.id] ?? 0}
                  burned={schematicSim?.burnedByNode?.[node.id] ?? false}
                  isEditingValue={inlineEdit?.nodeId === node.id}
                  labelSelected={selectedLabelNodeId === node.id}
                  labelPlacement={smartLabelByNodeId.get(node.id)}
                  onPointerDownNode={handlePointerDownNode}
                  onPointerDownLabel={handlePointerDownLabel}
                  onContextMenuLabel={(e, targetNode) =>
                    handleSchematicRightClick(e, { kind: 'label', node: targetNode })
                  }
                  onDoubleClickNode={handleDoubleClickNode}
                  onDoubleClickValue={handleDoubleClickValue}
                  onContextMenuNode={(e, targetNode) =>
                    handleSchematicRightClick(e, { kind: 'node', node: targetNode })
                  }
                  onHoverNode={handleHoverNode}
                  onClickPin={handleClickPin}
                  onHoverPin={(key, label) => {
                    setHoveredPin(key && label ? { key, label } : null);
                    if (!key) {
                      if (activeProbeMode) setHoverProbe(null);
                      return;
                    }
                    if (activeProbeMode === 'voltage') {
                      const wp = getSchematicPinWorldPos(node, key.slice(node.id.length + 1), visualMode);
                      const isFloat = Boolean(schematicSim?.floatingPinKeys?.[key]);
                      const v = schematicSim?.nodeVoltagesByPin[key];
                      const netName = schematicSim?.netNamesByPin[key] ?? label ?? '';
                      const txt = isFloat
                        ? 'OPEN'
                        : typeof v === 'number' && Number.isFinite(v) && !(hasAcSource && Math.abs(v) < 1e-4)
                          ? formatVoltagePill(v)
                          : `V(${netName})`;
                      if (wp) setHoverProbe({ x: wp.x, y: wp.y, text: txt, color: '#facc15' });
                    }
                  }}
                />
              ))}

              {/* Active Placement Ghost Symbol */}
              {ghostNode && (
                <g pointerEvents="none">
                  <SchematicSymbolSvg
                    node={ghostNode}
                    theme={theme}
                    visualMode={visualMode}
                    selected={false}
                    wireMode={false}
                    hoveredPinKey={null}
                    activeWireStartKey={null}
                    isGhost={true}
                  />
                </g>
              )}
            </g>

            {/* Sleek Miniature Individually Dismissible V / I / W Bias Badges Layer (15px tall) */}
            {biasBadges.length > 0 && (
              <g data-testid="schematic-bias-layer">
                {biasBadges.map((b) => {
                  const isSel = selectedBiasId === b.id;
                  const pillW = Math.max(46, b.text.length * 5.4 + 18);
                  const halfW = pillW / 2;
                  return (
                    <g
                      key={b.id}
                      className={`vc-sch-bias-badge ${isSel ? 'selected' : ''}`}
                      transform={`translate(${b.x}, ${b.y})`}
                      style={{ cursor: 'pointer' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        clearAllSelections();
                        setSelectedBiasId(b.id);
                      }}
                      data-testid={`bias-badge-${b.id}`}
                    >
                      <rect
                        x={-halfW}
                        y={-7.5}
                        width={pillW}
                        height={15}
                        rx={7.5}
                        fill={theme === 'dark' ? b.bgDark : b.bgLight}
                        stroke={b.color}
                        strokeWidth={isSel ? 1.5 : 0.95}
                      />
                      <text
                        x={-4.5}
                        y={2.7}
                        textAnchor="middle"
                        fontSize="8.4"
                        fontWeight="700"
                        fill={b.color}
                        style={{
                          fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
                          direction: 'ltr',
                          unicodeBidi: 'isolate',
                        }}
                      >
                        {b.text}
                      </text>
                      {/* Subtle clickable mini × delete button */}
                      <g
                        className="vc-sch-badge-x"
                        transform={`translate(${halfW - 7.2}, 0)`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          dismissSchematicBiasBadge(b.id);
                          if (selectedBiasId === b.id) setSelectedBiasId(null);
                        }}
                        data-testid={`bias-dismiss-${b.id}`}
                      >
                        <title>{t.pspiceDeleteBadge}</title>
                        <circle cx={0} cy={0} r={4.8} fill={theme === 'dark' ? '#1e293b' : '#e2e8f0'} stroke={b.color} strokeWidth={0.75} />
                        <path d="M -1.9 -1.9 L 1.9 1.9 M 1.9 -1.9 L -1.9 1.9" stroke={b.color} strokeWidth={1.15} strokeLinecap="round" />
                      </g>
                    </g>
                  );
                })}
              </g>
            )}

            {/* OrCAD-Style Interactive Probe Markers Layer (GRAY when unattached -> BRIGHT YELLOW/COLOR when connected, draggable!) */}
            {resolvedProbes.length > 0 && (
              <g data-testid="schematic-probes-layer">
                {resolvedProbes.map(
                  ({
                    probe,
                    px,
                    py,
                    pinSide,
                    liveVal,
                    isConnected,
                    effectiveColor,
                  }: {
                    probe: SchematicProbeMarker;
                    px: number;
                    py: number;
                    pinSide: 'left' | 'right' | 'top' | 'bottom';
                    liveVal: string;
                    isConnected: boolean;
                    effectiveColor: string;
                  }) => {
                    const isSel = selectedProbeId === probe.id;
                    const symChar =
                      probe.kind === 'voltage-diff'
                        ? 'V±'
                        : probe.kind === 'current'
                          ? 'I'
                          : probe.kind === 'power'
                            ? 'W'
                            : 'V';
                    const displayLabel = isConnected
                      ? liveVal || probe.label
                      : isFa
                        ? 'آزاد'
                        : 'NC';
                    const headR = 7.5;
                    const pillW = Math.max(42, displayLabel.length * 5.6 + 22);
                    const tiltLeft = pinSide === 'left';
                    const headX = tiltLeft ? -11 : 11;
                    const headY = -14;
                    const pillTx = tiltLeft ? headX - headR - pillW - 2 : headX + headR + 2;
                    return (
                      <g
                        key={probe.id}
                        className={`vc-sch-probe-marker ${isSel ? 'selected' : ''} ${isConnected ? 'connected' : 'unattached'}`}
                        transform={`translate(${px}, ${py})`}
                        style={{ cursor: 'grab' }}
                        onPointerDown={(e) => {
                          if (movingTarget) {
                            if (e.button === 0) {
                              e.stopPropagation();
                              setMovingTarget(null);
                            }
                            return;
                          }
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          clearAllSelections();
                          setSelectedProbeId(probe.id);
                          dragRef.current = {
                            kind: 'probe',
                            probeId: probe.id,
                            probeKind: probe.kind,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            moved: false,
                          };
                          svgRef.current?.setPointerCapture?.(e.pointerId);
                        }}
                        onContextMenu={(e) =>
                          handleSchematicRightClick(e, { kind: 'probe', probe })
                        }
                        data-probe-label={probe.label}
                        data-probe-attached={isConnected ? 'true' : 'false'}
                        data-probe-color={effectiveColor}
                        data-testid={`probe-marker-${probe.id}`}
                      >
                        <title>
                          {isConnected
                            ? liveVal
                              ? `${probe.label} = ${liveVal}`
                              : probe.label
                            : isFa
                              ? 'پراب متصل نیست — روی سیم یا پایه بکشید تا روشن شود'
                              : 'Unattached probe — drag onto a wire or pin to connect'}
                        </title>
                        {/* Paired (−) badge for Differential V± Probe */}
                        {probe.kind === 'voltage-diff' &&
                          typeof probe.refX === 'number' &&
                          typeof probe.refY === 'number' && (
                            <g>
                              <line
                                x1={0}
                                y1={0}
                                x2={probe.refX - px}
                                y2={probe.refY - py}
                                stroke={effectiveColor}
                                strokeWidth={1.35}
                                strokeDasharray="4 3"
                                opacity={0.85}
                                pointerEvents="none"
                              />
                              <g
                                transform={`translate(${probe.refX - px}, ${probe.refY - py})`}
                                style={{ cursor: 'pointer' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  clearAllSelections();
                                  setSelectedProbeId(probe.id);
                                }}
                                data-testid={`probe-diff-neg-${probe.id}`}
                              >
                                <circle
                                  cx={0}
                                  cy={0}
                                  r={3.4}
                                  fill="#070c14"
                                  stroke={effectiveColor}
                                  strokeWidth={1.7}
                                />
                                <line x1={0} y1={0} x2={8} y2={-11} stroke={effectiveColor} strokeWidth={1.6} strokeLinecap="round" />
                                <g transform="translate(8, -16)">
                                  <rect
                                    x={0}
                                    y={-6.5}
                                    width={28}
                                    height={13}
                                    rx={6.5}
                                    fill={theme === 'dark' ? '#0b1424' : '#ffffff'}
                                    stroke={effectiveColor}
                                    strokeWidth={isSel ? 1.55 : 1.05}
                                  />
                                  <text
                                    x={6}
                                    y={2.5}
                                    fontSize="8.5"
                                    fontWeight="800"
                                    fill={effectiveColor}
                                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace" }}
                                  >
                                    V−
                                  </text>
                                  <g
                                    className="vc-sch-badge-x"
                                    transform="translate(21.5, 0)"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveProbeWithCheck(probe, 'neg');
                                    }}
                                    data-testid={`probe-remove-neg-${probe.id}`}
                                  >
                                    <title>{isFa ? 'حذف جفت پراب تفاضلی V±' : 'Delete differential V± probe pair'}</title>
                                    <circle cx={0} cy={0} r={4.5} fill={theme === 'dark' ? '#1e293b' : '#e2e8f0'} stroke={effectiveColor} strokeWidth={0.7} />
                                    <path d="M -1.7 -1.7 L 1.7 1.7 M 1.7 -1.7 L -1.7 1.7" stroke={effectiveColor} strokeWidth={1.1} strokeLinecap="round" />
                                  </g>
                                </g>
                              </g>
                            </g>
                          )}

                        {/* Contact Point Halo (glows bright yellow/color when connected, dashed gray when unattached) */}
                        {isConnected ? (
                          <circle
                            cx={0}
                            cy={0}
                            r={6.2}
                            fill={effectiveColor}
                            fillOpacity={0.22}
                            stroke={effectiveColor}
                            strokeWidth={1}
                            strokeOpacity={0.75}
                          />
                        ) : (
                          <circle
                            cx={0}
                            cy={0}
                            r={5.2}
                            fill="none"
                            stroke="#94a3b8"
                            strokeWidth={1}
                            strokeDasharray="2.5 2"
                            opacity={0.7}
                          />
                        )}
                        <circle
                          cx={0}
                          cy={0}
                          r={2.9}
                          fill={effectiveColor}
                          stroke="#070c14"
                          strokeWidth={1.05}
                        />

                        {/* Angled Probe Needle + OrCAD Circular Probe Head */}
                        <line
                          x1={0}
                          y1={0}
                          x2={headX}
                          y2={headY}
                          stroke={effectiveColor}
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                        <circle
                          cx={headX}
                          cy={headY}
                          r={headR}
                          fill={isConnected ? effectiveColor : theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                          stroke={isSel ? '#ffffff' : effectiveColor}
                          strokeWidth={isSel ? 1.8 : 1.35}
                        />
                        <text
                          x={headX}
                          y={headY + 3}
                          textAnchor="middle"
                          fontSize={symChar.length > 1 ? '7.2' : '8.8'}
                          fontWeight="900"
                          fill={isConnected ? '#070c14' : '#94a3b8'}
                          style={{ fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace", pointerEvents: 'none' }}
                        >
                          {symChar}
                        </text>

                        {/* Compact Live Readout Pill next to Probe Head */}
                        <g transform={`translate(${pillTx}, ${headY})`}>
                          <rect
                            x={0}
                            y={-7.5}
                            width={pillW}
                            height={15}
                            rx={7.5}
                            fill={theme === 'dark' ? '#0b1424' : '#ffffff'}
                            stroke={effectiveColor}
                            strokeWidth={isSel ? 1.6 : 1.05}
                            strokeDasharray={isConnected ? undefined : '3 2'}
                          />
                          <text
                            x={6.5}
                            y={2.8}
                            fontSize="8.4"
                            fontWeight="700"
                            fill={effectiveColor}
                            style={{
                              fontFamily: isConnected
                                ? "'JetBrains Mono', ui-monospace, Menlo, monospace"
                                : 'inherit',
                              direction: isConnected ? 'ltr' : undefined,
                              unicodeBidi: 'isolate',
                            }}
                          >
                            {displayLabel}
                          </text>
                          <g
                            className="vc-sch-badge-x"
                            transform={`translate(${pillW - 7.5}, 0)`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveProbeWithCheck(probe, 'pos');
                            }}
                            data-testid={`probe-remove-${probe.id}`}
                          >
                            <title>{t.pspiceDeleteProbe}</title>
                            <circle cx={0} cy={0} r={4.8} fill={theme === 'dark' ? '#1e293b' : '#e2e8f0'} stroke={effectiveColor} strokeWidth={0.75} />
                            <path d="M -1.8 -1.8 L 1.8 1.8 M 1.8 -1.8 L -1.8 1.8" stroke={effectiveColor} strokeWidth={1.15} strokeLinecap="round" />
                          </g>
                        </g>
                      </g>
                    );
                  }
                )}
              </g>
            )}

            {/* Live Cursor-Following Physical Probe Marker: GRAY (#94a3b8) over empty space -> BRIGHT YELLOW/COLOR on contact! */}
            {activeProbeMode && (() => {
              const snapped = Boolean(hoverProbe);
              const gx = hoverProbe ? hoverProbe.x : cursorWorld.x;
              const gy = hoverProbe ? hoverProbe.y : cursorWorld.y;
              const ghostColor = snapped ? hoverProbe!.color : '#94a3b8';
              const symChar =
                activeProbeMode === 'voltage-diff'
                  ? 'V±'
                  : activeProbeMode === 'current'
                    ? 'I'
                    : activeProbeMode === 'power'
                      ? 'W'
                      : 'V';
              const badgeTxt = snapped
                ? hoverProbe!.text
                : isFa
                  ? 'متصل نیست'
                  : 'Unattached';
              const pillW = Math.max(46, badgeTxt.length * 5.8 + 14);
              return (
                <g
                  transform={`translate(${gx}, ${gy})`}
                  pointerEvents="none"
                  data-testid="probe-cursor-ghost"
                  data-probe-snapped={snapped ? 'true' : 'false'}
                  data-probe-color={ghostColor}
                >
                  {snapped ? (
                    <circle
                      cx={0}
                      cy={0}
                      r={7.2}
                      fill={ghostColor}
                      fillOpacity={0.26}
                      stroke={ghostColor}
                      strokeWidth={1.3}
                    />
                  ) : (
                    <circle
                      cx={0}
                      cy={0}
                      r={5}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={1}
                      strokeDasharray="2.5 2"
                      opacity={0.75}
                    />
                  )}
                  <circle cx={0} cy={0} r={2.8} fill={ghostColor} stroke="#070c14" strokeWidth={1} />
                  <line x1={0} y1={0} x2={11} y2={-14} stroke={ghostColor} strokeWidth={2} strokeLinecap="round" />
                  <circle
                    cx={11}
                    cy={-14}
                    r={7.5}
                    fill={snapped ? ghostColor : theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                    stroke={ghostColor}
                    strokeWidth={1.4}
                  />
                  <text
                    x={11}
                    y={-11}
                    textAnchor="middle"
                    fontSize={symChar.length > 1 ? '7.2' : '8.8'}
                    fontWeight="900"
                    fill={snapped ? '#070c14' : '#94a3b8'}
                    style={{ fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace" }}
                  >
                    {symChar}
                  </text>
                  <g transform="translate(21, -14)" data-testid="probe-hover-readout">
                    <rect
                      x={0}
                      y={-8}
                      width={pillW}
                      height={16}
                      rx={8}
                      fill={theme === 'dark' ? 'rgba(9, 16, 28, 0.94)' : 'rgba(255, 255, 255, 0.96)'}
                      stroke={ghostColor}
                      strokeWidth={1.2}
                      strokeDasharray={snapped ? undefined : '3 2'}
                    />
                    <text
                      x={7}
                      y={2.9}
                      fontSize="8.6"
                      fontWeight="800"
                      fill={ghostColor}
                      style={{
                        fontFamily: snapped ? "'JetBrains Mono', ui-monospace, Menlo, monospace" : 'inherit',
                        direction: snapped ? 'ltr' : undefined,
                        unicodeBidi: 'isolate',
                      }}
                    >
                      {badgeTxt}
                    </text>
                  </g>
                </g>
              );
            })()}
            {/* Pending Differential Probe (+) Anchor Target */}
            {diffProbeAnchor && tool === 'probe-vdiff' && (
              <g pointerEvents="none" data-testid="diff-probe-anchor-indicator">
                <line
                  x1={diffProbeAnchor.x}
                  y1={diffProbeAnchor.y}
                  x2={cursorWorld.x}
                  y2={cursorWorld.y}
                  stroke="#38bdf8"
                  strokeWidth={1.35}
                  strokeDasharray="5 3"
                />
                <circle
                  cx={diffProbeAnchor.x}
                  cy={diffProbeAnchor.y}
                  r={4.2}
                  fill="#38bdf8"
                  stroke="#070c14"
                  strokeWidth={1.2}
                />
                <text
                  x={diffProbeAnchor.x + 7}
                  y={diffProbeAnchor.y - 4}
                  fontSize="9"
                  fontWeight="800"
                  fill="#38bdf8"
                >
                  +
                </text>
              </g>
            )}
            {/* Free-Form User Text Annotations & Engineering Notes Layer */}
            {(schematicDoc.annotations?.length ?? 0) > 0 && (
              <g data-testid="schematic-annotations-layer">
                {(schematicDoc.annotations ?? []).map((ann) => {
                  // Hide static SVG text while actively editing this exact annotation inline
                  if (textEdit && textEdit.id === ann.id) return null;
                  return (
                    <SchematicAnnotationSvg
                      key={ann.id}
                      annotation={ann}
                      selected={selectedAnnotationId === ann.id}
                      theme={theme}
                      ink={pal.ink}
                      inkMuted={pal.inkMuted}
                      fill={pal.fill}
                      selectedGlow={pal.selectedGlow}
                      cursor={tool === 'text' ? 'text' : tool === 'select' ? 'move' : 'default'}
                      onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEditAnnotation(ann);
                      }}
                      onContextMenu={(e) =>
                        handleSchematicRightClick(e, { kind: 'annotation', annotation: ann })
                      }
                    />
                  );
                })}
              </g>
            )}
          </svg>

            {/* In-Place Multiline Text Annotation Editor (opened by Text tool `T`, double-click, or right-click) */}
            {textEdit && (() => {
              const leftPx = (textEdit.x - vbX) * view.zoom;
              const topPx = (textEdit.y - vbY) * view.zoom;
              const fontCss =
                SCHEMATIC_FONT_FAMILIES[textEdit.fontFamily]?.css ??
                SCHEMATIC_FONT_FAMILIES.sans.css;
              const scaledFontPx = Math.max(10, Math.round(textEdit.fontSizePx * view.zoom));
              return (
                <div
                  className={`vc-sch-text-inline-wrap ${textEdit.framed ? 'framed' : ''}`}
                  style={{ left: `${leftPx}px`, top: `${topPx}px` }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    commitTextEdit();
                    if (tool !== 'select') setTool('select');
                  }}
                >
                  <textarea
                    ref={textAreaRef}
                    dir="auto"
                    rows={Math.max(1, textEdit.draft.split('\n').length)}
                    className="vc-sch-text-textarea"
                    style={{
                      fontFamily: fontCss,
                      fontSize: `${scaledFontPx}px`,
                      fontWeight: textEdit.bold ? 700 : 500,
                      fontStyle: textEdit.italic ? 'italic' : 'normal',
                      color: textEdit.color || pal.ink,
                    }}
                    value={textEdit.draft}
                    placeholder={isFa ? 'متن یا یادداشت را بنویسید...' : 'Type note...'}
                    onChange={(e) =>
                      setTextEdit((prev) => (prev ? { ...prev, draft: e.target.value } : null))
                    }
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        commitTextEdit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setTextEdit(null);
                      }
                    }}
                    onBlur={(e) => {
                      if (
                        e.relatedTarget instanceof Node &&
                        formatBarRef.current?.contains(e.relatedTarget)
                      ) {
                        return;
                      }
                      commitTextEdit();
                    }}
                    aria-label={isFa ? 'ویرایش متن روی صفحه ۲بعدی' : 'Edit schematic text note'}
                    data-testid="sch-text-inline-editor"
                  />
                </div>
              );
            })()}

            {/* Floating Compact Mini Text Formatting Bar (strictly above selected/editing text, ZERO fixed corner box!) */}
            {(() => {
              const selectedAnn =
                !textEdit && selectedAnnotationId
                  ? (schematicDoc.annotations ?? []).find((a) => a.id === selectedAnnotationId) ?? null
                  : null;
              const activeFmt = textEdit
                ? {
                    x: textEdit.x,
                    y: textEdit.y,
                    fontFamily: textEdit.fontFamily,
                    fontSizePx: textEdit.fontSizePx,
                    color: textEdit.color,
                    bold: textEdit.bold,
                    italic: textEdit.italic,
                    framed: textEdit.framed,
                    annId: textEdit.id,
                  }
                : selectedAnn
                  ? {
                      x: selectedAnn.x,
                      y: selectedAnn.y,
                      fontFamily: selectedAnn.fontFamily,
                      fontSizePx: selectedAnn.fontSizePx,
                      color: selectedAnn.color,
                      bold: Boolean(selectedAnn.bold),
                      italic: Boolean(selectedAnn.italic),
                      framed: Boolean(selectedAnn.framed),
                      annId: selectedAnn.id,
                    }
                  : null;
              if (!activeFmt) return null;

              const anchorLeft = (activeFmt.x - vbX) * view.zoom;
              const anchorTop = (activeFmt.y - vbY) * view.zoom;
              const barLeft = Math.max(8, Math.min(Math.max(8, viewportPx.w - 430), anchorLeft));
              const barTop = Math.max(8, anchorTop - 44);

              return (
                <div
                  ref={formatBarRef}
                  className="vc-sch-text-format-bar"
                  style={{ left: `${barLeft}px`, top: `${barTop}px` }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  data-testid="sch-text-format-bar"
                >
                  {/* 4 Standard Fonts */}
                  <div className="vc-sch-fmt-group" role="group" aria-label="Font Family">
                    {SCHEMATIC_FONT_ORDER.map((fid) => {
                      const fMeta = SCHEMATIC_FONT_FAMILIES[fid];
                      return (
                        <button
                          key={fid}
                          type="button"
                          className={`vc-sch-fmt-btn ${activeFmt.fontFamily === fid ? 'active' : ''}`}
                          style={{ fontFamily: fMeta.css }}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyAnnotationStylePatch({ fontFamily: fid })}
                          title={isFa ? fMeta.labelFa : fMeta.labelEn}
                          data-testid={`sch-text-font-${fid}`}
                        >
                          {fid === 'sans' && isFa ? 'ساده' : fMeta.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  <span className="vc-sch-fmt-sep" />

                  {/* Size A- / Presets / Custom 8..64 / A+ */}
                  <div className="vc-sch-fmt-group eng-ltr">
                    <button
                      type="button"
                      className="vc-sch-fmt-ico"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        applyAnnotationStylePatch({
                          fontSizePx: Math.max(8, activeFmt.fontSizePx - 2),
                        })
                      }
                      title={isFa ? 'کوچک‌تر (A−)' : 'Smaller (A−)'}
                      data-testid="sch-text-size-dec"
                    >
                      <Minus size={11} />
                    </button>
                    <select
                      className="vc-sch-fmt-size-select"
                      value={
                        SCHEMATIC_ANNOTATION_SIZE_PRESETS.includes(activeFmt.fontSizePx)
                          ? String(activeFmt.fontSizePx)
                          : 'custom'
                      }
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) applyAnnotationStylePatch({ fontSizePx: v });
                      }}
                      aria-label={isFa ? 'اندازه فونت' : 'Font size presets'}
                      data-testid="sch-text-size-select"
                    >
                      {!SCHEMATIC_ANNOTATION_SIZE_PRESETS.includes(activeFmt.fontSizePx) && (
                        <option value="custom">{activeFmt.fontSizePx}px</option>
                      )}
                      {SCHEMATIC_ANNOTATION_SIZE_PRESETS.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}px
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      className="vc-sch-fmt-size-num"
                      min={8}
                      max={64}
                      value={activeFmt.fontSizePx}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v >= 8 && v <= 64) {
                          applyAnnotationStylePatch({ fontSizePx: v });
                        }
                      }}
                      aria-label={isFa ? 'اندازه دلخواه فونت' : 'Custom font size'}
                      data-testid="sch-text-size-input"
                    />
                    <button
                      type="button"
                      className="vc-sch-fmt-ico"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        applyAnnotationStylePatch({
                          fontSizePx: Math.min(64, activeFmt.fontSizePx + 2),
                        })
                      }
                      title={isFa ? 'بزرگ‌تر (A+)' : 'Larger (A+)'}
                      data-testid="sch-text-size-inc"
                    >
                      <Plus size={11} />
                    </button>
                  </div>

                  <span className="vc-sch-fmt-sep" />

                  {/* Bold, Italic, Frame */}
                  <div className="vc-sch-fmt-group">
                    <button
                      type="button"
                      className={`vc-sch-fmt-ico ${activeFmt.bold ? 'active' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyAnnotationStylePatch({ bold: !activeFmt.bold })}
                      title={isFa ? 'ضخیم (Bold)' : 'Bold'}
                      data-testid="sch-text-bold-btn"
                    >
                      <Bold size={11.5} />
                    </button>
                    <button
                      type="button"
                      className={`vc-sch-fmt-ico ${activeFmt.italic ? 'active' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyAnnotationStylePatch({ italic: !activeFmt.italic })}
                      title={isFa ? 'کج (Italic)' : 'Italic'}
                      data-testid="sch-text-italic-btn"
                    >
                      <Italic size={11.5} />
                    </button>
                    <button
                      type="button"
                      className={`vc-sch-fmt-btn ${activeFmt.framed ? 'active' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyAnnotationStylePatch({ framed: !activeFmt.framed })}
                      title={isFa ? 'کادر یادداشت مهندسی' : 'Engineering Note Frame'}
                      data-testid="sch-text-frame-btn"
                    >
                      {isFa ? 'کادر' : 'Box'}
                    </button>
                  </div>

                  <span className="vc-sch-fmt-sep" />

                  {/* 6 Color Swatches */}
                  <div className="vc-sch-fmt-group" role="group" aria-label="Text Color">
                    {ANNOTATION_COLOR_SWATCHES.map((sw) => {
                      const isAct = (activeFmt.color ?? undefined) === sw.hex;
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          className={`vc-sch-fmt-swatch ${isAct ? 'active' : ''}`}
                          style={{
                            backgroundColor: theme === 'dark' ? sw.swatchDark : sw.swatchLight,
                          }}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyAnnotationStylePatch({ color: sw.hex })}
                          title={isFa ? sw.labelFa : sw.labelEn}
                          data-testid={`sch-text-color-${sw.id}`}
                        />
                      );
                    })}
                  </div>

                  {activeFmt.annId && (
                    <>
                      <span className="vc-sch-fmt-sep" />
                      <button
                        type="button"
                        className="vc-sch-fmt-ico danger"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          removeSchematicAnnotation(activeFmt.annId!);
                          setSelectedAnnotationId(null);
                          setTextEdit(null);
                        }}
                        title={isFa ? 'حذف نوشته (Del)' : 'Delete Note (Del)'}
                        data-testid="sch-text-delete-btn"
                      >
                        <Trash2 size={11.5} />
                      </button>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Seamless Zero-Box On-Canvas Value Editor (type & erase directly on the schematic text!) */}
            {inlineEdit && (() => {
              const leftPx = (inlineEdit.worldX - vbX) * view.zoom;
              const topPx = (inlineEdit.worldY - vbY) * view.zoom;
              const fontPx = Math.max(9.5, Math.min(22, Number((9.5 * view.zoom).toFixed(1))));
              const tx =
                inlineEdit.textAnchor === 'start'
                  ? '0%'
                  : inlineEdit.textAnchor === 'end'
                    ? '-100%'
                    : '-50%';
              return (
                <div
                  className="vc-sch-inline-editor-wrap eng-ltr"
                  style={{
                    left: `${leftPx}px`,
                    top: `${topPx}px`,
                    transform: `translate(${tx}, -84%)`,
                    fontSize: `${fontPx}px`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  <span className="vc-sch-inline-prefix">
                    {renderInlineHtmlDesignator(inlineEdit.designator)}
                  </span>
                  <span className="vc-sch-inline-eq">{' = '}</span>
                  <input
                    ref={inlineInputRef}
                    type="text"
                    className={`vc-sch-inline-editor eng-ltr ${inlineEdit.invalid ? 'invalid' : ''} ${inlineEdit.isSource ? 'source' : ''}`}
                    style={{
                      width: `${Math.max(1.6, inlineEdit.draft.length + 0.6)}ch`,
                    }}
                    value={inlineEdit.draft}
                    onChange={(e) =>
                      setInlineEdit((prev) =>
                        prev ? { ...prev, draft: e.target.value, invalid: false } : null
                      )
                    }
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitInlineEdit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setInlineEdit(null);
                      }
                    }}
                    onBlur={() => commitInlineEdit()}
                    aria-label={lang === 'fa' ? 'ویرایش سریع مقدار قطعه' : 'Inline component value edit'}
                    data-testid="sch-inline-value-editor"
                  />
                </div>
              );
            })()}

            {/* Empty Canvas Welcome Card */}
            {schematicDoc.nodes.length === 0 &&
              (schematicDoc.annotations?.length ?? 0) === 0 &&
              !placingItem &&
              !textEdit && (
              <div className="vc-sch-empty-card vc-glass" data-testid="schematic-empty-hint">
                <Cpu size={24} style={{ color: 'var(--accent)' }} />
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {t.schEmptyTitle}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {t.schEmptyHint}
                </div>
              </div>
            )}

            {/* Differential Probe Validation / Paired-Deletion Alert Banner */}
            {probeNotice && (
              <div
                className={`vc-sch-probe-notice ${probeNotice.kind}`}
                role="alert"
                data-testid="schematic-probe-notice"
              >
                <span>{probeNotice.text}</span>
                <button
                  type="button"
                  className="vc-sch-qs-clear"
                  onClick={() => setProbeNotice(null)}
                  aria-label="Dismiss"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Phase 17: Inline Prompt when using Probes before Running 2D Simulation */}
            {activeProbeMode && schematicDoc.nodes.length > 0 && !simActive && (
              <div
                className="vc-sch-probe-run-banner vc-glass"
                data-testid="schematic-probe-run-prompt"
              >
                <span>
                  {lang === 'fa'
                    ? 'برای خواندن مقدار پراب‌ها، ابتدا شبیه‌سازی را اجرا کنید'
                    : 'Run simulation first to read live probe values'}
                </span>
                <button
                  type="button"
                  className="vc-btn vc-sch-run-btn"
                  style={{ height: 24, paddingInline: 9, fontSize: 10.8 }}
                  onClick={() => runSchematicSimulation()}
                >
                  <Play size={11} fill="currentColor" />
                  <span>{lang === 'fa' ? 'اجرای شبیه‌سازی' : 'Run Simulation'}</span>
                </button>
              </div>
            )}

            {/* Sleek Keyboard Shortcuts Cheat-Sheet Popover (`?`) */}
            {hotkeysOpen && (
              <div
                className="vc-sch-hotkeys-popover vc-glass"
                role="dialog"
                aria-label={t.schHotkeysTitle}
                data-testid="sch-hotkeys-popover"
              >
                <div className="vc-settings-header" style={{ paddingBottom: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
                    <Keyboard size={14} style={{ color: 'var(--amber)' }} />
                    {t.schHotkeysTitle}
                  </span>
                  <button
                    type="button"
                    className="vc-btn vc-btn-icon"
                    style={{ width: 22, height: 22 }}
                    onClick={() => setHotkeysOpen(false)}
                    aria-label={t.pickClose}
                  >
                    <X size={12} />
                  </button>
                </div>

                <div className="vc-sch-hotkeys-grid">
                  <div className="vc-sch-hk-col">
                    <div className="vc-sch-hk-heading">{lang === 'fa' ? 'ابزارها و ویرایش' : 'Tools & Edit'}</div>
                    {[
                      ['S', lang === 'fa' ? 'انتخاب / جابه‌جایی' : 'Select / Move'],
                      ['W', lang === 'fa' ? 'رسم سیم آزاد / T' : 'Free Wire / T-Tap'],
                      ['T', lang === 'fa' ? 'متن و یادداشت آزاد' : 'Free Text / Note'],
                      ['R / Space', lang === 'fa' ? 'چرخش ۹۰°' : 'Rotate 90°'],
                      ['D / Del', lang === 'fa' ? 'حذف انتخاب‌شده' : 'Delete Selected'],
                      ['Ctrl+Z', lang === 'fa' ? 'واگرد (Undo)' : 'Undo'],
                      ['Ctrl+Y', lang === 'fa' ? 'از نو (Redo)' : 'Redo'],
                    ].map(([k, desc]) => (
                      <div key={k} className="vc-sch-hk-row">
                        <span className="vc-sch-keycap eng-ltr">{k}</span>
                        <span>{desc}</span>
                      </div>
                    ))}
                  </div>

                  <div className="vc-sch-hk-col">
                    <div className="vc-sch-hk-heading">{lang === 'fa' ? 'ناوبری و پراب‌ها' : 'Navigation & Probes'}</div>
                    {[
                      ['V', lang === 'fa' ? 'پراب ولتاژ (V)' : 'Voltage Probe'],
                      ['I', lang === 'fa' ? 'پراب جریان (I)' : 'Current Probe'],
                      ['P', lang === 'fa' ? 'پراب توان (W)' : 'Power Probe'],
                      ['F', lang === 'fa' ? 'نمای کامل بوم' : 'Fit View'],
                      ['Enter', lang === 'fa' ? 'پایان سیم آزاد' : 'Finish Free Wire'],
                      ['Esc / ?', lang === 'fa' ? 'لغو / راهنمای میانبرها' : 'Cancel / Shortcuts'],
                    ].map(([k, desc]) => (
                      <div key={k} className="vc-sch-hk-row">
                        <span className="vc-sch-keycap eng-ltr">{k}</span>
                        <span>{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
        </div>
      </div>

      {/* SHARED CST BOTTOM DOCUMENT TABS & WAVEFORM STATUS BAR (includes zoom %, parts/wires, pin hover, zero floating clutter!) */}
      <WorkspaceBottomBar
        activeMode="schematic"
        statusText={
          movingTarget
            ? lang === 'fa'
              ? 'حالت جابه‌جایی — کلیک چپ برای ثبت • R چرخش • Esc/کلیک راست لغو'
              : 'Move Mode — Left-click to place • R Rotate • Esc/Right-click Cancel'
            : activeToolHint
              ? activeToolHint
              : simActive
                ? lang === 'fa'
                  ? 'شبیه‌سازی زنده فعال'
                  : 'Live Simulation Active'
                : lang === 'fa'
                  ? 'آماده (شماتیک ۲بعدی)'
                  : 'Ready (2D Schematic)'
        }
        statusKind={simActive ? 'live' : 'ready'}
        specsText={
          lang === 'fa' ? (
            <>
              <span className="eng-ltr-inline">{Math.round(view.zoom * 100)}%</span> · گرید{' '}
              <span className="eng-ltr-inline">{SCHEMATIC_GRID} px</span> ·{' '}
              <span className="eng-ltr-inline">{schematicDoc.nodes.length}</span> قطعه ·{' '}
              <span className="eng-ltr-inline">{schematicDoc.wires.length}</span> سیم ·{' '}
              <span className="eng-ltr-inline">
                {connectedProbeCount}/{(schematicDoc.probes ?? []).length}
              </span>{' '}
              پراب
              {hoveredPin && (
                <>
                  {' '}
                  · پایه: <span className="eng-ltr-inline">{hoveredPin.label}</span>
                </>
              )}
            </>
          ) : (
            <span className="eng-ltr-inline">
              {Math.round(view.zoom * 100)}% · Grid {SCHEMATIC_GRID} px · {schematicDoc.nodes.length}{' '}
              {schematicDoc.nodes.length === 1 ? 'part' : 'parts'} · {schematicDoc.wires.length}{' '}
              {schematicDoc.wires.length === 1 ? 'wire' : 'wires'} · {connectedProbeCount}/
              {(schematicDoc.probes ?? []).length}{' '}
              {(schematicDoc.probes ?? []).length === 1 ? 'probe' : 'probes'}
              {hoveredPin ? ` · PIN: ${hoveredPin.label}` : ''}
            </span>
          )
        }
        modeTag={lang === 'fa' ? 'تحلیلگر موج' : 'Waveform Lab'}
      />

      {/* PHASE 55: CST-STYLE 2D SCHEMATIC RIGHT-CLICK CONTEXT MENU (NODE / WIRE / CANVAS) */}
      {schCtxMenu && (() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const estH =
          schCtxMenu.target.kind === 'node'
            ? 288
            : schCtxMenu.target.kind === 'annotation'
              ? 248
              : schCtxMenu.target.kind === 'probe'
                ? 112
                : schCtxMenu.target.kind === 'wire'
                  ? 135
                  : 175;
        const pos = clampContextMenuPosition(
          schCtxMenu.x,
          schCtxMenu.y,
          188,
          estH,
          vw,
          vh,
          8,
          lang === 'fa'
        );
        const schTarget = schCtxMenu.target;

        if (schTarget.kind === 'node') {
          const node = schematicDoc.nodes.find((n) => n.id === schTarget.id);
          if (!node) return null;
          const dev = getCatalogDevice(node.catalogId);
          const isDmmNode =
            node.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM || node.sourceKind === 'dmm';
          const isScopeNode = node.sourceKind === 'rigol-probe';

          return (
            <div
              ref={schCtxMenuRef}
              role="menu"
              aria-label={node.designator}
              className="vc-ctx-menu"
              style={{ left: pos.left, top: pos.top }}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="schematic-context-menu"
            >
              <div className="vc-ctx-header">
                <span className="vc-ctx-header-code eng-ltr">
                  {dev?.partNumber ?? node.designator}
                </span>
              </div>
              <div className="vc-ctx-body">
                {node.sourceKind !== 'gnd' && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="vc-ctx-item vc-ctx-item-primary"
                      onClick={() => {
                        clearAllSelections();
                        setSelectedNodeId(node.id);
                        setSchCtxMenu(null);
                        if (isDmmNode) {
                          openSchematicInstrument('dmm');
                        } else if (isScopeNode) {
                          openSchematicInstrument('scope');
                        } else {
                          openSchematicDatasheetModal(node.id, 'datasheet');
                        }
                      }}
                      data-testid="sch-ctx-properties"
                    >
                      <FileText size={12} className="vc-ctx-ico" />
                      <span className="vc-ctx-label">
                        {isDmmNode
                          ? lang === 'fa'
                            ? 'بازکردن مولتی‌متر'
                            : 'Open Multimeter'
                          : isScopeNode
                            ? lang === 'fa'
                              ? 'بازکردن اسیلوسکوپ'
                              : 'Open Oscilloscope'
                            : lang === 'fa'
                              ? 'دیتاشیت کامل قطعه'
                              : 'Component Datasheet'}
                      </span>
                      <kbd className="vc-ctx-kbd eng-ltr">E</kbd>
                    </button>

                    {!isDmmNode && !isScopeNode && (
                      <button
                        type="button"
                        role="menuitem"
                        className="vc-ctx-item"
                        onClick={() => {
                          clearAllSelections();
                          setSelectedNodeId(node.id);
                          setSchCtxMenu(null);
                          openSchematicDatasheetModal(node.id, 'pinout');
                        }}
                        data-testid="sch-ctx-pinout"
                      >
                        <Pin size={12} className="vc-ctx-ico" />
                        <span className="vc-ctx-label">
                          {lang === 'fa' ? 'پایه‌ها و گره‌های متصل' : 'Connected Pins & Nets'}
                        </span>
                        <kbd className="vc-ctx-kbd eng-ltr">N</kbd>
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    startMovingTarget('node', node.id);
                  }}
                  data-testid="sch-ctx-move"
                >
                  <Move size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'جابه‌جایی قطعه' : 'Move Part'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    rotateSchematicNode(node.id, 90);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-rotate"
                >
                  <RotateCw size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'چرخش ۹۰°' : 'Rotate 90°'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">R</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    mirrorSchematicNode(node.id);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-mirror"
                >
                  <FlipHorizontal2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'قرینه افقی' : 'Mirror Horizontal'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">X</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    setSchClipboard({
                      kind: 'node',
                      node: {
                        ...node,
                        ...(node.params15 ? { params15: { ...node.params15 } } : {}),
                      },
                      pasteCount: 0,
                    });
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-copy"
                >
                  <Copy size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">{lang === 'fa' ? 'کپی قطعه' : 'Copy'}</span>
                  <kbd className="vc-ctx-kbd eng-ltr">Ctrl+C</kbd>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    const dup = duplicateSchematicNode(node.id);
                    if (dup) {
                      clearAllSelections();
                      setSelectedNodeId(dup.id);
                    }
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-duplicate"
                >
                  <Copy size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'کپی و تکرار' : 'Duplicate'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Ctrl+D</kbd>
                </button>

                {node.labelHidden && (
                  <button
                    type="button"
                    role="menuitem"
                    className="vc-ctx-item"
                    onClick={() => {
                      updateSchematicNodeProps(node.id, { labelHidden: false });
                      setSchCtxMenu(null);
                    }}
                    data-testid="sch-ctx-restore-label"
                  >
                    <Eye size={12} className="vc-ctx-ico" />
                    <span className="vc-ctx-label">
                      {lang === 'fa' ? 'نمایش دوباره برچسب قطعه' : 'Restore Component Label'}
                    </span>
                  </button>
                )}

                {node.labelOffset && !node.labelHidden && (
                  <button
                    type="button"
                    role="menuitem"
                    className="vc-ctx-item"
                    onClick={() => {
                      updateSchematicNodeProps(node.id, { labelOffset: undefined });
                      setSchCtxMenu(null);
                    }}
                    data-testid="sch-ctx-reset-label"
                  >
                    <RotateCcw size={12} className="vc-ctx-ico" />
                    <span className="vc-ctx-label">
                      {lang === 'fa' ? 'بازنشانی محل برچسب' : 'Reset Label Position'}
                    </span>
                  </button>
                )}

                <div className="vc-ctx-divider" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item danger"
                  onClick={() => {
                    removeSchematicNode(node.id);
                    if (selectedNodeId === node.id) setSelectedNodeId(null);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-delete"
                >
                  <Trash2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'حذف قطعه' : 'Delete Component'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
                </button>
              </div>
            </div>
          );
        }

        if (schTarget.kind === 'label') {
          const node = schematicDoc.nodes.find((n) => n.id === schTarget.id);
          if (!node) return null;
          const dev = getCatalogDevice(node.catalogId);
          const isValEditable =
            node.sourceKind === 'dc-psu' ||
            node.sourceKind === 'ac-source' ||
            node.catalogId === 'battery-9v-6f22' ||
            node.catalogId === 'battery-box-dc' ||
            Boolean(dev?.parametricPassive || dev?.valueEditable);
          const placement =
            smartLabelByNodeId.get(node.id) ??
            computeSmartLabelPlacement(
              node,
              getSchematicSymbolDef(node.catalogId, visualMode),
              schematicDoc.wires,
              schematicDoc.nodes,
              visualMode
            );
          return (
            <div
              ref={schCtxMenuRef}
              role="menu"
              aria-label={node.designator}
              className="vc-ctx-menu"
              style={{ left: pos.left, top: pos.top }}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="schematic-context-menu"
            >
              <div className="vc-ctx-header">
                <span className="vc-ctx-header-code eng-ltr">
                  {node.value ? `${node.designator} = ${node.value}` : node.designator}
                </span>
              </div>
              <div className="vc-ctx-body">
                {isValEditable && (
                  <button
                    type="button"
                    role="menuitem"
                    className="vc-ctx-item vc-ctx-item-primary"
                    onClick={() => {
                      setSchCtxMenu(null);
                      handleDoubleClickValue(
                        {} as React.MouseEvent<SVGTextElement>,
                        node,
                        {
                          x: node.x + placement.x + (node.labelOffset?.dx ?? 0),
                          y: node.y + placement.y + (node.labelOffset?.dy ?? 0),
                          textAnchor: placement.textAnchor,
                        }
                      );
                    }}
                    data-testid="sch-ctx-edit-label-val"
                  >
                    <Type size={12} className="vc-ctx-ico" />
                    <span className="vc-ctx-label">
                      {lang === 'fa' ? 'ویرایش مقدار روی صفحه' : 'Edit Value Inline'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    startMovingTarget('label', node.id);
                  }}
                  data-testid="sch-ctx-move-label"
                >
                  <Move size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'جابه‌جایی متن' : 'Move Text'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
                </button>

                {node.labelOffset && (
                  <button
                    type="button"
                    role="menuitem"
                    className="vc-ctx-item"
                    onClick={() => {
                      updateSchematicNodeProps(node.id, { labelOffset: undefined });
                      setSchCtxMenu(null);
                    }}
                    data-testid="sch-ctx-reset-label"
                  >
                    <RotateCcw size={12} className="vc-ctx-ico" />
                    <span className="vc-ctx-label">
                      {lang === 'fa' ? 'بازنشانی محل متن' : 'Reset Text Position'}
                    </span>
                  </button>
                )}

                <div className="vc-ctx-divider" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item danger"
                  onClick={() => {
                    updateSchematicNodeProps(node.id, { labelHidden: true });
                    setSelectedLabelNodeId(null);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-delete-label"
                >
                  <Trash2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'حذف متن' : 'Delete Text'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
                </button>
              </div>
            </div>
          );
        }

        if (schCtxMenu.target.kind === 'wire') {
          const wireTarget = schCtxMenu.target;
          const wire = schematicDoc.wires.find((w) => w.id === wireTarget.id);
          if (!wire) return null;
          return (
            <div
              ref={schCtxMenuRef}
              role="menu"
              aria-label="Wire"
              className="vc-ctx-menu"
              style={{ left: pos.left, top: pos.top }}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="schematic-context-menu"
            >
              <div className="vc-ctx-header">
                <span className="vc-ctx-header-code eng-ltr">
                  {wire.netName || 'NET WIRE'}
                </span>
                <span className="vc-ctx-header-sub eng-ltr">
                  {wire.fromPinId ?? 'T'} → {wire.toPinId ?? 'T'}
                </span>
              </div>
              <div className="vc-ctx-body">
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item vc-ctx-item-primary"
                  onClick={() => {
                    setWireDatasheetId(wire.id);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-wire-datasheet"
                >
                  <FileText size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'مشخصات و دیتاشیت سیم' : 'Wire Datasheet'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">E</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    plantWireProbe(wire, 'voltage', wireTarget.worldX, wireTarget.worldY);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-wire-probe-v"
                >
                  <Activity size={12} className="vc-ctx-ico" style={{ color: '#facc15' }} />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'پراب ولتاژ روی این گره' : 'Add Voltage Probe on Net'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">V</kbd>
                </button>
                <div className="vc-ctx-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item danger"
                  onClick={() => {
                    removeSchematicWire(wire.id);
                    if (selectedWireId === wire.id) setSelectedWireId(null);
                    if (wireDatasheetId === wire.id) setWireDatasheetId(null);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-delete-wire"
                >
                  <Trash2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'حذف سیم' : 'Delete Wire'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
                </button>
              </div>
            </div>
          );
        }

        if (schCtxMenu.target.kind === 'annotation') {
          const annTarget = schCtxMenu.target;
          const ann = (schematicDoc.annotations ?? []).find((a) => a.id === annTarget.id);
          if (!ann) return null;
          return (
            <div
              ref={schCtxMenuRef}
              role="menu"
              aria-label="Text Annotation"
              className="vc-ctx-menu"
              style={{ left: pos.left, top: pos.top }}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="schematic-context-menu"
            >
              <div className="vc-ctx-header">
                <span className="vc-ctx-header-code">
                  {lang === 'fa' ? 'متن / یادداشت' : 'Text Note'}
                </span>
                <span className="vc-ctx-header-sub eng-ltr">
                  {SCHEMATIC_FONT_FAMILIES[ann.fontFamily].shortLabel} · {ann.fontSizePx}px
                </span>
              </div>
              <div className="vc-ctx-body">
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item vc-ctx-item-primary"
                  onClick={() => {
                    openEditAnnotation(ann);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-ann-edit"
                >
                  <Pencil size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'ویرایش متن' : 'Edit Text'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">E</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    startMovingTarget('annotation', ann.id);
                  }}
                  data-testid="sch-ctx-ann-move"
                >
                  <Move size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'جابه‌جایی نوشته' : 'Move Text'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item"
                  onClick={() => {
                    const dup = duplicateSchematicAnnotation(ann.id);
                    if (dup) {
                      clearAllSelections();
                      setSelectedAnnotationId(dup.id);
                    }
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-ann-duplicate"
                >
                  <Copy size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'کپی و تکرار' : 'Duplicate'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Ctrl+D</kbd>
                </button>
                <div className="vc-ctx-inline-row" data-testid="sch-ctx-ann-fonts">
                  <span className="vc-ctx-inline-label">
                    {lang === 'fa' ? 'فونت:' : 'Font:'}
                  </span>
                  <div className="vc-ctx-chip-group">
                    {SCHEMATIC_FONT_ORDER.map((fid) => (
                      <button
                        key={fid}
                        type="button"
                        className={`vc-ctx-chip eng-ltr ${ann.fontFamily === fid ? 'active' : ''}`}
                        onClick={() => {
                          updateSchematicAnnotation(ann.id, { fontFamily: fid });
                          setSchCtxMenu(null);
                        }}
                      >
                        {SCHEMATIC_FONT_FAMILIES[fid].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vc-ctx-inline-row" data-testid="sch-ctx-ann-sizes">
                  <span className="vc-ctx-inline-label">
                    {lang === 'fa' ? 'اندازه:' : 'Size:'}
                  </span>
                  <div className="vc-ctx-chip-group">
                    {[12, 14, 18, 24].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`vc-ctx-chip eng-ltr ${ann.fontSizePx === sz ? 'active' : ''}`}
                        onClick={() => {
                          updateSchematicAnnotation(ann.id, { fontSizePx: sz });
                          setSchCtxMenu(null);
                        }}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="vc-ctx-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item danger"
                  onClick={() => {
                    removeSchematicAnnotation(ann.id);
                    if (selectedAnnotationId === ann.id) setSelectedAnnotationId(null);
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-ann-delete"
                >
                  <Trash2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'حذف نوشته' : 'Delete Text'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
                </button>
              </div>
            </div>
          );
        }

        if (schCtxMenu.target.kind === 'probe') {
          const probeTarget = schCtxMenu.target;
          const probe = (schematicDoc.probes ?? []).find((p) => p.id === probeTarget.id);
          if (!probe) return null;
          return (
            <div
              ref={schCtxMenuRef}
              role="menu"
              aria-label={probe.label}
              className="vc-ctx-menu"
              style={{ left: pos.left, top: pos.top }}
              onContextMenu={(e) => e.preventDefault()}
              data-testid="schematic-context-menu"
            >
              <div className="vc-ctx-header">
                <span className="vc-ctx-header-code eng-ltr">{probe.label}</span>
              </div>
              <div className="vc-ctx-body">
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item vc-ctx-item-primary"
                  onClick={() => {
                    startMovingTarget('probe', probe.id);
                  }}
                  data-testid="sch-ctx-probe-move"
                >
                  <Move size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'جابه‌جایی پراب' : 'Move Probe'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">M</kbd>
                </button>
                <div className="vc-ctx-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="vc-ctx-item danger"
                  onClick={() => {
                    handleRemoveProbeWithCheck(probe, 'pos');
                    setSchCtxMenu(null);
                  }}
                  data-testid="sch-ctx-probe-delete"
                >
                  <Trash2 size={12} className="vc-ctx-ico" />
                  <span className="vc-ctx-label">
                    {lang === 'fa' ? 'حذف پراب' : 'Delete Probe'}
                  </span>
                  <kbd className="vc-ctx-kbd eng-ltr">Del</kbd>
                </button>
              </div>
            </div>
          );
        }

        // Empty canvas context menu
        const canvasCtxPt =
          schCtxMenu.target.kind === 'canvas'
            ? { x: schCtxMenu.target.worldX, y: schCtxMenu.target.worldY }
            : cursorWorld;
        return (
          <div
            ref={schCtxMenuRef}
            role="menu"
            aria-label="Schematic Canvas"
            className="vc-ctx-menu"
            style={{ left: pos.left, top: pos.top }}
            onContextMenu={(e) => e.preventDefault()}
            data-testid="schematic-context-menu"
          >
            <div className="vc-ctx-header">
              <span className="vc-ctx-header-code">
                {lang === 'fa' ? 'بوم شماتیک ۲بعدی' : '2D Schematic Canvas'}
              </span>
              <span className="vc-ctx-header-sub eng-ltr">
                {schematicDoc.nodes.length} parts · {schematicDoc.wires.length} wires
              </span>
            </div>
            <div className="vc-ctx-body">
              {schClipboard && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="vc-ctx-item vc-ctx-item-primary"
                    onClick={() => {
                      pasteSchematicClipboard(canvasCtxPt);
                      setSchCtxMenu(null);
                    }}
                    data-testid="sch-ctx-paste"
                  >
                    <ClipboardPaste size={12} className="vc-ctx-ico" />
                    <span className="vc-ctx-label">
                      {lang === 'fa' ? 'چسباندن اینجا' : 'Paste Here'}
                    </span>
                    <kbd className="vc-ctx-kbd eng-ltr">Ctrl+V</kbd>
                  </button>
                  <div className="vc-ctx-divider" role="separator" />
                </>
              )}
              <button
                type="button"
                role="menuitem"
                className="vc-ctx-item"
                onClick={() => {
                  setSchCtxMenu(null);
                  openNewTextAt(canvasCtxPt.x, canvasCtxPt.y);
                }}
                data-testid="sch-ctx-add-text"
              >
                <Type size={12} className="vc-ctx-ico" style={{ color: '#fbbf24' }} />
                <span className="vc-ctx-label">
                  {lang === 'fa' ? 'افزودن متن روی صفحه' : 'Add Text on Sheet'}
                </span>
                <kbd className="vc-ctx-kbd eng-ltr">T</kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                className="vc-ctx-item"
                onClick={() => {
                  setTool('wire');
                  setPlacingItem(null);
                  setSchCtxMenu(null);
                }}
                data-testid="sch-ctx-wire-tool"
              >
                <Cable size={12} className="vc-ctx-ico" />
                <span className="vc-ctx-label">
                  {lang === 'fa' ? 'رسم سیم' : 'Draw Wire'}
                </span>
                <kbd className="vc-ctx-kbd eng-ltr">W</kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                className="vc-ctx-item"
                onClick={() => {
                  if (simActive) stopSchematicSimulation();
                  else runSchematicSimulation();
                  setSchCtxMenu(null);
                }}
                data-testid="sch-ctx-run-sim"
              >
                {simActive ? (
                  <Square size={12} className="vc-ctx-ico" style={{ color: '#ef4444' }} />
                ) : (
                  <Play size={12} className="vc-ctx-ico" style={{ color: '#34d399' }} />
                )}
                <span className="vc-ctx-label">
                  {simActive
                    ? lang === 'fa'
                      ? 'توقف شبیه‌سازی'
                      : 'Stop Simulation'
                    : lang === 'fa'
                      ? 'اجرای شبیه‌سازی'
                      : 'Run Simulation'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="vc-ctx-item"
                onClick={() => {
                  fitViewToNodes(schematicDoc.nodes);
                  setSchCtxMenu(null);
                }}
                data-testid="sch-ctx-fit-view"
              >
                <Maximize2 size={12} className="vc-ctx-ico" />
                <span className="vc-ctx-label">
                  {lang === 'fa' ? 'فیت کردن نقشه به صفحه' : 'Fit Schematic to View'}
                </span>
                <kbd className="vc-ctx-kbd eng-ltr">F</kbd>
              </button>
            </div>
          </div>
        );
      })()}

      {/* DEDICATED SPACIOUS 2D INSTRUMENT MODALS (2D Oscilloscope/PSpice + 2D Digital Multimeter) */}
      <PSpiceProbeDrawer />
      <SchematicDmmModal />

      {/* 2D SCHEMATIC WIRE CONDUCTOR DATASHEET MODAL */}
      {wireDatasheetId && (() => {
        const w = schematicDoc.wires.find((item) => item.id === wireDatasheetId);
        if (!w) return null;
        const rw = renderedWires.find((item) => item.wire.id === w.id);
        const autoLenMm = computeSchematicWireAutoLengthMm(
          rw?.points ?? getWirePolyline(w, new Map(schematicDoc.nodes.map((n) => [n.id, n])), visualMode)
        );
        return (
          <WireDatasheetModal
            lang={lang}
            mode="wire-2d"
            titleCode={w.netName || 'NET WIRE'}
            subtitle={`${w.fromPinId ?? 'T'} → ${w.toPinId ?? 'T'}`}
            autoLengthMm={autoLenMm}
            wireConductor={w.conductor}
            onUpdateWire={(next) => updateSchematicWireConductor(w.id, next)}
            onClose={() => setWireDatasheetId(null)}
          />
        );
      })()}
    </div>
  );
};
