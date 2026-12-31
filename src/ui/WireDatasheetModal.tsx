/**
 * CircuitLoft — Unified Wire & PCB Copper Trace Datasheet Modal
 *
 * Compact technical datasheet modal invoked via right-click across all 3 studios:
 *  - 3D Breadboard JumperWire (`mode: 'wire-3d'`)
 *  - 2D Schematic Wire (`mode: 'wire-2d'`)
 *  - PCB Copper Trace Segment / Net (`mode: 'pcb-trace'`)
 *
 * Computes live R = rho * L / A and IPC-2221 / wire ampacity and applies real
 * conductor resistance directly in MNA simulation.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Activity, RotateCcw, Spline, X, Zap } from 'lucide-react';
import {
  AWG_PRESETS,
  CONDUCTOR_MATERIAL_LIST,
  DEFAULT_WIRE_DIAMETER_MM,
  DEFAULT_WIRE_MATERIAL,
  PCB_TRACE_WIDTH_PRESETS_MM,
  computePcbTraceMetrics,
  computeRoundWireMetrics,
  findNearestAwg,
  formatConductorResistance,
  type ConductorMaterialId,
  type WireConductorSpec,
} from '../core/wirePhysics';
import {
  computeMicrostripPropagationDelayPs,
  computeSafeMeanderPitchMm,
  DEFAULT_MEANDER_SPEC,
  type PcbCopperWeightOz,
  type PcbLayer,
  type PcbMeanderSide,
  type PcbMeanderSpec,
  type PcbMeanderStyle,
  type PcbTraceDatasheetPatch,
  type PcbTraceShapeMode,
} from '../core/pcb';
import type { StudioLang } from '../core/types';

export interface WireDatasheetPcbMeanderProps {
  shapeMode: PcbTraceShapeMode;
  meanderSpec?: PcbMeanderSpec;
  /** Straight point-to-point distance (mm) between endpoints of this segment/group */
  straightLengthMm: number;
  /** Substrate relative permittivity ε_r (FR-4 ≈ 4.4, Rogers ≈ 3.48) */
  er: number;
  /** Board dielectric thickness (mm) */
  boardThicknessMm: number;
  /** Active fab DRC min clearance (mm) */
  minClearanceMm: number;
  onApplyMeander: (specPatch: Partial<PcbMeanderSpec>, targetLengthMm?: number) => void;
  onStraightenTrace: () => void;
}

export interface WireDatasheetModalProps {
  lang: StudioLang;
  mode: 'wire-3d' | 'wire-2d' | 'pcb-trace';
  titleCode: string;
  subtitle: string;
  /** Auto-calculated geometric length in mm */
  autoLengthMm: number;
  /** For PCB mode, total auto length of the entire net in mm */
  netAutoLengthMm?: number;
  /** Current wire conductor spec (for 3D / 2D modes) */
  wireConductor?: WireConductorSpec;
  /** Current PCB trace fields (for PCB mode) */
  pcbTrace?: {
    id: string;
    netId: string;
    layer: PcbLayer;
    widthMm: number;
    copperOz: PcbCopperWeightOz;
    conductorMaterial: ConductorMaterialId;
    customLengthMm: number | null;
  };
  /** Optional Phase 58 PCB Meander / Serpentine length-tuning context */
  pcbMeander?: WireDatasheetPcbMeanderProps;
  onUpdateWire?: (next: WireConductorSpec | undefined) => void;
  onUpdatePcbTrace?: (patch: PcbTraceDatasheetPatch, scope: 'segment' | 'net') => void;
  onClose: () => void;
}

