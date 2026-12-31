/**
 * CircuitLoft — Unified Bench Instrument DAW Mini-HUDs (Phase 2)
 *
 * Renders the focused bottom-center DAW exact-entry control bar for:
 * - MATRIX MPS-3005H-3 (3CH DC Bench PSU)
 * - APS-500X (Programmable AC Power Source)
 * - ROLLS MU118 (Digital Multimeter)
 *
 * (RIGOL DS1054Z continues to use its dedicated RigolMiniHud.)
 * All numeric controls enforce strict dir="ltr" + .eng-ltr isolation.
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Cable,
  ChevronDown,
  ChevronUp,
  Gauge,
  LogOut,
  Pause,
  Power,
  Radio,
  Sun,
  Volume2,
  Zap,
} from 'lucide-react';
import { parseEngineeringValue } from '../core/colorCodes';
import {
  DMM_MODE_ORDER,
  type AcWaveformType,
  type FuncGenModType,
  type FuncGenSynthMode,
  type FuncGenWaveformType,
  type MultimeterMode,
  type RfFieldMeterAxisMode,
  type RfFieldMeterBandFilter,
  type RfFieldMeterMode,
  type RfFieldMeterUnitPreset,
  type SpectrumTraceMode,
} from '../core/types';
import { formatRfFreqCompact } from '../engine3d/rfInstrumentScreens';
import { getTranslations } from '../i18n/translations';
import {
  AC_FREQ_MAX_HZ,
  AC_FREQ_MIN_HZ,
  useStudioStore,
} from '../store/useStudioStore';
import { InteractiveRotaryKnob } from './InteractiveRotaryKnob';

const PSU_V_PRESETS = [3.3, 5, 9, 12, 24];
const AC_V_PRESETS = [5, 12, 24, 120, 220];
const DMM_MODE_SHORT: Record<MultimeterMode, string> = {
  OFF: 'OFF',
  DCV: 'V⎓',
  ACV: 'V~',
  mV: 'mV',
  HZ: 'Hz',
  DCA: 'mA',
  DIODE: '▶|',
  CONT: '🔊',
  OHM: 'Ω',
};

function formatAcFreqHz(hz: number): string {
  const safe = Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, hz));
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    return `${Number(m.toFixed(m >= 10 ? 2 : 3))} MHz`;
  }
  if (safe >= 1_000) {
    const k = safe / 1_000;
    return `${Number(k.toFixed(k >= 100 ? 1 : 2))} kHz`;
  }
  return `${Number(safe.toFixed(1))} Hz`;
}

function parseRfFreqInput(raw: string, minHz: number, maxHz: number): number | null {
  const cleaned = raw
    .trim()
    .replace(/(\d)\s*g(?:hz)?$/i, '$1GHz')
    .replace(/(\d)\s*m(?:hz)?$/i, '$1MHz')
    .replace(/(\d)\s*k(?:hz)?$/i, '$1kHz');
  const parsed = parseEngineeringValue(cleaned, 'Hz');
  if (parsed === null || !Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(minHz, Math.min(maxHz, parsed));
}

function parseAcFreqInput(raw: string): number | null {
  return parseRfFreqInput(raw, AC_FREQ_MIN_HZ, AC_FREQ_MAX_HZ);
}

function computeLogFreqAngle(hz: number): number {
  const lo = Math.log10(AC_FREQ_MIN_HZ);
  const hi = Math.log10(AC_FREQ_MAX_HZ);
  const cur = Math.log10(Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, hz)));
  const ratio = (cur - lo) / Math.max(1e-6, hi - lo);
  return -135 + ratio * 270;
}

/** Crisp hardware-style SVG glyph for Sine (~), Square (⊓), and Triangle (∧) */
const AcWaveIconSvg: React.FC<{ waveform: AcWaveformType; size?: number }> = ({
  waveform,
  size = 16,
}) => (
  <svg
    width={size}
    height={Math.round(size * 0.75)}
    viewBox="0 0 24 18"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {waveform === 'sine' && (
      <path d="M 2 9 C 4.5 2, 9.5 2, 12 9 C 14.5 16, 19.5 16, 22 9" />
    )}
    {waveform === 'square' && (
      <path d="M 2 14 L 2 4 L 12 4 L 12 14 L 22 14 L 22 4" />
    )}
    {waveform === 'triangle' && (
      <path d="M 2 13 L 7 4 L 12 13 L 17 4 L 22 13" />
    )}
  </svg>
);

