/**
 * CircuitLoft — Phase 45 CST Studio Suite 2026 4-Tab Grouped CAD Ribbon
 *
 * Row 1 (34 px): CST Deep Steel-Blue Title & Tab Bar
 *   - Start: Brand mark + Quick Access Toolbar (New, Open, Save | Undo, Redo)
 *   - 4 Core Ribbon Tabs fusing cleanly into Row 2:
 *     Home | Simulation | Instruments & Labs | View
 *   - End: Quick Search (Alt+Q), Theme, FA/EN, Settings, Collapse Chevron
 *
 * Row 2 (78 px, collapsible via `.vc-ribbon-collapsed` on `.vc-shell`):
 *   - Grouped CST Command Boxes with centered bottom group titles, crisp 28px custom duotone SVG icons
 *     in the Visual CST View Tab, Save Split-Button (Save .vclab / Save as Black-Box IC), and zero fidelity clutter.
 *   - Strictly zero blur filters, zero lazy chunk imports (`0/8` eager preloads),
 *     strict `.eng-ltr` numeric/shortcut isolation, clean fit at `1280×720` & `670×720`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Binary,
  Box,
  Bug,
  Cable,
  Check,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  Cpu,
  Eye,
  Gauge,
  GitBranch,
  Globe,
  GraduationCap,
  HeartPulse,
  Layers,
  LayoutGrid,
  Maximize2,
  Monitor,
  Moon,
  Orbit,
  PackagePlus,
  Pause,
  Play,
  Radio,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Tag,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
  Wrench,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { buildStudioSwitchUrl } from '../core/blackbox';
import { DEVICE_CATALOG } from '../core/catalog';
import type { RigolChannelId } from '../core/contracts';
import { getLabsBySubTrack } from '../core/labs';
import {
  PRIMARY_SUBTRACKS,
  SUPPLEMENTAL_SUBTRACKS,
  TARGET_STUDIO_META,
  getSubTrackSpec,
  type ElectronicsSubTrackId,
  type TargetStudioId,
} from '../core/subtracks';
import { WIRE_COLORS } from '../core/types';
import type { QualityMode } from '../engine3d/StudioEngine';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';
import {
  InstIconApsAc,
  InstIconMatrixPsu,
  InstIconRfFieldMeter,
  InstIconRigolDg1022z,
  InstIconRigolDsa815,
  InstIconRigolScope,
  InstIconRollsDmm,
} from './InstrumentRibbonIcons';
import { CircuitLoftLogo } from './CircuitLoftLogo';
import {
  ACCENT_SWATCHES,
  APPEARANCE_PRESETS,
  type AppearanceConfig,
  type AppearanceFontId,
  type AppearancePresetId,
  type MotionPreference,
} from './appearance';

export type RibbonTabId = 'simulation' | 'instruments' | 'view';

export interface TopBarProps {
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onCopyView: () => void;
  onExportImage: () => void;
  qualityMode: QualityMode;
  onSetQualityMode: (mode: QualityMode) => void;
  crispEdges: boolean;
  onToggleCrispEdges: (next?: boolean) => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onCloseSettings: () => void;
  ribbonCollapsed: boolean;
  onToggleRibbonCollapsed: (next?: boolean) => void;
  onOpenBetaFeedback?: () => void;
  appearance: AppearanceConfig;
  onSelectPreset: (preset: AppearancePresetId) => void;
  onSetAccentHex: (hex: string) => void;
  onSetFont: (font: AppearanceFontId) => void;
  onSetMotion: (motion: MotionPreference) => void;
  onResetAppearance: () => void;
}

interface QuickSearchEntry {
  id: string;
  group: 'action' | 'instrument' | 'part' | 'lab';
  title: string;
  subtitle: string;
  badge: string;
  keywords: string;
  run: () => void;
}

const PROBE_CHANNELS: Array<{ ch: RigolChannelId; hex: string }> = [
  { ch: 1, hex: '#facc15' },
  { ch: 2, hex: '#22d3ee' },
  { ch: 3, hex: '#e879f9' },
  { ch: 4, hex: '#3b82f6' },
];

const QUALITY_OPTIONS: Array<{ id: QualityMode; label: string }> = [
  { id: 'auto', label: 'AUTO' },
  { id: 'performance', label: 'PERF' },
  { id: 'balanced', label: 'BAL' },
  { id: 'ultra', label: 'ULTRA' },
];

/* ==================== CST STUDIO SUITE 2026 DUOTONE SVG ICONS (28x28) ==================== */

const CstCopyViewIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect
      x="4"
      y="5"
      width="15"
      height="16"
      rx="2.5"
      fill="rgba(56,189,248,0.16)"
      stroke="#64748b"
      strokeWidth="1.6"
    />
    <rect
      x="11"
      y="10"
      width="17"
      height="17"
      rx="2.8"
      fill="rgba(14,165,233,0.22)"
      stroke="#38bdf8"
      strokeWidth="1.75"
    />
    <path
      d="M19.5 14L24.5 16.8V22.2L19.5 25L14.5 22.2V16.8L19.5 14Z"
      fill="rgba(56,189,248,0.34)"
      stroke="#e0f2fe"
      strokeWidth="1.25"
      strokeLinejoin="round"
    />
    <path d="M19.5 19.6V25M19.5 19.6L24.5 16.8M19.5 19.6L14.5 16.8" stroke="#7dd3fc" strokeWidth="1.15" />
    <circle cx="8" cy="9" r="1.4" fill="#34d399" />
  </svg>
);

const CstExportImageIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect
      x="4"
      y="6"
      width="20"
      height="19"
      rx="2.8"
      fill="rgba(56,189,248,0.16)"
      stroke="#38bdf8"
      strokeWidth="1.7"
    />
    <circle cx="10.2" cy="11.5" r="2.1" fill="#fbbf24" />
    <path
      d="M6.5 22.5L11.5 16.8L15.4 20.4L18.4 17.5L22 22.5H6.5Z"
      fill="rgba(56,189,248,0.42)"
      stroke="#bae6fd"
      strokeWidth="1.1"
      strokeLinejoin="round"
    />
    <circle cx="24" cy="21.5" r="5.5" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="1.4" />
    <path
      d="M21.8 21.5H26.4M24.4 19.3L26.7 21.5L24.4 23.7"
      stroke="#7dd3fc"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CstWireframeIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M16 4.5L26.5 10.3V21.7L16 27.5L5.5 21.7V10.3L16 4.5Z"
      fill="rgba(56,189,248,0.12)"
      stroke="#38bdf8"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path
      d="M16 4.5V15.6M16 15.6L5.5 21.7M16 15.6L26.5 21.7"
      stroke="#94a3b8"
      strokeWidth="1.15"
      strokeDasharray="2.3 2.1"
    />
    <path
      d="M5.5 10.3L16 16.1L26.5 10.3M16 16.1V27.5"
      stroke="#7dd3fc"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <circle cx="16" cy="4.5" r="1.7" fill="#38bdf8" />
    <circle cx="26.5" cy="10.3" r="1.7" fill="#38bdf8" />
    <circle cx="5.5" cy="10.3" r="1.7" fill="#38bdf8" />
    <circle cx="16" cy="27.5" r="1.7" fill="#38bdf8" />
  </svg>
);

const CstWorkingPlaneIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M16 9L28 15.8L16 22.8L4 15.8L16 9Z"
      fill="rgba(56,189,248,0.22)"
      stroke="#38bdf8"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path
      d="M10 12.4L22 19.3M22 12.4L10 19.3M13 10.7L25 17.5M7 14.1L19 21"
      stroke="rgba(125,211,252,0.7)"
      strokeWidth="1.05"
    />
    <path d="M16 15.8V5.5" stroke="#34d399" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M14 7.5L16 5L18 7.5" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 15.8L23.5 19.8" stroke="#f87171" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M16 15.8L9 19.8" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="round" />
    <circle cx="16" cy="15.8" r="1.9" fill="#e0f2fe" />
  </svg>
);

const CstFlirIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect
      x="4.5"
      y="5.5"
      width="23"
      height="21"
      rx="3.2"
      fill="rgba(249,115,22,0.16)"
      stroke="#fb923c"
      strokeWidth="1.65"
    />
    <path
      d="M16.2 9C17.8 11.4 21 13.6 21 17.5C21 20.5 18.8 23 16 23C13.2 23 11 20.5 11 17.6C11 15.4 12.3 13.5 13.6 12.2C13.6 13.8 14.5 14.8 15.4 15.2C15 13 15.2 10.8 16.2 9Z"
      fill="rgba(251,146,60,0.45)"
      stroke="#fdba74"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <circle cx="16" cy="18.6" r="2.2" fill="#fef08a" />
    <path d="M8 9H10.5M21.5 9H24M8 23H10.5M21.5 23H24" stroke="#f97316" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

const CstRfWaveIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect
      x="4.5"
      y="5.5"
      width="23"
      height="21"
      rx="3.2"
      fill="rgba(56,189,248,0.14)"
      stroke="#38bdf8"
      strokeWidth="1.55"
    />
    <path
      d="M11.6 11.8A6.2 6.2 0 0 0 11.6 20.2M20.4 11.8A6.2 6.2 0 0 1 20.4 20.2"
      stroke="#7dd3fc"
      strokeWidth="1.55"
      strokeLinecap="round"
    />
    <path
      d="M8.6 9.4A9.6 9.6 0 0 0 8.6 22.6M23.4 9.4A9.6 9.6 0 0 1 23.4 22.6"
      stroke="#a855f7"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity="0.88"
    />
    <circle cx="16" cy="16" r="2.4" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.15" />
    <path d="M16 18.4V23.2" stroke="#7dd3fc" strokeWidth="1.45" strokeLinecap="round" />
  </svg>
);

const CstZoomIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle
      cx="14"
      cy="14"
      r="8.5"
      fill="rgba(56,189,248,0.2)"
      stroke="#38bdf8"
      strokeWidth="1.85"
    />
    <path d="M14 10.2V17.8M10.2 14H17.8" stroke="#e0f2fe" strokeWidth="1.7" strokeLinecap="round" />
    <path
      d="M20.4 20.4L26.8 26.8"
      stroke="#0284c7"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
    <path
      d="M20.4 20.4L26.8 26.8"
      stroke="#7dd3fc"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

const CstPanIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="16" cy="16" r="10.5" fill="rgba(56,189,248,0.12)" stroke="rgba(56,189,248,0.38)" strokeWidth="1.2" />
    <path
      d="M16 5.5V26.5M5.5 16H26.5"
      stroke="#38bdf8"
      strokeWidth="1.85"
      strokeLinecap="round"
    />
    <path
      d="M13.2 8.4L16 5.4L18.8 8.4M13.2 23.6L16 26.6L18.8 23.6M8.4 13.2L5.4 16L8.4 18.8M23.6 13.2L26.6 16L23.6 18.8"
      stroke="#7dd3fc"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="16" cy="16" r="2.7" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="1.2" />
  </svg>
);

const CstResetViewIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M16 7.5L23.5 11.8V20.2L16 24.5L8.5 20.2V11.8L16 7.5Z"
      fill="rgba(56,189,248,0.24)"
      stroke="#38bdf8"
      strokeWidth="1.55"
      strokeLinejoin="round"
    />
    <path d="M16 16V24.5M16 16L23.5 11.8M16 16L8.5 11.8" stroke="#bae6fd" strokeWidth="1.2" />
    <path
      d="M26.5 11.2A11.4 11.4 0 1 0 26.2 21.3"
      stroke="#34d399"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <path
      d="M23.6 11.8L27.1 11.6L26.5 8.1"
      stroke="#34d399"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CstCrispEdgesIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M16 4.5L26 12.2L22.2 25.5H9.8L6 12.2L16 4.5Z"
      fill="rgba(56,189,248,0.22)"
      stroke="#38bdf8"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M16 4.5L12.5 15.2L9.8 25.5M16 4.5L19.5 15.2L22.2 25.5M6 12.2H26" stroke="#7dd3fc" strokeWidth="1.15" />
    <path d="M24.8 4.8V9.2M22.6 7H27" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

const CstNewProjectIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M7 4.5H18.5L24.5 10.5V26.5C24.5 27.3 23.8 28 23 28H7C6.2 28 5.5 27.3 5.5 26.5V6C5.5 5.2 6.2 4.5 7 4.5Z"
      fill="rgba(56,189,248,0.16)"
      stroke="#38bdf8"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M18.5 4.5V10.5H24.5" stroke="#7dd3fc" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M9.5 15H17.5M9.5 19.2H15" stroke="#bae6fd" strokeWidth="1.3" strokeLinecap="round" />
    <circle cx="22.5" cy="22.5" r="5.5" fill="#0c4a6e" stroke="#34d399" strokeWidth="1.5" />
    <path d="M22.5 19.9V25.1M19.9 22.5H25.1" stroke="#6ee7b7" strokeWidth="1.65" strokeLinecap="round" />
  </svg>
);

const CstOpenProjectIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M4.5 9C4.5 7.9 5.4 7 6.5 7H13L15.4 9.6H24.5C25.6 9.6 26.5 10.5 26.5 11.6V14.2H6.5L4.5 23.8V9Z"
      fill="rgba(251,191,36,0.22)"
      stroke="#fbbf24"
      strokeWidth="1.55"
      strokeLinejoin="round"
    />
    <path
      d="M6.8 14.2H27.8L25.2 25C25 25.8 24.3 26.4 23.4 26.4H6.2C5.2 26.4 4.5 25.5 4.7 24.5L6.8 14.2Z"
      fill="rgba(56,189,248,0.24)"
      stroke="#38bdf8"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M12.2 20.3H21.2" stroke="#e0f2fe" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

const CstSaveProjectIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path
      d="M6 5.5H21.5L26.5 10.5V25C26.5 26.1 25.6 27 24.5 27H7.5C6.4 27 5.5 26.1 5.5 25V7.5C5.5 6.4 6.4 5.5 7.5 5.5Z"
      fill="rgba(16,185,129,0.2)"
      stroke="#34d399"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <rect x="9.5" y="5.5" width="10.5" height="7.2" rx="1.2" fill="rgba(56,189,248,0.26)" stroke="#7dd3fc" strokeWidth="1.3" />
    <rect x="16.5" y="7.4" width="1.8" height="3.4" rx="0.6" fill="#e0f2fe" />
    <rect x="9.2" y="16.8" width="13.6" height="10.2" rx="1.5" fill="rgba(14,165,233,0.2)" stroke="#38bdf8" strokeWidth="1.35" />
    <path d="M12 20.5H20M12 23.6H17.8" stroke="#bae6fd" strokeWidth="1.25" strokeLinecap="round" />
  </svg>
);