export const WireDatasheetModal: React.FC<WireDatasheetModalProps> = ({
  lang,
  mode,
  titleCode,
  subtitle,
  autoLengthMm,
  netAutoLengthMm,
  wireConductor,
  pcbTrace,
  pcbMeander,
  onUpdateWire,
  onUpdatePcbTrace,
  onClose,
}) => {
  const isPcb = mode === 'pcb-trace';
  const isFa = lang === 'fa';

  const [material, setMaterial] = useState<ConductorMaterialId>(
    isPcb
      ? (pcbTrace?.conductorMaterial ?? DEFAULT_WIRE_MATERIAL)
      : (wireConductor?.material ?? DEFAULT_WIRE_MATERIAL)
  );
  const [diameterMm, setDiameterMm] = useState<number>(
    wireConductor?.diameterMm ?? DEFAULT_WIRE_DIAMETER_MM
  );
  const [widthMm, setWidthMm] = useState<number>(pcbTrace?.widthMm ?? 0.32);
  const [copperOz, setCopperOz] = useState<PcbCopperWeightOz>(pcbTrace?.copperOz ?? 1);
  const [layer, setLayer] = useState<PcbLayer>(pcbTrace?.layer ?? 'F.Cu');
  const [scope, setScope] = useState<'segment' | 'net'>('segment');
  const [lengthUnit, setLengthUnit] = useState<'mm' | 'cm'>('mm');
  const [customLengthMm, setCustomLengthMm] = useState<number | null>(
    isPcb
      ? (pcbTrace?.customLengthMm ?? null)
      : (wireConductor?.customLengthMm ?? null)
  );
  // Phase 58: Meander / Serpentine live tuning controls
  const [mStyle, setMStyle] = useState<PcbMeanderStyle>(
    pcbMeander?.meanderSpec?.style ?? DEFAULT_MEANDER_SPEC.style
  );
  const [mSide, setMSide] = useState<PcbMeanderSide>(
    pcbMeander?.meanderSpec?.side ?? DEFAULT_MEANDER_SPEC.side
  );
  const [mAmpMm, setMAmpMm] = useState<number>(
    pcbMeander?.meanderSpec?.amplitudeMm ?? DEFAULT_MEANDER_SPEC.amplitudeMm
  );
  const [mPitchMm, setMPitchMm] = useState<number>(
    pcbMeander?.meanderSpec?.pitchMm ?? DEFAULT_MEANDER_SPEC.pitchMm
  );
  const [mTargetLenInput, setMTargetLenInput] = useState<string>(
    pcbMeander?.meanderSpec?.targetLengthMm
      ? pcbMeander.meanderSpec.targetLengthMm.toFixed(1)
      : ''
  );

  // Sync local inputs when switching target wire/trace
  useEffect(() => {
    if (isPcb && pcbTrace) {
      setMaterial(pcbTrace.conductorMaterial);
      setWidthMm(pcbTrace.widthMm);
      setCopperOz(pcbTrace.copperOz);
      setLayer(pcbTrace.layer);
      setCustomLengthMm(pcbTrace.customLengthMm);
    } else if (!isPcb) {
      setMaterial(wireConductor?.material ?? DEFAULT_WIRE_MATERIAL);
      setDiameterMm(wireConductor?.diameterMm ?? DEFAULT_WIRE_DIAMETER_MM);
      setCustomLengthMm(wireConductor?.customLengthMm ?? null);
    }
  }, [
    isPcb,
    pcbTrace?.id,
    pcbTrace?.conductorMaterial,
    pcbTrace?.widthMm,
    pcbTrace?.copperOz,
    pcbTrace?.layer,
    pcbTrace?.customLengthMm,
    wireConductor?.material,
    wireConductor?.diameterMm,
    wireConductor?.customLengthMm,
  ]);

  useEffect(() => {
    if (!pcbMeander?.meanderSpec) return;
    setMStyle(pcbMeander.meanderSpec.style);
    setMSide(pcbMeander.meanderSpec.side);
    setMAmpMm(pcbMeander.meanderSpec.amplitudeMm);
    setMPitchMm(pcbMeander.meanderSpec.pitchMm);
    if (pcbMeander.meanderSpec.targetLengthMm) {
      setMTargetLenInput(pcbMeander.meanderSpec.targetLengthMm.toFixed(1));
    }
  }, [
    pcbMeander?.meanderSpec?.style,
    pcbMeander?.meanderSpec?.side,
    pcbMeander?.meanderSpec?.amplitudeMm,
    pcbMeander?.meanderSpec?.pitchMm,
    pcbMeander?.meanderSpec?.targetLengthMm,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const effectiveAutoLenMm =
    isPcb && scope === 'net' && netAutoLengthMm && netAutoLengthMm > 0
      ? netAutoLengthMm
      : autoLengthMm;

  const activeLengthMm =
    customLengthMm !== null && Number.isFinite(customLengthMm) && customLengthMm > 0
      ? customLengthMm
      : effectiveAutoLenMm;

  const metrics = useMemo(() => {
    if (isPcb) {
      return computePcbTraceMetrics({
        material,
        widthMm,
        copperOz,
        lengthMm: activeLengthMm,
      });
    }
    return computeRoundWireMetrics({
      material,
      diameterMm,
      lengthMm: activeLengthMm,
    });
  }, [isPcb, material, widthMm, copperOz, diameterMm, activeLengthMm]);

  const activeAwg = useMemo(() => findNearestAwg(diameterMm), [diameterMm]);

  const pushWireUpdate = (next: {
    material: ConductorMaterialId;
    diameterMm: number;
    customLengthMm: number | null;
  }) => {
    if (!onUpdateWire) return;
    const awg = findNearestAwg(next.diameterMm) ?? undefined;
    onUpdateWire({
      material: next.material,
      diameterMm: Number(Math.max(0.02, Math.min(25, next.diameterMm)).toFixed(3)),
      ...(awg !== undefined ? { awg } : {}),
      customLengthMm:
        next.customLengthMm !== null && Number.isFinite(next.customLengthMm) && next.customLengthMm > 0
          ? Number(next.customLengthMm.toFixed(2))
          : null,
    });
  };

  const pushPcbUpdate = (
    patch: PcbTraceDatasheetPatch,
    overrideScope?: 'segment' | 'net'
  ) => {
    if (!onUpdatePcbTrace) return;
    onUpdatePcbTrace(patch, overrideScope ?? scope);
  };

  const handleMaterialChange = (nextMat: ConductorMaterialId) => {
    setMaterial(nextMat);
    if (isPcb) {
      pushPcbUpdate({ conductorMaterial: nextMat });
    } else {
      pushWireUpdate({ material: nextMat, diameterMm, customLengthMm });
    }
  };

  const handleDiameterChange = (nextDiamMm: number) => {
    if (!Number.isFinite(nextDiamMm) || nextDiamMm <= 0) return;
    const clamped = Math.max(0.02, Math.min(25, nextDiamMm));
    setDiameterMm(clamped);
    pushWireUpdate({ material, diameterMm: clamped, customLengthMm });
  };

  const handleWidthChange = (nextW: number) => {
    if (!Number.isFinite(nextW) || nextW <= 0) return;
    const clamped = Math.max(0.1, Math.min(10, nextW));
    setWidthMm(clamped);
    pushPcbUpdate({ widthMm: clamped });
  };

  const handleCopperOzChange = (oz: PcbCopperWeightOz) => {
    setCopperOz(oz);
    pushPcbUpdate({ copperOzOverride: oz });
  };

  const handleLayerChange = (nextLayer: PcbLayer) => {
    setLayer(nextLayer);
    pushPcbUpdate({ layer: nextLayer });
  };

  const handleLengthInput = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setCustomLengthMm(null);
      if (isPcb) pushPcbUpdate({ customLengthMm: null });
      else pushWireUpdate({ material, diameterMm, customLengthMm: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const inMm = lengthUnit === 'cm' ? parsed * 10 : parsed;
    setCustomLengthMm(inMm);
    if (isPcb) pushPcbUpdate({ customLengthMm: inMm });
    else pushWireUpdate({ material, diameterMm, customLengthMm: inMm });
  };

  const handleResetLengthAuto = () => {
    setCustomLengthMm(null);
    if (isPcb) pushPcbUpdate({ customLengthMm: null });
    else pushWireUpdate({ material, diameterMm, customLengthMm: null });
  };

  const handleResetAllDefaults = () => {
    setMaterial(DEFAULT_WIRE_MATERIAL);
    setCustomLengthMm(null);
    if (isPcb) {
      const defW = 0.32;
      setWidthMm(defW);
      setCopperOz(1);
      pushPcbUpdate({
        conductorMaterial: DEFAULT_WIRE_MATERIAL,
        copperOzOverride: 1,
        widthMm: defW,
        customLengthMm: null,
      });
    } else {
      setDiameterMm(DEFAULT_WIRE_DIAMETER_MM);
      onUpdateWire?.(undefined);
    }
  };

  const displayedLengthValue =
    customLengthMm !== null
      ? Number((lengthUnit === 'cm' ? customLengthMm / 10 : customLengthMm).toFixed(2))
      : '';
  const autoLengthDisplay =
    lengthUnit === 'cm'
      ? `${(effectiveAutoLenMm / 10).toFixed(2)} cm`
      : `${effectiveAutoLenMm.toFixed(1)} mm`;

  return (
    <div
      className="vc-wireds-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="wire-datasheet-backdrop"
    >
      <div
        className="vc-wireds-modal"
        role="dialog"
        aria-modal="true"
        dir={isFa ? 'rtl' : 'ltr'}
        data-testid="wire-datasheet-modal"
      >
        <div className="vc-wireds-head">
          <div className="vc-wireds-head-meta">
            <span className="vc-wireds-title">
              {isPcb
                ? isFa
                  ? 'دیتاشیت مسیر مس PCB'
                  : 'PCB Copper Trace Datasheet'
                : isFa
                  ? 'دیتاشیت سیم هادی'
                  : 'Conductor Wire Datasheet'}
            </span>
            <span className="vc-wireds-sub eng-ltr">
              {titleCode} · {subtitle}
            </span>
          </div>
          <button
            type="button"
            className="vc-wireds-close"
            onClick={onClose}
            aria-label={isFa ? 'بستن' : 'Close'}
            data-testid="wire-datasheet-close"
          >
            <X size={14} />
          </button>
        </div>

        <div className="vc-wireds-body">
          {/* Live Physics KPI Strip: R = rho * L / A, Max Current, Area */}
          <div className="vc-wireds-kpi-grid">
            <div className="vc-wireds-kpi">
              <span className="vc-wireds-kpi-label">
                {isFa ? 'مقاومت (R = ρL/A)' : 'Resistance (ρL/A)'}
              </span>
              <span className="vc-wireds-kpi-val eng-ltr" data-testid="wireds-resistance">
                {formatConductorResistance(metrics.resistanceOhms)}
              </span>
              <span className="vc-wireds-kpi-sub eng-ltr">
                ρ = {(metrics.resistivityOhmM * 1e8).toFixed(2)}e-8 Ω·m
              </span>
            </div>

            <div className="vc-wireds-kpi">
              <span className="vc-wireds-kpi-label">
                {isPcb
                  ? isFa
                    ? 'جریان مجاز (IPC-2221)'
                    : 'Max Current (IPC-2221)'
                  : isFa
                    ? 'حداکثر جریان مجاز'
                    : 'Max Ampacity'}
              </span>
              <span className="vc-wireds-kpi-val emerald eng-ltr" data-testid="wireds-ampacity">
                {metrics.maxCurrentA.toFixed(2)} A
              </span>
              <span className={`vc-wireds-kpi-sub ${isPcb || !isFa ? 'eng-ltr' : ''}`}>
                {isPcb ? 'ΔT = 10°C Ext' : isFa ? 'پیوسته ایمن' : 'Continuous'}
              </span>
            </div>

            <div className="vc-wireds-kpi">
              <span className="vc-wireds-kpi-label">
                {isFa ? 'سطح مقطع و طول' : 'Area & Length'}
              </span>
              <span className="vc-wireds-kpi-val eng-ltr">
                {metrics.areaMm2 < 0.1
                  ? `${metrics.areaMm2.toFixed(4)} mm²`
                  : `${metrics.areaMm2.toFixed(3)} mm²`}
              </span>
              <span className="vc-wireds-kpi-sub eng-ltr">
                L = {activeLengthMm >= 100 ? `${(activeLengthMm / 10).toFixed(2)} cm` : `${activeLengthMm.toFixed(1)} mm`}
              </span>
            </div>
          </div>

          {/* 1. Conductor Material */}
          <div className="vc-wireds-section">
            <div className="vc-wireds-label-row">
              <span className="vc-wireds-label">
                {isFa ? 'جنس هادی (Conductor Material)' : 'Conductor Material'}
              </span>
            </div>
            <div className="vc-wireds-mat-grid">
              {CONDUCTOR_MATERIAL_LIST.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`vc-wireds-mat-btn ${material === m.id ? 'active' : ''}`}
                  onClick={() => handleMaterialChange(m.id)}
                  data-testid={`wireds-mat-${m.id}`}
                >
                  <span className="vc-wireds-mat-dot" style={{ backgroundColor: m.swatchHex }} />
                  <span className="vc-wireds-mat-text">
                    <span className="vc-wireds-mat-name">{isFa ? m.shortFa : m.shortEn}</span>
                    <span className="vc-wireds-mat-rho eng-ltr">
                      {(m.resistivityOhmM * 1e8).toFixed(2)}×10⁻⁸ Ω·m
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 2. PCB-Specific Copper Weight & Layer + Scope */}
          {isPcb && (
            <>
              <div className="vc-wireds-two-col">
                <div className="vc-wireds-section">
                  <span className="vc-wireds-label">
                    {isFa ? 'ضخامت مس' : 'Copper Weight'}
                  </span>
                  <div className="vc-wireds-chip-row eng-ltr">
                    {([0.5, 1, 2] as const).map((oz) => (
                      <button
                        key={oz}
                        type="button"
                        className={`vc-wireds-chip ${copperOz === oz ? 'active' : ''}`}
                        onClick={() => handleCopperOzChange(oz)}
                        data-testid={`wireds-oz-${oz}`}
                      >
                        {oz}oz
                      </button>
                    ))}
                  </div>
                </div>

                <div className="vc-wireds-section">
                  <span className="vc-wireds-label">
                    {isFa ? 'لایه مس (Layer)' : 'Copper Layer'}
                  </span>
                  <div className="vc-wireds-chip-row eng-ltr">
                    {(['F.Cu', 'B.Cu'] as const).map((ly) => (
                      <button
                        key={ly}
                        type="button"
                        className={`vc-wireds-chip ${layer === ly ? 'active' : ''}`}
                        onClick={() => handleLayerChange(ly)}
                        data-testid={`wireds-layer-${ly}`}
                      >
                        {ly}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="vc-wireds-section">
                <div className="vc-wireds-label-row">
                  <span className="vc-wireds-label">
                    {isFa ? 'محدوده اعمال تغییرات' : 'Apply Scope'}
                  </span>
                  <div className="vc-wireds-chip-row">
                    <button
                      type="button"
                      className={`vc-wireds-inline-btn ${scope === 'segment' ? 'active' : ''}`}
                      onClick={() => setScope('segment')}
                      data-testid="wireds-scope-segment"
                    >
                      {isFa ? 'فقط همین سگمنت' : 'This Segment Only'}
                    </button>
                    <button
                      type="button"
                      className={`vc-wireds-inline-btn ${scope === 'net' ? 'active' : ''}`}
                      onClick={() => setScope('net')}
                      data-testid="wireds-scope-net"
                    >
                      {isFa ? 'کل نت (Net)' : 'Entire Net'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 3. Diameter (3D/2D AWG + mm) OR Trace Width (PCB presets + mm) */}
          {!isPcb ? (
            <div className="vc-wireds-section">
              <div className="vc-wireds-label-row">
                <span className="vc-wireds-label">
                  {isFa ? 'قطر سیم (AWG / mm)' : 'Wire Gauge (AWG / mm)'}
                </span>
                <span className={`vc-wireds-hint ${activeAwg || !isFa ? 'eng-ltr' : ''}`}>
                  {activeAwg ? `AWG ${activeAwg}` : isFa ? 'سفارشی' : 'Custom'}
                </span>
              </div>
              <div className="vc-wireds-chip-row eng-ltr">
                {AWG_PRESETS.map((p) => (
                  <button
                    key={p.awg}
                    type="button"
                    className={`vc-wireds-chip ${activeAwg === p.awg ? 'active' : ''}`}
                    onClick={() => handleDiameterChange(p.diameterMm)}
                    data-testid={`wireds-awg-${p.awg}`}
                  >
                    {p.awg} AWG
                  </button>
                ))}
              </div>
              <div className="vc-wireds-input-row">
                <input
                  type="number"
                  className="vc-wireds-input eng-ltr"
                  step="0.01"
                  min="0.02"
                  max="25"
                  value={Number(diameterMm.toFixed(3))}
                  onChange={(e) => handleDiameterChange(Number(e.target.value))}
                  data-testid="wireds-diameter-input"
                />
                <span className="vc-wireds-hint eng-ltr">mm</span>
              </div>
            </div>
          ) : (
            <div className="vc-wireds-section">
              <div className="vc-wireds-label-row">
                <span className="vc-wireds-label">
                  {isFa ? 'پهنای مسیر مس (mm)' : 'Trace Width (mm)'}
                </span>
              </div>
              <div className="vc-wireds-chip-row eng-ltr">
                {PCB_TRACE_WIDTH_PRESETS_MM.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`vc-wireds-chip ${Math.abs(widthMm - w) < 0.015 ? 'active' : ''}`}
                    onClick={() => handleWidthChange(w)}
                    data-testid={`wireds-width-${w}`}
                  >
                    {w.toFixed(2)} mm
                  </button>
                ))}
              </div>
              <div className="vc-wireds-input-row">
                <input
                  type="number"
                  className="vc-wireds-input eng-ltr"
                  step="0.05"
                  min="0.1"
                  max="10"
                  value={Number(widthMm.toFixed(2))}
                  onChange={(e) => handleWidthChange(Number(e.target.value))}
                  data-testid="wireds-width-input"
                />
                <span className="vc-wireds-hint eng-ltr">mm</span>
              </div>
            </div>
          )}

          {/* 4. Length (Auto Geometric + Manual Override + Reset to Auto) */}
          <div className="vc-wireds-section">
            <div className="vc-wireds-label-row">
              <span className="vc-wireds-label">
                {isFa ? 'طول مسیر هادی' : 'Conductor Length'}
              </span>
              <span className="vc-wireds-hint">
                {isFa ? 'خودکار:' : 'Auto:'}{' '}
                <span className="eng-ltr-inline">{autoLengthDisplay}</span>
              </span>
            </div>
            <div className="vc-wireds-input-row">
              <input
                type="number"
                className="vc-wireds-input eng-ltr"
                step={lengthUnit === 'cm' ? '0.1' : '1'}
                min="0.1"
                placeholder={
                  lengthUnit === 'cm'
                    ? (effectiveAutoLenMm / 10).toFixed(2)
                    : effectiveAutoLenMm.toFixed(1)
                }
                value={displayedLengthValue}
                onChange={(e) => handleLengthInput(e.target.value)}
                data-testid="wireds-length-input"
              />
              <button
                type="button"
                className={`vc-wireds-inline-btn eng-ltr ${lengthUnit === 'mm' ? 'active' : ''}`}
                onClick={() => setLengthUnit('mm')}
              >
                mm
              </button>
              <button
                type="button"
                className={`vc-wireds-inline-btn eng-ltr ${lengthUnit === 'cm' ? 'active' : ''}`}
                onClick={() => setLengthUnit('cm')}
              >
                cm
              </button>
              <button
                type="button"
                className="vc-wireds-inline-btn"
                onClick={handleResetLengthAuto}
                disabled={customLengthMm === null}
                title={isFa ? 'بازگشت به طول خودکار هندسی' : 'Reset to auto geometric length'}
                data-testid="wireds-length-auto"
              >
                <RotateCcw size={11} />
                <span>{isFa ? 'خودکار' : 'Auto'}</span>
              </button>
            </div>
          </div>

          {/* 5. Phase 58: PCB Meander / Serpentine Length Tuning & Propagation Delay */}
          {isPcb && pcbMeander && (() => {
            const minSafePitch = computeSafeMeanderPitchMm(
              0.01,
              widthMm,
              pcbMeander.minClearanceMm
            );
            const delayPs = computeMicrostripPropagationDelayPs(
              activeLengthMm,
              pcbMeander.er,
              widthMm,
              pcbMeander.boardThicknessMm
            ).delayPs;
            const addedMm = Math.max(0, autoLengthMm - pcbMeander.straightLengthMm);
            const isMeanderNow = pcbMeander.shapeMode === 'meander';

            const applyLiveMeander = (patch: Partial<PcbMeanderSpec>, targetLen?: number) => {
              const nextSpec: Partial<PcbMeanderSpec> = {
                style: patch.style ?? mStyle,
                side: patch.side ?? mSide,
                amplitudeMm: patch.amplitudeMm ?? mAmpMm,
                pitchMm: Math.max(minSafePitch, patch.pitchMm ?? mPitchMm),
              };
              pcbMeander.onApplyMeander(nextSpec, targetLen);
            };

            return (
              <div className="vc-wireds-meander-card" data-testid="wireds-meander-section">
                <div className="vc-wireds-label-row">
                  <span className="vc-wireds-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Spline size={12} style={{ color: '#fbbf24' }} />
                    {isFa
                      ? 'سیم مارپیچ و تطبیق طول (Meander / Length Tuning)'
                      : 'Meander / Serpentine Length Tuning'}
                  </span>
                  <span className="vc-wireds-hint eng-ltr" data-testid="wireds-meander-delay">
                    <Activity size={10} style={{ display: 'inline', marginInlineEnd: 3 }} />
                    {delayPs.toFixed(1)} ps (εr {pcbMeander.er.toFixed(2)})
                  </span>
                </div>

                {/* Live Total / Added / Delay Strip */}
                <div className="vc-wireds-meander-stats eng-ltr">
                  <span>
                    L: <strong>{autoLengthMm.toFixed(2)} mm</strong>
                  </span>
                  <span className={addedMm > 0.1 ? 'added' : ''}>
                    +ΔL: <strong>+{addedMm.toFixed(2)} mm</strong>
                  </span>
                  <span>
                    t_pd: <strong>{delayPs.toFixed(1)} ps</strong>
                  </span>
                </div>

                {/* 3 Meander Styles */}
                <div className="vc-wireds-label-row" style={{ marginTop: 4 }}>
                  <span className="vc-wireds-hint">
                    {isFa ? 'شکل هندسی مارپیچ:' : 'Serpentine Style:'}
                  </span>
                  <div className="vc-wireds-chip-row">
                    {([
                      { id: 'rounded', fa: 'قوسی RF', en: 'Rounded U' },
                      { id: 'chamfered', fa: 'پخ ۴۵°', en: '45° Accord.' },
                      { id: 'square', fa: 'مربعی ۹۰°', en: 'Square 90°' },
                    ] as const).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`vc-wireds-chip ${mStyle === st.id ? 'active' : ''}`}
                        onClick={() => {
                          setMStyle(st.id);
                          if (isMeanderNow) applyLiveMeander({ style: st.id });
                        }}
                        data-testid={`wireds-meander-style-${st.id}`}
                      >
                        {isFa ? st.fa : st.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Symmetry / Side */}
                <div className="vc-wireds-label-row" style={{ marginTop: 4 }}>
                  <span className="vc-wireds-hint">
                    {isFa ? 'جهت و تقارن:' : 'Symmetry:'}
                  </span>
                  <div className="vc-wireds-chip-row">
                    {([
                      { id: 'symmetric', fa: 'متقارن', en: 'Symmetric' },
                      { id: 'left', fa: 'چپ', en: 'Left' },
                      { id: 'right', fa: 'راست', en: 'Right' },
                    ] as const).map((sd) => (
                      <button
                        key={sd.id}
                        type="button"
                        className={`vc-wireds-chip ${mSide === sd.id ? 'active' : ''}`}
                        onClick={() => {
                          setMSide(sd.id);
                          if (isMeanderNow) applyLiveMeander({ side: sd.id });
                        }}
                        data-testid={`wireds-meander-side-${sd.id}`}
                      >
                        {isFa ? sd.fa : sd.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Amplitude & Pitch */}
                <div className="vc-wireds-two-col" style={{ marginTop: 5 }}>
                  <div>
                    <div className="vc-wireds-label-row">
                      <span className="vc-wireds-hint">{isFa ? 'دامنه (Amp)' : 'Amplitude'}</span>
                      <span className="vc-wireds-hint eng-ltr">{mAmpMm.toFixed(1)} mm</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={10}
                      step={0.2}
                      value={mAmpMm}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setMAmpMm(v);
                        if (isMeanderNow) applyLiveMeander({ amplitudeMm: v });
                      }}
                      style={{ width: '100%' }}
                      data-testid="wireds-meander-amp-slider"
                    />
                  </div>
                  <div>
                    <div className="vc-wireds-label-row">
                      <span className="vc-wireds-hint">
                        {isFa ? 'گام (Pitch)' : 'Pitch'}
                      </span>
                      <span className="vc-wireds-hint eng-ltr">
                        {Math.max(minSafePitch, mPitchMm).toFixed(2)} mm (≥{minSafePitch.toFixed(2)})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minSafePitch}
                      max={Math.max(5.0, minSafePitch + 3.0)}
                      step={0.1}
                      value={Math.max(minSafePitch, mPitchMm)}
                      onChange={(e) => {
                        const v = Math.max(minSafePitch, Number(e.target.value));
                        setMPitchMm(v);
                        if (isMeanderNow) applyLiveMeander({ pitchMm: v });
                      }}
                      style={{ width: '100%' }}
                      data-testid="wireds-meander-pitch-slider"
                    />
                  </div>
                </div>

                {/* Target Length Solver + Apply / Straighten buttons */}
                <div className="vc-wireds-input-row" style={{ marginTop: 6 }}>
                  <input
                    type="number"
                    className="vc-wireds-input eng-ltr"
                    step="0.5"
                    min={Number(pcbMeander.straightLengthMm.toFixed(1))}
                    placeholder={
                      isFa
                        ? `طول هدف (مثلاً ${(pcbMeander.straightLengthMm * 1.45).toFixed(1)} mm)`
                        : `Target L (e.g. ${(pcbMeander.straightLengthMm * 1.45).toFixed(1)} mm)`
                    }
                    value={mTargetLenInput}
                    onChange={(e) => setMTargetLenInput(e.target.value)}
                    data-testid="wireds-meander-target-input"
                  />
                  <button
                    type="button"
                    className="vc-wireds-inline-btn active"
                    onClick={() => {
                      const targetNum = Number.parseFloat(mTargetLenInput);
                      applyLiveMeander(
                        {},
                        Number.isFinite(targetNum) && targetNum > pcbMeander.straightLengthMm
                          ? targetNum
                          : undefined
                      );
                    }}
                    data-testid="wireds-meander-apply-btn"
                  >
                    <Spline size={11} />
                    <span>
                      {isMeanderNow
                        ? isFa
                          ? 'تطبیق طول'
                          : 'Tune'
                        : isFa
                          ? 'تبدیل به مارپیچ'
                          : 'Apply Meander'}
                    </span>
                  </button>
                  {isMeanderNow && (
                    <button
                      type="button"
                      className="vc-wireds-inline-btn"
                      onClick={pcbMeander.onStraightenTrace}
                      data-testid="wireds-meander-straighten-btn"
                    >
                      <RotateCcw size={11} />
                      <span>{isFa ? 'صاف‌کردن' : 'Straighten'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {!isPcb && (
            <div className="vc-wireds-mna-note">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Zap size={12} />
                {isFa
                  ? 'مقاومت واقعی این سیم (R = ρL/A) به‌صورت زنده در موتور MNA اعمال می‌شود.'
                  : 'Real wire resistance (R = ρL/A) is applied live inside the MNA circuit solver.'}
              </span>
            </div>
          )}
        </div>

        <div className="vc-wireds-foot">
          <button
            type="button"
            className="vc-wireds-inline-btn"
            onClick={handleResetAllDefaults}
            data-testid="wireds-reset-default"
          >
            <RotateCcw size={11} />
            <span>{isFa ? 'بازنشانی به پیش‌فرض' : 'Reset Defaults'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-primary"
            style={{ height: 28, padding: '0 14px', fontSize: 11.5 }}
            onClick={onClose}
            data-testid="wireds-done"
          >
            {isFa ? 'تأیید و بستن' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
