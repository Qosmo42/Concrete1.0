/**
 * CircuitLoft — Floating Viewport Status HUD (Phase 1 + Phase 2)
 *
 * Displays:
 * - Top-center vertical stack (guaranteed zero overlap):
 *     * FLIR Ironbow Thermal Scale Bar (25 °C -> 180 °C+) when flirView is ON
 *     * Live Electrical Power Short-Circuit Alert Banner (PSU CC/SHORT or AC OCP/SHORT)
 *     * Topological Breadboard Same-Strip Short-Circuit Banner
 * - Burnout Toast Notification with exact burn reason & one-click Repair action
 * - Empty-bench modular welcome pill with quick MB-102 / PSU / AC / RIGOL starters
 * - Contextual tool/placement/lead-connect instruction pill
 * - Hovered breadboard hole & electrical net badge + Live FPS & Quality Mode pill
 * - Floating 3D RIGOL / Bench Instrument hover tooltips & file save/load toasts
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircuitBoard,
  Clock,
  Cpu,
  Flame,
  Gauge,
  GraduationCap,
  HeartPulse,
  Layers,
  MousePointer2,
  Pencil,
  Pin,
  PowerOff,
  Sparkles,
  Sun,
  SunDim,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { getCatalogDevice } from '../core/catalog';
import { parseComponentPinEndpoint } from '../core/types';
import type { RigolHoverOverlay } from '../engine3d/RigolController';
import type { EnginePerfStats, QualityMode } from '../engine3d/StudioEngine';
import { getTranslations } from '../i18n/translations';
import { useStudioStore } from '../store/useStudioStore';

const CONTROLS_HINT_STORAGE_KEY = 'voltcraft_controls_hint_dismissed';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

export interface ViewportHudProps {
  toast: ToastMessage | null;
  rigolHover?: RigolHoverOverlay | null;
  perfStats?: EnginePerfStats | null;
  lowFpsSuggestEco?: boolean;
  qualityMode?: QualityMode;
  onSetQualityMode?: (mode: QualityMode) => void;
  onOpenSettings?: () => void;
}

/** Isolated leaf for 3D direct click-to-edit selected component value (no datasheet box needed!) */
const ViewportSelectedValuePill: React.FC = React.memo(() => {
  const lang = useStudioStore((s) => s.lang);
  const appMode = useStudioStore((s) => s.appMode);
  const activeTool = useStudioStore((s) => s.activeTool);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const rfWaveView = useStudioStore((s) => s.rfWaveView);
  const datasheetOpen = useStudioStore((s) => s.datasheetModal !== null);
  const selectedComp = useStudioStore((s) => {
    if (s.selection?.kind !== 'component') return null;
    return s.components.find((c) => c.id === s.selection?.id) ?? null;
  });
  const updateComponentValue = useStudioStore((s) => s.updateComponentValue);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEditing(false);
    setInvalid(false);
    setDraft(selectedComp?.value ?? '');
  }, [selectedComp?.id, selectedComp?.value]);

  useEffect(() => {
    if (editing) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 10);
    }
  }, [editing]);

  if (
    appMode !== 'workbench' ||
    activeTool !== 'select' ||
    focusedInstrumentId ||
    rfWaveView ||
    datasheetOpen ||
    !selectedComp
  ) {
    return null;
  }

  const dev = getCatalogDevice(selectedComp.catalogId);
  const canEditValue = Boolean(
    dev &&
      (dev.valueEditable ||
        selectedComp.catalogId === 'battery-box-dc' ||
        selectedComp.catalogId === 'battery-9v-6f22')
  );
  if (!canEditValue || !selectedComp.value) return null;

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === selectedComp.value) {
      setEditing(false);
      setInvalid(false);
      setDraft(selectedComp.value);
      return;
    }
    const res = updateComponentValue(selectedComp.id, trimmed);
    if (res.valid) {
      setEditing(false);
      setInvalid(false);
    } else {
      setInvalid(true);
    }
  };

  return (
    <div
      className="vc-quick-val-pill vc-glass"
      data-testid="hud-quick-value-pill"
    >
      <span className="vc-badge vc-badge-accent eng-ltr" style={{ fontSize: 10.5, fontWeight: 800 }}>
        {selectedComp.designator}
      </span>
      <span style={{ fontSize: 11, color: 'var(--text-muted)' }} className="eng-ltr">
        {dev?.partNumber}
      </span>
      <span style={{ opacity: 0.35 }}>=</span>
      {editing ? (
        <input
          ref={inputRef}
          type="text"
          className={`vc-quick-val-input eng-ltr ${invalid ? 'invalid' : ''}`}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setInvalid(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(false);
              setInvalid(false);
              setDraft(selectedComp.value);
            }
          }}
          onBlur={commit}
          aria-label={lang === 'fa' ? 'ویرایش سریع مقدار قطعه' : 'Quick edit component value'}
          data-testid="hud-quick-value-input"
        />
      ) : (
        <button
          type="button"
          className="vc-quick-val-btn eng-ltr"
          onClick={() => {
            setDraft(selectedComp.value);
            setInvalid(false);
            setEditing(true);
          }}
          title={lang === 'fa' ? 'برای تغییر سریع مقدار کلیک کنید' : 'Click to edit value directly'}
          data-testid="hud-quick-value-btn"
        >
          <span>{selectedComp.value}</span>
          <Pencil size={10} style={{ opacity: 0.8 }} />
        </button>
      )}
    </div>
  );
});