const CstCodeIdeIcon: React.FC = () => (
  <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect
      x="6.5"
      y="6.5"
      width="19"
      height="19"
      rx="3.2"
      fill="rgba(56,189,248,0.18)"
      stroke="#38bdf8"
      strokeWidth="1.65"
    />
    <path
      d="M11 3.5V6.5M16 3.5V6.5M21 3.5V6.5M11 25.5V28.5M16 25.5V28.5M21 25.5V28.5M3.5 11H6.5M3.5 16H6.5M3.5 21H6.5M25.5 11H28.5M25.5 16H28.5M25.5 21H28.5"
      stroke="#94a3b8"
      strokeWidth="1.45"
      strokeLinecap="round"
    />
    <path
      d="M13 12.6L9.8 16L13 19.4M19 12.6L22.2 16L19 19.4M17.2 11.8L14.8 20.2"
      stroke="#34d399"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const TopBar: React.FC<TopBarProps> = React.memo(({
  onNewProject,
  onOpenProject,
  onSaveProject,
  onCopyView,
  onExportImage,
  qualityMode,
  onSetQualityMode,
  crispEdges,
  onToggleCrispEdges,
  settingsOpen,
  onToggleSettings,
  onCloseSettings,
  ribbonCollapsed,
  onToggleRibbonCollapsed,
  onOpenBetaFeedback,
  appearance,
  onSelectPreset,
  onSetAccentHex,
  onSetFont,
  onSetMotion,
  onResetAppearance,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const muted = useStudioStore((s) => s.muted);
  const showPins = useStudioStore((s) => s.showPins);
  const showViOverlay = useStudioStore((s) => s.showViOverlay);
  const viewShowAxes = useStudioStore((s) => s.viewShowAxes);
  const viewShowBoundingBox = useStudioStore((s) => s.viewShowBoundingBox);
  const viewWireframe = useStudioStore((s) => s.viewWireframe);
  const viewShowGrid = useStudioStore((s) => s.viewShowGrid);
  const viewOrthographic = useStudioStore((s) => s.viewOrthographic);
  const viewMouseControl = useStudioStore((s) => s.viewMouseControl);
  const activeTool = useStudioStore((s) => s.activeTool);
  const wireStyle = useStudioStore((s) => s.wireStyle);
  const wireColor = useStudioStore((s) => s.wireColor);
  const probeChannelToConnect = useStudioStore((s) => s.probeChannelToConnect);
  const activeLeadConnect = useStudioStore((s) => s.activeLeadConnect);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const selection = useStudioStore((s) => s.selection);
  const burnedCount = useStudioStore((s) => {
    let count = 0;
    for (let i = 0; i < s.components.length; i++) {
      if (s.components[i].burnedOut) count++;
    }
    return count;
  });
  const wireCount = useStudioStore((s) => s.wires.length);
  const rigolInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-rigol-ds1054z')?.id ?? null
  );
  const psuInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-matrix-psu')?.id ?? null
  );
  const acInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-aps-500x')?.id ?? null
  );
  const dmmInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-rolls-mu118')?.id ?? null
  );
  const funcGenInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-rigol-dg1022z')?.id ?? null
  );
  const spectrumInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-rigol-dsa815')?.id ?? null
  );
  const rfMeterInstId = useStudioStore(
    (s) => s.instruments.find((i) => i.catalogId === 'inst-rf-field-meter')?.id ?? null
  );
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const activeProbeTargetKind = useStudioStore(
    (s) => s.rigol.channels[s.probeChannelToConnect]?.probeTarget?.kind ?? null
  );
  const simulationRunning = useStudioStore((s) => s.simulationRunning);
  const flirView = useStudioStore((s) => s.flirView);
  const rfWaveView = useStudioStore((s) => s.rfWaveView);
  const rfWaveChannel = useStudioStore((s) => s.rfWaveChannel);
  const rfWaveScope = useStudioStore((s) => s.rfWaveScope);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const returnStudio = useStudioStore((s) => s.returnStudio);
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const completedLabIds = useStudioStore((s) => s.completedLabIds);
  const codeEditorOpen = useStudioStore((s) => s.codeEditorOpen);

  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const setActiveSubTrack = useStudioStore((s) => s.setActiveSubTrack);
  const autoSave = useStudioStore((s) => s.autoSave);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const rotatePlacement = useStudioStore((s) => s.rotatePlacement);
  const startMovingComponent = useStudioStore((s) => s.startMovingComponent);
  const openDatasheetModal = useStudioStore((s) => s.openDatasheetModal);
  const setPickModalOpen = useStudioStore((s) => s.setPickModalOpen);
  const startPlacingDevice = useStudioStore((s) => s.startPlacingDevice);
  const addInstrument = useStudioStore((s) => s.addInstrument);
  const openLabModal = useStudioStore((s) => s.openLabModal);
  const startLab = useStudioStore((s) => s.startLab);
  const openBlackBoxModal = useStudioStore((s) => s.openBlackBoxModal);
  const enterSchematicMode = useStudioStore((s) => s.enterSchematicMode);
  const enterPcbMode = useStudioStore((s) => s.enterPcbMode);
  const openCodeEditor = useStudioStore((s) => s.openCodeEditor);
  const setWireStyle = useStudioStore((s) => s.setWireStyle);
  const setWireColor = useStudioStore((s) => s.setWireColor);
  const convertAllWiresStyle = useStudioStore((s) => s.convertAllWiresStyle);
  const startConnectingLead = useStudioStore((s) => s.startConnectingLead);
  const toggleRigolCalProbe = useStudioStore((s) => s.toggleRigolCalProbe);
  const connectRigolProbe = useStudioStore((s) => s.connectRigolProbe);
  const toggleShowPins = useStudioStore((s) => s.toggleShowPins);
  const toggleShowViOverlay = useStudioStore((s) => s.toggleShowViOverlay);
  const toggleViewShowAxes = useStudioStore((s) => s.toggleViewShowAxes);
  const toggleViewShowBoundingBox = useStudioStore((s) => s.toggleViewShowBoundingBox);
  const toggleViewWireframe = useStudioStore((s) => s.toggleViewWireframe);
  const toggleViewShowGrid = useStudioStore((s) => s.toggleViewShowGrid);
  const toggleViewOrthographic = useStudioStore((s) => s.toggleViewOrthographic);
  const setViewMouseControl = useStudioStore((s) => s.setViewMouseControl);
  const setTheme = useStudioStore((s) => s.setTheme);
  const setMuted = useStudioStore((s) => s.setMuted);
  const setLang = useStudioStore((s) => s.setLang);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);
  const toggleSimulationRunning = useStudioStore((s) => s.toggleSimulationRunning);
  const toggleFlirView = useStudioStore((s) => s.toggleFlirView);
  const toggleRfWaveView = useStudioStore((s) => s.toggleRfWaveView);
  const setRfWaveView = useStudioStore((s) => s.setRfWaveView);
  const setRfWaveChannel = useStudioStore((s) => s.setRfWaveChannel);
  const setRfWaveScope = useStudioStore((s) => s.setRfWaveScope);
  const repairAllComponents = useStudioStore((s) => s.repairAllComponents);

  const [activeTab, setActiveTab] = useState<RibbonTabId>('simulation');
  const [probeBoxInst, setProbeBoxInst] = useState<
    'all' | 'rigol' | 'psu' | 'ac' | 'dmm' | 'funcgen' | 'spectrum'
  >('all');
  const [wireConvertOpen, setWireConvertOpen] = useState(false);
  const [wirePopoverLeft, setWirePopoverLeft] = useState<number>(12);
  const [rfWaveMenuOpen, setRfWaveMenuOpen] = useState(false);
  const [rfWaveMenuLeft, setRfWaveMenuLeft] = useState<number>(12);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const [saveMenuPos, setSaveMenuPos] = useState<{ left: number; top: number }>({ left: 16, top: 112 });
  const [selectViewOpen, setSelectViewOpen] = useState(false);
  const [selectViewPos, setSelectViewPos] = useState<{ left: number; top: number }>({ left: 16, top: 112 });
  const [subTrackMenuOpen, setSubTrackMenuOpen] = useState(false);
  const [subTrackMenuPos, setSubTrackMenuPos] = useState<{ left: number; top: number }>({ left: 16, top: 38 });
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickIdx, setQuickIdx] = useState(0);

  const settingsPopoverRef = useRef<HTMLDivElement | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const wireConvertBtnRef = useRef<HTMLButtonElement | null>(null);
  const wireConvertPopoverRef = useRef<HTMLDivElement | null>(null);
  const rfWaveSplitRef = useRef<HTMLDivElement | null>(null);
  const rfWaveMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const rfWaveMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const saveMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const saveMenuRef = useRef<HTMLDivElement | null>(null);
  const selectViewBtnRef = useRef<HTMLButtonElement | null>(null);
  const selectViewMenuRef = useRef<HTMLDivElement | null>(null);
  const subTrackBtnRef = useRef<HTMLButtonElement | null>(null);
  const subTrackMenuRef = useRef<HTMLDivElement | null>(null);
  const ribbonBandRef = useRef<HTMLDivElement | null>(null);
  const quickSearchRef = useRef<HTMLDivElement | null>(null);
  const quickSearchInputRef = useRef<HTMLInputElement | null>(null);

  const t = getTranslations(lang);
  const hasWires = wireCount > 0;
  const selectedCompId = selection?.kind === 'component' ? selection.id : null;
  const subTrackSpec = useMemo(() => getSubTrackSpec(activeSubTrack), [activeSubTrack]);
  const subTrackLabs = useMemo(() => getLabsBySubTrack(activeSubTrack), [activeSubTrack]);
  const subTrackDoneCount = useMemo(
    () => subTrackLabs.filter((l) => completedLabIds.includes(l.id)).length,
    [subTrackLabs, completedLabIds]
  );
  const emphasizePcb = activeSubTrack === 'digital';

  const focusOrPlaceInstrument = useCallback(
    (
      catalogId:
        | 'inst-rigol-ds1054z'
        | 'inst-matrix-psu'
        | 'inst-aps-500x'
        | 'inst-rolls-mu118'
        | 'inst-rigol-dg1022z'
        | 'inst-rigol-dsa815'
        | 'inst-rf-field-meter'
    ) => {
      const existing = useStudioStore
        .getState()
        .instruments.find((i) => i.catalogId === catalogId);
      if (existing) {
        setFocusedInstrument(existing.id);
      } else {
        startPlacingDevice(catalogId);
      }
    },
    [setFocusedInstrument, startPlacingDevice]
  );

  const toggleInstrumentProbeBox = useCallback(
    (kind: 'rigol' | 'psu' | 'ac' | 'dmm' | 'funcgen' | 'spectrum') => {
      if (activeTool === 'probe' && probeBoxInst === kind) {
        setActiveTool('select');
        return;
      }
      const catalogMap = {
        rigol: 'inst-rigol-ds1054z',
        psu: 'inst-matrix-psu',
        ac: 'inst-aps-500x',
        dmm: 'inst-rolls-mu118',
        funcgen: 'inst-rigol-dg1022z',
        spectrum: 'inst-rigol-dsa815',
      } as const;
      const catId = catalogMap[kind];
      const hasInst = useStudioStore
        .getState()
        .instruments.some((i) => i.catalogId === catId);
      if (!hasInst) {
        addInstrument(catId);
      }
      setProbeBoxInst(kind);
      if (kind === 'rigol') {
        startConnectingLead({ instrument: 'rigol', channel: probeChannelToConnect });
      } else if (kind === 'psu') {
        startConnectingLead({ instrument: 'psu', channel: 1, polarity: 'pos' });
      } else if (kind === 'ac') {
        startConnectingLead({ instrument: 'ac', terminal: 'hot' });
      } else if (kind === 'funcgen') {
        startConnectingLead({ instrument: 'funcgen', channel: 1, polarity: 'sig' });
      } else if (kind === 'spectrum') {
        startConnectingLead({ instrument: 'spectrum', port: 'rfin' });
      } else {
        startConnectingLead({ instrument: 'dmm', terminal: 'red' });
      }
    },
    [activeTool, probeBoxInst, probeChannelToConnect, setActiveTool, addInstrument, startConnectingLead]
  );

  useEffect(() => {
    if (activeTool !== 'probe') {
      setProbeBoxInst('all');
    } else if (
      activeLeadConnect &&
      probeBoxInst !== 'all' &&
      activeLeadConnect.instrument !== probeBoxInst
    ) {
      setProbeBoxInst(activeLeadConnect.instrument);
    }
  }, [activeTool, activeLeadConnect, probeBoxInst]);

  const handleMacroCamera = useCallback(() => {
    if (selection?.kind === 'instrument') {
      setFocusedInstrument(selection.id);
    } else if (
      selection?.kind === 'component' ||
      selection?.kind === 'module' ||
      selection?.kind === 'scene-object'
    ) {
      issueCameraCommand('macro', selection.id);
    } else {
      issueCameraCommand('macro');
    }
  }, [issueCameraCommand, selection, setFocusedInstrument]);

  const handleHomeCamera = useCallback(() => {
    if (focusedInstrumentId) setFocusedInstrument(null);
    issueCameraCommand('home');
  }, [focusedInstrumentId, issueCameraCommand, setFocusedInstrument]);

  const computeFixedMenuPos = useCallback(
    (btn: HTMLElement | null, popWidth: number) => {
      if (!btn || typeof window === 'undefined') return { left: 12, top: 112 };
      const rect = btn.getBoundingClientRect();
      const margin = 10;
      const rawLeft = lang === 'fa' ? rect.right - popWidth : rect.left;
      const clampedLeft = Math.max(margin, Math.min(window.innerWidth - popWidth - margin, rawLeft));
      return { left: Math.round(clampedLeft), top: Math.round(rect.bottom + 6) };
    },
    [lang]
  );

  const updateWirePopoverPosition = useCallback(() => {
    const pos = computeFixedMenuPos(wireConvertBtnRef.current, 288);
    setWirePopoverLeft(pos.left);
  }, [computeFixedMenuPos]);

  const updateRfWaveMenuPosition = useCallback(() => {
    const pos = computeFixedMenuPos(rfWaveSplitRef.current ?? rfWaveMenuBtnRef.current, 232);
    setRfWaveMenuLeft(pos.left);
  }, [computeFixedMenuPos]);

  const updateSaveMenuPosition = useCallback(() => {
    setSaveMenuPos(computeFixedMenuPos(saveMenuBtnRef.current, 268));
  }, [computeFixedMenuPos]);

  const updateSelectViewPosition = useCallback(() => {
    setSelectViewPos(computeFixedMenuPos(selectViewBtnRef.current, 200));
  }, [computeFixedMenuPos]);

  const updateSubTrackMenuPosition = useCallback(() => {
    setSubTrackMenuPos(computeFixedMenuPos(subTrackBtnRef.current, 248));
  }, [computeFixedMenuPos]);

  const handleNavigateToExternalStudio = useCallback(
    (target: TargetStudioId) => {
      // Persist current sub-track bench state cleanly before leaving
      autoSave();
      const targetUrl = buildStudioSwitchUrl(target, activeSubTrack);
      if (typeof window !== 'undefined') {
        window.location.assign(targetUrl);
      }
    },
    [activeSubTrack, autoSave]
  );

  const renderSubTrackIcon = (trackId: ElectronicsSubTrackId, size = 13) => {
    switch (trackId) {
      case 'telecom':
        return <Radio size={size} />;
      case 'power':
        return <Zap size={size} />;
      case 'digital':
        return <Binary size={size} />;
      case 'embedded':
        return <Cpu size={size} />;
      case 'bioelectronics':
        return <HeartPulse size={size} />;
      default:
        return <Activity size={size} />;
    }
  };

  // Close transient popovers whenever active tab changes
  useEffect(() => {
    setSaveMenuOpen(false);
    setWireConvertOpen(false);
    setSelectViewOpen(false);
    setSubTrackMenuOpen(false);
  }, [activeTab, ribbonCollapsed]);

  // Global Alt+Q shortcut for Quick Search Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyQ') {
        e.preventDefault();
        setQuickSearchOpen((open) => {
          const next = !open;
          if (next) {
            onCloseSettings();
            setWireConvertOpen(false);
            setSaveMenuOpen(false);
            setSelectViewOpen(false);
            setSubTrackMenuOpen(false);
            setQuickQuery('');
            setQuickIdx(0);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCloseSettings]);

  // Focus Quick Search input & close on outside click / Escape
  useEffect(() => {
    if (!quickSearchOpen) return;
    const timer = window.setTimeout(() => quickSearchInputRef.current?.focus(), 20);
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (quickSearchRef.current?.contains(target)) return;
      setQuickSearchOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setQuickSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [quickSearchOpen]);

  // Save Split-Button dropdown dismissal
  useEffect(() => {
    if (!saveMenuOpen) return;
    updateSaveMenuPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (saveMenuBtnRef.current?.contains(target) || saveMenuRef.current?.contains(target)) {
        return;
      }
      setSaveMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSaveMenuOpen(false);
    };
    const navEl = ribbonBandRef.current;
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateSaveMenuPosition);
    navEl?.addEventListener('scroll', updateSaveMenuPosition, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateSaveMenuPosition);
      navEl?.removeEventListener('scroll', updateSaveMenuPosition);
    };
  }, [saveMenuOpen, updateSaveMenuPosition]);

  // Select View dropdown dismissal
  useEffect(() => {
    if (!selectViewOpen) return;
    updateSelectViewPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (selectViewBtnRef.current?.contains(target) || selectViewMenuRef.current?.contains(target)) {
        return;
      }
      setSelectViewOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectViewOpen(false);
    };
    const navEl = ribbonBandRef.current;
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateSelectViewPosition);
    navEl?.addEventListener('scroll', updateSelectViewPosition, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateSelectViewPosition);
      navEl?.removeEventListener('scroll', updateSelectViewPosition);
    };
  }, [selectViewOpen, updateSelectViewPosition]);

  // Wire converter popover anchoring & dismissal
  useEffect(() => {
    if (!wireConvertOpen) return;
    updateWirePopoverPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        wireConvertBtnRef.current?.contains(target) ||
        wireConvertPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setWireConvertOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWireConvertOpen(false);
    };
    const navEl = ribbonBandRef.current;
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateWirePopoverPosition);
    navEl?.addEventListener('scroll', updateWirePopoverPosition, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateWirePopoverPosition);
      navEl?.removeEventListener('scroll', updateWirePopoverPosition);
    };
  }, [wireConvertOpen, updateWirePopoverPosition]);

  // RF Wave Camera channel dropdown anchoring & dismissal (same pattern as Wire Convert)
  useEffect(() => {
    if (!rfWaveMenuOpen) return;
    updateRfWaveMenuPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        rfWaveMenuBtnRef.current?.contains(target) ||
        rfWaveMenuPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setRfWaveMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRfWaveMenuOpen(false);
    };
    const navEl = ribbonBandRef.current;
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateRfWaveMenuPosition);
    navEl?.addEventListener('scroll', updateRfWaveMenuPosition, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateRfWaveMenuPosition);
      navEl?.removeEventListener('scroll', updateRfWaveMenuPosition);
    };
  }, [rfWaveMenuOpen, updateRfWaveMenuPosition]);

  // Close Settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        settingsPopoverRef.current?.contains(target) ||
        settingsBtnRef.current?.contains(target)
      ) {
        return;
      }
      onCloseSettings();
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [settingsOpen, onCloseSettings]);

  // Sub-Track Switcher dropdown dismissal
  useEffect(() => {
    if (!subTrackMenuOpen) return;
    updateSubTrackMenuPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (subTrackBtnRef.current?.contains(target) || subTrackMenuRef.current?.contains(target)) {
        return;
      }
      setSubTrackMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSubTrackMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateSubTrackMenuPosition);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateSubTrackMenuPosition);
    };
  }, [subTrackMenuOpen, updateSubTrackMenuPosition]);

  // Quick Search searchable index (0 lazy imports — catalog, labs, instruments & actions only, ZERO fidelity entries)
  const quickSearchItems = useMemo<QuickSearchEntry[]>(() => {
    if (!quickSearchOpen) return [];
    const q = quickQuery.trim().toLowerCase();

    const selectedComp = selectedCompId
      ? useStudioStore.getState().components.find((c) => c.id === selectedCompId) ?? null
      : null;

    const contextualSelectionActions: QuickSearchEntry[] = [];
    if (selectedComp) {
      contextualSelectionActions.push(
        {
          id: 'act-sel-datasheet',
          group: 'action',
          title:
            lang === 'fa'
              ? `مشخصات و دیتاشیت (${selectedComp.designator})`
              : `Properties & Datasheet (${selectedComp.designator})`,
          subtitle:
            lang === 'fa'
              ? 'کنترل‌های قطعه، تله‌متری زنده و پارامترهای مهندسی'
              : 'Component controls, live telemetry & engineering specs',
          badge: 'I',
          keywords: 'datasheet specs properties parameters دیتاشیت مشخصات',
          run: () => openDatasheetModal(selectedComp.id, 'datasheet'),
        },
        {
          id: 'act-sel-pinout',
          group: 'action',
          title:
            lang === 'fa'
              ? `نقشه پایه‌ها و گره‌ها (${selectedComp.designator})`
              : `Pinout & Net Connections (${selectedComp.designator})`,
          subtitle:
            lang === 'fa'
              ? 'جدول کامل پایه‌ها، سوکت‌ها، گره‌ها و ولتاژ زنده'
              : 'Full pinout table with holes, nets & live voltages',
          badge: 'N',
          keywords: 'pinout pins nets sockets connections نقشه پایه اتصال',
          run: () => openDatasheetModal(selectedComp.id, 'pinout'),
        },
        {
          id: 'act-sel-move',
          group: 'action',
          title:
            lang === 'fa'
              ? `بیرون آوردن و جابجایی (${selectedComp.designator})`
              : `Unplug & Move (${selectedComp.designator})`,
          subtitle: lang === 'fa' ? 'جابجایی قطعه روی بردبورد' : 'Reposition component on bench',
          badge: 'M',
          keywords: 'move unplug reposition جابجایی بیرون آوردن',
          run: () => startMovingComponent(selectedComp.id),
        }
      );
    }
    if (selection) {
      contextualSelectionActions.push(
        {
          id: 'act-sel-rotate',
          group: 'action',
          title: lang === 'fa' ? 'چرخش ۹۰° انتخاب‌شده' : 'Rotate Selection 90°',
          subtitle: lang === 'fa' ? 'چرخش قطعه، بردبورد یا تجهیز (کلید R)' : 'Rotate selected object (R)',
          badge: 'R',
          keywords: 'rotate 90 turn flip چرخش',
          run: () => rotatePlacement(90),
        },
        {
          id: 'act-sel-zoom',
          group: 'action',
          title: lang === 'fa' ? 'زوم ماکرو روی انتخاب‌شده' : 'Macro Zoom to Selection',
          subtitle: lang === 'fa' ? 'نمای نزدیک دوربین روی عنصر انتخابی (کلید F)' : 'Frame selected object close-up (F)',
          badge: 'F',
          keywords: 'macro zoom focus frame زوم ماکرو',
          run: () => handleMacroCamera(),
        }
      );
    }

    const actions: QuickSearchEntry[] = [
      ...contextualSelectionActions,
      {
        id: 'act-pick',
        group: 'action',
        title: lang === 'fa' ? 'کتابخانه قطعات (Pick Devices)' : 'Pick Devices Library (P)',
        subtitle: lang === 'fa' ? 'افزودن مقاومت، آی‌سی، میکروکنترلر و سنسور' : 'Browse & place parts',
        badge: 'P',
        keywords: 'pick devices library parts resistor capacitor led ic قطعات کتابخانه',
        run: () => setPickModalOpen(true),
      },
      {
        id: 'act-schematic',
        group: 'action',
        title: lang === 'fa' ? 'شماتیک ۲بعدی و تحلیل مدار' : '2D Schematic & Waveform Lab',
        subtitle: lang === 'fa' ? 'تبدیل و شبیه‌سازی DC/AC/Transient' : 'Switch to 2D Schematic CAD',
        badge: '2D',
        keywords: 'schematic 2d waveform transient ac sweep شماتیک نمودار',
        run: () => enterSchematicMode(),
      },
      {
        id: 'act-pcb',
        group: 'action',
        title: lang === 'fa' ? 'طراحی PCB و مونتاژ ۳بعدی' : 'PCB Studio & 3D Assembly',
        subtitle: lang === 'fa' ? 'چیدمان بهینه، مسیریابی ۲لایه و نمای ۳بعدی' : 'Optimal 2-layer PCB & 3D assembly',
        badge: 'PCB',
        keywords: 'pcb autoroute board layout gerber برد مدار چاپی',
        run: () => enterPcbMode(),
      },
      {
        id: 'act-flir',
        group: 'action',
        title: lang === 'fa' ? 'دوربین حرارتی FLIR' : 'Toggle FLIR Thermal View',
        subtitle: lang === 'fa' ? 'نقشه دمای واقعی قطعات روی برد' : 'Ironbow thermal imaging overlay',
        badge: 'FLIR',
        keywords: 'flir thermal heat temperature حرارتی دما',
        run: () => toggleFlirView(),
      },
      {
        id: 'act-rf-wave',
        group: 'action',
        title: lang === 'fa' ? 'دوربین موج RF' : 'Toggle RF Wave Camera',
        subtitle:
          lang === 'fa'
            ? 'نمایش زنده میدان الکتریکی و مغناطیسی در صحنه ۳بعدی'
            : 'Live 3D electric & magnetic field visualization',
        badge: 'EM',
        keywords: 'wave rf em antenna electric magnetic field موج آنتن میدان الکتریکی مغناطیسی',
        run: () => toggleRfWaveView(),
      },
      {
        id: 'act-vi',
        group: 'action',
        title: lang === 'fa' ? 'نمایش ولتاژ و جریان زنده (V/I)' : 'Toggle Live V/I Overlay',
        subtitle: lang === 'fa' ? 'برچسب زنده ولتاژ، جریان و توان روی قطعات' : 'Live voltage & current callouts',
        badge: 'V/I',
        keywords: 'vi voltage current overlay ولتاژ جریان',
        run: () => toggleShowViOverlay(),
      },
      {
        id: 'act-labs',
        group: 'action',
        title:
          lang === 'fa'
            ? `تسک‌های ${subTrackSpec.shortTitleFa} (${subTrackLabs.length})`
            : `${subTrackSpec.shortTitleEn} Labs (${subTrackLabs.length})`,
        subtitle:
          lang === 'fa'
            ? `باز کردن لیست تسک‌های زیرمجموعه ${subTrackSpec.titleFa}`
            : `Open isolated labs for ${subTrackSpec.titleEn}`,
        badge: `${subTrackDoneCount}/${subTrackLabs.length}`,
        keywords: 'labs guided circuits آزمایشگاه تسک',
        run: () => openLabModal(),
      },
      {
        id: 'act-code',
        group: 'action',
        title: lang === 'fa' ? 'ویرایشگر کد Arduino C++' : 'Arduino C++ Code IDE',
        subtitle: lang === 'fa' ? 'برنامه‌نویسی Uno و ESP32 با سریال مانیتور' : 'Edit & upload sketch to MCU',
        badge: 'C++',
        keywords: 'arduino esp32 code ide c++ serial کدنویسی آردوینو',
        run: () => openCodeEditor(),
      },
      {
        id: 'act-bbx',
        group: 'action',
        title: lang === 'fa' ? 'پکیجر آی‌سی جعبه‌سیاه (Black Box)' : 'Black-Box IC Packager',
        subtitle: lang === 'fa' ? 'تبدیل مدار به آی‌سی DIP سفارشی و فایل .vcbbx.json' : 'Package circuit into custom DIP IC',
        badge: 'BBX',
        keywords: 'blackbox black box ic subcircuit vcbbx جعبه‌سیاه',
        run: () => openBlackBoxModal(),
      },
      {
        id: 'act-copy-view',
        group: 'action',
        title: t.viewCopyView,
        subtitle: lang === 'fa' ? 'کپی تصویر PNG نمای ۳بعدی به کلیپ‌بورد' : 'Copy 3D viewport PNG to clipboard',
        badge: 'PNG',
        keywords: 'copy view screenshot clipboard image کپی نما تصویر',
        run: () => onCopyView(),
      },
      {
        id: 'act-export-img',
        group: 'action',
        title: t.viewExportImage,
        subtitle: lang === 'fa' ? 'ذخیره تصویر باکیفیت PNG از میز کار ۳بعدی' : 'Download high-res 3D viewport PNG',
        badge: 'EXP',
        keywords: 'export image png save photo خروجی تصویر ذخیره',
        run: () => onExportImage(),
      },
      {
        id: 'act-wireframe',
        group: 'action',
        title: t.viewWireframe,
        subtitle: lang === 'fa' ? 'تغییر حالت نمای مش مهندسی (Wireframe)' : 'Toggle 3D engineering wireframe mesh',
        badge: 'MESH',
        keywords: 'wireframe mesh cad مش سه‌بعدی',
        run: () => toggleViewWireframe(),
      },
      {
        id: 'act-ortho',
        group: 'action',
        title: t.viewOrthographic,
        subtitle: lang === 'fa' ? 'جابجایی بین دوربین پرسپکتیو و ارتوگرافیک' : 'Toggle Perspective / Orthographic camera',
        badge: 'ORTHO',
        keywords: 'orthographic perspective camera ارتوگرافیک دوربین',
        run: () => toggleViewOrthographic(),
      },
      {
        id: 'act-tidy-routed',
        group: 'action',
        title: lang === 'fa' ? 'تبدیل همه سیم‌ها به مفتولی ۹۰°' : 'Convert All Wires to Flat 90°',
        subtitle: lang === 'fa' ? 'مسیریابی تمیز سیم‌ها روی بردبورد' : 'Auto-route board wires neatly',
        badge: '90°',
        keywords: 'wire routed flat tidy autoroute سیم مفتولی',
        run: () => convertAllWiresStyle('routed', true),
      },
    ];

    const instEntries: QuickSearchEntry[] = [
      {
        id: 'inst-rigol',
        group: 'instrument',
        title: 'RIGOL DS1054Z',
        subtitle: rigolInstId
          ? lang === 'fa'
            ? 'فوکوس روی پنل اسیلوسکوپ'
            : 'Focus Oscilloscope Front Panel'
          : lang === 'fa'
            ? 'افزودن اسیلوسکوپ ۴ کاناله به میز'
            : 'Place 4-Ch Digital Oscilloscope',
        badge: rigolInstId ? 'FOCUS' : 'ADD',
        keywords: 'rigol ds1054z scope oscilloscope اسیلوسکوپ',
        run: () => focusOrPlaceInstrument('inst-rigol-ds1054z'),
      },
      {
        id: 'inst-psu',
        group: 'instrument',
        title: 'MATRIX MPS-3005H-3 DC PSU',
        subtitle: psuInstId
          ? lang === 'fa'
            ? 'فوکوس روی منبع تغذیه DC'
            : 'Focus DC Bench Power Supply'
          : lang === 'fa'
            ? 'افزودن منبع تغذیه DC سه کاناله'
            : 'Place 3-Ch DC Bench Power Supply',
        badge: psuInstId ? 'FOCUS' : 'ADD',
        keywords: 'matrix psu power supply dc منبع تغذیه',
        run: () => focusOrPlaceInstrument('inst-matrix-psu'),
      },
      {
        id: 'inst-ac',
        group: 'instrument',
        title: 'APS-500X AC Function Source',
        subtitle: acInstId
          ? lang === 'fa'
            ? 'فوکوس روی منبع متناوب AC'
            : 'Focus AC Function / Power Source'
          : lang === 'fa'
            ? 'افزودن منبع سیگنال و تغذیه AC'
            : 'Place 10Hz–10MHz AC Function Source',
        badge: acInstId ? 'FOCUS' : 'ADD',
        keywords: 'aps 500x ac function generator sine square triangle منبع متناوب',
        run: () => focusOrPlaceInstrument('inst-aps-500x'),
      },
      {
        id: 'inst-dmm',
        group: 'instrument',
        title: 'ROLLS MU118 DMM',
        subtitle: dmmInstId
          ? lang === 'fa'
            ? 'فوکوس روی مولتی‌متر دیجیتال'
            : 'Focus Digital Multimeter'
          : lang === 'fa'
            ? 'افزودن مولتی‌متر دیجیتال به میز'
            : 'Place Digital Multimeter',
        badge: dmmInstId ? 'FOCUS' : 'ADD',
        keywords: 'rolls mu118 dmm multimeter ohm volt مولتی متر',
        run: () => focusOrPlaceInstrument('inst-rolls-mu118'),
      },
    ];

    if (!q) {
      return [...actions.slice(0, 6), ...instEntries];
    }

    const matchedActions = actions.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
    const matchedInst = instEntries.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.subtitle.toLowerCase().includes(q) ||
        i.keywords.toLowerCase().includes(q)
    );
    const matchedParts: QuickSearchEntry[] = DEVICE_CATALOG.filter((d) => {
      if (d.category === 'instruments') return false;
      return (
        d.partNumber.toLowerCase().includes(q) ||
        d.nameEn.toLowerCase().includes(q) ||
        d.nameFa.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q)
      );
    })
      .slice(0, 7)
      .map((d) => ({
        id: `part-${d.id}`,
        group: 'part',
        title: `${d.partNumber} · ${lang === 'fa' ? d.nameFa : d.nameEn}`,
        subtitle: lang === 'fa' ? 'جای‌گذاری قطعه روی میز کار' : 'Start placing component on bench',
        badge: d.defaultValue ?? d.category.toUpperCase(),
        keywords: d.id,
        run: () => startPlacingDevice(d.id),
      }));

    const matchedLabs: QuickSearchEntry[] = subTrackLabs
      .filter(
        (lab) =>
          lab.titleEn.toLowerCase().includes(q) ||
          lab.titleFa.toLowerCase().includes(q) ||
          lab.id.toLowerCase().includes(q) ||
          `lab ${lab.number}`.includes(q) ||
          String(lab.number) === q
      )
      .slice(0, 5)
      .map((lab) => ({
        id: `lab-${lab.id}`,
        group: 'lab',
        title: `#${lab.number} · ${lang === 'fa' ? lab.titleFa : lab.titleEn}`,
        subtitle: lang === 'fa' ? 'شروع مستقیم آزمایشگاه' : 'Start guided circuit lab',
        badge: `LAB ${lab.number}`,
        keywords: lab.id,
        run: () => startLab(lab.id),
      }));

    return [...matchedActions, ...matchedInst, ...matchedParts, ...matchedLabs].slice(0, 14);
  }, [
    acInstId,
    convertAllWiresStyle,
    dmmInstId,
    enterPcbMode,
    enterSchematicMode,
    focusOrPlaceInstrument,
    handleMacroCamera,
    lang,
    onCopyView,
    onExportImage,
    openBlackBoxModal,
    openCodeEditor,
    openDatasheetModal,
    openLabModal,
    psuInstId,
    quickQuery,
    quickSearchOpen,
    rigolInstId,
    rotatePlacement,
    selectedCompId,
    selection,
    setPickModalOpen,
    startLab,
    startMovingComponent,
    startPlacingDevice,
    subTrackDoneCount,
    subTrackLabs,
    subTrackSpec,
    t.viewCopyView,
    t.viewExportImage,
    t.viewOrthographic,
    t.viewWireframe,
    toggleFlirView,
    toggleRfWaveView,
    toggleShowViOverlay,
    toggleViewOrthographic,
    toggleViewWireframe,
  ]);

  const executeQuickEntry = useCallback((entry: QuickSearchEntry) => {
    setQuickSearchOpen(false);
    setQuickQuery('');
    entry.run();
  }, []);

  const handleSelectRibbonTab = (tab: RibbonTabId) => {
    setActiveTab(tab);
    if (ribbonCollapsed) {
      onToggleRibbonCollapsed(false);
    }
  };

  const tabs: Array<{ id: RibbonTabId; label: string; shortLabel: string }> = [
    { id: 'simulation', label: t.ribbonTabSimulation, shortLabel: t.ribbonTabSimulation },
    {
      id: 'instruments',
      label: t.ribbonTabInstruments,
      shortLabel: lang === 'fa' ? 'تجهیزات' : 'Bench',
    },
    { id: 'view', label: t.ribbonTabView, shortLabel: t.ribbonTabView },
  ];

  return (
    <>
      <header
        className={`vc-topbar vc-cst-ribbon ${ribbonCollapsed ? 'collapsed' : ''}`}
        role="banner"
        data-testid="cst-ribbon-header"
      >
        {/* ==================== ROW 1: CST STEEL-BLUE TITLE & 4-TAB BAR (34 px) ==================== */}
        <div className="vc-ribbon-titlebar">
          {/* START: Brand + Quick Access Toolbar (Undo, Redo) + 4 Tabs */}
          <div className="vc-ribbon-title-start">
            <div className="vc-ribbon-brand">
              <div className="vc-ribbon-brand-mark" aria-hidden="true">
                <CircuitLoftLogo size={24} />
              </div>
              <span className="vc-ribbon-brand-name eng-ltr">
                CIRCUIT<span className="vc-brand-word-light">LOFT</span>
              </span>
            </div>

            <div className="vc-ribbon-qat" role="toolbar" aria-label="Quick Access Toolbar">
              <button
                type="button"
                className="vc-qat-btn"
                onClick={() => undo()}
                disabled={!canUndo}
                title={`${t.undo} (Ctrl+Z)`}
                aria-label={t.undo}
                data-testid="qat-undo-btn"
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                className="vc-qat-btn"
                onClick={() => redo()}
                disabled={!canRedo}
                title={`${t.redo} (Ctrl+Y)`}
                aria-label={t.redo}
                data-testid="qat-redo-btn"
              >
                <Redo2 size={13} />
              </button>
            </div>

            {/* Compact Sub-Track Pill */}
            <div className="vc-topbar-nav-pills">
              <button
                ref={subTrackBtnRef}
                type="button"
                className={`vc-topbar-subtrack-pill ${subTrackMenuOpen ? 'active' : ''}`}
                style={{ '--track-accent': subTrackSpec.accentHex } as React.CSSProperties}
                onClick={() => {
                  onCloseSettings();
                  setQuickSearchOpen(false);
                  if (!subTrackMenuOpen) updateSubTrackMenuPosition();
                  setSubTrackMenuOpen((v) => !v);
                }}
                aria-expanded={subTrackMenuOpen}
                aria-haspopup="menu"
                title={
                  lang === 'fa'
                    ? `تغییر زیرمجموعه الکترونیک (${subTrackSpec.titleFa})`
                    : `Switch Electronics Sub-Track (${subTrackSpec.titleEn})`
                }
                data-testid="topbar-subtrack-pill"
              >
                <span className="vc-topbar-subtrack-dot" aria-hidden="true" />
                <span className="vc-topbar-subtrack-prefix">
                  {lang === 'fa' ? 'الکترونیک ·' : 'Electronics ·'}
                </span>
                <span className="vc-topbar-subtrack-name">
                  {lang === 'fa' ? subTrackSpec.shortTitleFa : subTrackSpec.shortTitleEn}
                </span>
                <ChevronDown size={11} className="vc-topbar-pill-caret" />
              </button>

              {returnStudio && (
                <button
                  type="button"
                  className="vc-topbar-studio-pill return-pill"
                  style={
                    {
                      '--studio-accent': TARGET_STUDIO_META[returnStudio].accentHex,
                    } as React.CSSProperties
                  }
                  onClick={() => handleNavigateToExternalStudio(returnStudio)}
                  title={
                    lang === 'fa'
                      ? `بازگشت مستقیم به ${TARGET_STUDIO_META[returnStudio].titleFa}`
                      : `Return to ${TARGET_STUDIO_META[returnStudio].titleEn}`
                  }
                  data-testid="topbar-return-studio-btn"
                >
                  <span>
                    {lang === 'fa'
                      ? `بازگشت به ${TARGET_STUDIO_META[returnStudio].shortFa}`
                      : `Back to ${TARGET_STUDIO_META[returnStudio].shortEn}`}
                  </span>
                  <ArrowUpRight size={11} />
                </button>
              )}
            </div>

            {/* 3 Core CST Ribbon Tabs */}
            <nav className="vc-ribbon-tabs" role="tablist" aria-label="Workbench Ribbon Tabs">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id && !ribbonCollapsed;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={`vc-ribbon-tab ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectRibbonTab(tab.id)}
                    onDoubleClick={() => onToggleRibbonCollapsed()}
                    data-testid={`ribbon-tab-${tab.id}`}
                  >
                    <span className="vc-ribbon-tab-full">{tab.label}</span>
                    <span className="vc-ribbon-tab-short">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* END: Beta Report Bug, Quick Search (Alt+Q), Theme, FA/EN, Settings, Collapse */}
          <div className="vc-ribbon-title-end">
            {onOpenBetaFeedback && (
              <button
                type="button"
                className="vc-beta-topbar-btn"
                onClick={onOpenBetaFeedback}
                title={
                  lang === 'fa'
                    ? 'گزارش باگ و ارسال مشخصات عیب‌یابی (Beta)'
                    : 'Beta · Report Bug & Copy Diagnostics'
                }
                data-testid="beta-feedback-btn"
              >
                <Bug size={11.5} />
                <span className="vc-beta-topbar-label">
                  {lang === 'fa' ? 'گزارش باگ · Beta' : 'Beta · Report Bug'}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`vc-ribbon-search-btn ${quickSearchOpen ? 'active' : ''}`}
              onClick={() => {
                onCloseSettings();
                setWireConvertOpen(false);
                setSaveMenuOpen(false);
                setSelectViewOpen(false);
                setSubTrackMenuOpen(false);
                setQuickQuery('');
                setQuickIdx(0);
                setQuickSearchOpen((v) => !v);
              }}
              title={`${t.ribbonQuickSearch} (Alt+Q)`}
              aria-label={t.ribbonQuickSearch}
              data-testid="ribbon-quick-search"
            >
              <Search size={12} />
              <span className="vc-ribbon-search-text">{t.ribbonQuickSearch}</span>
              <span className="vc-ribbon-search-kbd eng-ltr">Alt+Q</span>
            </button>

            <button
              type="button"
              className="vc-qat-btn vc-qat-theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? t.themeLight : t.themeDark}
              aria-label={theme === 'dark' ? t.themeLight : t.themeDark}
              data-testid="topbar-theme-toggle"
            >
              {theme === 'dark' ? (
                <Sun size={13} style={{ color: '#fbbf24' }} />
              ) : (
                <Moon size={13} style={{ color: '#4f46e5' }} />
              )}
              <span>{theme === 'dark' ? (lang === 'fa' ? 'روشن' : 'Light') : lang === 'fa' ? 'تاریک' : 'Dark'}</span>
            </button>

            <button
              type="button"
              className="vc-qat-btn vc-qat-lang eng-ltr"
              onClick={() => setLang(lang === 'fa' ? 'en' : 'fa')}
              title={t.settingsLanguage}
              aria-label={t.settingsLanguage}
              data-testid="topbar-lang-toggle"
            >
              {lang === 'fa' ? 'EN' : 'FA'}
            </button>

            <button
              ref={settingsBtnRef}
              type="button"
              className={`vc-qat-btn vc-qat-customize ${settingsOpen ? 'active' : ''}`}
              onClick={onToggleSettings}
              title={t.settingsTitle}
              aria-label={t.settingsTitle}
              aria-expanded={settingsOpen}
              data-testid="settings-btn"
            >
              <Sliders size={13} />
              <span>{t.settingsCustomizeBtn}</span>
            </button>

            <button
              type="button"
              className="vc-qat-btn"
              onClick={() => onToggleRibbonCollapsed()}
              title={ribbonCollapsed ? t.ribbonExpand : t.ribbonCollapse}
              aria-label={ribbonCollapsed ? t.ribbonExpand : t.ribbonCollapse}
              aria-expanded={!ribbonCollapsed}
              data-testid="ribbon-collapse-btn"
            >
              {ribbonCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            </button>
          </div>
        </div>

        {/* ==================== ROW 2: CST GROUPED COMMAND BAND (78 px) ==================== */}
        {!ribbonCollapsed && (
          <div
            ref={ribbonBandRef}
            className="vc-ribbon-band"
            role="tabpanel"
            aria-label={tabs.find((x) => x.id === activeTab)?.label}
            data-testid={`ribbon-panel-${activeTab}`}
          >
            {/* ---------- TAB 1: SIMULATION (PROJECT + CODE FIRST, THEN WIRING, SIMULATION, ANALYSIS) ---------- */}
            {activeTab === 'simulation' && (
              <>
                {/* Group 1: Project (New, Open, Save Split-Button) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-cst-tile"
                      onClick={onNewProject}
                      title={t.newProject}
                      data-testid="ribbon-new-project-btn"
                    >
                      <CstNewProjectIcon />
                      <span>{t.newProject}</span>
                    </button>

                    <button
                      type="button"
                      className="vc-cst-tile"
                      onClick={onOpenProject}
                      title={`${t.openProject} (Ctrl+O)`}
                      data-testid="ribbon-open-project-btn"
                    >
                      <CstOpenProjectIcon />
                      <span>{t.openProject}</span>
                    </button>

                    {/* Save Split-Button (Primary Save + Chevron Dropdown with Save .vclab & Save as Black-Box IC) */}
                    <div
                      className={`vc-rib-split ${saveMenuOpen ? 'open' : ''}`}
                      data-testid="ribbon-save-split"
                    >
                      <button
                        type="button"
                        className="vc-rib-split-main"
                        onClick={onSaveProject}
                        title={`${t.saveProject} (Ctrl+S)`}
                        data-testid="ribbon-save-main-btn"
                      >
                        <CstSaveProjectIcon />
                        <span>{t.ribbonSaveShort}</span>
                      </button>
                      <button
                        ref={saveMenuBtnRef}
                        type="button"
                        className={`vc-rib-split-caret ${saveMenuOpen ? 'active' : ''}`}
                        onClick={() => {
                          setWireConvertOpen(false);
                          if (!saveMenuOpen) updateSaveMenuPosition();
                          setSaveMenuOpen((v) => !v);
                        }}
                        aria-expanded={saveMenuOpen}
                        aria-haspopup="menu"
                        aria-label={t.ribbonSaveMenuLabel}
                        title={t.ribbonSaveMenuLabel}
                        data-testid="ribbon-save-menu-btn"
                      >
                        <ChevronDown size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpProject}</div>
                </div>

                {/* Group 1B: Parts & Labs (Prominently reachable on default Home/Simulation tab!) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-rib-lg primary"
                      onClick={() => setPickModalOpen(true)}
                      title={`${t.toolPickDevices} (P)`}
                      data-testid="ribbon-home-pick-devices"
                    >
                      <Cpu size={19} />
                      <span>{lang === 'fa' ? 'انتخاب قطعات' : 'Pick Devices'}</span>
                    </button>

                    <button
                      type="button"
                      className={`vc-rib-lg ${activeLabId ? 'active' : ''}`}
                      onClick={() => openLabModal()}
                      title={`${t.labsBtn} (L)`}
                      data-testid="ribbon-home-labs-btn"
                    >
                      <GraduationCap size={19} style={{ color: subTrackSpec.accentHex }} />
                      <span>{lang === 'fa' ? 'آزمایشگاه‌ها' : 'Labs'}</span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">
                    {lang === 'fa' ? 'قطعات و آزمایش' : 'Library & Labs'}
                  </div>
                </div>

                {/* Group 2: Code (Arduino Uno / ESP32 C++ IDE) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className={`vc-cst-tile ${codeEditorOpen ? 'active' : ''}`}
                      onClick={() => openCodeEditor()}
                      title={t.hubCodeTitle}
                      data-testid="ribbon-tool-code"
                    >
                      <CstCodeIdeIcon />
                      <span>{t.ribbonCodeMcuLabel}</span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpCode}</div>
                </div>

                {/* Group 3: Wiring (2 stacked buttons: Wire + Convert Wires) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <div className="vc-rib-stack">
                      <button
                        type="button"
                        className={`vc-rib-sm ${activeTool === 'wire' ? 'active' : ''}`}
                        onClick={() => setActiveTool(activeTool === 'wire' ? 'select' : 'wire')}
                        title={
                          lang === 'fa'
                            ? 'سیم‌کشی (انتخاب مفتولی ۹۰°، جامپر قوسی و رنگ‌بندی)'
                            : 'Wire Tool (Flat 90°, Arched Jumper & Colors)'
                        }
                        data-testid="topbar-wire-tool-btn"
                      >
                        <Cable size={12} />
                        <span>{lang === 'fa' ? 'سیم' : 'Wire'}</span>
                      </button>

                      <button
                        ref={wireConvertBtnRef}
                        type="button"
                        className={`vc-rib-sm ${wireConvertOpen ? 'active' : ''}`}
                        onClick={() => {
                          setSaveMenuOpen(false);
                          setRfWaveMenuOpen(false);
                          if (!wireConvertOpen) updateWirePopoverPosition();
                          setWireConvertOpen((v) => !v);
                        }}
                        aria-expanded={wireConvertOpen}
                        aria-haspopup="menu"
                        title={lang === 'fa' ? 'تبدیل و مرتب‌سازی سیم‌ها' : 'Convert & Tidy Wires'}
                        data-testid="wire-convert-menu-btn"
                      >
                        <Wand2 size={12} />
                        <span>{lang === 'fa' ? 'تبدیل سیم' : 'Convert'}</span>
                        <ChevronDown size={10} style={{ opacity: 0.72 }} />
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpWiring}</div>
                </div>

                {/* Group: Simulation */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className={`vc-rib-lg ${simulationRunning ? 'live' : 'paused'}`}
                      onClick={() => toggleSimulationRunning()}
                      title={simulationRunning ? `${t.simPause} (Space)` : `${t.simPlay} (Space)`}
                      data-testid="sim-play-pause-btn"
                    >
                      {simulationRunning ? <Pause size={20} /> : <Play size={20} />}
                      <span>
                        {simulationRunning
                          ? lang === 'fa'
                            ? 'اجرای زنده'
                            : 'Live Run'
                          : lang === 'fa'
                            ? 'مکث مدار'
                            : 'Paused'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`vc-rib-lg ${burnedCount > 0 ? 'danger vc-pulse-danger' : ''}`}
                      onClick={() => repairAllComponents()}
                      title={burnedCount > 0 ? `${t.repairAll} (${burnedCount})` : t.repairAll}
                      data-testid="ribbon-sim-repair-btn"
                    >
                      <Wrench size={19} />
                      <span>
                        {burnedCount > 0
                          ? lang === 'fa'
                            ? `تعمیر (${burnedCount})`
                            : `Repair (${burnedCount})`
                          : lang === 'fa'
                            ? 'تعمیر و ریست'
                            : 'Repair & Reset'}
                      </span>
                    </button>

                    <div className="vc-rib-stack">
                      <button
                        type="button"
                        className={`vc-rib-xs ${flirView ? 'flir' : ''}`}
                        onClick={() => toggleFlirView()}
                        title={t.flirToggle}
                        data-testid="flir-toggle-btn"
                      >
                        <Sparkles size={11} style={{ color: '#fb923c' }} />
                        <span>{lang === 'fa' ? 'دوربین FLIR' : 'FLIR Camera'}</span>
                      </button>
                      <div
                        ref={rfWaveSplitRef}
                        className={`vc-rib-xs-split ${rfWaveView ? 'rf-wave' : ''} ${rfWaveMenuOpen ? 'open' : ''}`}
                      >
                        <button
                          type="button"
                          className={`vc-rib-xs vc-rib-xs-main ${rfWaveView ? 'rf-wave' : ''}`}
                          onClick={() => toggleRfWaveView()}
                          title={t.rfWaveToggle}
                          data-testid="rf-wave-toggle-btn"
                        >
                          <Radio size={11} style={{ color: '#38bdf8' }} />
                          <span>{lang === 'fa' ? 'دوربین موج' : 'Wave Camera'}</span>
                          {rfWaveView && (
                            <span className="vc-rf-wave-pill-tag eng-ltr-inline">
                              {rfWaveChannel.toUpperCase()}
                            </span>
                          )}
                        </button>
                        <button
                          ref={rfWaveMenuBtnRef}
                          type="button"
                          className={`vc-rib-xs vc-rib-xs-caret ${rfWaveView ? 'rf-wave' : ''} ${rfWaveMenuOpen ? 'active' : ''}`}
                          onClick={() => {
                            setSaveMenuOpen(false);
                            setWireConvertOpen(false);
                            if (!rfWaveMenuOpen) updateRfWaveMenuPosition();
                            setRfWaveMenuOpen((v) => !v);
                          }}
                          aria-expanded={rfWaveMenuOpen}
                          aria-haspopup="menu"
                          title={
                            lang === 'fa'
                              ? 'انتخاب نوع میدان (EM / E / H)'
                              : 'Select Field Channel (EM / E / H)'
                          }
                          data-testid="rf-wave-menu-btn"
                        >
                          <ChevronDown size={10} style={{ opacity: 0.78 }} />
                        </button>
                      </div>
                    </div>

                    <div className="vc-rib-stack">
                      <button
                        type="button"
                        className={`vc-rib-xs ${showViOverlay ? 'active' : ''}`}
                        onClick={() => toggleShowViOverlay()}
                        title={t.showViOverlayTooltip}
                        data-testid="vi-overlay-toggle-btn"
                      >
                        <Zap size={11} style={{ color: '#fbbf24' }} />
                        <span>{lang === 'fa' ? 'نمایش V/I' : 'Show V/I'}</span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-xs ${
                          activeProbeTargetKind === 'cal-lug' ? 'active' : ''
                        }`}
                        onClick={() => toggleRigolCalProbe(probeChannelToConnect)}
                        data-testid="ribbon-cal-btn"
                      >
                        <Sliders size={11} style={{ color: '#38bdf8' }} />
                        <span>{lang === 'fa' ? 'کالیبراسیون 1kHz' : '1kHz CAL'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpSim}</div>
                </div>

                {/* Group: Analysis & Export */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-rib-lg"
                      onClick={() => enterSchematicMode()}
                      data-testid="ribbon-schematic-btn"
                    >
                      <GitBranch size={20} style={{ color: '#38bdf8' }} />
                      <span>{lang === 'fa' ? 'شماتیک ۲بعدی' : '2D Schematic'}</span>
                    </button>
                    <button
                      type="button"
                      className={`vc-rib-lg ${emphasizePcb ? 'pcb-core-emphasized' : ''}`}
                      onClick={() => enterPcbMode()}
                      data-testid="ribbon-pcb-btn"
                    >
                      <CircuitBoard size={20} style={{ color: '#34d399' }} />
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span>{lang === 'fa' ? 'طراحی PCB' : 'PCB Studio'}</span>
                        {emphasizePcb && (
                          <span className="vc-pcb-core-pill">
                            {lang === 'fa' ? 'محوری' : 'Core'}
                          </span>
                        )}
                      </span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpAnalysis}</div>
                </div>
              </>
            )}

            {/* ---------- TAB 3: EQUIPMENT (PARTS, BOARDS, INSTRUMENTS & LABS) ---------- */}
            {activeTab === 'instruments' && (
              <>
                {/* Group: Parts, Breadboard & Arduino */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-rib-lg primary"
                      onClick={() => setPickModalOpen(true)}
                      title={t.toolPickDevices}
                      data-testid="topbar-pick-devices"
                    >
                      <Cpu size={20} />
                      <span>{lang === 'fa' ? 'انتخاب قطعات (P)' : 'Pick Devices (P)'}</span>
                    </button>

                    <button
                      type="button"
                      className="vc-rib-lg"
                      onClick={() => startPlacingDevice('bb-830')}
                      title={
                        lang === 'fa'
                          ? 'افزودن بردبورد ۸۳۰ سوراخ MB-102'
                          : 'Add 830-tie MB-102 Breadboard'
                      }
                      data-testid="ribbon-add-mb102"
                    >
                      <Layers size={20} style={{ color: '#38bdf8' }} />
                      <span>{lang === 'fa' ? 'بردبورد' : 'Breadboard'}</span>
                    </button>

                    <button
                      type="button"
                      className="vc-rib-lg"
                      onClick={() => startPlacingDevice('arduino-uno-r3')}
                      title={
                        lang === 'fa'
                          ? 'افزودن برد میکروکنترلر آردوینو Uno R3'
                          : 'Add Arduino Uno R3 Microcontroller Board'
                      }
                      data-testid="ribbon-add-arduino"
                    >
                      <Cpu size={20} style={{ color: '#2dd4bf' }} />
                      <span>{lang === 'fa' ? 'آردوینو' : 'Arduino'}</span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpPartsBoard}</div>
                </div>

                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          rigolInstId && focusedInstrumentId === rigolInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-rigol-ds1054z')}
                        title="RIGOL DS1054Z 4CH Oscilloscope"
                        data-testid="ribbon-inst-rigol"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconRigolScope />
                          {rigolInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>{lang === 'fa' ? 'اسیلوسکوپ' : 'Oscilloscope'}</span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'rigol' || activeLeadConnect?.instrument === 'rigol')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('rigol')}
                        title={lang === 'fa' ? 'پراب‌های اسیلوسکوپ RIGOL' : 'RIGOL Scope Probes'}
                        aria-label={lang === 'fa' ? 'پراب‌های اسیلوسکوپ RIGOL' : 'RIGOL Scope Probes'}
                        data-testid="ribbon-inst-probe-rigol"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>

                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          psuInstId && focusedInstrumentId === psuInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-matrix-psu')}
                        title="MATRIX MPS-3005H-3 Triple DC PSU"
                        data-testid="ribbon-inst-psu"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconMatrixPsu />
                          {psuInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>
                          {lang === 'fa' ? (
                            <>
                              منبع <span className="eng-ltr-inline">DC</span>
                            </>
                          ) : (
                            'DC Supply'
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'psu' || activeLeadConnect?.instrument === 'psu')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('psu')}
                        title={lang === 'fa' ? 'پراب‌های منبع تغذیه DC' : 'DC PSU Output Leads'}
                        aria-label={lang === 'fa' ? 'پراب‌های منبع تغذیه DC' : 'DC PSU Output Leads'}
                        data-testid="ribbon-inst-probe-psu"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>

                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          acInstId && focusedInstrumentId === acInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-aps-500x')}
                        title="APS-500X Programmable AC Source"
                        data-testid="ribbon-inst-ac"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconApsAc />
                          {acInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>
                          {lang === 'fa' ? (
                            <>
                              منبع <span className="eng-ltr-inline">AC</span>
                            </>
                          ) : (
                            'AC Source'
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'ac' || activeLeadConnect?.instrument === 'ac')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('ac')}
                        title={lang === 'fa' ? 'پراب‌های منبع متناوب AC' : 'AC Source Output Leads'}
                        aria-label={lang === 'fa' ? 'پراب‌های منبع متناوب AC' : 'AC Source Output Leads'}
                        data-testid="ribbon-inst-probe-ac"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>

                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          dmmInstId && focusedInstrumentId === dmmInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-rolls-mu118')}
                        title="ROLLS MU118 True-RMS Digital Multimeter"
                        data-testid="ribbon-inst-dmm"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconRollsDmm />
                          {dmmInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>{lang === 'fa' ? 'مولتی‌متر' : 'Multimeter'}</span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'dmm' || activeLeadConnect?.instrument === 'dmm')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('dmm')}
                        title={lang === 'fa' ? 'پراب‌های مولتی‌متر دیجیتال' : 'Multimeter Probes'}
                        aria-label={lang === 'fa' ? 'پراب‌های مولتی‌متر دیجیتال' : 'Multimeter Probes'}
                        data-testid="ribbon-inst-probe-dmm"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.ribbonGrpBenchInstruments}</div>
                </div>

                {/* Phase 55: Telecom & RF Bench Instruments (Function Gen, Spectrum Analyzer, 3-Axis RF Field Meter) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          funcGenInstId && focusedInstrumentId === funcGenInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-rigol-dg1022z')}
                        title={
                          lang === 'fa'
                            ? 'فانکشن ژنراتور دوکاناله DDS مدل RIGOL DG1022Z (۲۵MHz)'
                            : 'RIGOL DG1022Z 25 MHz Dual-Channel DDS Function Generator'
                        }
                        data-testid="ribbon-inst-dg1022z"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconRigolDg1022z />
                          {funcGenInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>{lang === 'fa' ? 'فانکشن ژنراتور' : 'Function Gen'}</span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'funcgen' || activeLeadConnect?.instrument === 'funcgen')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('funcgen')}
                        title={lang === 'fa' ? 'پراب‌های خروجی DG1022Z (CH1 / CH2)' : 'DG1022Z BNC Output Leads'}
                        aria-label={lang === 'fa' ? 'پراب‌های خروجی DG1022Z' : 'DG1022Z Output Leads'}
                        data-testid="ribbon-inst-probe-dg1022z"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>

                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          spectrumInstId && focusedInstrumentId === spectrumInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-rigol-dsa815')}
                        title={
                          lang === 'fa'
                            ? 'اسپکتروم آنالایزر رومیزی RIGOL DSA815-TG (طیف + Waterfall + Air Sense)'
                            : 'RIGOL DSA815-TG 1.5 GHz RF Spectrum Analyzer + Waterfall'
                        }
                        data-testid="ribbon-inst-dsa815"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconRigolDsa815 />
                          {spectrumInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>{lang === 'fa' ? 'اسپکتروم آنالایزر' : 'Spectrum'}</span>
                      </button>
                      <button
                        type="button"
                        className={`vc-rib-inst-probe-btn compact ${
                          activeTool === 'probe' &&
                          (probeBoxInst === 'spectrum' || activeLeadConnect?.instrument === 'spectrum')
                            ? 'active'
                            : ''
                        }`}
                        onClick={() => toggleInstrumentProbeBox('spectrum')}
                        title={lang === 'fa' ? 'پراب RF IN / TG اسپکتروم آنالایزر' : 'DSA815 RF IN / TG Leads'}
                        aria-label={lang === 'fa' ? 'پراب اسپکتروم آنالایزر' : 'DSA815 Leads'}
                        data-testid="ribbon-inst-probe-dsa815"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>

                    <div className="vc-rib-inst-split compact">
                      <button
                        type="button"
                        className={`vc-rib-lg vc-rib-inst-main vc-rib-inst-compact ${
                          rfMeterInstId && focusedInstrumentId === rfMeterInstId ? 'active' : ''
                        }`}
                        onClick={() => focusOrPlaceInstrument('inst-rf-field-meter')}
                        title={
                          lang === 'fa'
                            ? 'میدان‌سنج RF سه‌محوره دستی (اندازه‌گیری زنده E / H / S)'
                            : '3-Axis Handheld RF Electromagnetic Field Meter (Live E / H / S)'
                        }
                        data-testid="ribbon-inst-rfmeter"
                      >
                        <span className="vc-rib-icon-badge-wrap">
                          <InstIconRfFieldMeter />
                          {rfMeterInstId && <span className="vc-rib-online-dot" aria-hidden="true" />}
                        </span>
                        <span>
                          {lang === 'fa' ? (
                            <>
                              میدان‌سنج <span className="eng-ltr-inline">RF</span>
                            </>
                          ) : (
                            'RF Field Meter'
                          )}
                        </span>
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">
                    {lang === 'fa' ? 'تجهیزات RF و مخابرات' : 'RF & Telecom'}
                  </div>
                </div>
              </>
            )}

            {/* ---------- TAB 4: VISUAL CST STUDIO SUITE 2026 VIEW TAB ---------- */}
            {activeTab === 'view' && (
              <>
                {/* 1. Exchange (Copy View & Export Image) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-cst-tile"
                      onClick={onCopyView}
                      title={t.viewCopyViewDesc}
                      data-testid="view-copy-btn"
                    >
                      <CstCopyViewIcon />
                      <span>{t.viewCopyView}</span>
                    </button>
                    <button
                      type="button"
                      className="vc-cst-tile"
                      onClick={onExportImage}
                      title={t.viewExportImageDesc}
                      data-testid="view-export-btn"
                    >
                      <CstExportImageIcon />
                      <span>{t.viewExportImage}</span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">{t.viewGrpExchange}</div>
                </div>

                {/* 2. Visibility (4 Checkboxes + 3 CST Framed Duotone Toggle Tiles) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <div className="vc-cst-check-col" role="group" aria-label={t.viewGrpVisibility}>
                      <label className="vc-cst-check-row" data-testid="view-check-axes">
                        <input
                          type="checkbox"
                          checked={viewShowAxes}
                          onChange={() => toggleViewShowAxes()}
                        />
                        <span>{t.viewAxes}</span>
                      </label>
                      <label className="vc-cst-check-row" data-testid="view-check-pins">
                        <input
                          type="checkbox"
                          checked={showPins}
                          onChange={() => toggleShowPins()}
                        />
                        <span>{t.viewPinLabels}</span>
                      </label>
                      <label className="vc-cst-check-row" data-testid="view-check-vi">
                        <input
                          type="checkbox"
                          checked={showViOverlay}
                          onChange={() => toggleShowViOverlay()}
                        />
                        <span>{t.viewViValues}</span>
                      </label>
                      <label className="vc-cst-check-row" data-testid="view-check-bbox">
                        <input
                          type="checkbox"
                          checked={viewShowBoundingBox}
                          onChange={() => toggleViewShowBoundingBox()}
                        />
                        <span>{t.viewBoundingBox}</span>
                      </label>
                    </div>

                    <button
                      type="button"
                      className={`vc-cst-tile ${viewWireframe ? 'active' : ''}`}
                      aria-pressed={viewWireframe}
                      onClick={() => toggleViewWireframe()}
                      title={t.viewWireframe}
                      data-testid="view-tile-wireframe"
                    >
                      <CstWireframeIcon />
                      <span>{t.viewWireframe}</span>
                    </button>

                    <button
                      type="button"
                      className={`vc-cst-tile ${viewShowGrid ? 'active' : ''}`}
                      aria-pressed={viewShowGrid}
                      onClick={() => toggleViewShowGrid()}
                      title={t.viewWorkingPlane}
                      data-testid="view-tile-grid"
                    >
                      <CstWorkingPlaneIcon />
                      <span>{t.viewWorkingPlane}</span>
                    </button>

                    <button
                      type="button"
                      className={`vc-cst-tile ${flirView ? 'active flir' : ''}`}
                      aria-pressed={flirView}
                      onClick={() => toggleFlirView()}
                      title={t.flirToggle}
                      data-testid="view-tile-flir"
                    >
                      <CstFlirIcon />
                      <span>{t.viewFlirTile}</span>
                    </button>

                    <button
                      type="button"
                      className={`vc-cst-tile ${rfWaveView ? 'active rf-wave' : ''}`}
                      aria-pressed={rfWaveView}
                      onClick={() => toggleRfWaveView()}
                      title={t.rfWaveToggle}
                      data-testid="view-tile-rf-wave"
                    >
                      <CstRfWaveIcon />
                      <span>{lang === 'fa' ? 'دوربین موج' : 'Wave Cam'}</span>
                    </button>
                  </div>
                  <div className="vc-ribbon-group-title">{t.viewGrpVisibility}</div>
                </div>

                {/* 3. Mouse Control (Zoom & Pan duotone tiles + Orbit / Macro Zoom / Fit) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className={`vc-cst-tile ${viewMouseControl === 'zoom' ? 'active' : ''}`}
                      aria-pressed={viewMouseControl === 'zoom'}
                      onClick={() =>
                        setViewMouseControl(viewMouseControl === 'zoom' ? 'orbit' : 'zoom')
                      }
                      title={t.viewMouseZoom}
                      data-testid="view-mouse-zoom"
                    >
                      <CstZoomIcon />
                      <span>{t.viewMouseZoom}</span>
                    </button>

                    <button
                      type="button"
                      className={`vc-cst-tile ${viewMouseControl === 'pan' ? 'active' : ''}`}
                      aria-pressed={viewMouseControl === 'pan'}
                      onClick={() =>
                        setViewMouseControl(viewMouseControl === 'pan' ? 'orbit' : 'pan')
                      }
                      title={t.viewMousePan}
                      data-testid="view-mouse-pan"
                    >
                      <CstPanIcon />
                      <span>{t.viewMousePan}</span>
                    </button>

                    <div className="vc-rib-stack vc-rib-stack-3">
                      <button
                        type="button"
                        className={`vc-rib-xs vc-cst-orbit-btn ${
                          viewMouseControl === 'orbit' ? 'active' : ''
                        }`}
                        aria-pressed={viewMouseControl === 'orbit'}
                        onClick={() => setViewMouseControl('orbit')}
                        data-testid="view-mouse-orbit"
                      >
                        <Orbit size={11} />
                        <span>{t.viewMouseOrbit}</span>
                      </button>
                      <button
                        type="button"
                        className="vc-rib-xs"
                        onClick={handleMacroCamera}
                        data-testid="view-mouse-macro"
                      >
                        <ZoomIn size={11} />
                        <span>{t.viewMouseMacro}</span>
                      </button>
                      <button
                        type="button"
                        className="vc-rib-xs"
                        onClick={() => issueCameraCommand('fit-bench')}
                        data-testid="view-mouse-fit"
                      >
                        <Maximize2 size={11} />
                        <span>{t.viewMouseFit}</span>
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.viewGrpMouseControl}</div>
                </div>

                {/* 4. Change View (Reset View (H) + Orthographic / Select View dropdown) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className="vc-cst-tile"
                      onClick={handleHomeCamera}
                      title={`${t.viewResetView} (H)`}
                      data-testid="view-cam-reset"
                    >
                      <CstResetViewIcon />
                      <span>{t.viewResetView}</span>
                    </button>

                    <div className="vc-rib-stack">
                      <button
                        type="button"
                        className={`vc-rib-sm ${viewOrthographic ? 'active' : ''}`}
                        aria-pressed={viewOrthographic}
                        onClick={() => toggleViewOrthographic()}
                        data-testid="view-cam-ortho"
                      >
                        <Box size={13} />
                        <span>{t.viewOrthographic}</span>
                      </button>
                      <button
                        ref={selectViewBtnRef}
                        type="button"
                        className={`vc-rib-sm ${selectViewOpen ? 'active' : ''}`}
                        aria-expanded={selectViewOpen}
                        aria-haspopup="menu"
                        onClick={() => {
                          if (!selectViewOpen) updateSelectViewPosition();
                          setSelectViewOpen((v) => !v);
                        }}
                        data-testid="view-cam-select-btn"
                      >
                        <Eye size={13} />
                        <span>{t.viewSelectAngle}</span>
                        <ChevronDown size={11} style={{ opacity: 0.75 }} />
                      </button>
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.viewGrpChangeView}</div>
                </div>

                {/* 5. Graphics & Window (Crisp Edges + Quality 2x2) */}
                <div className="vc-ribbon-group">
                  <div className="vc-ribbon-group-body">
                    <button
                      type="button"
                      className={`vc-cst-tile ${crispEdges ? 'active' : ''}`}
                      aria-pressed={crispEdges}
                      onClick={() => onToggleCrispEdges(!crispEdges)}
                      data-testid="ribbon-crisp-edges-btn"
                    >
                      <CstCrispEdgesIcon />
                      <span>{lang === 'fa' ? 'لبه‌های تیز' : 'Crisp Edges'}</span>
                    </button>

                    <div
                      className="vc-rib-qual-grid"
                      dir="ltr"
                      role="radiogroup"
                      aria-label={t.settingsQuality}
                    >
                      {QUALITY_OPTIONS.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          role="radio"
                          aria-checked={qualityMode === q.id}
                          className={`vc-rib-qual-btn eng-ltr ${qualityMode === q.id ? 'active' : ''}`}
                          onClick={() => onSetQualityMode(q.id)}
                          data-testid={`view-quality-${q.id}`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="vc-ribbon-group-title">{t.viewGrpGraphicsWindow}</div>
                </div>
              </>
            )}
          </div>
        )}
      </header>

      {/* ==================== SAVE SPLIT-BUTTON DROPDOWN MENU ==================== */}
      {saveMenuOpen && (
        <div
          ref={saveMenuRef}
          className="vc-ribbon-dropdown vc-glass"
          style={{ left: saveMenuPos.left, top: saveMenuPos.top, width: 268 }}
          role="menu"
          aria-label={t.ribbonSaveMenuLabel}
          data-testid="ribbon-save-dropdown"
        >
          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item"
            onClick={() => {
              setSaveMenuOpen(false);
              onSaveProject();
            }}
            data-testid="ribbon-save-vclab"
          >
            <Save size={15} style={{ color: '#34d399', flexShrink: 0 }} />
            <div className="vc-ribbon-dropdown-text">
              <strong>{t.ribbonSaveVclab}</strong>
              <small>{t.ribbonSaveVclabDesc}</small>
            </div>
            <kbd className="vc-ctx-kbd eng-ltr">Ctrl+S</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item"
            onClick={() => {
              setSaveMenuOpen(false);
              openBlackBoxModal();
            }}
            data-testid="ribbon-save-blackbox"
          >
            <PackagePlus size={15} style={{ color: '#c084fc', flexShrink: 0 }} />
            <div className="vc-ribbon-dropdown-text">
              <strong>{t.ribbonSaveBlackBox}</strong>
              <small>{t.ribbonSaveBlackBoxDesc}</small>
            </div>
            <kbd className="vc-ctx-kbd eng-ltr">.vcbbx</kbd>
          </button>
        </div>
      )}

      {/* ==================== VIEW TAB SELECT ANGLE DROPDOWN ==================== */}
      {selectViewOpen && (
        <div
          ref={selectViewMenuRef}
          className="vc-ribbon-dropdown vc-glass"
          style={{ left: selectViewPos.left, top: selectViewPos.top, width: 200 }}
          role="menu"
          aria-label={t.viewSelectAngle}
          data-testid="view-cam-select-menu"
        >
          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item compact"
            onClick={() => {
              setSelectViewOpen(false);
              issueCameraCommand('top');
            }}
            data-testid="view-angle-top"
          >
            <LayoutGrid size={13} style={{ color: '#38bdf8' }} />
            <span>{t.viewAngleTop}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item compact"
            onClick={() => {
              setSelectViewOpen(false);
              issueCameraCommand('front');
            }}
            data-testid="view-angle-front"
          >
            <Monitor size={13} style={{ color: '#34d399' }} />
            <span>{t.viewAngleFront}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item compact"
            onClick={() => {
              setSelectViewOpen(false);
              issueCameraCommand('iso');
            }}
            data-testid="view-angle-iso"
          >
            <Box size={13} style={{ color: '#c084fc' }} />
            <span>{t.viewAngleIso}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="vc-ribbon-dropdown-item compact"
            onClick={() => {
              setSelectViewOpen(false);
              handleMacroCamera();
            }}
            data-testid="view-angle-macro"
          >
            <ZoomIn size={13} style={{ color: '#fbbf24' }} />
            <span>{t.viewAngleMacro}</span>
          </button>
        </div>
      )}

      {/* ==================== COMPACT SUB-TRACK SWITCHER DROPDOWN ==================== */}
      {subTrackMenuOpen && (
        <div
          ref={subTrackMenuRef}
          className="vc-ribbon-dropdown vc-topbar-mini-menu"
          style={{ left: subTrackMenuPos.left, top: subTrackMenuPos.top, width: 248 }}
          role="menu"
          aria-label={lang === 'fa' ? 'زیرمجموعه‌های استودیو الکترونیک' : 'Electronics Sub-Tracks'}
          data-testid="topbar-subtrack-menu"
        >
          <div className="vc-topbar-mini-head">
            {lang === 'fa' ? 'زیرمجموعه‌های فعال الکترونیک' : 'Active Electronics Sub-Tracks'}
          </div>
          {PRIMARY_SUBTRACKS.map((spec) => {
            const isActive = activeSubTrack === spec.id;
            const trackCount = getLabsBySubTrack(spec.id).length;
            return (
              <button
                key={spec.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className={`vc-ribbon-dropdown-item compact vc-topbar-mini-item ${
                  isActive ? 'active' : ''
                }`}
                onClick={() => {
                  setSubTrackMenuOpen(false);
                  if (spec.id !== activeSubTrack) {
                    setActiveSubTrack(spec.id);
                  }
                }}
                data-testid={`topbar-subtrack-item-${spec.id}`}
              >
                <span
                  className="vc-topbar-mini-icon"
                  style={{ color: spec.accentHex, background: `${spec.accentHex}1c` }}
                >
                  {renderSubTrackIcon(spec.id, 13)}
                </span>
                <div className="vc-ribbon-dropdown-text">
                  <strong>{lang === 'fa' ? spec.titleFa : spec.titleEn}</strong>
                  <small>
                    {lang === 'fa' ? `${trackCount} تسک اختصاصی` : `${trackCount} isolated tasks`}
                  </small>
                </div>
                {isActive && <Check size={13} style={{ color: spec.accentHex, flexShrink: 0 }} />}
              </button>
            );
          })}

          <div className="vc-topbar-mini-divider" />
          <div className="vc-topbar-mini-head">
            {lang === 'fa' ? 'سایر زیرمجموعه‌ها' : 'Additional Sub-Tracks'}
          </div>
          {SUPPLEMENTAL_SUBTRACKS.map((spec) => {
            const isActive = activeSubTrack === spec.id;
            const trackCount = getLabsBySubTrack(spec.id).length;
            return (
              <button
                key={spec.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                className={`vc-ribbon-dropdown-item compact vc-topbar-mini-item ${
                  isActive ? 'active' : ''
                } ${spec.status === 'comingSoon' ? 'coming-soon' : ''}`}
                onClick={() => {
                  setSubTrackMenuOpen(false);
                  if (spec.id !== activeSubTrack) {
                    setActiveSubTrack(spec.id);
                  }
                }}
                data-testid={`topbar-subtrack-item-${spec.id}`}
              >
                <span
                  className="vc-topbar-mini-icon"
                  style={{ color: spec.accentHex, background: `${spec.accentHex}1c` }}
                >
                  {renderSubTrackIcon(spec.id, 13)}
                </span>
                <div className="vc-ribbon-dropdown-text">
                  <strong>{lang === 'fa' ? spec.titleFa : spec.titleEn}</strong>
                  <small>
                    {spec.status === 'comingSoon'
                      ? lang === 'fa'
                        ? 'به‌زودی · فضای آماده'
                        : 'Coming soon · Ready slot'
                      : lang === 'fa'
                        ? `${trackCount} تسک آردوینو و ESP32`
                        : `${trackCount} Arduino & ESP32 tasks`}
                  </small>
                </div>
                {isActive && <Check size={13} style={{ color: spec.accentHex, flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== ALT+Q QUICK SEARCH COMMAND / PART / LAB PALETTE ==================== */}
      {quickSearchOpen && (
        <div
          ref={quickSearchRef}
          className="vc-quick-search-palette vc-glass"
          role="dialog"
          aria-label={t.ribbonQuickSearch}
          data-testid="quick-search-palette"
        >
          <div className="vc-quick-search-head">
            <Search size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <input
              ref={quickSearchInputRef}
              type="text"
              className="vc-quick-search-input"
              placeholder={t.ribbonQuickSearchPlaceholder}
              value={quickQuery}
              onChange={(e) => {
                setQuickQuery(e.target.value);
                setQuickIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setQuickIdx((i) => Math.min(Math.max(0, quickSearchItems.length - 1), i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setQuickIdx((i) => Math.max(0, i - 1));
                } else if (e.key === 'Enter' && quickSearchItems[quickIdx]) {
                  e.preventDefault();
                  executeQuickEntry(quickSearchItems[quickIdx]);
                }
              }}
              data-testid="quick-search-input"
            />
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={() => setQuickSearchOpen(false)}
              aria-label="Close Quick Search"
            >
              <X size={13} />
            </button>
          </div>

          <div className="vc-quick-search-list vc-scroll" role="listbox">
            {quickSearchItems.length === 0 ? (
              <div className="vc-quick-search-empty">
                {lang === 'fa' ? 'موردی یافت نشد.' : 'No matching commands, parts, or labs.'}
              </div>
            ) : (
              quickSearchItems.map((entry, idx) => (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={idx === quickIdx}
                  className={`vc-quick-search-row ${idx === quickIdx ? 'active' : ''}`}
                  onMouseEnter={() => setQuickIdx(idx)}
                  onClick={() => executeQuickEntry(entry)}
                  data-testid={`quick-result-${entry.id}`}
                >
                  <span className={`vc-quick-group-dot grp-${entry.group}`} aria-hidden="true" />
                  <div className="vc-quick-row-text">
                    <span className="vc-quick-row-title">{entry.title}</span>
                    <span className="vc-quick-row-sub">{entry.subtitle}</span>
                  </div>
                  <span className="vc-badge eng-ltr" style={{ fontSize: 9.5, padding: '1px 5px' }}>
                    {entry.badge}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== FIXED GLOBAL WIRE STYLE CONVERTER POPOVER (3 ACTIONS ONLY) ==================== */}
      {wireConvertOpen && (
        <div
          ref={wireConvertPopoverRef}
          className="vc-wire-convert-popover vc-glass"
          style={{ left: wirePopoverLeft }}
          role="menu"
          aria-label={lang === 'fa' ? 'تبدیل و مرتب‌سازی سیم‌ها' : 'Convert & Tidy Wires'}
          data-testid="wire-convert-popover"
        >
          <div className="vc-wire-convert-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Wand2 size={13} style={{ color: 'var(--accent)' }} />
              <span>{lang === 'fa' ? 'تبدیل و مرتب‌سازی سیم‌ها' : 'Convert & Tidy Wires'}</span>
            </span>
            <span className="vc-badge" style={{ fontSize: 10 }}>
              <span className="eng-ltr-inline">{wireCount}</span>{' '}
              {lang === 'fa' ? 'سیم' : wireCount === 1 ? 'wire' : 'wires'}
            </span>
          </div>

          <div className="vc-wire-convert-list">
            <button
              type="button"
              role="menuitem"
              className="vc-wire-convert-action"
              disabled={!hasWires}
              onClick={() => {
                convertAllWiresStyle('routed', true);
                setWireConvertOpen(false);
              }}
              data-testid="convert-all-routed-btn"
            >
              <span className="vc-wire-convert-dot routed" />
              <div className="vc-wire-convert-action-text">
                <strong>
                  {lang === 'fa'
                    ? 'تبدیل کل سیم‌ها به مفتولی مرتب'
                    : 'Convert All to Neat Flat 90°'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'سیم مفتولی تخت ۹۰° با پل پرش تقاطع'
                    : 'Orthogonal 90° flat solid-core with micro-hops'}
                </small>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              className="vc-wire-convert-action"
              disabled={!hasWires}
              onClick={() => {
                convertAllWiresStyle('arched', true);
                setWireConvertOpen(false);
              }}
              data-testid="convert-all-arched-btn"
            >
              <span className="vc-wire-convert-dot arched" />
              <div className="vc-wire-convert-action-text">
                <strong>
                  {lang === 'fa'
                    ? 'تبدیل کل سیم‌ها به جامپر قوسی'
                    : 'Convert All to Arched Jumpers'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'جامپر قوسی انعطاف‌پذیر ضدتداخل ۳بعدی'
                    : 'Flexible 3D anti-collision arched DuPont jumpers'}
                </small>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              className="vc-wire-convert-action"
              disabled={!hasWires}
              onClick={() => {
                convertAllWiresStyle(wireStyle, true);
                setWireConvertOpen(false);
              }}
              data-testid="tidy-all-wires-btn"
            >
              <RefreshCw size={13} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
              <div className="vc-wire-convert-action-text">
                <strong>
                  {lang === 'fa' ? 'مرتب‌سازی مجدد سیم‌های فعلی' : 'Re-Tidy Current Wires'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'بازمحاسبه مسیرها و پاک کردن خم‌های دستی'
                    : 'Clear manual bends & re-route cleanly (Ctrl+Z)'}
                </small>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ==================== RF WAVE CAMERA FIELD CHANNEL POPOVER ==================== */}
      {rfWaveMenuOpen && (
        <div
          ref={rfWaveMenuPopoverRef}
          className="vc-wire-convert-popover vc-rf-wave-popover vc-glass"
          style={{ left: rfWaveMenuLeft }}
          role="menu"
          aria-label={t.rfWaveToggle}
          data-testid="rf-wave-channel-bar"
        >
          <div className="vc-wire-convert-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Radio size={13} style={{ color: '#38bdf8' }} />
              <span>{lang === 'fa' ? 'نوع میدان دوربین موج' : 'Wave Camera Field'}</span>
            </span>
            <span className="vc-badge" style={{ fontSize: 10 }}>
              {rfWaveView ? (
                <span className="eng-ltr-inline">{rfWaveChannel.toUpperCase()}</span>
              ) : lang === 'fa' ? (
                'خاموش'
              ) : (
                'Off'
              )}
            </span>
          </div>

          <div className="vc-wire-convert-list">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={rfWaveView && rfWaveChannel === 'em'}
              className={`vc-wire-convert-action vc-rf-wave-opt ${
                rfWaveView && rfWaveChannel === 'em' ? 'active' : ''
              }`}
              onClick={() => {
                setRfWaveChannel('em');
                setRfWaveView(true);
                setRfWaveMenuOpen(false);
              }}
              data-testid="rf-wave-ch-em"
            >
              <span className="vc-rf-wave-dot em" />
              <div className="vc-wire-convert-action-text" style={{ flex: 1 }}>
                <strong>
                  <span className="eng-ltr-inline">EM</span>{' '}
                  {lang === 'fa' ? '— الکتریکی و مغناطیسی' : '— Combined E + H'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'نمایش هم‌زمان جبهه‌موج الکتریکی و شار مغناطیسی'
                    : 'Show electric wavefronts and magnetic flux together'}
                </small>
              </div>
              {rfWaveView && rfWaveChannel === 'em' && (
                <Check size={13} style={{ color: '#38bdf8', flexShrink: 0 }} />
              )}
            </button>

            <button
              type="button"
              role="menuitemradio"
              aria-checked={rfWaveView && rfWaveChannel === 'e'}
              className={`vc-wire-convert-action vc-rf-wave-opt ch-e ${
                rfWaveView && rfWaveChannel === 'e' ? 'active' : ''
              }`}
              onClick={() => {
                setRfWaveChannel('e');
                setRfWaveView(true);
                setRfWaveMenuOpen(false);
              }}
              data-testid="rf-wave-ch-e"
            >
              <span className="vc-rf-wave-dot e" />
              <div className="vc-wire-convert-action-text" style={{ flex: 1 }}>
                <strong>
                  <span className="eng-ltr-inline">E</span>{' '}
                  {lang === 'fa' ? '— میدان الکتریکی' : '— Electric Field'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'لوب تشعشعی آنتن‌ها و پرتو لینک بی‌سیم'
                    : 'Antenna radiation lobes and wireless link beams'}
                </small>
              </div>
              {rfWaveView && rfWaveChannel === 'e' && (
                <Check size={13} style={{ color: '#38bdf8', flexShrink: 0 }} />
              )}
            </button>

            <button
              type="button"
              role="menuitemradio"
              aria-checked={rfWaveView && rfWaveChannel === 'h'}
              className={`vc-wire-convert-action vc-rf-wave-opt ch-h ${
                rfWaveView && rfWaveChannel === 'h' ? 'active' : ''
              }`}
              onClick={() => {
                setRfWaveChannel('h');
                setRfWaveView(true);
                setRfWaveMenuOpen(false);
              }}
              data-testid="rf-wave-ch-h"
            >
              <span className="vc-rf-wave-dot h" />
              <div className="vc-wire-convert-action-text" style={{ flex: 1 }}>
                <strong>
                  <span className="eng-ltr-inline">H</span>{' '}
                  {lang === 'fa' ? '— میدان مغناطیسی' : '— Magnetic Field'}
                </strong>
                <small>
                  {lang === 'fa'
                    ? 'حلقه‌های شار مغناطیسی سلف، بالون، رله و میله‌فریت'
                    : 'Magnetic flux loops on coils, baluns, relays & loopsticks'}
                </small>
              </div>
              {rfWaveView && rfWaveChannel === 'h' && (
                <Check size={13} style={{ color: '#c084fc', flexShrink: 0 }} />
              )}
            </button>

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                marginTop: 3,
                paddingTop: 4,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <button
                type="button"
                role="menuitemradio"
                aria-checked={rfWaveScope === 'selected'}
                className={`vc-wire-convert-action ${rfWaveScope === 'selected' ? 'active' : ''}`}
                onClick={() => {
                  setRfWaveScope('selected');
                  setRfWaveView(true);
                  setRfWaveMenuOpen(false);
                }}
                data-testid="rf-wave-scope-selected"
              >
                <div className="vc-wire-convert-action-text" style={{ flex: 1 }}>
                  <strong>
                    {lang === 'fa' ? 'فقط قطعه انتخاب‌شده (کلیک روی قطعه)' : 'Selected Component Only'}
                  </strong>
                  <small>
                    {lang === 'fa'
                      ? 'روی آنتن، سلف یا بالون بزنید تا فقط همان تشعشع کند'
                      : 'Click an antenna, coil, or balun to isolate its field'}
                  </small>
                </div>
                {rfWaveScope === 'selected' && (
                  <Check size={13} style={{ color: '#38bdf8', flexShrink: 0 }} />
                )}
              </button>

              <button
                type="button"
                role="menuitemradio"
                aria-checked={rfWaveScope === 'all'}
                className={`vc-wire-convert-action ${rfWaveScope === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setRfWaveScope('all');
                  setRfWaveView(true);
                  setRfWaveMenuOpen(false);
                }}
                data-testid="rf-wave-scope-all"
              >
                <div className="vc-wire-convert-action-text" style={{ flex: 1 }}>
                  <strong>{lang === 'fa' ? 'همه قطعات فعال (تداخل امواج)' : 'All Active Emitters'}</strong>
                  <small>
                    {lang === 'fa'
                      ? 'نمایش هم‌زمان همه چشمه‌های فعال و تداخل جبهه‌موج'
                      : 'Show all energized emitters and interference fringes'}
                  </small>
                </div>
                {rfWaveScope === 'all' && (
                  <Check size={13} style={{ color: '#38bdf8', flexShrink: 0 }} />
                )}
              </button>
            </div>

            {rfWaveView && (
              <button
                type="button"
                role="menuitem"
                className="vc-wire-convert-action vc-rf-wave-off-row"
                onClick={() => {
                  setRfWaveView(false);
                  setRfWaveMenuOpen(false);
                }}
                data-testid="rf-wave-close-btn"
              >
                <X size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <div className="vc-wire-convert-action-text">
                  <strong>{lang === 'fa' ? 'خاموش کردن دوربین موج' : 'Turn Off Wave Camera'}</strong>
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== ANCHORED CUSTOMIZE & SETTINGS POPOVER ==================== */}
      {settingsOpen && (
        <div
          ref={settingsPopoverRef}
          className="vc-settings-popover vc-glass vc-scroll"
          role="dialog"
          aria-label={t.settingsTitle}
          data-testid="settings-popover"
        >
          <div className="vc-settings-header">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Sliders size={13.5} style={{ color: 'var(--accent)' }} />
              {t.settingsTitle}
            </span>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 24, height: 24 }}
              onClick={onCloseSettings}
              aria-label="Close Settings"
            >
              <X size={13} />
            </button>
          </div>

          <div className="vc-settings-body">
            {/* 1. 5 Architectural Theme Presets */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsPresets}</span>
              <div className="vc-preset-grid" role="radiogroup" aria-label={t.settingsPresets}>
                {APPEARANCE_PRESETS.map((preset) => {
                  const effectiveSurface =
                    theme === 'light'
                      ? 'swiss-light'
                      : appearance.preset === 'swiss-light'
                        ? appearance.lastDarkPreset
                        : appearance.preset;
                  const isActive = effectiveSurface === preset.id;
                  const legacyTestId =
                    preset.id === 'braun-dark'
                      ? 'settings-theme-dark'
                      : preset.id === 'swiss-light'
                        ? 'settings-theme-light'
                        : `settings-preset-${preset.id}`;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      className={`vc-preset-tile ${isActive ? 'active' : ''}`}
                      onClick={() => onSelectPreset(preset.id)}
                      data-testid={legacyTestId}
                    >
                      <span
                        className="vc-preset-chip"
                        style={{ backgroundColor: preset.chipBg }}
                        aria-hidden="true"
                      >
                        <span
                          className="vc-preset-chip-accent"
                          style={{ backgroundColor: preset.defaultAccent }}
                        />
                      </span>
                      <span>{lang === 'fa' ? preset.labelFa : preset.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Accent Color Matrix + Free Custom HEX Picker */}
            <div className="vc-settings-row">
              <div className="vc-settings-label">
                <span>{t.settingsAccent}</span>
                <span className="eng-ltr" style={{ color: 'var(--accent)', fontSize: 10.2 }}>
                  {appearance.accentHex.toUpperCase()}
                </span>
              </div>
              <div className="vc-accent-grid" role="group" aria-label={t.settingsAccent}>
                {ACCENT_SWATCHES.map((swatch) => {
                  const isActive =
                    appearance.accentHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      className={`vc-accent-cell ${isActive ? 'active' : ''}`}
                      style={{ backgroundColor: swatch.hex }}
                      onClick={() => onSetAccentHex(swatch.hex)}
                      title={lang === 'fa' ? swatch.nameFa : swatch.nameEn}
                      aria-label={lang === 'fa' ? swatch.nameFa : swatch.nameEn}
                      data-testid={`settings-accent-${swatch.hex.slice(1)}`}
                    />
                  );
                })}
                <label
                  className="vc-accent-cell vc-accent-custom-cell"
                  title={lang === 'fa' ? 'انتخاب رنگ دلخواه' : 'Pick Custom Accent Color'}
                >
                  <span aria-hidden="true">+</span>
                  <input
                    type="color"
                    className="vc-accent-custom-input"
                    value={appearance.accentHex}
                    onChange={(e) => onSetAccentHex(e.target.value)}
                    aria-label={lang === 'fa' ? 'انتخاب رنگ دلخواه' : 'Custom Accent Color'}
                    data-testid="settings-accent-picker"
                  />
                </label>
              </div>
            </div>

            {/* 3. Header Layout (2-Row Ribbon vs 1-Row Compact) */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsHeaderLayout}</span>
              <div className="vc-seg" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`vc-seg-btn ${!ribbonCollapsed ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onToggleRibbonCollapsed(false)}
                  data-testid="settings-header-ribbon"
                >
                  <span>{t.settingsHeaderRibbon}</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${ribbonCollapsed ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onToggleRibbonCollapsed(true)}
                  data-testid="settings-header-compact"
                >
                  <span>{t.settingsHeaderCompact}</span>
                </button>
              </div>
            </div>

            {/* 4. Typography Profile */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsFont}</span>
              <div className="vc-seg" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`vc-seg-btn ${appearance.font === 'industrial' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onSetFont('industrial')}
                  data-testid="settings-font-industrial"
                >
                  <span>{t.settingsFontIndustrial}</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${appearance.font === 'modern' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onSetFont('modern')}
                  data-testid="settings-font-modern"
                >
                  <span>{t.settingsFontModern}</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${appearance.font === 'mono' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onSetFont('mono')}
                  data-testid="settings-font-mono"
                >
                  <span>{t.settingsFontMono}</span>
                </button>
              </div>
            </div>

            {/* 5. UI Animations Toggle (Performance Kill-Switch) */}
            <div className="vc-settings-row">
              <div className="vc-settings-label">
                <span>{t.settingsMotion}</span>
              </div>
              <div className="vc-seg" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`vc-seg-btn ${appearance.motion === 'on' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onSetMotion('on')}
                  data-testid="settings-motion-on"
                >
                  <span>{t.settingsMotionOn}</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${appearance.motion === 'off' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => onSetMotion('off')}
                  data-testid="settings-motion-off"
                >
                  <span>{t.settingsMotionOff}</span>
                </button>
              </div>
              <span className="vc-settings-toggle-desc">{t.settingsMotionDesc}</span>
            </div>

            {/* 6. Language (English Default / Persian RTL) */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsLanguage}</span>
              <div className="vc-seg" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`vc-seg-btn ${lang === 'en' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setLang('en')}
                  data-testid="settings-lang-en"
                >
                  <Globe size={12} />
                  <span className="eng-ltr">English (EN)</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${lang === 'fa' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setLang('fa')}
                  data-testid="settings-lang-fa"
                >
                  <Globe size={12} />
                  <span>فارسی (FA)</span>
                </button>
              </div>
            </div>

            {/* 7. Sound Effects */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsSound}</span>
              <div className="vc-seg" style={{ width: '100%' }}>
                <button
                  type="button"
                  className={`vc-seg-btn ${!muted ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setMuted(false)}
                  data-testid="settings-sound-on"
                >
                  <Volume2 size={12} />
                  <span>{t.unmuteAudio}</span>
                </button>
                <button
                  type="button"
                  className={`vc-seg-btn ${muted ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setMuted(true)}
                  data-testid="settings-sound-off"
                >
                  <VolumeX size={12} />
                  <span>{t.muteAudio}</span>
                </button>
              </div>
            </div>

            {/* 8. 3D Render Quality */}
            <div className="vc-settings-row">
              <span className="vc-settings-label">{t.settingsQuality}</span>
              <div className="vc-seg" style={{ width: '100%' }} dir="ltr">
                {QUALITY_OPTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`vc-seg-btn eng-ltr ${qualityMode === q.id ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', fontSize: 10.5 }}
                    onClick={() => onSetQualityMode(q.id)}
                    data-testid={`settings-quality-${q.id}`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 9. Crisp Edges & Reset Appearance */}
            <div className="vc-settings-row">
              <button
                type="button"
                role="switch"
                aria-checked={crispEdges}
                className={`vc-settings-toggle-row ${crispEdges ? 'active' : ''}`}
                onClick={() => onToggleCrispEdges(!crispEdges)}
                data-testid="settings-crisp-edges-toggle"
              >
                <div className="vc-settings-toggle-text">
                  <span className="vc-settings-toggle-title">
                    <Sparkles size={12} className="vc-settings-toggle-icon" />
                    <span>{t.settingsCrispEdges}</span>
                  </span>
                  <span className="vc-settings-toggle-desc">{t.settingsCrispEdgesDesc}</span>
                </div>
                <span
                  className={`vc-toggle-switch ${crispEdges ? 'on' : ''}`}
                  dir="ltr"
                  aria-hidden="true"
                >
                  <span className="vc-toggle-thumb" />
                </span>
              </button>

              <button
                type="button"
                className="vc-settings-reset-btn"
                onClick={onResetAppearance}
                data-testid="settings-reset-appearance"
              >
                <RefreshCw size={11.5} />
                <span>{t.settingsResetAppearance}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== CONTEXTUAL WIRE TOOL COMPACT SUB-STRIP ==================== */}
      {activeTool === 'wire' && (
        <div className="vc-subtoolbar vc-glass" role="toolbar" aria-label="Wire Options">
          <div className="vc-seg vc-wire-style-seg">
            <button
              type="button"
              className={`vc-seg-btn ${wireStyle === 'routed' ? 'active' : ''}`}
              onClick={() => setWireStyle('routed')}
              title={
                lang === 'fa'
                  ? 'سیم تخت ۲۲ AWG روی بردبورد با مسیریابی ۹۰° خودکار و پرش کوچک روی تقاطع‌ها'
                  : 'Flush 22 AWG flat solid-core wire with auto 90° routing & crossing micro-hops'
              }
              data-testid="wire-style-routed"
            >
              <GitBranch size={12} style={{ transform: 'rotate(90deg)' }} />
              <span>{lang === 'fa' ? 'سیم تخت روی برد' : 'Flat On-Board'}</span>
              <span className="vc-wire-mode-tag eng-ltr">90°</span>
            </button>
            <button
              type="button"
              className={`vc-seg-btn ${wireStyle === 'arched' ? 'active' : ''}`}
              onClick={() => setWireStyle('arched')}
              title={
                lang === 'fa'
                  ? 'سیم جامپر قوسی انعطاف‌پذیر با دفع خودکار برخورد سه‌بعدی'
                  : 'Flexible arched jumper cable with 3D collision avoidance'
              }
              data-testid="wire-style-arched"
            >
              <Cable size={12} />
              <span>{lang === 'fa' ? 'جامپر قوسی' : 'Arched Jumper'}</span>
            </button>
          </div>

          <div className="vc-divider" />

          <div className="vc-swatch-row" role="radiogroup" aria-label={t.inspectorWireColor}>
            {WIRE_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`vc-swatch ${wireColor === c.id ? 'active' : ''}`}
                style={{ backgroundColor: c.hex }}
                onClick={() => setWireColor(c.id)}
                title={lang === 'fa' ? c.labelFa : c.labelEn}
                aria-label={c.labelEn}
                aria-checked={wireColor === c.id}
                role="radio"
              />
            ))}
          </div>
        </div>
      )}

      {/* ==================== CONTEXTUAL PROBE / INSTRUMENT LEAD SUB-STRIP ==================== */}
      {activeTool === 'probe' && (() => {
        const showRigol =
          probeBoxInst === 'rigol' ||
          (probeBoxInst === 'all' &&
            (!activeLeadConnect || activeLeadConnect.instrument === 'rigol'));
        const showPsu =
          probeBoxInst === 'psu' ||
          (probeBoxInst === 'all' && Boolean(psuInstId));
        const showAc =
          probeBoxInst === 'ac' ||
          (probeBoxInst === 'all' && Boolean(acInstId));
        const showDmm =
          probeBoxInst === 'dmm' ||
          (probeBoxInst === 'all' && Boolean(dmmInstId));
        const showFuncGen =
          probeBoxInst === 'funcgen' ||
          (probeBoxInst === 'all' && Boolean(funcGenInstId));
        const showSpectrum =
          probeBoxInst === 'spectrum' ||
          (probeBoxInst === 'all' && Boolean(spectrumInstId));
        const probeTitle =
          probeBoxInst === 'rigol'
            ? 'RIGOL DS1054Z'
            : probeBoxInst === 'psu'
              ? 'MATRIX DC PSU'
              : probeBoxInst === 'ac'
                ? 'APS-500X AC'
                : probeBoxInst === 'dmm'
                  ? 'ROLLS MU118'
                  : probeBoxInst === 'funcgen'
                    ? 'RIGOL DG1022Z'
                    : probeBoxInst === 'spectrum'
                      ? 'RIGOL DSA815-TG'
                      : t.toolProbe;
        return (
          <div
            className="vc-subtoolbar vc-glass"
            role="toolbar"
            aria-label="Probe and Lead Connect"
            data-testid="probe-connect-box"
          >
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--text-secondary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Tag size={13} style={{ color: 'var(--accent)' }} />
              <span className={probeBoxInst !== 'all' ? 'eng-ltr' : undefined}>{probeTitle}:</span>
            </span>

            {showRigol && (
              <>
                <div className="vc-seg" dir="ltr">
                  {PROBE_CHANNELS.map(({ ch, hex }) => {
                    const isSel =
                      (!activeLeadConnect && probeChannelToConnect === ch) ||
                      (activeLeadConnect?.instrument === 'rigol' &&
                        activeLeadConnect.channel === ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        className={`vc-seg-btn eng-ltr ${isSel ? 'active' : ''}`}
                        onClick={() => startConnectingLead({ instrument: 'rigol', channel: ch })}
                        style={isSel ? { backgroundColor: hex, color: '#090d16' } : { color: hex }}
                      >
                        CH{ch}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className={`vc-btn ${
                    activeProbeTargetKind === 'cal-lug' ? 'vc-btn-active' : 'vc-btn-surface'
                  }`}
                  style={{ height: 24, fontSize: 10.5, paddingInline: 7 }}
                  onClick={() => toggleRigolCalProbe(probeChannelToConnect)}
                >
                  <span className="eng-ltr">1kHz CAL</span>
                </button>

                {activeProbeTargetKind &&
                  (!activeLeadConnect || activeLeadConnect.instrument === 'rigol') && (
                    <button
                      type="button"
                      className="vc-btn vc-btn-danger"
                      style={{ height: 24, fontSize: 10.5, paddingInline: 7 }}
                      onClick={() => connectRigolProbe(probeChannelToConnect, null)}
                      title={lang === 'fa' ? 'قطع پراب کانال فعلی' : 'Disconnect active channel probe'}
                    >
                      {lang === 'fa' ? 'قطع' : 'Unplug'}
                    </button>
                  )}
              </>
            )}

            {showPsu && (
              <>
                {showRigol && <div className="vc-divider" />}
                <div className="vc-seg" dir="ltr">
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'psu' &&
                      activeLeadConnect.channel === 1 &&
                      activeLeadConnect.polarity === 'pos'
                        ? 'active'
                        : ''
                    }`}
                    style={{
                      color:
                        activeLeadConnect?.instrument === 'psu' &&
                        activeLeadConnect.channel === 1 &&
                        activeLeadConnect.polarity === 'pos'
                          ? undefined
                          : '#ef4444',
                    }}
                    onClick={() =>
                      startConnectingLead({ instrument: 'psu', channel: 1, polarity: 'pos' })
                    }
                  >
                    CH1+
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'psu' &&
                      activeLeadConnect.channel === 1 &&
                      activeLeadConnect.polarity === 'neg'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() =>
                      startConnectingLead({ instrument: 'psu', channel: 1, polarity: 'neg' })
                    }
                  >
                    CH1−
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'psu' &&
                      activeLeadConnect.channel === 2 &&
                      activeLeadConnect.polarity === 'pos'
                        ? 'active'
                        : ''
                    }`}
                    style={{
                      color:
                        activeLeadConnect?.instrument === 'psu' &&
                        activeLeadConnect.channel === 2 &&
                        activeLeadConnect.polarity === 'pos'
                          ? undefined
                          : '#f59e0b',
                    }}
                    onClick={() =>
                      startConnectingLead({ instrument: 'psu', channel: 2, polarity: 'pos' })
                    }
                  >
                    CH2+
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'psu' &&
                      activeLeadConnect.channel === 2 &&
                      activeLeadConnect.polarity === 'neg'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() =>
                      startConnectingLead({ instrument: 'psu', channel: 2, polarity: 'neg' })
                    }
                  >
                    CH2−
                  </button>
                </div>
              </>
            )}

            {showAc && (
              <>
                {(showRigol || showPsu) && <div className="vc-divider" />}
                <div className="vc-seg" dir="ltr">
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'ac' && activeLeadConnect.terminal === 'hot'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => startConnectingLead({ instrument: 'ac', terminal: 'hot' })}
                  >
                    AC L
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'ac' &&
                      activeLeadConnect.terminal === 'neutral'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => startConnectingLead({ instrument: 'ac', terminal: 'neutral' })}
                  >
                    AC N
                  </button>
                </div>
              </>
            )}

            {showDmm && (
              <>
                {(showRigol || showPsu || showAc) && <div className="vc-divider" />}
                <div className="vc-seg" dir="ltr">
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'dmm' &&
                      activeLeadConnect.terminal === 'red'
                        ? 'active'
                        : ''
                    }`}
                    style={{
                      color:
                        activeLeadConnect?.instrument === 'dmm' &&
                        activeLeadConnect.terminal === 'red'
                          ? undefined
                          : '#ef4444',
                    }}
                    onClick={() => startConnectingLead({ instrument: 'dmm', terminal: 'red' })}
                  >
                    VΩ
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'dmm' &&
                      activeLeadConnect.terminal === 'black'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() => startConnectingLead({ instrument: 'dmm', terminal: 'black' })}
                  >
                    COM
                  </button>
                </div>
              </>
            )}

            {showFuncGen && (
              <>
                {(showRigol || showPsu || showAc || showDmm) && <div className="vc-divider" />}
                <div className="vc-seg" dir="ltr">
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'funcgen' &&
                      activeLeadConnect.channel === 1 &&
                      activeLeadConnect.polarity === 'sig'
                        ? 'active'
                        : ''
                    }`}
                    style={{ color: '#facc15' }}
                    onClick={() =>
                      startConnectingLead({ instrument: 'funcgen', channel: 1, polarity: 'sig' })
                    }
                  >
                    CH1
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'funcgen' &&
                      activeLeadConnect.channel === 1 &&
                      activeLeadConnect.polarity === 'gnd'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() =>
                      startConnectingLead({ instrument: 'funcgen', channel: 1, polarity: 'gnd' })
                    }
                  >
                    CH1−
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'funcgen' &&
                      activeLeadConnect.channel === 2 &&
                      activeLeadConnect.polarity === 'sig'
                        ? 'active'
                        : ''
                    }`}
                    style={{ color: '#22d3ee' }}
                    onClick={() =>
                      startConnectingLead({ instrument: 'funcgen', channel: 2, polarity: 'sig' })
                    }
                  >
                    CH2
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'funcgen' &&
                      activeLeadConnect.channel === 2 &&
                      activeLeadConnect.polarity === 'gnd'
                        ? 'active'
                        : ''
                    }`}
                    onClick={() =>
                      startConnectingLead({ instrument: 'funcgen', channel: 2, polarity: 'gnd' })
                    }
                  >
                    CH2−
                  </button>
                </div>
              </>
            )}

            {showSpectrum && (
              <>
                {(showRigol || showPsu || showAc || showDmm || showFuncGen) && (
                  <div className="vc-divider" />
                )}
                <div className="vc-seg" dir="ltr">
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'spectrum' &&
                      activeLeadConnect.port === 'rfin'
                        ? 'active'
                        : ''
                    }`}
                    style={{ color: '#c084fc' }}
                    onClick={() => startConnectingLead({ instrument: 'spectrum', port: 'rfin' })}
                  >
                    RF IN
                  </button>
                  <button
                    type="button"
                    className={`vc-seg-btn eng-ltr ${
                      activeLeadConnect?.instrument === 'spectrum' &&
                      activeLeadConnect.port === 'tgout'
                        ? 'active'
                        : ''
                    }`}
                    style={{ color: '#22d3ee' }}
                    onClick={() => startConnectingLead({ instrument: 'spectrum', port: 'tgout' })}
                  >
                    TG OUT
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 24, paddingInline: 6 }}
              onClick={() => setActiveTool('select')}
              title={`${t.pickClose} (Esc)`}
              aria-label={t.pickClose}
              data-testid="probe-connect-close-btn"
            >
              <X size={12} />
            </button>
          </div>
        );
      })()}
    </>
  );
});