/** Live 2-cycle miniature LCD waveform preview strip for APS-500X HUD */
const AcWaveformPreviewSvg: React.FC<{
  waveform: AcWaveformType;
  live: boolean;
}> = ({ waveform, live }) => {
  const stroke = live ? '#facc15' : '#38bdf8';
  const glow = live ? 'rgba(250, 204, 21, 0.24)' : 'rgba(56, 189, 248, 0.22)';
  const pathD =
    waveform === 'sine'
      ? 'M 4 17 C 11 3, 21 3, 28 17 C 35 31, 45 31, 52 17 C 59 3, 69 3, 76 17 C 83 31, 93 31, 100 17'
      : waveform === 'square'
        ? 'M 4 28 L 4 6 L 28 6 L 28 28 L 52 28 L 52 6 L 76 6 L 76 28 L 100 28'
        : 'M 4 17 L 16 6 L 40 28 L 64 6 L 88 28 L 100 17';

  return (
    <svg
      width={104}
      height={34}
      viewBox="0 0 104 34"
      className="vc-ac-preview-svg eng-ltr"
      direction="ltr"
      aria-hidden="true"
    >
      <rect x={0.5} y={0.5} width={103} height={33} rx={5} fill="#06101c" stroke="rgba(56,189,248,0.35)" />
      <line x1={4} y1={17} x2={100} y2={17} stroke="rgba(148,163,184,0.25)" strokeWidth={0.8} strokeDasharray="3 2" />
      <line x1={52} y1={3} x2={52} y2={31} stroke="rgba(148,163,184,0.2)" strokeWidth={0.8} strokeDasharray="2 2" />
      <path d={pathD} fill="none" stroke={glow} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <path d={pathD} fill="none" stroke={stroke} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

/** Thin outer gate: ZERO 16 Hz psu/acSource/multimeter subscriptions when no bench instrument is focused */
export const InstrumentMiniHud: React.FC = React.memo(() => {
  const focusedCatalogId = useStudioStore((s) => {
    if (!s.focusedInstrumentId) return null;
    const inst = s.instruments.find((i) => i.id === s.focusedInstrumentId);
    if (!inst || inst.catalogId === 'inst-rigol-ds1054z') return null;
    return inst.catalogId;
  });

  if (!focusedCatalogId) return null;

  return <InstrumentMiniHudBody focusedCatalogId={focusedCatalogId} />;
});

const InstrumentMiniHudBody: React.FC<{ focusedCatalogId: string }> = React.memo(
  ({ focusedCatalogId }) => {
  const lang = useStudioStore((s) => s.lang);
  const psu = useStudioStore((s) => s.psu);
  const acSource = useStudioStore((s) => s.acSource);
  const multimeter = useStudioStore((s) => s.multimeter);
  const funcGen = useStudioStore((s) => s.funcGen);
  const spectrumAnalyzer = useStudioStore((s) => s.spectrumAnalyzer);
  const rfFieldMeter = useStudioStore((s) => s.rfFieldMeter);
  const spectrumTelemetry = useStudioStore((s) => s.simResult.spectrumTelemetry);
  const rfFieldMeterTelemetry = useStudioStore((s) => s.simResult.rfFieldMeterTelemetry);
  const rfWaveView = useStudioStore((s) => s.rfWaveView);

  const setFocusedInstrument = useStudioStore((s) => s.setFocusedInstrument);
  const startConnectingLead = useStudioStore((s) => s.startConnectingLead);
  const toggleRfWaveView = useStudioStore((s) => s.toggleRfWaveView);

  // Phase 55/56 Telecom Instrument actions
  const toggleFuncGenPower = useStudioStore((s) => s.toggleFuncGenPower);
  const setFuncGenActiveCh = useStudioStore((s) => s.setFuncGenActiveCh);
  const toggleFuncGenChannel = useStudioStore((s) => s.toggleFuncGenChannel);
  const setFuncGenWaveform = useStudioStore((s) => s.setFuncGenWaveform);
  const setFuncGenFreqHz = useStudioStore((s) => s.setFuncGenFreqHz);
  const stepFuncGenFreqDecade = useStudioStore((s) => s.stepFuncGenFreqDecade);
  const setFuncGenVpp = useStudioStore((s) => s.setFuncGenVpp);
  const setFuncGenOffsetV = useStudioStore((s) => s.setFuncGenOffsetV);
  const setFuncGenDutyPct = useStudioStore((s) => s.setFuncGenDutyPct);
  const setFuncGenPhaseDeg = useStudioStore((s) => s.setFuncGenPhaseDeg);
  const toggleFuncGenLoadImpedance = useStudioStore((s) => s.toggleFuncGenLoadImpedance);
  const toggleFuncGenInvert = useStudioStore((s) => s.toggleFuncGenInvert);
  const setFuncGenSynthMode = useStudioStore((s) => s.setFuncGenSynthMode);
  const setFuncGenModType = useStudioStore((s) => s.setFuncGenModType);
  const setFuncGenModParams = useStudioStore((s) => s.setFuncGenModParams);
  const setFuncGenSweepParams = useStudioStore((s) => s.setFuncGenSweepParams);
  const setFuncGenBurstCycles = useStudioStore((s) => s.setFuncGenBurstCycles);
  const copyFuncGenCh1ToCh2 = useStudioStore((s) => s.copyFuncGenCh1ToCh2);
  const disconnectFuncGenLeads = useStudioStore((s) => s.disconnectFuncGenLeads);

  const toggleSpectrumPower = useStudioStore((s) => s.toggleSpectrumPower);
  const setSpectrumCenterFreqHz = useStudioStore((s) => s.setSpectrumCenterFreqHz);
  const setSpectrumSpanHz = useStudioStore((s) => s.setSpectrumSpanHz);
  const setSpectrumFullSpan = useStudioStore((s) => s.setSpectrumFullSpan);
  const toggleSpectrumZeroSpan = useStudioStore((s) => s.toggleSpectrumZeroSpan);
  const setSpectrumRefLevelDbm = useStudioStore((s) => s.setSpectrumRefLevelDbm);
  const setSpectrumRbwHz = useStudioStore((s) => s.setSpectrumRbwHz);
  const toggleSpectrumPreamp = useStudioStore((s) => s.toggleSpectrumPreamp);
  const setSpectrumAttenDb = useStudioStore((s) => s.setSpectrumAttenDb);
  const setSpectrumTraceMode = useStudioStore((s) => s.setSpectrumTraceMode);
  const toggleSpectrumDeltaMarker = useStudioStore((s) => s.toggleSpectrumDeltaMarker);
  const stepSpectrumNextPeak = useStudioStore((s) => s.stepSpectrumNextPeak);
  const setSpectrumPeakToCenter = useStudioStore((s) => s.setSpectrumPeakToCenter);
  const toggleSpectrumAirSense = useStudioStore((s) => s.toggleSpectrumAirSense);
  const toggleSpectrumWaterfall = useStudioStore((s) => s.toggleSpectrumWaterfall);
  const toggleSpectrumTg = useStudioStore((s) => s.toggleSpectrumTg);
  const setSpectrumTgLevelDbm = useStudioStore((s) => s.setSpectrumTgLevelDbm);
  const autoTuneSpectrumToPeak = useStudioStore((s) => s.autoTuneSpectrumToPeak);
  const presetSpectrumAnalyzer = useStudioStore((s) => s.presetSpectrumAnalyzer);
  const disconnectSpectrumLeads = useStudioStore((s) => s.disconnectSpectrumLeads);

  const toggleRfFieldMeterPower = useStudioStore((s) => s.toggleRfFieldMeterPower);
  const setRfFieldMeterMode = useStudioStore((s) => s.setRfFieldMeterMode);
  const setRfFieldMeterAxis = useStudioStore((s) => s.setRfFieldMeterAxis);
  const setRfFieldMeterBand = useStudioStore((s) => s.setRfFieldMeterBand);
  const toggleRfFieldMeterPeakHold = useStudioStore((s) => s.toggleRfFieldMeterPeakHold);
  const resetRfFieldMeterPeak = useStudioStore((s) => s.resetRfFieldMeterPeak);
  const setRfFieldMeterUnit = useStudioStore((s) => s.setRfFieldMeterUnit);
  const cycleRfFieldMeterAlarmThreshold = useStudioStore((s) => s.cycleRfFieldMeterAlarmThreshold);
  const toggleRfFieldMeterFreeze = useStudioStore((s) => s.toggleRfFieldMeterFreeze);

  // PSU actions
  const togglePsuPower = useStudioStore((s) => s.togglePsuPower);
  const togglePsuOutput = useStudioStore((s) => s.togglePsuOutput);
  const setPsuActiveCh = useStudioStore((s) => s.setPsuActiveCh);
  const setPsuVoltage = useStudioStore((s) => s.setPsuVoltage);
  const stepPsuVoltageCoarse = useStudioStore((s) => s.stepPsuVoltageCoarse);
  const stepPsuVoltageFine = useStudioStore((s) => s.stepPsuVoltageFine);
  const setPsuCurrentLimit = useStudioStore((s) => s.setPsuCurrentLimit);
  const stepPsuCurrentAtomic = useStudioStore((s) => s.stepPsuCurrentAtomic);
  const disconnectPsuChannelLeads = useStudioStore((s) => s.disconnectPsuChannelLeads);

  // AC Source actions
  const toggleAcPower = useStudioStore((s) => s.toggleAcPower);
  const toggleAcOutput = useStudioStore((s) => s.toggleAcOutput);
  const setAcVrms = useStudioStore((s) => s.setAcVrms);
  const stepAcVrmsAtomic = useStudioStore((s) => s.stepAcVrmsAtomic);
  const setAcFreqHz = useStudioStore((s) => s.setAcFreqHz);
  const stepAcFreqAtomic = useStudioStore((s) => s.stepAcFreqAtomic);
  const stepAcFreqDecade = useStudioStore((s) => s.stepAcFreqDecade);
  const toggleAcFineMode = useStudioStore((s) => s.toggleAcFineMode);
  const setAcWaveform = useStudioStore((s) => s.setAcWaveform);
  const setAcCurrentLimit = useStudioStore((s) => s.setAcCurrentLimit);
  const disconnectAcLeads = useStudioStore((s) => s.disconnectAcLeads);

  // Multimeter actions
  const toggleDmmPower = useStudioStore((s) => s.toggleDmmPower);
  const setDmmMode = useStudioStore((s) => s.setDmmMode);
  const toggleDmmHold = useStudioStore((s) => s.toggleDmmHold);
  const toggleDmmRel = useStudioStore((s) => s.toggleDmmRel);
  const cycleDmmMinMax = useStudioStore((s) => s.cycleDmmMinMax);
  const cycleDmmRange = useStudioStore((s) => s.cycleDmmRange);
  const toggleDmmBacklight = useStudioStore((s) => s.toggleDmmBacklight);
  const disconnectDmmProbes = useStudioStore((s) => s.disconnectDmmProbes);

  const activePsuV = psu.activeCh === 1 ? psu.ch1V : psu.ch2V;
  const activePsuILim = psu.activeCh === 1 ? psu.ch1ILim : psu.ch2ILim;

  const [psuVInput, setPsuVInput] = useState(activePsuV.toFixed(2));
  const [psuIInput, setPsuIInput] = useState(activePsuILim.toFixed(2));
  const [acVInput, setAcVInput] = useState(acSource.vrms.toFixed(1));
  const [acFInput, setAcFInput] = useState(formatAcFreqHz(acSource.freqHz));
  const [acIInput, setAcIInput] = useState(acSource.currentLimitA.toFixed(2));
  const activeFgCh = funcGen.activeCh === 1 ? funcGen.ch1 : funcGen.ch2;
  const [fgFreqInput, setFgFreqInput] = useState(formatRfFreqCompact(activeFgCh.freqHz));
  const [fgVppInput, setFgVppInput] = useState(activeFgCh.vpp.toFixed(2));
  const [fgOffsetInput, setFgOffsetInput] = useState(activeFgCh.offsetV.toFixed(2));
  const [fgDutyInput, setFgDutyInput] = useState(String(activeFgCh.dutyPct ?? 50));
  const [fgPhaseInput, setFgPhaseInput] = useState(String(activeFgCh.phaseDeg ?? 0));
  const [fgSubParamInput, setFgSubParamInput] = useState(String(funcGen.modDepthPct));

  const [dsaCfInput, setDsaCfInput] = useState(formatRfFreqCompact(spectrumAnalyzer.centerFreqHz));
  const [dsaSpanInput, setDsaSpanInput] = useState(formatRfFreqCompact(spectrumAnalyzer.spanHz));
  const [dsaRefInput, setDsaRefInput] = useState(String(spectrumAnalyzer.refLevelDbm));
  const [dsaTgLvlInput, setDsaTgLvlInput] = useState(String(spectrumAnalyzer.tgLevelDbm));

  const [panelCollapsed, setPanelCollapsed] = useState(false);

  useEffect(() => {
    setPanelCollapsed(false);
  }, [focusedCatalogId]);

  useEffect(() => {
    setFgFreqInput(formatRfFreqCompact(activeFgCh.freqHz));
  }, [activeFgCh.freqHz, funcGen.activeCh]);

  useEffect(() => {
    setFgVppInput(activeFgCh.vpp.toFixed(2));
  }, [activeFgCh.vpp, funcGen.activeCh]);

  useEffect(() => {
    setFgOffsetInput(activeFgCh.offsetV.toFixed(2));
  }, [activeFgCh.offsetV, funcGen.activeCh]);

  useEffect(() => {
    setFgDutyInput(String(activeFgCh.dutyPct ?? 50));
  }, [activeFgCh.dutyPct, funcGen.activeCh]);

  useEffect(() => {
    setFgPhaseInput(String(activeFgCh.phaseDeg ?? 0));
  }, [activeFgCh.phaseDeg, funcGen.activeCh]);

  useEffect(() => {
    const mode = funcGen.synthMode ?? 'cw';
    if (mode === 'sweep') setFgSubParamInput(formatRfFreqCompact(funcGen.sweepStopHz ?? 2_000_000));
    else if (mode === 'burst') setFgSubParamInput(String(funcGen.burstCycles ?? 5));
    else setFgSubParamInput(String(funcGen.modDepthPct));
  }, [funcGen.synthMode, funcGen.modDepthPct, funcGen.sweepStopHz, funcGen.burstCycles]);

  useEffect(() => {
    setDsaCfInput(formatRfFreqCompact(spectrumAnalyzer.centerFreqHz));
  }, [spectrumAnalyzer.centerFreqHz]);

  useEffect(() => {
    setDsaSpanInput(formatRfFreqCompact(spectrumAnalyzer.spanHz));
  }, [spectrumAnalyzer.spanHz]);

  useEffect(() => {
    setDsaRefInput(String(spectrumAnalyzer.refLevelDbm));
  }, [spectrumAnalyzer.refLevelDbm]);

  useEffect(() => {
    setDsaTgLvlInput(String(spectrumAnalyzer.tgLevelDbm));
  }, [spectrumAnalyzer.tgLevelDbm]);

  useEffect(() => {
    setPsuVInput(activePsuV.toFixed(2));
  }, [activePsuV, psu.activeCh]);

  useEffect(() => {
    setPsuIInput(activePsuILim.toFixed(2));
  }, [activePsuILim, psu.activeCh]);

  useEffect(() => {
    setAcVInput(acSource.vrms.toFixed(1));
  }, [acSource.vrms]);

  useEffect(() => {
    setAcFInput(formatAcFreqHz(acSource.freqHz));
  }, [acSource.freqHz]);

  useEffect(() => {
    setAcIInput(acSource.currentLimitA.toFixed(2));
  }, [acSource.currentLimitA]);

  const t = getTranslations(lang);

  // ==================== 1. MATRIX MPS-3005H-3 DC BENCH PSU ====================
  if (focusedCatalogId === 'inst-matrix-psu') {
    const ch = psu.activeCh;
    const actualV = ch === 1 ? psu.ch1ActualV : psu.ch2ActualV;
    const actualA = ch === 1 ? psu.ch1ActualA : psu.ch2ActualA;
    const mode = ch === 1 ? psu.ch1Mode : psu.ch2Mode;
    const posTarget = ch === 1 ? psu.posTarget : psu.ch2PosTarget;
    const negTarget = ch === 1 ? psu.negTarget : psu.ch2NegTarget;

    const commitPsuV = () => {
      const parsed = parseEngineeringValue(psuVInput, 'V');
      if (parsed !== null && parsed >= 0) setPsuVoltage(ch, parsed);
      else setPsuVInput(activePsuV.toFixed(2));
    };

    const commitPsuI = () => {
      const parsed = parseEngineeringValue(psuIInput, 'A');
      if (parsed !== null && parsed > 0) setPsuCurrentLimit(ch, parsed);
      else setPsuIInput(activePsuILim.toFixed(2));
    };

    const coarseIntV = Math.floor(activePsuV + 1e-6);
    const fineTenthsV = Math.min(9, Math.max(0, Math.round((activePsuV - coarseIntV) * 10)));

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label={t.psuTitle}
          data-testid="psu-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr">MATRIX PSU · CH{ch}</span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            {actualV.toFixed(2)} V · {actualA < 1 ? `${(actualA * 1000).toFixed(1)} mA` : `${actualA.toFixed(3)} A`} · {mode}
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
            data-testid="psu-expand-hud-btn"
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
            data-testid="psu-exit-focus-btn"
          >
            <LogOut size={12} />
            <span>{t.rigolExitFocus}</span>
          </button>
        </section>
      );
    }

    return (
      <section className="vc-rigol-hud vc-glass" aria-label={t.psuTitle} data-testid="psu-mini-hud">
        {/* ROW 1: Power, Output ON/OFF, CH1/CH2 Tabs, Live Readout, CV/CC/SHORT, Exit */}
        <div className="vc-rigol-row">
          <div className="vc-rigol-group">
            <button
              type="button"
              className={`vc-btn ${psu.power ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30 }}
              onClick={() => togglePsuPower()}
            >
              <Power size={14} style={{ color: psu.power ? 'var(--emerald)' : 'var(--text-muted)' }} />
              <span className="eng-ltr">PWR</span>
            </button>

            <button
              type="button"
              className={`vc-btn ${psu.outputEnabled ? 'vc-btn-primary' : 'vc-btn-surface'}`}
              style={{
                height: 30,
                background: psu.outputEnabled ? '#10b981' : undefined,
                color: psu.outputEnabled ? '#04120d' : undefined,
              }}
              onClick={() => togglePsuOutput()}
              data-testid="psu-output-btn"
            >
              <Zap size={13} />
              <span>{psu.outputEnabled ? t.psuOutputOn : t.psuOutputOff}</span>
            </button>

            <div className="vc-seg" dir="ltr">
              {([1, 2] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${ch === c ? 'active' : ''}`}
                  onClick={() => setPsuActiveCh(c)}
                  data-testid={`psu-ch${c}-tab`}
                >
                  CH{c}
                </button>
              ))}
            </div>

            <div className="vc-inst-readout eng-ltr" data-testid="psu-live-readout">
              <span>{actualV.toFixed(2)} V</span>
              <span style={{ opacity: 0.4 }}>•</span>
              <span style={{ color: '#fbbf24' }}>
                {actualA < 1 ? `${(actualA * 1000).toFixed(1)} mA` : `${actualA.toFixed(3)} A`}
              </span>
            </div>

            <span
              className={`vc-badge eng-ltr ${
                mode === 'SHORT'
                  ? 'vc-mode-short'
                  : mode === 'CC'
                    ? 'vc-mode-cc'
                    : mode === 'CV'
                      ? 'vc-mode-cv'
                      : ''
              }`}
              style={{ fontSize: 11, padding: '3px 9px', fontWeight: 800 }}
              data-testid="psu-mode-badge"
            >
              {mode}
            </span>
          </div>

          <div className="vc-rigol-group">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, paddingInline: 8 }}
              onClick={() => setPanelCollapsed(true)}
              title={lang === 'fa' ? 'جمع کردن پنل پایینی' : 'Collapse bottom panel'}
              data-testid="psu-collapse-hud-btn"
            >
              <ChevronDown size={13} />
              <span>{lang === 'fa' ? 'جمع کردن' : 'Hide'}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11 }}
              onClick={() => setFocusedInstrument(null)}
              data-testid="psu-exit-focus-btn"
            >
              <LogOut size={13} />
              <span>{t.rigolExitFocus}</span>
            </button>
          </div>
        </div>

        {/* ROW 2: Dual COARSE (0-30V, ±1V) + FINE (1-turn 0.0-0.9V, ±0.1V) Rotary Knobs, I_lim Rotary, Exact Entry & Banana Leads */}
        <div className="vc-rigol-row vc-rigol-knobs-row" dir="ltr">
          <div className="vc-rigol-group" dir="ltr">
            <div dir="ltr" className="vc-daw-ctrl vc-daw-ctrl-knob eng-ltr">
              <InteractiveRotaryKnob
                label="COARSE"
                sublabel="0–30V"
                size="md"
                accent="#34d399"
                angleDeg={-135 + (coarseIntV / 30) * 270}
                onStep={(d) => stepPsuVoltageCoarse(ch, d)}
                title={`${t.psuCoarseLabel} (0–30 V, ±1 V) — Click Left ◀ / Right ▶, Drag or Wheel`}
                testId="psu-knob-v-coarse"
              />
              <InteractiveRotaryKnob
                label="FINE"
                sublabel="0.0–0.9V"
                size="sm"
                accent="#22d3ee"
                angleDeg={-135 + (fineTenthsV / 9) * 270}
                onStep={(d) => stepPsuVoltageFine(ch, d)}
                title={`${t.psuFineLabel} (0.0–0.9 V single turn) — Click Left ◀ / Right ▶, Drag or Wheel`}
                testId="psu-knob-v-fine"
              />
              <div className="vc-daw-input-col">
                <span className="vc-daw-label">CH{ch} V_set</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <input
                    type="text"
                    className="vc-daw-input eng-ltr"
                    style={{ width: 62 }}
                    value={psuVInput}
                    onChange={(e) => setPsuVInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && commitPsuV()}
                    onBlur={commitPsuV}
                    data-testid="psu-vset-input"
                  />
                  <span className="vc-daw-label">V</span>
                </div>
                <div className="vc-chip-row">
                  {PSU_V_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`vc-chip eng-ltr ${Math.abs(activePsuV - v) < 0.05 ? 'active' : ''}`}
                      onClick={() => setPsuVoltage(ch, v)}
                    >
                      {v}V
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div dir="ltr" className="vc-daw-ctrl vc-daw-ctrl-knob eng-ltr">
              <InteractiveRotaryKnob
                label="I_LIM"
                sublabel="±0.05A"
                size="sm"
                accent="#fbbf24"
                angleDeg={-135 + (activePsuILim / 5) * 270}
                onStep={(d) => stepPsuCurrentAtomic(ch, d)}
                testId="psu-knob-ilim"
              />
              <div className="vc-daw-input-col">
                <span className="vc-daw-label">I_lim</span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <input
                    type="text"
                    className="vc-daw-input eng-ltr"
                    style={{ width: 54 }}
                    value={psuIInput}
                    onChange={(e) => setPsuIInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && commitPsuI()}
                    onBlur={commitPsuI}
                    data-testid="psu-ilim-input"
                  />
                  <span className="vc-daw-label">A</span>
                </div>
              </div>
            </div>
          </div>

          <div className="vc-rigol-group" dir="ltr">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, borderColor: 'rgba(239,68,68,0.55)', color: '#f87171' }}
              onClick={() => startConnectingLead({ instrument: 'psu', channel: ch, polarity: 'pos' })}
              data-testid="psu-connect-pos-btn"
            >
              <Cable size={13} />
              <span>+ Lead</span>
              {posTarget && <span className="vc-badge eng-ltr">{posTarget.holeId}</span>}
            </button>

            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11 }}
              onClick={() => startConnectingLead({ instrument: 'psu', channel: ch, polarity: 'neg' })}
              data-testid="psu-connect-neg-btn"
            >
              <Cable size={13} />
              <span>− Lead</span>
              {negTarget && <span className="vc-badge eng-ltr">{negTarget.holeId}</span>}
            </button>

            {(posTarget || negTarget) && (
              <button
                type="button"
                className="vc-btn vc-btn-danger"
                style={{ height: 28, fontSize: 11 }}
                onClick={() => {
                  disconnectPsuChannelLeads(ch);
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="vc-rigol-hint-bar">
          <span>{t.psuTitle}</span>
          <span className="eng-ltr">0–30 V (COARSE ±1V / FINE ±0.1V) • 0–5 A • REAL CV / CC / SHORT</span>
        </div>
      </section>
    );
  }

  // ==================== 2. APS-500X PROGRAMMABLE AC FUNCTION / POWER SOURCE ====================
  if (focusedCatalogId === 'inst-aps-500x') {
    const commitAcV = () => {
      const parsed = parseEngineeringValue(acVInput, 'V');
      if (parsed !== null && parsed > 0) setAcVrms(parsed);
      else setAcVInput(acSource.vrms.toFixed(1));
    };

    const commitAcF = () => {
      const parsed = parseAcFreqInput(acFInput);
      if (parsed !== null) setAcFreqHz(parsed);
      else setAcFInput(formatAcFreqHz(acSource.freqHz));
    };

    const commitAcI = () => {
      const parsed = parseEngineeringValue(acIInput, 'A');
      if (parsed !== null && parsed > 0) setAcCurrentLimit(parsed);
      else setAcIInput(acSource.currentLimitA.toFixed(2));
    };

    const formattedAcFreq = formatAcFreqHz(acSource.freqHz);
    const acFineOn = Boolean(acSource.fineMode);
    const acWaveButtons: Array<{ id: AcWaveformType; label: string }> = [
      { id: 'sine', label: lang === 'fa' ? t.acWaveSine : 'Sine' },
      { id: 'square', label: lang === 'fa' ? t.acWaveSquare : 'Square' },
      { id: 'triangle', label: lang === 'fa' ? t.acWaveTriangle : 'Triangle' },
    ];

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label={t.acTitle}
          data-testid="ac-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr">APS-500X</span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            {(acSource.power && acSource.outputEnabled ? acSource.actualVrms : acSource.vrms).toFixed(1)} Vrms · {formattedAcFreq}
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
            data-testid="ac-expand-hud-btn"
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
            data-testid="ac-exit-focus-btn"
          >
            <LogOut size={12} />
            <span>{t.rigolExitFocus}</span>
          </button>
        </section>
      );
    }

    return (
      <section className="vc-rigol-hud vc-glass" aria-label={t.acTitle} data-testid="ac-mini-hud">
        {/* ROW 1: Power, Output, 3-Waveform SVG Selector, Live Waveform Preview Strip, Status, Exit */}
        <div className="vc-rigol-row">
          <div className="vc-rigol-group">
            <button
              type="button"
              className={`vc-btn ${acSource.power ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30 }}
              onClick={() => toggleAcPower()}
            >
              <Power size={14} style={{ color: acSource.power ? 'var(--emerald)' : 'var(--text-muted)' }} />
              <span className="eng-ltr">PWR</span>
            </button>

            <button
              type="button"
              className={`vc-btn ${acSource.outputEnabled ? 'vc-btn-primary' : 'vc-btn-surface'}`}
              style={{
                height: 30,
                background: acSource.outputEnabled ? '#10b981' : undefined,
                color: acSource.outputEnabled ? '#04120d' : undefined,
              }}
              onClick={() => toggleAcOutput()}
              data-testid="ac-output-btn"
            >
              <Activity size={13} />
              <span>{acSource.outputEnabled ? t.psuOutputOn : t.psuOutputOff}</span>
            </button>

            {/* Clean 3-Button Waveform Selector with Custom SVG Glyphs */}
            <div className="vc-seg vc-ac-wave-seg" role="radiogroup" aria-label="AC Waveform">
              {acWaveButtons.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={acSource.waveform === w.id}
                  className={`vc-seg-btn vc-ac-wave-btn ${acSource.waveform === w.id ? 'active' : ''}`}
                  onClick={() => setAcWaveform(w.id)}
                  data-testid={`ac-wave-${w.id}`}
                >
                  <AcWaveIconSvg waveform={w.id} />
                  <span>{w.label}</span>
                </button>
              ))}
            </div>

            {/* Live Waveform Preview Strip (works in BOTH Standby Preview and Live Output!) */}
            <div className="vc-ac-preview-strip" data-testid="ac-waveform-preview">
              <AcWaveformPreviewSvg
                waveform={acSource.waveform}
                live={Boolean(acSource.power && acSource.outputEnabled)}
              />
              <div className="vc-ac-preview-meta eng-ltr" dir="ltr" data-testid="ac-live-readout">
                <div className="vc-ac-preview-line">
                  <strong style={{ color: acSource.outputEnabled ? '#facc15' : '#38bdf8' }}>
                    {(acSource.power && acSource.outputEnabled ? acSource.actualVrms : acSource.vrms).toFixed(1)} Vrms
                  </strong>
                  <span style={{ opacity: 0.4 }}>·</span>
                  <strong style={{ color: '#e2e8f0' }}>{formattedAcFreq}</strong>
                </div>
                <div className="vc-ac-preview-sub">
                  <span
                    className={`vc-ac-preview-pill ${acSource.outputEnabled ? 'live' : 'standby'}`}
                  >
                    {acSource.outputEnabled ? t.acPreviewLive : t.acPreviewStandby}
                  </span>
                  <span style={{ color: '#fbbf24' }}>{acSource.actualIrms.toFixed(3)} A</span>
                </div>
              </div>
            </div>

            <span
              className={`vc-badge eng-ltr ${
                acSource.ocpShort
                  ? 'vc-mode-short'
                  : acSource.outputEnabled
                    ? 'vc-mode-cv'
                    : ''
              }`}
              style={{ fontSize: 11, padding: '3px 9px', fontWeight: 800 }}
              data-testid="ac-status-badge"
            >
              {acSource.ocpShort ? 'OCP SHORT' : acSource.outputEnabled ? 'OUT ON' : 'STANDBY'}
            </span>
          </div>

          <div className="vc-rigol-group">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, paddingInline: 8 }}
              onClick={() => setPanelCollapsed(true)}
              title={lang === 'fa' ? 'جمع کردن پنل پایینی' : 'Collapse bottom panel'}
              data-testid="ac-collapse-hud-btn"
            >
              <ChevronDown size={13} />
              <span>{lang === 'fa' ? 'جمع کردن' : 'Hide'}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11 }}
              onClick={() => setFocusedInstrument(null)}
              data-testid="ac-exit-focus-btn"
            >
              <LogOut size={13} />
              <span>{t.rigolExitFocus}</span>
            </button>
          </div>
        </div>

        {/* ROW 2: Vrms & Frequency Rotary Knobs (NO +/- clutter!) + ÷10 / ×10 / FINE + Exact Entry + L/N Leads */}
        <div className="vc-rigol-row vc-rigol-knobs-row" dir="ltr">
          <div className="vc-rigol-group" dir="ltr">
            <div dir="ltr" className="vc-daw-ctrl vc-daw-ctrl-knob eng-ltr">
              <InteractiveRotaryKnob
                label="VRMS"
                sublabel={acFineOn ? '±0.1V' : '±1V'}
                size="md"
                accent="#38bdf8"
                angleDeg={-135 + (Math.min(300, acSource.vrms) / 300) * 270}
                onStep={(d) => stepAcVrmsAtomic(d)}
                testId="ac-knob-vrms"
              />
              <div className="vc-daw-input-col">
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <input
                    type="text"
                    className="vc-daw-input eng-ltr"
                    style={{ width: 60 }}
                    value={acVInput}
                    onChange={(e) => setAcVInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && commitAcV()}
                    onBlur={commitAcV}
                    aria-label="AC Vrms"
                    data-testid="ac-vrms-input"
                  />
                  <span className="vc-daw-label">Vrms</span>
                </div>
                <div className="vc-chip-row">
                  {AC_V_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={`vc-chip eng-ltr ${Math.abs(acSource.vrms - v) < 0.05 ? 'active' : ''}`}
                      onClick={() => setAcVrms(v)}
                    >
                      {v}V
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div dir="ltr" className="vc-daw-ctrl vc-daw-ctrl-knob eng-ltr">
              <InteractiveRotaryKnob
                label="FREQ"
                sublabel={acFineOn ? 'FINE' : '10Hz–10M'}
                size="md"
                accent="#34d399"
                angleDeg={computeLogFreqAngle(acSource.freqHz)}
                onStep={(d) => stepAcFreqAtomic(d)}
                testId="ac-knob-freq"
              />
              <div className="vc-daw-input-col">
                <input
                  type="text"
                  className="vc-daw-input eng-ltr"
                  style={{ width: 92 }}
                  value={acFInput}
                  onChange={(e) => setAcFInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && commitAcF()}
                  onBlur={commitAcF}
                  placeholder="10Hz - 10MHz"
                  aria-label="AC Frequency (10 Hz to 10 MHz)"
                  data-testid="ac-freq-input"
                />
                <div className="vc-ac-range-row">
                  <button
                    type="button"
                    className="vc-btn vc-btn-surface vc-ac-decade-btn eng-ltr"
                    onClick={() => stepAcFreqDecade(-1)}
                    title="Divide Frequency by 10 (÷10)"
                    data-testid="ac-decade-down-btn"
                  >
                    ÷10
                  </button>
                  <button
                    type="button"
                    className="vc-btn vc-btn-surface vc-ac-decade-btn eng-ltr"
                    onClick={() => stepAcFreqDecade(1)}
                    title="Multiply Frequency by 10 (×10)"
                    data-testid="ac-decade-up-btn"
                  >
                    ×10
                  </button>
                  <button
                    type="button"
                    className={`vc-btn vc-ac-decade-btn ${acFineOn ? 'vc-btn-active' : 'vc-btn-surface'}`}
                    aria-pressed={acFineOn}
                    onClick={() => toggleAcFineMode()}
                    title={lang === 'fa' ? 'حالت تنظیم دقیق (FINE)' : 'Fine Step Mode (FINE)'}
                    data-testid="ac-fine-btn"
                  >
                    <span className="eng-ltr">FINE</span>
                  </button>
                </div>
              </div>
            </div>

            <div dir="ltr" className="vc-daw-ctrl eng-ltr">
              <span className="vc-daw-label">OCP</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 46 }}
                value={acIInput}
                onChange={(e) => setAcIInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitAcI()}
                onBlur={commitAcI}
              />
              <span className="vc-daw-label">A</span>
            </div>
          </div>

          <div className="vc-rigol-group" dir="ltr">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, borderColor: 'rgba(239,68,68,0.55)', color: '#f87171' }}
              onClick={() => startConnectingLead({ instrument: 'ac', terminal: 'hot' })}
              data-testid="ac-connect-hot-btn"
            >
              <Cable size={13} />
              <span>L (Hot)</span>
              {acSource.hotTarget && <span className="vc-badge eng-ltr">{acSource.hotTarget.holeId}</span>}
            </button>

            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, borderColor: 'rgba(59,130,246,0.55)', color: '#60a5fa' }}
              onClick={() => startConnectingLead({ instrument: 'ac', terminal: 'neutral' })}
              data-testid="ac-connect-neutral-btn"
            >
              <Cable size={13} />
              <span>N (Neu)</span>
              {acSource.neutralTarget && <span className="vc-badge eng-ltr">{acSource.neutralTarget.holeId}</span>}
            </button>

            {(acSource.hotTarget || acSource.neutralTarget) && (
              <button
                type="button"
                className="vc-btn vc-btn-danger"
                style={{ height: 28, fontSize: 11 }}
                onClick={() => {
                  disconnectAcLeads();
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="vc-rigol-hint-bar">
          <span>{t.acTitle}</span>
          <span className="eng-ltr">0.1–300 Vrms • 10 Hz – 10 MHz • SINE / SQUARE / TRIANGLE</span>
        </div>
      </section>
    );
  }

  // ==================== 3. ROLLS MU118 DIGITAL MULTIMETER (ALL 9 MODES + 5 BUTTONS) ====================
  if (focusedCatalogId === 'inst-rolls-mu118') {
    const dmmOn = multimeter.power && multimeter.mode !== 'OFF';
    const lcdText = !dmmOn
      ? 'OFF'
      : multimeter.hold && multimeter.heldDisplay
        ? multimeter.heldDisplay
        : multimeter.liveFormatted;

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label={t.dmmTitle}
          data-testid="dmm-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr">ROLLS MU118</span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            {multimeter.mode} · {lcdText}
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
            data-testid="dmm-expand-hud-btn"
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
            data-testid="dmm-exit-focus-btn"
          >
            <LogOut size={12} />
            <span>{t.rigolExitFocus}</span>
          </button>
        </section>
      );
    }

    return (
      <section
        className="vc-rigol-hud vc-glass"
        style={{ width: 'min(980px, calc(100vw - 28px))' }}
        aria-label={t.dmmTitle}
        data-testid="dmm-mini-hud"
      >
        {/* ROW 1: Power, ALL 9 Rotary Modes, Crisp LCD Readout + Annunciators, Exit */}
        <div className="vc-rigol-row">
          <div className="vc-rigol-group">
            <button
              type="button"
              className={`vc-btn ${dmmOn ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 30 }}
              onClick={() => toggleDmmPower()}
              data-testid="dmm-pwr-btn"
            >
              <Power size={14} style={{ color: dmmOn ? 'var(--emerald)' : 'var(--text-muted)' }} />
              <span className="eng-ltr">PWR</span>
            </button>

            <div className="vc-seg" dir="ltr">
              {DMM_MODE_ORDER.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${multimeter.mode === m ? 'active' : ''}`}
                  style={{ paddingInline: 7, fontSize: 11 }}
                  onClick={() => setDmmMode(m)}
                  title={m}
                  data-testid={`dmm-mode-${m}`}
                >
                  {DMM_MODE_SHORT[m]}
                </button>
              ))}
            </div>

            <div
              className={`vc-inst-readout eng-ltr ${multimeter.backlightOn && dmmOn ? 'vc-dmm-lcd-glow' : ''}`}
              style={{
                fontSize: 14,
                color: !dmmOn ? 'var(--text-muted)' : multimeter.overload ? '#f87171' : '#34d399',
                gap: 6,
              }}
              data-testid="dmm-live-readout"
            >
              <Gauge size={14} />
              <span>{lcdText}</span>
              {multimeter.hold && dmmOn && (
                <span className="vc-badge" style={{ fontSize: 9, color: '#facc15', borderColor: '#facc15' }}>
                  HOLD
                </span>
              )}
              {multimeter.relActive && dmmOn && (
                <span className="vc-badge vc-badge-accent" style={{ fontSize: 9 }}>
                  Δ
                </span>
              )}
              {(multimeter.minMaxMode ?? 'live') !== 'live' && dmmOn && (
                <span className="vc-badge" style={{ fontSize: 9, color: '#c084fc', borderColor: '#c084fc' }}>
                  {(multimeter.minMaxMode ?? 'live').toUpperCase()}
                </span>
              )}
              {multimeter.continuityBeep && dmmOn && <Volume2 size={14} style={{ color: '#facc15' }} />}
            </div>
          </div>

          <div className="vc-rigol-group">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, paddingInline: 8 }}
              onClick={() => setPanelCollapsed(true)}
              title={lang === 'fa' ? 'جمع کردن پنل پایینی' : 'Collapse bottom panel'}
              data-testid="dmm-collapse-hud-btn"
            >
              <ChevronDown size={13} />
              <span>{lang === 'fa' ? 'جمع کردن' : 'Hide'}</span>
            </button>
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11 }}
              onClick={() => setFocusedInstrument(null)}
              data-testid="dmm-exit-focus-btn"
            >
              <LogOut size={13} />
              <span>{t.rigolExitFocus}</span>
            </button>
          </div>
        </div>

        {/* ROW 2: ALL 5 Front-Panel Buttons (HOLD, REL Δ, MIN/MAX, RANGE, LIGHT) + Probe Jacks */}
        <div className="vc-rigol-row" dir="ltr">
          <div className="vc-rigol-group" dir="ltr">
            <button
              type="button"
              className={`vc-btn ${multimeter.hold ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 28, fontSize: 11 }}
              onClick={() => toggleDmmHold()}
              disabled={!dmmOn}
              data-testid="dmm-hud-hold-btn"
            >
              <Pause size={12} />
              <span className="eng-ltr">HOLD</span>
            </button>
            <button
              type="button"
              className={`vc-btn ${multimeter.relActive ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 28, fontSize: 11 }}
              onClick={() => toggleDmmRel()}
              disabled={!dmmOn}
              data-testid="dmm-hud-rel-btn"
            >
              <span className="eng-ltr">REL Δ</span>
            </button>
            <button
              type="button"
              className={`vc-btn ${(multimeter.minMaxMode ?? 'live') !== 'live' ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 28, fontSize: 11 }}
              onClick={() => cycleDmmMinMax()}
              disabled={!dmmOn}
              data-testid="dmm-hud-minmax-btn"
            >
              <span className="eng-ltr">
                {(multimeter.minMaxMode ?? 'live') === 'live'
                  ? 'MIN/MAX'
                  : (multimeter.minMaxMode ?? 'live').toUpperCase()}
              </span>
            </button>
            <button
              type="button"
              className={`vc-btn ${multimeter.autoRange === false ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 28, fontSize: 11 }}
              onClick={() => cycleDmmRange()}
              disabled={!dmmOn}
              data-testid="dmm-hud-range-btn"
            >
              <span className="eng-ltr">
                {multimeter.autoRange !== false
                  ? 'AUTO'
                  : `RANGE ${(multimeter.manualRangeIdx ?? 0) + 1}`}
              </span>
            </button>
            <button
              type="button"
              className={`vc-btn ${multimeter.backlightOn ? 'vc-btn-active' : 'vc-btn-surface'}`}
              style={{ height: 28, fontSize: 11 }}
              onClick={() => toggleDmmBacklight()}
              data-testid="dmm-hud-light-btn"
            >
              <Sun size={12} />
              <span className="eng-ltr">LIGHT</span>
            </button>
          </div>

          <div className="vc-rigol-group" dir="ltr">
            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11, borderColor: 'rgba(239,68,68,0.55)', color: '#f87171' }}
              onClick={() => startConnectingLead({ instrument: 'dmm', terminal: 'red' })}
              data-testid="dmm-connect-red-btn"
            >
              <Cable size={13} />
              <span>Red (VΩmA)</span>
              {multimeter.redTarget && <span className="vc-badge eng-ltr">{multimeter.redTarget.holeId}</span>}
            </button>

            <button
              type="button"
              className="vc-btn vc-btn-surface"
              style={{ height: 28, fontSize: 11 }}
              onClick={() => startConnectingLead({ instrument: 'dmm', terminal: 'black' })}
              data-testid="dmm-connect-black-btn"
            >
              <Cable size={13} />
              <span>Black (COM)</span>
              {multimeter.blackTarget && <span className="vc-badge eng-ltr">{multimeter.blackTarget.holeId}</span>}
            </button>

            {(multimeter.redTarget || multimeter.blackTarget) && (
              <button
                type="button"
                className="vc-btn vc-btn-danger"
                style={{ height: 28, fontSize: 11 }}
                onClick={() => {
                  disconnectDmmProbes();
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  // ==================== 4. RIGOL DG1022Z DUAL-CHANNEL DDS FUNCTION GENERATOR ====================
  if (focusedCatalogId === 'inst-rigol-dg1022z') {
    const chNum = funcGen.activeCh;
    const ch = chNum === 1 ? funcGen.ch1 : funcGen.ch2;
    const accent = chNum === 1 ? '#facc15' : '#22d3ee';
    const synthMode: FuncGenSynthMode = funcGen.synthMode ?? (funcGen.modType !== 'none' ? 'mod' : 'cw');
    const fgWaves: Array<{ id: FuncGenWaveformType; lbl: string }> = [
      { id: 'sine', lbl: 'SIN' },
      { id: 'square', lbl: 'SQR' },
      { id: 'ramp', lbl: 'RMP' },
      { id: 'pulse', lbl: 'PLS' },
      { id: 'noise', lbl: 'NSE' },
    ];

    const commitFgFreq = () => {
      const parsed = parseRfFreqInput(fgFreqInput, 1, 25_000_000);
      if (parsed !== null) setFuncGenFreqHz(chNum, parsed);
      else setFgFreqInput(formatRfFreqCompact(ch.freqHz));
    };
    const commitFgVpp = () => {
      const parsed = parseEngineeringValue(fgVppInput, 'V');
      if (parsed !== null && parsed > 0) setFuncGenVpp(chNum, parsed);
      else setFgVppInput(ch.vpp.toFixed(2));
    };
    const commitFgOffset = () => {
      const parsed = parseEngineeringValue(fgOffsetInput, 'V');
      if (parsed !== null && Number.isFinite(parsed)) setFuncGenOffsetV(chNum, parsed);
      else setFgOffsetInput(ch.offsetV.toFixed(2));
    };
    const commitFgDuty = () => {
      const n = Number(fgDutyInput.replace('%', '').trim());
      if (Number.isFinite(n)) setFuncGenDutyPct(chNum, n);
      else setFgDutyInput(String(ch.dutyPct ?? 50));
    };
    const commitFgPhase = () => {
      const n = Number(fgPhaseInput.replace('°', '').trim());
      if (Number.isFinite(n)) setFuncGenPhaseDeg(chNum, n);
      else setFgPhaseInput(String(ch.phaseDeg ?? 0));
    };
    const commitFgSubParam = () => {
      if (synthMode === 'sweep') {
        const parsed = parseRfFreqInput(fgSubParamInput, 1, 25_000_000);
        if (parsed !== null) setFuncGenSweepParams({ sweepStopHz: parsed });
        else setFgSubParamInput(formatRfFreqCompact(funcGen.sweepStopHz ?? 2_000_000));
      } else if (synthMode === 'burst') {
        const n = Number(fgSubParamInput.trim());
        if (Number.isFinite(n) && n >= 1) setFuncGenBurstCycles(n);
        else setFgSubParamInput(String(funcGen.burstCycles ?? 5));
      } else {
        const n = Number(fgSubParamInput.replace('%', '').trim());
        if (Number.isFinite(n)) setFuncGenModParams({ modDepthPct: n });
        else setFgSubParamInput(String(funcGen.modDepthPct));
      }
    };

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label="RIGOL DG1022Z Function Generator"
          data-testid="dg1022z-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr" style={{ color: accent }}>
            DG1022Z · CH{chNum}
          </span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            {ch.waveform.toUpperCase()} · {formatRfFreqCompact(ch.freqHz)} · {ch.vpp.toFixed(2)} Vpp · {ch.enabled ? 'ON' : 'OFF'}
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
          >
            <LogOut size={12} />
            <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
          </button>
        </section>
      );
    }

    return (
      <section
        className="vc-rigol-hud vc-rigol-hud-cardbar vc-glass"
        aria-label="RIGOL DG1022Z Function Generator"
        data-testid="dg1022z-mini-hud"
      >
        <div className="vc-rigol-cardbar-row" dir="ltr">
          {/* 1. CH1/CH2 + Output + Load 50Ω/HiZ Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-rigol-card-inline">
              <div className="vc-seg vc-rigol-mini-seg">
                {([1, 2] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`vc-seg-btn eng-ltr ${funcGen.activeCh === n ? 'active' : ''}`}
                    style={{ color: n === 1 ? '#facc15' : '#22d3ee' }}
                    onClick={() => setFuncGenActiveCh(n)}
                  >
                    CH{n}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`vc-btn ${ch.enabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10, paddingInline: 7 }}
                onClick={() => toggleFuncGenChannel(chNum)}
                disabled={!funcGen.power}
                data-testid="dg-hud-output-btn"
              >
                <span className="eng-ltr">{ch.enabled ? 'OUT ON' : 'OUT OFF'}</span>
              </button>
            </div>
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className={`vc-btn ${!ch.load50Ohm ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleFuncGenLoadImpedance(chNum)}
                disabled={!funcGen.power}
                title="Output Load Impedance (50Ω vs High-Z)"
                data-testid="dg-load-btn"
              >
                <span className="eng-ltr">{ch.load50Ohm ? '50Ω' : 'HighZ'}</span>
              </button>
              <button
                type="button"
                className={`vc-btn ${ch.inverted ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 5 }}
                onClick={() => toggleFuncGenInvert(chNum)}
                disabled={!funcGen.power}
                title="Invert Output Polarity"
              >
                <span className="eng-ltr">INV</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 21, fontSize: 10, paddingInline: 5 }}
                onClick={() => copyFuncGenCh1ToCh2()}
                disabled={!funcGen.power}
                title="Copy CH1 -> CH2"
              >
                <span className="eng-ltr">1→2</span>
              </button>
            </div>
          </div>

          {/* 2. Waveform Selector Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: accent }}>WAVEFORM</span>
            <div className="vc-seg vc-rigol-mini-seg">
              {fgWaves.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${ch.waveform === w.id ? 'active' : ''}`}
                  onClick={() => setFuncGenWaveform(chNum, w.id)}
                  disabled={!funcGen.power}
                  data-testid={`dg-wave-${w.id}`}
                >
                  {w.lbl}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Exact Frequency Numeric Input + Decade Step Card (1 Hz .. 25 MHz) */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: accent }}>FREQ (1Hz–25M)</span>
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10, paddingInline: 5 }}
                onClick={() => stepFuncGenFreqDecade(chNum, -1)}
                disabled={!funcGen.power}
              >
                ÷10
              </button>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 82, height: 22, fontSize: 11 }}
                value={fgFreqInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setFgFreqInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitFgFreq();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitFgFreq}
                disabled={!funcGen.power}
                aria-label="DG1022Z Frequency"
                data-testid="dg-freq-input"
              />
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10, paddingInline: 5 }}
                onClick={() => stepFuncGenFreqDecade(chNum, 1)}
                disabled={!funcGen.power}
              >
                ×10
              </button>
            </div>
          </div>

          {/* 4. Exact Amplitude (Vpp) & DC Offset (Vdc) Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title">AMPL / OFFSET</span>
            <div className="vc-rigol-card-inline">
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 52, height: 22, fontSize: 11 }}
                value={fgVppInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setFgVppInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitFgVpp();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitFgVpp}
                disabled={!funcGen.power}
                aria-label="DG1022Z Amplitude Vpp"
                data-testid="dg-vpp-input"
              />
              <span className="vc-daw-label">Vpp</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 48, height: 22, fontSize: 11 }}
                value={fgOffsetInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setFgOffsetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitFgOffset();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitFgOffset}
                disabled={!funcGen.power}
                aria-label="DG1022Z DC Offset"
                data-testid="dg-offset-input"
              />
              <span className="vc-daw-label">V</span>
            </div>
          </div>

          {/* 5. Duty Cycle % & Phase ° Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title">DUTY / PHASE</span>
            <div className="vc-rigol-card-inline">
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 42, height: 22, fontSize: 11 }}
                value={fgDutyInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setFgDutyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitFgDuty();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitFgDuty}
                disabled={!funcGen.power}
                aria-label="Duty Cycle Percent"
                data-testid="dg-duty-input"
              />
              <span className="vc-daw-label">%</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 42, height: 22, fontSize: 11 }}
                value={fgPhaseInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setFgPhaseInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitFgPhase();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitFgPhase}
                disabled={!funcGen.power}
                aria-label="Phase Degrees"
                data-testid="dg-phase-input"
              />
              <span className="vc-daw-label">°</span>
            </div>
          </div>

          {/* 6. Synthesis Mode (CW / MOD / SWP / BST) Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-seg vc-rigol-mini-seg">
              {(['cw', 'mod', 'sweep', 'burst'] as FuncGenSynthMode[]).map((sm) => (
                <button
                  key={sm}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${synthMode === sm ? 'active' : ''}`}
                  onClick={() => setFuncGenSynthMode(sm)}
                  disabled={!funcGen.power}
                >
                  {sm === 'sweep' ? 'SWP' : sm === 'burst' ? 'BST' : sm.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="vc-rigol-card-inline">
              {synthMode === 'mod' && (
                <select
                  className="vc-select eng-ltr"
                  style={{ height: 21, width: 54, padding: '0 2px', fontSize: 10 }}
                  value={funcGen.modType === 'none' ? 'AM' : funcGen.modType}
                  onChange={(e) => setFuncGenModType(e.target.value as FuncGenModType)}
                  disabled={!funcGen.power}
                >
                  <option value="AM">AM</option>
                  <option value="FM">FM</option>
                  <option value="FSK">FSK</option>
                  <option value="PWM">PWM</option>
                </select>
              )}
              {synthMode !== 'cw' ? (
                <>
                  <input
                    type="text"
                    className="vc-daw-input eng-ltr"
                    style={{ width: 62, height: 21, fontSize: 10.5 }}
                    value={fgSubParamInput}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setFgSubParamInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitFgSubParam();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={commitFgSubParam}
                    disabled={!funcGen.power}
                  />
                  <span className="vc-daw-label">
                    {synthMode === 'sweep' ? 'End' : synthMode === 'burst' ? 'cyc' : '%'}
                  </span>
                </>
              ) : (
                <span className="vc-daw-label">25MHz SiFi DDS</span>
              )}
            </div>
          </div>

          {/* 7. Coax Leads + System Actions Card */}
          <div className="vc-rigol-param-card vc-rigol-actions-card">
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.2, paddingInline: 6, borderColor: 'rgba(250,204,21,0.55)', color: accent }}
                onClick={() => startConnectingLead({ instrument: 'funcgen', channel: chNum, polarity: 'sig' })}
                data-testid="dg-connect-sig-btn"
              >
                <Cable size={11} />
                <span className="eng-ltr">CH{chNum}{ch.target ? `·${ch.target.holeId}` : ''}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.2, paddingInline: 6 }}
                onClick={() => startConnectingLead({ instrument: 'funcgen', channel: chNum, polarity: 'gnd' })}
              >
                <Cable size={11} />
                <span className="eng-ltr">GND{ch.gndTarget ? `·${ch.gndTarget.holeId}` : ''}</span>
              </button>
              {(ch.target || ch.gndTarget) && (
                <button
                  type="button"
                  className="vc-btn vc-btn-danger"
                  style={{ height: 22, fontSize: 10, paddingInline: 5 }}
                  onClick={() => disconnectFuncGenLeads(chNum)}
                >
                  ×
                </button>
              )}
            </div>
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className={`vc-btn ${funcGen.power ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10.2, paddingInline: 6 }}
                onClick={() => toggleFuncGenPower()}
                data-testid="dg-hud-power-btn"
              >
                <Power size={11} />
                <span className="eng-ltr">{funcGen.power ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, paddingInline: 5 }}
                onClick={() => setPanelCollapsed(true)}
                title={lang === 'fa' ? 'جمع کردن پنل' : 'Collapse Panel'}
              >
                <ChevronDown size={12} />
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.2, paddingInline: 7 }}
                onClick={() => setFocusedInstrument(null)}
              >
                <LogOut size={11} />
                <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ==================== 5. RIGOL DSA815-TG BENCHTOP RF SPECTRUM ANALYZER ====================
  if (focusedCatalogId === 'inst-rigol-dsa815') {
    const mFreq = spectrumTelemetry?.markerFreqHz ?? spectrumAnalyzer.centerFreqHz;
    const mDbm = spectrumTelemetry?.markerDbm ?? -94;
    const traceMode: SpectrumTraceMode =
      spectrumAnalyzer.traceMode ?? (spectrumAnalyzer.peakHold ? 'max-hold' : 'clear-write');
    const attenDb = spectrumAnalyzer.attenDb ?? 10;

    const commitDsaCf = () => {
      const parsed = parseRfFreqInput(dsaCfInput, 9_000, 1_500_000_000);
      if (parsed !== null) setSpectrumCenterFreqHz(parsed);
      else setDsaCfInput(formatRfFreqCompact(spectrumAnalyzer.centerFreqHz));
    };
    const commitDsaSpan = () => {
      const parsed = parseRfFreqInput(dsaSpanInput, 100, 1_500_000_000);
      if (parsed !== null) setSpectrumSpanHz(parsed);
      else setDsaSpanInput(formatRfFreqCompact(spectrumAnalyzer.spanHz));
    };
    const commitDsaRef = () => {
      const n = Number(dsaRefInput.replace(/dBm/i, '').trim());
      if (Number.isFinite(n)) setSpectrumRefLevelDbm(n);
      else setDsaRefInput(String(spectrumAnalyzer.refLevelDbm));
    };
    const commitDsaTgLvl = () => {
      const n = Number(dsaTgLvlInput.replace(/dBm/i, '').trim());
      if (Number.isFinite(n)) setSpectrumTgLevelDbm(n);
      else setDsaTgLvlInput(String(spectrumAnalyzer.tgLevelDbm));
    };

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label="RIGOL DSA815-TG Spectrum Analyzer"
          data-testid="dsa815-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr" style={{ color: '#38bdf8' }}>
            DSA815-TG
          </span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            M1: {formatRfFreqCompact(mFreq)} · {mDbm.toFixed(1)} dBm · RBW {formatRfFreqCompact(spectrumAnalyzer.rbwHz)}
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
          >
            <LogOut size={12} />
            <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
          </button>
        </section>
      );
    }

    return (
      <section
        className="vc-rigol-hud vc-rigol-hud-cardbar vc-glass"
        aria-label="RIGOL DSA815-TG Spectrum Analyzer"
        data-testid="dsa815-mini-hud"
      >
        <div className="vc-rigol-cardbar-row" dir="ltr">
          {/* 1. FREQ & SPAN Exact Numeric Inputs + FULL/ZERO Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: '#38bdf8' }}>FREQ / SPAN</span>
            <div className="vc-rigol-card-inline">
              <span className="vc-daw-label">CF</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 78, height: 21, fontSize: 10.8 }}
                value={dsaCfInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDsaCfInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitDsaCf();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitDsaCf}
                disabled={!spectrumAnalyzer.power}
                aria-label="Center Frequency"
                data-testid="dsa-cf-input"
              />
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 21, fontSize: 9.8, paddingInline: 5 }}
                onClick={() => setSpectrumFullSpan()}
                disabled={!spectrumAnalyzer.power}
                title="Full Span (9 kHz - 1.5 GHz)"
              >
                FULL
              </button>
            </div>
            <div className="vc-rigol-card-inline">
              <span className="vc-daw-label">SP</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 78, height: 21, fontSize: 10.8 }}
                value={dsaSpanInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDsaSpanInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitDsaSpan();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitDsaSpan}
                disabled={!spectrumAnalyzer.power}
                aria-label="Frequency Span"
                data-testid="dsa-span-input"
              />
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.zeroSpan ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 9.8, paddingInline: 5 }}
                onClick={() => toggleSpectrumZeroSpan()}
                disabled={!spectrumAnalyzer.power}
                title="Zero Span Time-Domain Mode"
              >
                ZERO
              </button>
            </div>
          </div>

          {/* 2. AMPT / RBW / Preamp PA / Attenuator Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title">AMPT / RBW</span>
            <div className="vc-rigol-card-inline">
              <span className="vc-daw-label">REF</span>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 42, height: 21, fontSize: 10.8 }}
                value={dsaRefInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDsaRefInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitDsaRef();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitDsaRef}
                disabled={!spectrumAnalyzer.power}
                aria-label="Reference Level dBm"
                data-testid="dsa-ref-input"
              />
              <span className="vc-daw-label">dBm</span>
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.preampEnabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 9.8, paddingInline: 5 }}
                onClick={() => toggleSpectrumPreamp()}
                disabled={!spectrumAnalyzer.power}
                title="Internal RF Preamplifier (-18 dB DANL)"
                data-testid="dsa-preamp-btn"
              >
                PA
              </button>
            </div>
            <div className="vc-rigol-card-inline">
              <span className="vc-daw-label">RBW</span>
              <select
                className="vc-select eng-ltr"
                style={{ height: 21, width: 68, padding: '0 2px', fontSize: 10 }}
                value={spectrumAnalyzer.rbwHz}
                onChange={(e) => setSpectrumRbwHz(Number(e.target.value))}
                disabled={!spectrumAnalyzer.power}
                data-testid="dsa-rbw-select"
              >
                <option value={100}>100 Hz</option>
                <option value={1_000}>1 kHz</option>
                <option value={10_000}>10 kHz</option>
                <option value={100_000}>100 kHz</option>
                <option value={1_000_000}>1 MHz</option>
              </select>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 21, fontSize: 9.8, paddingInline: 5 }}
                onClick={() => {
                  const vals: Array<0 | 10 | 20 | 30> = [0, 10, 20, 30];
                  setSpectrumAttenDb(vals[(vals.indexOf(attenDb) + 1) % vals.length]);
                }}
                disabled={!spectrumAnalyzer.power}
                title="RF Input Attenuator (0/10/20/30 dB)"
              >
                {attenDb}dB
              </button>
            </div>
          </div>

          {/* 3. PEAK / NEXT PEAK / MKR→CF / ΔMARKER Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: '#facc15' }}>
              M1: {formatRfFreqCompact(mFreq)} ({mDbm.toFixed(1)}dBm)
            </span>
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className="vc-btn vc-btn-active"
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => autoTuneSpectrumToPeak()}
                disabled={!spectrumAnalyzer.power}
                data-testid="dsa-hud-autopeak-btn"
              >
                AUTO
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => stepSpectrumNextPeak()}
                disabled={!spectrumAnalyzer.power}
                data-testid="dsa-next-peak-btn"
              >
                NEXT PK
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => setSpectrumPeakToCenter()}
                disabled={!spectrumAnalyzer.power}
              >
                M→CF
              </button>
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.deltaMarkerEnabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleSpectrumDeltaMarker()}
                disabled={!spectrumAnalyzer.power}
                data-testid="dsa-delta-btn"
              >
                ΔM
              </button>
            </div>
          </div>

          {/* 4. TRACE MODE + VIEW (Peak Table / Waterfall / Air-Sense) Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-seg vc-rigol-mini-seg">
              {([
                ['clear-write', 'WRT'],
                ['max-hold', 'MAXH'],
                ['average', 'AVG'],
                ['freeze', 'FRZ'],
              ] as const).map(([modeId, lbl]) => (
                <button
                  key={modeId}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${traceMode === modeId ? 'active' : ''}`}
                  onClick={() => setSpectrumTraceMode(modeId)}
                  disabled={!spectrumAnalyzer.power}
                  data-testid={`dsa-trace-${modeId}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className={`vc-btn ${!spectrumAnalyzer.waterfallEnabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleSpectrumWaterfall()}
                disabled={!spectrumAnalyzer.power}
              >
                {spectrumAnalyzer.waterfallEnabled ? 'WATERFALL' : 'PEAK TBL'}
              </button>
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.airSenseEnabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleSpectrumAirSense()}
                disabled={!spectrumAnalyzer.power}
              >
                AIR
              </button>
            </div>
          </div>

          {/* 5. Tracking Generator (TG) + RF IN / TG OUT Ports Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.tgEnabled ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleSpectrumTg()}
                disabled={!spectrumAnalyzer.power}
              >
                TG {spectrumAnalyzer.tgEnabled ? 'ON' : 'OFF'}
              </button>
              <input
                type="text"
                className="vc-daw-input eng-ltr"
                style={{ width: 42, height: 21, fontSize: 10.5 }}
                value={dsaTgLvlInput}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDsaTgLvlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitDsaTgLvl();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={commitDsaTgLvl}
                disabled={!spectrumAnalyzer.power}
                aria-label="Tracking Generator Level dBm"
              />
              <span className="vc-daw-label">dBm</span>
            </div>
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 21, fontSize: 10, paddingInline: 5, borderColor: 'rgba(168,85,247,0.55)', color: '#c084fc' }}
                onClick={() => startConnectingLead({ instrument: 'spectrum', port: 'rfin' })}
                data-testid="dsa-connect-rfin-btn"
              >
                <Cable size={10} />
                <span>RF{spectrumAnalyzer.rfInTarget ? `·${spectrumAnalyzer.rfInTarget.holeId}` : ''}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 21, fontSize: 10, paddingInline: 5, borderColor: 'rgba(6,182,212,0.55)', color: '#22d3ee' }}
                onClick={() => startConnectingLead({ instrument: 'spectrum', port: 'tgout' })}
              >
                <Cable size={10} />
                <span>TG{spectrumAnalyzer.tgOutTarget ? `·${spectrumAnalyzer.tgOutTarget.holeId}` : ''}</span>
              </button>
              {(spectrumAnalyzer.rfInTarget || spectrumAnalyzer.tgOutTarget) && (
                <button
                  type="button"
                  className="vc-btn vc-btn-danger"
                  style={{ height: 21, fontSize: 10, paddingInline: 4 }}
                  onClick={() => disconnectSpectrumLeads()}
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* 6. System Card (Preset / Power / Collapse / Exit) */}
          <div className="vc-rigol-param-card vc-rigol-actions-card">
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10, paddingInline: 6, color: '#4ade80', borderColor: 'rgba(74,222,128,0.45)' }}
                onClick={() => presetSpectrumAnalyzer()}
              >
                PRESET
              </button>
              <button
                type="button"
                className={`vc-btn ${spectrumAnalyzer.power ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleSpectrumPower()}
              >
                <Power size={11} />
                <span>{spectrumAnalyzer.power ? 'ON' : 'OFF'}</span>
              </button>
            </div>
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, paddingInline: 6 }}
                onClick={() => setPanelCollapsed(true)}
                title={lang === 'fa' ? 'جمع کردن پنل' : 'Collapse Panel'}
              >
                <ChevronDown size={12} />
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.2, paddingInline: 7 }}
                onClick={() => setFocusedInstrument(null)}
              >
                <LogOut size={11} />
                <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ==================== 6. CIRCUITLOFT SMP-6G 3-AXIS SELECTIVE RF FIELD ANALYZER ====================
  if (focusedCatalogId === 'inst-rf-field-meter') {
    const eVal = rfFieldMeter.peakHold
      ? Math.max(rfFieldMeter.peakEVPerM, rfFieldMeterTelemetry?.eFieldVPerM ?? 0)
      : (rfFieldMeterTelemetry?.eFieldVPerM ?? 0);
    const hVal = rfFieldMeter.peakHold
      ? Math.max(rfFieldMeter.peakHMaPerM, rfFieldMeterTelemetry?.hFieldMaPerM ?? 0)
      : (rfFieldMeterTelemetry?.hFieldMaPerM ?? 0);
    const domFreq = rfFieldMeterTelemetry?.dominantFreqHz ?? 0;
    const icPct = rfFieldMeterTelemetry?.icnirpPercent ?? 0;
    const axisMode: RfFieldMeterAxisMode = rfFieldMeter.axisMode ?? 'xyz';
    const bandFilter: RfFieldMeterBandFilter = rfFieldMeter.bandFilter ?? 'wideband';

    if (panelCollapsed) {
      return (
        <section
          className="vc-rigol-hud vc-hud-collapsed-pill vc-glass"
          aria-label="CIRCUITLOFT SMP-6G RF Field Analyzer"
          data-testid="rfmeter-mini-hud-collapsed"
        >
          <span className="vc-hud-collapsed-title eng-ltr" style={{ color: '#38bdf8' }}>
            SMP-6G ({axisMode.toUpperCase()})
          </span>
          <span className="vc-hud-collapsed-meta eng-ltr">
            E: {eVal.toFixed(2)} V/m · H: {hVal.toFixed(2)} mA/m · ICNIRP {icPct.toFixed(1)}%
          </span>
          <button
            type="button"
            className="vc-btn vc-btn-active"
            style={{ height: 26, fontSize: 11, paddingInline: 9 }}
            onClick={() => setPanelCollapsed(false)}
          >
            <ChevronUp size={13} />
            <span>{lang === 'fa' ? 'باز کردن پنل' : 'Expand Panel'}</span>
          </button>
          <button
            type="button"
            className="vc-btn vc-btn-surface"
            style={{ height: 26, fontSize: 11, paddingInline: 8 }}
            onClick={() => setFocusedInstrument(null)}
          >
            <LogOut size={12} />
            <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
          </button>
        </section>
      );
    }

    return (
      <section
        className="vc-rigol-hud vc-rigol-hud-cardbar vc-glass"
        aria-label="CIRCUITLOFT SMP-6G RF Field Analyzer"
        data-testid="rfmeter-mini-hud"
      >
        <div className="vc-rigol-cardbar-row" dir="ltr">
          {/* 1. Live Telemetry Readout Card (E / H / Peak Freq / ICNIRP %) */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: '#38bdf8' }}>
              SMP-6G · {domFreq > 0 ? formatRfFreqCompact(domFreq) : 'NO RF'}
            </span>
            <div className="vc-rigol-card-inline">
              <span className="vc-badge eng-ltr" style={{ color: '#38bdf8', fontSize: 10.5 }}>
                E {eVal.toFixed(2)} V/m
              </span>
              <span className="vc-badge eng-ltr" style={{ color: '#c084fc', fontSize: 10.5 }}>
                H {hVal.toFixed(2)} mA/m
              </span>
              <span
                className="vc-badge eng-ltr"
                style={{
                  color: rfFieldMeterTelemetry?.alarmTriggered ? '#fca5a5' : '#4ade80',
                  fontSize: 10.5,
                }}
              >
                ICNIRP {icPct.toFixed(1)}%
              </span>
            </div>
          </div>

          {/* 2. Field Mode (EM / E / H) & 3-Axis Polarization (XYZ / X / Y / Z) Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-seg vc-rigol-mini-seg">
              {(['em', 'e', 'h'] as RfFieldMeterMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${rfFieldMeter.mode === m ? 'active' : ''}`}
                  onClick={() => setRfFieldMeterMode(m)}
                  disabled={!rfFieldMeter.power}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="vc-seg vc-rigol-mini-seg">
              {(['xyz', 'x', 'y', 'z'] as RfFieldMeterAxisMode[]).map((ax) => (
                <button
                  key={ax}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${axisMode === ax ? 'active' : ''}`}
                  onClick={() => setRfFieldMeterAxis(ax)}
                  disabled={!rfFieldMeter.power}
                  data-testid={`rfm-axis-${ax}`}
                >
                  {ax.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Selective Frequency Band Filter Card */}
          <div className="vc-rigol-param-card eng-ltr">
            <span className="vc-rigol-card-title" style={{ color: '#c084fc' }}>BAND FILTER</span>
            <div className="vc-seg vc-rigol-mini-seg">
              {([
                ['wideband', 'WB'],
                ['lf', '<30M'],
                ['ism433', '433M'],
                ['wifi24', '2.4G'],
              ] as const).map(([bid, lbl]) => (
                <button
                  key={bid}
                  type="button"
                  className={`vc-seg-btn eng-ltr ${bandFilter === bid ? 'active' : ''}`}
                  onClick={() => setRfFieldMeterBand(bid)}
                  disabled={!rfFieldMeter.power}
                  data-testid={`rfm-band-${bid}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Detector (PEAK / CLR / HOLD) & Engineering Unit Card */}
          <div className="vc-rigol-param-card vc-rigol-seg-card eng-ltr">
            <div className="vc-rigol-card-inline">
              <button
                type="button"
                className={`vc-btn ${rfFieldMeter.peakHold ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleRfFieldMeterPeakHold()}
                disabled={!rfFieldMeter.power}
              >
                PEAK
              </button>
              {rfFieldMeter.peakHold && (
                <button
                  type="button"
                  className="vc-btn vc-btn-surface"
                  style={{ height: 21, fontSize: 10, paddingInline: 5 }}
                  onClick={() => resetRfFieldMeterPeak()}
                >
                  CLR
                </button>
              )}
              <button
                type="button"
                className={`vc-btn ${rfFieldMeter.frozen ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleRfFieldMeterFreeze()}
                disabled={!rfFieldMeter.power}
              >
                HOLD
              </button>
            </div>
            <div className="vc-rigol-card-inline">
              <select
                className="vc-select eng-ltr"
                style={{ height: 21, width: 74, padding: '0 2px', fontSize: 10 }}
                value={rfFieldMeter.unitPreset}
                onChange={(e) => setRfFieldMeterUnit(e.target.value as RfFieldMeterUnitPreset)}
                disabled={!rfFieldMeter.power}
                data-testid="rfm-unit-select"
              >
                <option value="si">V/m · SI</option>
                <option value="uwcm2">µW/cm²</option>
                <option value="dbuvm">dBµV/m</option>
                <option value="dbm">dBm</option>
              </select>
              <button
                type="button"
                className={`vc-btn ${rfFieldMeterTelemetry?.alarmTriggered ? 'vc-btn-danger' : 'vc-btn-surface'}`}
                style={{ height: 21, fontSize: 10, paddingInline: 5 }}
                onClick={() => cycleRfFieldMeterAlarmThreshold()}
                disabled={!rfFieldMeter.power}
                title="ICNIRP Alarm Threshold (10% / 50% / 100%)"
              >
                ALM {rfFieldMeter.alarmThresholdPct ?? 50}%
              </button>
            </div>
          </div>

          {/* 5. 3D Wave Camera + System Actions Card */}
          <div className="vc-rigol-param-card vc-rigol-actions-card">
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className={`vc-btn ${rfWaveView ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10.2, paddingInline: 7, borderColor: 'rgba(56,189,248,0.55)', color: '#7dd3fc' }}
                onClick={() => toggleRfWaveView()}
                data-testid="rfmeter-hud-wave3d-btn"
              >
                <Radio size={11} />
                <span>{lang === 'fa' ? 'دوربین موج ۳بعدی' : 'Wave 3D'}</span>
              </button>
            </div>
            <div className="vc-rigol-actions-subrow" dir="ltr">
              <button
                type="button"
                className={`vc-btn ${rfFieldMeter.power ? 'vc-btn-active' : 'vc-btn-surface'}`}
                style={{ height: 22, fontSize: 10, paddingInline: 6 }}
                onClick={() => toggleRfFieldMeterPower()}
              >
                <Power size={11} />
                <span className="eng-ltr">{rfFieldMeter.power ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, paddingInline: 5 }}
                onClick={() => setPanelCollapsed(true)}
                title={lang === 'fa' ? 'جمع کردن پنل' : 'Collapse Panel'}
              >
                <ChevronDown size={12} />
              </button>
              <button
                type="button"
                className="vc-btn vc-btn-surface"
                style={{ height: 22, fontSize: 10.2, paddingInline: 7 }}
                onClick={() => setFocusedInstrument(null)}
              >
                <LogOut size={11} />
                <span>{lang === 'fa' ? 'خروج' : 'Exit'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return null;
});