/** Isolated leaf for 60 Hz breadboard hole/pin hover pill — never re-renders parent ViewportHud */
const ViewportHoverPill: React.FC = React.memo(() => {
  const lang = useStudioStore((s) => s.lang);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const hoverInfo = useStudioStore((s) => s.hoverInfo);

  if (focusedInstrumentId || !hoverInfo) return null;
  const t = getTranslations(lang);

  return (
    <div className="vc-bottom-end-stack">
      <div className="vc-hover-pill vc-glass" data-testid="hud-hover-pill">
        <span className="vc-live-dot" aria-hidden="true" />
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {hoverInfo.componentPin ? (lang === 'fa' ? 'پایه' : 'Pin') : t.hudHole}:
        </span>
        <span className="eng-ltr" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
          {hoverInfo.componentPin
            ? `${hoverInfo.componentPin.designator}:${hoverInfo.componentPin.pinId}`
            : hoverInfo.holeId}
        </span>
        <span style={{ opacity: 0.35 }}>•</span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.hudNet}:</span>
        <span className="vc-badge vc-badge-emerald eng-ltr">
          {hoverInfo.netId ?? hoverInfo.stripId}
        </span>
      </div>
    </div>
  );
});

export const ViewportHud: React.FC<ViewportHudProps> = React.memo(({
  toast,
  rigolHover,
  lowFpsSuggestEco = false,
  qualityMode,
  onSetQualityMode,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const appMode = useStudioStore((s) => s.appMode);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const isBenchEmpty = useStudioStore(
    (s) =>
      s.modules.length === 0 &&
      s.instruments.length === 0 &&
      s.components.length === 0 &&
      s.sceneObjects.length === 0
  );
  const activeTool = useStudioStore((s) => s.activeTool);
  const viewMouseControl = useStudioStore((s) => s.viewMouseControl);
  const placingCatalogId = useStudioStore((s) => s.placingCatalogId);
  const placementRotationDeg = useStudioStore((s) => s.placementRotationDeg);
  const twoPinDraft = useStudioStore((s) => s.twoPinDraft);
  const wireStyle = useStudioStore((s) => s.wireStyle);
  const wireDraft = useStudioStore((s) => s.wireDraft);
  const probeChannelToConnect = useStudioStore((s) => s.probeChannelToConnect);
  const activeLeadConnect = useStudioStore((s) => s.activeLeadConnect);
  const movingComponentId = useStudioStore((s) => s.movingComponentId);
  const movingBenchEntity = useStudioStore((s) => s.movingBenchEntity);
  const collisionWarning = useStudioStore((s) => s.collisionWarning);
  const primaryShort = useStudioStore((s) => s.netlist.shortCircuits[0] ?? null);
  const shortCircuitsCount = useStudioStore((s) => s.netlist.shortCircuits.length);
  const primaryPowerShort = useStudioStore((s) => s.simResult.activePowerShorts[0] ?? null);
  const flirView = useStudioStore((s) => s.flirView);
  const lastBurnoutEvent = useStudioStore((s) => s.lastBurnoutEvent);
  const pickModalOpen = useStudioStore((s) => s.pickModalOpen);
  const focusedInstrumentId = useStudioStore((s) => s.focusedInstrumentId);
  const hasSelectedValuePill = useStudioStore((s) => {
    if (
      s.selection?.kind !== 'component' ||
      s.activeTool !== 'select' ||
      s.rfWaveView ||
      s.datasheetModal !== null
    ) {
      return false;
    }
    const comp = s.components.find((c) => c.id === s.selection?.id);
    if (!comp || !comp.value) return false;
    const dev = getCatalogDevice(comp.catalogId);
    return Boolean(
      dev &&
        (dev.valueEditable ||
          comp.catalogId === 'battery-box-dc' ||
          comp.catalogId === 'battery-9v-6f22')
    );
  });
  const activeCursorLight = useStudioStore((s) => {
    const following = s.sceneObjects.find((o) => o.shape === 'light-cursor' && o.lightFollowCursor);
    if (following) return following;
    if (s.selection?.kind === 'scene-object') {
      return (
        s.sceneObjects.find((o) => o.id === s.selection?.id && o.shape === 'light-cursor') ?? null
      );
    }
    return null;
  });
  const activeRigolProbeColor = useStudioStore((s) => {
    const ch =
      s.activeLeadConnect?.instrument === 'rigol'
        ? s.activeLeadConnect.channel
        : s.probeChannelToConnect;
    return s.rigol.channels[ch]?.colorHex ?? '#facc15';
  });

  const setPickModalOpen = useStudioStore((s) => s.setPickModalOpen);
  const addBenchModule = useStudioStore((s) => s.addBenchModule);
  const setActiveSubTrack = useStudioStore((s) => s.setActiveSubTrack);
  const startLab = useStudioStore((s) => s.startLab);
  const autoBuildLab = useStudioStore((s) => s.autoBuildLab);
  const openLabModal = useStudioStore((s) => s.openLabModal);
  const enterPcbMode = useStudioStore((s) => s.enterPcbMode);
  const setSelection = useStudioStore((s) => s.setSelection);
  const issueCameraCommand = useStudioStore((s) => s.issueCameraCommand);
  const cancelActiveDraft = useStudioStore((s) => s.cancelActiveDraft);
  const repairComponent = useStudioStore((s) => s.repairComponent);
  const dismissBurnoutToast = useStudioStore((s) => s.dismissBurnoutToast);
  const togglePsuOutput = useStudioStore((s) => s.togglePsuOutput);
  const toggleAcOutput = useStudioStore((s) => s.toggleAcOutput);
  const updateSceneObject = useStudioStore((s) => s.updateSceneObject);

  const [controlsHintDismissed, setControlsHintDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CONTROLS_HINT_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [ecoToastDismissed, setEcoToastDismissed] = useState(false);

  const handleDismissControlsHint = () => {
    setControlsHintDismissed(true);
    try {
      window.localStorage.setItem(CONTROLS_HINT_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted environments
    }
  };

  const handleLaunchAnalogDemo = () => {
    setActiveSubTrack('analog', { preserveWorkbench: true });
    startLab('lab-09-bjt-ce-amp');
    autoBuildLab('lab-09-bjt-ce-amp');
  };

  const handleLaunchClockDemo = () => {
    setActiveSubTrack('digital', { preserveWorkbench: true });
    startLab('lab-30-digital-clock-hhmmss');
    autoBuildLab('lab-30-digital-clock-hhmmss');
  };

  const handleLaunchPcbDemo = () => {
    setActiveSubTrack('analog', { preserveWorkbench: true });
    autoBuildLab('lab-05-lm7805-regulator');
    enterPcbMode();
  };

  const handleStartEmptyBreadboard = () => {
    addBenchModule('bb-830', { x: 0, z: 0.04 });
    issueCameraCommand('fit-bench');
  };

  const t = getTranslations(lang);

  const hasSubToolbar = activeTool === 'wire' || activeTool === 'probe';

  // Contextual Lead Label for Probe / Lead Connect Mode
  const getActiveLeadBadge = (): { label: string; color: string } => {
    if (!activeLeadConnect || activeLeadConnect.instrument === 'rigol') {
      const ch = activeLeadConnect?.instrument === 'rigol' ? activeLeadConnect.channel : probeChannelToConnect;
      return { label: `RIGOL CH${ch}`, color: activeRigolProbeColor };
    }
    if (activeLeadConnect.instrument === 'psu') {
      return {
        label: `PSU CH${activeLeadConnect.channel} ${activeLeadConnect.polarity === 'pos' ? '+' : '−'}`,
        color: activeLeadConnect.polarity === 'pos' ? '#ef4444' : '#94a3b8',
      };
    }
    if (activeLeadConnect.instrument === 'ac') {
      return {
        label: activeLeadConnect.terminal === 'hot' ? 'AC L (HOT)' : 'AC N (NEU)',
        color: activeLeadConnect.terminal === 'hot' ? '#ef4444' : '#3b82f6',
      };
    }
    if (activeLeadConnect.instrument === 'funcgen') {
      return {
        label: `DG1022Z CH${activeLeadConnect.channel} ${activeLeadConnect.polarity === 'gnd' ? 'GND' : '50Ω'}`,
        color: activeLeadConnect.polarity === 'gnd' ? '#94a3b8' : activeLeadConnect.channel === 1 ? '#facc15' : '#22d3ee',
      };
    }
    if (activeLeadConnect.instrument === 'spectrum') {
      return {
        label: activeLeadConnect.port === 'rfin' ? 'DSA815 RF IN 50Ω' : 'DSA815 TG OUT 50Ω',
        color: activeLeadConnect.port === 'rfin' ? '#a855f7' : '#06b6d4',
      };
    }
    return {
      label: activeLeadConnect.terminal === 'red' ? 'DMM VΩ (RED)' : 'DMM COM (BLK)',
      color: activeLeadConnect.terminal === 'red' ? '#ef4444' : '#94a3b8',
    };
  };

  // Build contextual bottom instruction pill
  const renderContextPill = () => {
    if (focusedInstrumentId) return null;

    if (movingComponentId) {
      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <Sparkles size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>{t.hudMovingHint}</span>
        </div>
      );
    }

    if (movingBenchEntity) {
      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <Sparkles size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>{t.hudMovingBenchHint}</span>
        </div>
      );
    }

    if (activeTool === 'place' && placingCatalogId) {
      const dev = getCatalogDevice(placingCatalogId);
      if (!dev) return null;

      if (dev.placementMode === 'two-pin-stretch') {
        const hasPin1 = Boolean(twoPinDraft?.pin1);
        const isShortWarn = Boolean(twoPinDraft?.sameStripShort);
        const isTooShort = hasPin1 && twoPinDraft?.reason === 'too-short';
        const isTooLong = hasPin1 && twoPinDraft?.reason === 'too-long';
        const minCols = dev.minPinSpanCols ?? 1;
        const maxCols = dev.maxPinSpanCols ?? 12;
        const spanCols = twoPinDraft?.spanCols;
        const isDanger = isShortWarn || isTooShort || isTooLong;
        return (
          <div
            className={`vc-context-pill vc-glass ${isDanger ? 'danger' : ''}`}
            data-testid="hud-context-pill"
          >
            <span className="vc-badge vc-badge-accent eng-ltr">{dev.partNumber}</span>
            <span>
              {isTooShort
                ? lang === 'fa'
                  ? `فاصله خیلی کم (پایه داخل بدنه می‌رود) — حداقل ${minCols} سوراخ انتخاب کنید`
                  : `Too narrow (leads clip body) — pick at least ${minCols} holes`
                : isTooLong
                  ? lang === 'fa'
                    ? `فاصله بیش از حد مجاز — حداکثر ${maxCols} سوراخ`
                    : `Span too wide — max ${maxCols} holes`
                  : isShortWarn
                    ? t.hudTwoPinShortWarn
                    : hasPin1
                      ? t.hudTwoPinStep2
                      : t.hudTwoPinStep1}
            </span>
            {hasPin1 && twoPinDraft?.pin1 && (
              <span className="vc-badge eng-ltr">
                P1: {twoPinDraft.pin1.holeId}
                {spanCols !== null && spanCols !== undefined
                  ? ` • ${spanCols} pitch (${(spanCols * 2.54).toFixed(1)} mm)`
                  : ''}
              </span>
            )}
            <button
              type="button"
              className="vc-btn vc-btn-surface eng-ltr"
              style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
              onClick={() => cancelActiveDraft()}
            >
              Esc
            </button>
          </div>
        );
      }

      if (dev.placementMode === 'multi-pin-rigid') {
        return (
          <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
            <span className="vc-badge vc-badge-accent eng-ltr">{dev.partNumber}</span>
            <span>{t.hudRigidHint}</span>
            <span className="vc-badge eng-ltr">{placementRotationDeg}°</span>
          </div>
        );
      }

      if (dev.placementMode === 'bench-component') {
        return (
          <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
            <span className="vc-badge vc-badge-emerald eng-ltr">{dev.partNumber}</span>
            <span>{t.iotBenchComponentHint}</span>
            <span className="vc-badge eng-ltr">{placementRotationDeg}°</span>
          </div>
        );
      }

      if (dev.placementMode === 'scene-object') {
        const isCandle = dev.id === 'obj-light-candle';
        const isCursorLight = dev.id === 'obj-light-cursor';
        const badgeCol = isCandle ? '#f59e0b' : isCursorLight ? '#38bdf8' : '#ec4899';
        return (
          <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
            <span className="vc-badge eng-ltr" style={{ borderColor: badgeCol, color: badgeCol }}>
              {dev.partNumber}
            </span>
            <span>
              {isCursorLight
                ? lang === 'fa'
                  ? 'کلیک روی میز برای فعال‌سازی چراغ‌قوه دنبال‌کننده ماوس • Alt+Scroll ارتفاع • Esc لغو'
                  : 'Click workbench to activate cursor-following optical flashlight • Alt+Scroll Height • Esc Cancel'
                : isCandle
                  ? lang === 'fa'
                    ? 'کلیک روی میز برای قرار دادن منبع نور ثابت (شمع) کنار سنسور LDR • Esc لغو'
                    : 'Click workbench to place fixed candle light source near LDR • Esc Cancel'
                  : lang === 'fa'
                    ? 'کلیک روی میز برای قرار دادن جسم فیزیکی سه‌بعدی • R چرخش • Esc لغو'
                    : 'Click workbench to place 3D physical target object • R Rotate • Esc Cancel'}
            </span>
            {!isCursorLight && <span className="vc-badge eng-ltr">{placementRotationDeg}°</span>}
          </div>
        );
      }

      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <span className="vc-badge vc-badge-accent eng-ltr">{dev.partNumber}</span>
          <span>{t.hudModuleHint}</span>
          <span className="vc-badge eng-ltr">{placementRotationDeg}°</span>
        </div>
      );
    }

    if (activeTool === 'wire') {
      const wpCount = wireDraft?.waypoints.length ?? 0;
      const startCompPin = wireDraft?.start ? parseComponentPinEndpoint(wireDraft.start) : null;
      const startCompDes = startCompPin
        ? useStudioStore.getState().components.find((c) => c.id === startCompPin.componentId)?.designator ?? 'MCU'
        : null;
      const startLabel = startCompPin
        ? `${startCompDes}:${startCompPin.pinId}`
        : wireDraft?.start?.holeId ?? '';
      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <span
            className={`vc-badge ${wireStyle === 'routed' ? 'vc-badge-emerald' : 'vc-badge-accent'}`}
          >
            {wireStyle === 'routed'
              ? lang === 'fa'
                ? 'سیم تخت روی برد (90°)'
                : 'Flat On-Board (90°)'
              : lang === 'fa'
                ? 'جامپر قوسی'
                : 'Arched Jumper'}
          </span>
          <span>
            {wireStyle === 'routed'
              ? lang === 'fa'
                ? 'کلیک روی مبدأ و مقصد برای مسیریابی خودکار ۹۰° با پل پرش تقاطع • کلیک میانی = خم دستی • Esc لغو'
                : 'Click start & end for auto 90° flat wire with crossing micro-hops • Mid-click = manual bend • Esc Cancel'
              : t.hudWireArchedHint}
          </span>
          {wireDraft?.start && (
            <span className="vc-badge eng-ltr">
              {startLabel}
              {wireStyle === 'routed' && wpCount > 0 ? ` • ${wpCount} bends` : ''}
            </span>
          )}
        </div>
      );
    }

    if (activeTool === 'probe') {
      const lead = getActiveLeadBadge();
      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <span
            className="vc-badge eng-ltr"
            style={{ borderColor: lead.color, color: lead.color, fontWeight: 700 }}
          >
            {lead.label}
          </span>
          <span>{activeLeadConnect ? t.hudLeadConnectHint : t.hudProbeHint}</span>
        </div>
      );
    }

    if (viewMouseControl === 'zoom' || viewMouseControl === 'pan') {
      return (
        <div className="vc-context-pill vc-glass" data-testid="hud-context-pill">
          <span className="vc-badge vc-badge-accent">
            {viewMouseControl === 'zoom' ? t.viewMouseZoom : t.viewMousePan}
          </span>
          <span>
            {viewMouseControl === 'zoom'
              ? lang === 'fa'
                ? 'حالت زوم فعال است · درگ چپ: زوم • کلیک راست یا Esc: خروج'
                : 'Zoom mode active · Left-drag: Zoom • Right-click or Esc: Exit'
              : lang === 'fa'
                ? 'حالت جابه‌جایی صفحه فعال است · درگ چپ: پن • کلیک راست یا Esc: خروج'
                : 'Pan mode active · Left-drag: Pan • Right-click or Esc: Exit'}
          </span>
        </div>
      );
    }

    return null;
  };

  const handleCutShortedSource = () => {
    if (!primaryPowerShort) return;
    const latest = useStudioStore.getState();
    if (primaryPowerShort.sourceKind === 'ac-source') {
      if (latest.acSource.outputEnabled) toggleAcOutput();
    } else if (latest.psu.outputEnabled) {
      togglePsuOutput();
    }
  };

  const contextPillNode = renderContextPill();

  return (
    <>
      {/* TOP-CENTER STACK: Cursor Flashlight Pill + FLIR Scale + Shorts */}
      {(activeCursorLight || flirView || primaryPowerShort || primaryShort) && (
        <div
          className="vc-top-center-stack"
          style={{
            top: hasSubToolbar
              ? 'calc(var(--topbar-height) + 54px)'
              : 'calc(var(--topbar-height) + 10px)',
          }}
        >
          {/* Phase 54: Compact Single-Line Optical Cursor Flashlight HUD Pill */}
          {activeCursorLight && !focusedInstrumentId && appMode === 'workbench' && (
            <div
              className="vc-flir-scale vc-glass"
              style={{
                gap: 8,
                padding: '4px 10px',
                borderColor: activeCursorLight.lightFollowCursor
                  ? 'rgba(56,189,248,0.55)'
                  : 'rgba(148,163,184,0.4)',
                fontSize: 11.5,
              }}
              data-testid="cursor-light-hud-pill"
            >
              <Sun
                size={14}
                style={{
                  color:
                    activeCursorLight.lightEnabled !== false
                      ? activeCursorLight.lightColorHex ?? '#38bdf8'
                      : 'var(--text-muted)',
                  flexShrink: 0,
                }}
              />
              <span>
                {activeCursorLight.lightFollowCursor
                  ? lang === 'fa'
                    ? 'چراغ‌قوه نوری فعال است · کلیک: توقف/ادامه تعقیب · Alt+Scroll: ارتفاع · Esc: رهاسازی'
                    : 'Optical Flashlight Active · Click: Pin · Alt+Scroll: Height · Esc: Release'
                  : lang === 'fa'
                    ? 'چراغ‌قوه نوری تثبیت شده است'
                    : 'Optical Flashlight Pinned'}
              </span>
              <span className="vc-badge eng-ltr" style={{ fontSize: 10.5 }}>
                {Math.round(activeCursorLight.y * 1000)} mm ·{' '}
                {Math.round(activeCursorLight.lightIntensityLux ?? 900)} lux
              </span>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                onClick={() =>
                  updateSceneObject(activeCursorLight.id, {
                    lightFollowCursor: !activeCursorLight.lightFollowCursor,
                  })
                }
                data-testid="cursor-light-hud-follow-btn"
              >
                {activeCursorLight.lightFollowCursor ? <Pin size={11} /> : <MousePointer2 size={11} />}
                <span>
                  {activeCursorLight.lightFollowCursor
                    ? lang === 'fa'
                      ? 'تثبیت'
                      : 'Pin'
                    : lang === 'fa'
                      ? 'ادامه تعقیب'
                      : 'Follow'}
                </span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                onClick={() =>
                  updateSceneObject(activeCursorLight.id, {
                    lightEnabled: activeCursorLight.lightEnabled === false,
                  })
                }
                data-testid="cursor-light-hud-power-btn"
              >
                {activeCursorLight.lightEnabled !== false ? <SunDim size={11} /> : <Sun size={11} />}
                <span className="eng-ltr">
                  {activeCursorLight.lightEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          )}

          {/* FLIR Ironbow Thermal Scale Bar */}
          {flirView && (
            <div className="vc-flir-scale vc-glass" dir="ltr" data-testid="flir-scale-bar">
              <Flame size={14} style={{ color: '#fb923c', flexShrink: 0 }} />
              <span className="eng-ltr" style={{ color: '#93c5fd' }}>25 °C</span>
              <div className="vc-flir-gradient" aria-label={t.flirTitle} />
              <span className="eng-ltr" style={{ color: '#fef08a' }}>180 °C+</span>
            </div>
          )}

          {/* LIVE ELECTRICAL POWER SHORT-CIRCUIT ALERT BANNER */}
          {primaryPowerShort && (
            <div
              className="vc-power-short-banner"
              role="alert"
              data-testid="power-short-banner"
            >
              <Zap size={16} style={{ color: '#fde047', flexShrink: 0 }} />
              <span>
                {lang === 'fa' ? primaryPowerShort.messageFa : primaryPowerShort.messageEn}
              </span>
              <span className="vc-badge eng-ltr" style={{ background: 'rgba(0,0,0,0.35)', color: '#fef08a', borderColor: 'rgba(254,240,138,0.45)' }}>
                {primaryPowerShort.currentA.toFixed(2)} A • {primaryPowerShort.voltageV.toFixed(2)} V
              </span>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 24, fontSize: 11, background: 'rgba(0,0,0,0.35)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.3)' }}
                onClick={handleCutShortedSource}
              >
                <PowerOff size={12} />
                <span className="eng-ltr">OFF</span>
              </button>
            </div>
          )}

          {/* TOPOLOGICAL BREADBOARD SHORT-CIRCUIT WARNING BANNER */}
          {primaryShort && (
            <div
              className="vc-short-banner-stacked"
              role="alert"
              data-testid="short-circuit-banner"
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>{lang === 'fa' ? primaryShort.messageFa : primaryShort.messageEn}</span>
              {shortCircuitsCount > 1 && (
                <span className="vc-badge vc-badge-danger eng-ltr">
                  +{shortCircuitsCount - 1}
                </span>
              )}
              {primaryShort.componentId && (
                <button
                  type="button"
                  className="vc-btn vc-btn-surface eng-ltr"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={() => {
                    setSelection({ kind: 'component', id: primaryShort.componentId! });
                    issueCameraCommand('macro', primaryShort.componentId!);
                  }}
                >
                  {primaryShort.designator ?? 'Inspect'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* BURNOUT TOAST NOTIFICATION WITH ONE-CLICK REPAIR */}
      {lastBurnoutEvent && (
        <div className="vc-burnout-toast" role="alert" data-testid="burnout-toast">
          <Flame size={18} style={{ color: '#fb923c', flexShrink: 0 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
            <span>
              {t.hudBurnoutToast}:{' '}
              <strong className="eng-ltr">{lastBurnoutEvent.designator}</strong>
            </span>
            <span style={{ fontSize: 11, opacity: 0.9 }}>
              {t.burnReasons[lastBurnoutEvent.reason]}
            </span>
          </div>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, background: 'rgba(255,255,255,0.12)', color: 'inherit', borderColor: 'rgba(255,255,255,0.28)' }}
            onClick={() => {
              repairComponent(lastBurnoutEvent.componentId);
              dismissBurnoutToast();
            }}
            data-testid="burnout-toast-repair-btn"
          >
            <Wrench size={12} />
            <span>{t.inspectorRepairPart}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-icon"
            style={{ width: 22, height: 22, color: 'inherit' }}
            onClick={() => dismissBurnoutToast()}
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Bioelectronics Coming-Soon Non-Blocking Notice Banner */}
      {appMode === 'workbench' &&
        activeSubTrack === 'bioelectronics' &&
        !focusedInstrumentId &&
        !pickModalOpen && (
          <div
            className="vc-coming-soon-banner vc-glass"
            role="status"
            data-testid="bioelectronics-coming-soon-banner"
          >
            <div className="vc-coming-soon-icon" aria-hidden="true">
              <HeartPulse size={20} />
            </div>
            <div className="vc-coming-soon-body">
              <div className="vc-coming-soon-title-row">
                <strong>
                  {lang === 'fa'
                    ? 'زیرگرایش بیوالکترونیک و تجهیزات پزشکی'
                    : 'Bioelectronics & Medical Track'}
                </strong>
                <span className="vc-badge vc-badge-accent">
                  {lang === 'fa' ? 'به‌زودی' : 'Coming Soon'}
                </span>
              </div>
              <p className="vc-coming-soon-desc">
                {lang === 'fa'
                  ? 'آزمایش‌ها و ماژول‌های تخصصی ECG/EMG و تقویت‌کننده‌های ابزار دقیق در نسخه بعدی اضافه می‌شوند. می‌توانید هم‌اکنون به گرایش الکترونیک آنالوگ یا لیست ۸۸ آزمایش فعال برگردید.'
                  : 'Dedicated ECG/EMG front-end modules and medical instrumentation labs are arriving in an upcoming Beta update. Switch to Analog or explore our 88 active labs now.'}
              </p>
              <div className="vc-coming-soon-actions">
                <button
                  type="button"
                  className="vc-btn vc-btn-primary"
                  style={{ height: 30, fontSize: 11.5 }}
                  onClick={() => setActiveSubTrack('analog')}
                  data-testid="bioelectronics-return-analog-btn"
                >
                  {lang === 'fa' ? <ArrowRight size={13} /> : <ArrowLeft size={13} />}
                  <span>{lang === 'fa' ? 'بازگشت به الکترونیک (آنالوگ)' : 'Return to Analog'}</span>
                </button>
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  style={{ height: 30, fontSize: 11.5 }}
                  onClick={() => {
                    setActiveSubTrack('analog');
                    openLabModal();
                  }}
                  data-testid="bioelectronics-open-labs-btn"
                >
                  <GraduationCap size={13} />
                  <span>{lang === 'fa' ? 'مشاهده آزمایشگاه‌ها' : 'Browse Labs'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Consolidated Empty-Bench Onboarding Card with 3 Live Demo Starters */}
      {isBenchEmpty &&
        activeSubTrack !== 'bioelectronics' &&
        activeTool === 'select' &&
        !pickModalOpen &&
        !focusedInstrumentId && (
          <div className="vc-onboarding-card vc-glass" data-testid="empty-bench-welcome">
            <div className="vc-onboarding-head">
              <div className="vc-onboarding-title-wrap">
                <Sparkles size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <div>
                  <strong className="vc-onboarding-title">{t.emptyBenchTitle}</strong>
                  <span className="vc-onboarding-sub">
                    {lang === 'fa'
                      ? 'یک مدار زنده را با یک کلیک اجرا کنید یا از بردبورد خالی شروع کنید'
                      : 'Launch a live interactive circuit in 1 click, or start from an empty breadboard'}
                  </span>
                </div>
              </div>
            </div>

            <div className="vc-onboarding-demos">
              <button
                type="button"
                className="vc-onboarding-demo-btn"
                onClick={handleLaunchAnalogDemo}
                data-testid="onboarding-demo-analog"
              >
                <span className="vc-onboarding-demo-icon" style={{ color: 'var(--accent)' }}>
                  <Activity size={16} />
                </span>
                <span className="vc-onboarding-demo-text">
                  <strong>
                    {lang === 'fa' ? 'تقویت‌کننده BJT · اسیلوسکوپ + FLIR' : 'Analog BJT Amp · Scope + FLIR'}
                  </strong>
                  <small>
                    {lang === 'fa' ? 'موج زنده RIGOL و نقشه حرارتی واقعی' : 'Live RIGOL waveform & thermal map'}
                  </small>
                </span>
              </button>

              <button
                type="button"
                className="vc-onboarding-demo-btn"
                onClick={handleLaunchClockDemo}
                data-testid="onboarding-demo-clock"
              >
                <span className="vc-onboarding-demo-icon" style={{ color: '#a78bfa' }}>
                  <Clock size={16} />
                </span>
                <span className="vc-onboarding-demo-text">
                  <strong>
                    {lang === 'fa' ? 'ساعت دیجیتال ۶رقمی زنده' : 'Digital 6-Digit Clock'}
                  </strong>
                  <small>
                    {lang === 'fa' ? 'شمارنده HH:MM:SS روی بردبورد' : 'Live HH:MM:SS CMOS logic bench'}
                  </small>
                </span>
              </button>

              <button
                type="button"
                className="vc-onboarding-demo-btn"
                onClick={handleLaunchPcbDemo}
                data-testid="onboarding-demo-pcb"
              >
                <span className="vc-onboarding-demo-icon" style={{ color: '#34d399' }}>
                  <CircuitBoard size={16} />
                </span>
                <span className="vc-onboarding-demo-text">
                  <strong>
                    {lang === 'fa' ? 'پیش‌نمایش ۲بعدی و ۳بعدی PCB' : '2D / 3D PCB Preview'}
                  </strong>
                  <small>
                    {lang === 'fa' ? 'رگولاتور LM7805 آماده مسیریابی و X-Ray' : 'Routed LM7805 board with 3D X-Ray'}
                  </small>
                </span>
              </button>
            </div>

            <div className="vc-onboarding-footer">
              <button
                type="button"
                className="vc-btn vc-btn-primary"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={handleStartEmptyBreadboard}
                data-testid="onboarding-empty-breadboard"
              >
                <Layers size={13} />
                <span>{lang === 'fa' ? 'شروع با بردبورد خالی' : 'Start Empty Breadboard'}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={() => setPickModalOpen(true)}
                data-testid="onboarding-pick-devices"
              >
                <Cpu size={13} />
                <span>{t.toolPickDevices}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 30, fontSize: 11.5 }}
                onClick={() => openLabModal()}
                data-testid="onboarding-open-labs"
              >
                <GraduationCap size={13} />
                <span>{lang === 'fa' ? 'آزمایشگاه‌ها (۸۸)' : 'Labs (88)'}</span>
              </button>
            </div>
          </div>
        )}

      {/* Low-FPS Auto-Eco Performance Safeguard Toast */}
      {lowFpsSuggestEco &&
        !ecoToastDismissed &&
        qualityMode !== 'performance' &&
        qualityMode !== 'ultra' &&
        onSetQualityMode && (
          <div className="vc-eco-toast vc-glass" role="status" data-testid="eco-perf-toast">
            <Gauge size={15} style={{ color: '#fbbf24', flexShrink: 0 }} />
            <span className="vc-eco-toast-text">
              {lang === 'fa'
                ? 'افت FPS شناسایی شد — فعال‌سازی حالت اقتصادی (Eco) برای حرکت روان‌تر'
                : 'Low FPS detected — Switch to Eco Performance Mode'}
            </span>
            <button
              type="button"
              className="vc-btn vc-btn-primary"
              style={{ height: 24, fontSize: 10.5, paddingInline: 9 }}
              onClick={() => {
                onSetQualityMode('performance');
                setEcoToastDismissed(true);
              }}
              data-testid="eco-perf-enable-btn"
            >
              {lang === 'fa' ? 'فعال‌سازی Eco' : 'Switch to Eco'}
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-icon"
              style={{ width: 22, height: 22 }}
              onClick={() => setEcoToastDismissed(true)}
              aria-label="Dismiss"
              data-testid="eco-perf-dismiss-btn"
            >
              <X size={12} />
            </button>
          </div>
        )}

      {/* Compact Dismissible First-Time Controls Hint */}
      {appMode === 'workbench' &&
        !controlsHintDismissed &&
        !focusedInstrumentId &&
        !isBenchEmpty &&
        !contextPillNode &&
        !hasSelectedValuePill && (
          <div className="vc-controls-hint vc-glass" data-testid="controls-hint-bar">
            <span>
              {lang === 'fa' ? (
                <>
                  چرخش: درگ چپ · جابه‌جایی: راست‌کلیک · زوم: اسکرول ·{' '}
                  <kbd className="eng-ltr-inline">R</kbd> چرخش ·{' '}
                  <kbd className="eng-ltr-inline">W</kbd> سیم ·{' '}
                  <kbd className="eng-ltr-inline">Esc</kbd> لغو
                </>
              ) : (
                <span className="eng-ltr-inline">
                  Orbit: LMB · Pan: RMB · Zoom: Scroll · <kbd>R</kbd> Rotate · <kbd>W</kbd> Wire ·{' '}
                  <kbd>Esc</kbd> Cancel
                </span>
              )}
            </span>
            <button
              type="button"
              className="vc-controls-hint-close"
              onClick={handleDismissControlsHint}
              aria-label={lang === 'fa' ? 'بستن راهنما' : 'Dismiss controls hint'}
              data-testid="controls-hint-dismiss"
            >
              <X size={11} />
            </button>
          </div>
        )}

      {/* Phase 19: Crimson 3D Physical Collision Blocked HUD Pill */}
      {appMode === 'workbench' && !focusedInstrumentId && collisionWarning && (
        <div
          className={`vc-collision-warning-pill ${contextPillNode ? 'has-context-pill' : ''}`}
          role="alert"
          aria-live="assertive"
          data-testid="collision-warning-pill"
        >
          <span className="vc-collision-warning-icon" aria-hidden="true">
            <AlertTriangle size={15} strokeWidth={2.4} />
          </span>
          <span className="vc-collision-warning-text">
            {lang === 'fa' ? collisionWarning.textFa : collisionWarning.textEn}
          </span>
        </div>
      )}

      {/* Contextual Mode / Placement Pill */}
      {contextPillNode}

      {/* Direct Click-to-Edit Value Pill for selected 3D component */}
      {!contextPillNode && <ViewportSelectedValuePill />}

      {/* Bottom-End Hovered Breadboard Hole/Net Badge (isolated leaf so 60Hz hovers never re-render ViewportHud) */}
      <ViewportHoverPill />

      {/* Floating 3D RIGOL / Bench Instrument Control Hover Tooltip (optional fallback if prop passed directly) */}
      {rigolHover && (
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
      )}

      {/* Save / Open Toast Notification */}
      {toast && (
        <div
          className={`vc-toast vc-glass ${toast.kind}`}
          style={{ top: lastBurnoutEvent ? 'calc(var(--topbar-height) + 74px)' : undefined }}
          role="status"
        >
          {toast.kind === 'success' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
          <span>{toast.text}</span>
        </div>
      )}
    </>
  );
});
