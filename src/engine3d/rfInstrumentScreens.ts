/**
 * CircuitLoft — Phase 55/56 Live 3D Canvas Renderers for Telecom & RF Instruments
 *
 * Authentic high-density real-instrument displays:
 *  1. RIGOL DG1022Z Dual-Channel 25 MHz DDS Function/Arb Generator (1024×640)
 *  2. RIGOL DSA815-TG 1.5 GHz Benchtop RF Spectrum Analyzer + Peak Table / Waterfall (1280×800)
 *  3. CIRCUITLOFT SMP-6G 3-Axis Selective RF Field Analyzer (Wavecontrol SMP2 + Narda SRM hybrid, 512×640)
 */

import type {
  RfFieldMeterTelemetry,
  SpectrumAnalyzerTelemetry,
} from '../core/contracts';
import type {
  FuncGenChannelState,
  FuncGenState,
  RfFieldMeterBandFilter,
  RfFieldMeterState,
  SpectrumAnalyzerState,
} from '../core/types';

export function formatRfFreqCompact(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) return '0 Hz';
  if (hz >= 1e9) return `${(hz / 1e9).toFixed(3)} GHz`;
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(hz >= 100e6 ? 2 : 3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(hz >= 100e3 ? 1 : 2)} kHz`;
  return `${hz.toFixed(hz < 10 ? 2 : 1)} Hz`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function evalFuncGenSample(
  ch: FuncGenChannelState,
  u: number,
  synthMode: FuncGenState['synthMode'],
  modType: FuncGenState['modType'],
  modDepthPct: number,
  burstCycles: number,
  idx: number
): number {
  const duty = Math.max(0.05, Math.min(0.95, (ch.dutyPct ?? 50) / 100));
  const phaseFrac = ((ch.phaseDeg ?? 0) / 360);
  let cycles = 3.0;
  let uEff = u * cycles + phaseFrac;

  if (synthMode === 'sweep') {
    // Visual chirp across display width
    uEff = (u * 1.4 + u * u * 3.8) + phaseFrac;
  } else if (synthMode === 'mod' && modType === 'FM') {
    uEff = u * cycles + 0.35 * (modDepthPct / 100) * Math.sin(u * Math.PI * 2) + phaseFrac;
  } else if (synthMode === 'mod' && modType === 'FSK') {
    const fast = Math.floor(u * 2) % 2 === 1;
    uEff = u * (fast ? 5.2 : 2.2) + phaseFrac;
  }

  const frac = ((uEff % 1) + 1) % 1;
  let v = 0;
  if (ch.waveform === 'sine') {
    v = Math.sin(frac * Math.PI * 2);
  } else if (ch.waveform === 'square' || ch.waveform === 'pulse') {
    const effDuty =
      synthMode === 'mod' && modType === 'PWM'
        ? Math.max(0.08, Math.min(0.92, duty + 0.32 * (modDepthPct / 100) * Math.sin(u * Math.PI * 2)))
        : ch.waveform === 'pulse'
          ? Math.min(duty, 0.35)
          : duty;
    v = frac < effDuty ? 1 : -1;
  } else if (ch.waveform === 'triangle') {
    v = frac < 0.5 ? frac * 4 - 1 : 3 - frac * 4;
  } else if (ch.waveform === 'ramp') {
    const sym = Math.max(0.05, Math.min(0.95, duty));
    v = frac < sym ? (frac / sym) * 2 - 1 : 1 - ((frac - sym) / (1 - sym)) * 2;
  } else if (ch.waveform === 'noise') {
    const h = Math.sin(idx * 12.9898 + u * 78.233) * 43758.5453;
    v = ((h - Math.floor(h)) - 0.5) * 1.85;
  }

  if (synthMode === 'mod' && modType === 'AM') {
    const m = Math.max(0, Math.min(1, modDepthPct / 100));
    v *= 1 - m * 0.5 * (1 - Math.sin(u * Math.PI * 2));
  } else if (synthMode === 'burst') {
    const activeFrac = Math.min(0.75, Math.max(0.22, Math.min(burstCycles, 6) / 7));
    if (u > activeFrac) v = 0;
  }

  if (ch.inverted) v = -v;
  return v;
}

/**
 * 1. RIGOL DG1022Z Dual-Channel SiFi Screen Renderer (1024×640)
 * Authentic match to real RIGOL DG1022Z photo: dual yellow CH1 / cyan CH2 parameter deck,
 * live waveform icons, ON/OFF + 50Ω/HighZ status strip, and right-edge softkey menu column.
 */
export function renderFuncGenScreen(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  fg: FuncGenState,
  wavePhase: number
): void {
  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, W, H);

  if (!fg.power) {
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RIGOL DG1022Z  •  STANDBY', W * 0.5, H * 0.5);
    ctx.textAlign = 'left';
    return;
  }

  const synthMode = fg.synthMode ?? (fg.modType !== 'none' ? 'mod' : 'cw');
  const softW = 148;
  const mainW = W - softW - 14;

  // Top Header Bar (authentic RIGOL yellow badge + CH1/CH2 tabs + Synth mode pill)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, 52);
  ctx.fillStyle = '#eab308';
  drawRoundedRect(ctx, 12, 10, 108, 32, 4);
  ctx.fill();
  ctx.fillStyle = '#090d16';
  ctx.font = 'bold 22px Consolas, monospace';
  ctx.fillText('RIGOL', 24, 34);

  // CH1 / CH2 active indicator tabs
  const drawTab = (x: number, label: string, active: boolean, on: boolean, accent: string) => {
    ctx.fillStyle = active ? accent : '#1e293b';
    drawRoundedRect(ctx, x, 10, 96, 32, 5);
    ctx.fill();
    ctx.fillStyle = active ? '#090d16' : on ? accent : '#94a3b8';
    ctx.font = 'bold 19px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 48, 33);
    ctx.textAlign = 'left';
  };
  drawTab(136, 'CH1', fg.activeCh === 1, fg.ch1.enabled, '#facc15');
  drawTab(242, 'CH2', fg.activeCh === 2, fg.ch2.enabled, '#22d3ee');

  // Synthesis Mode Pill
  const modeText =
    synthMode === 'mod'
      ? `MOD: ${fg.modType} ${fg.modDepthPct}% @ ${formatRfFreqCompact(fg.modFreqHz)}`
      : synthMode === 'sweep'
        ? `SWEEP ${formatRfFreqCompact(fg.sweepStartHz ?? 100e3)}→${formatRfFreqCompact(fg.sweepStopHz ?? 2e6)}`
        : synthMode === 'burst'
          ? `BURST ${fg.burstCycles ?? 5} CYC`
          : 'CW CONTINUOUS  •  25 MHz DDS';
  ctx.fillStyle = synthMode === 'cw' ? '#172554' : '#451a03';
  drawRoundedRect(ctx, 356, 10, mainW - 356, 32, 5);
  ctx.fill();
  ctx.strokeStyle = synthMode === 'cw' ? '#3b82f6' : '#f59e0b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = synthMode === 'cw' ? '#bfdbfe' : '#fde68a';
  ctx.font = 'bold 17px Consolas, monospace';
  ctx.fillText(modeText, 370, 32);

  // Two stacked horizontal channel panels (authentic DG1022Z dual-channel layout!)
  const channels: Array<{ id: 1 | 2; ch: FuncGenChannelState; accent: string; dimBg: string; y: number }> = [
    { id: 1, ch: fg.ch1, accent: '#facc15', dimBg: '#1c1910', y: 62 },
    { id: 2, ch: fg.ch2, accent: '#22d3ee', dimBg: '#0c1c24', y: 314 },
  ];
  const panelH = 240;

  for (const item of channels) {
    const isAct = fg.activeCh === item.id;
    ctx.fillStyle = isAct ? item.dimBg : '#0d1422';
    drawRoundedRect(ctx, 12, item.y, mainW - 12, panelH, 10);
    ctx.fill();
    ctx.strokeStyle = isAct ? item.accent : '#253248';
    ctx.lineWidth = isAct ? 2.5 : 1.4;
    ctx.stroke();

    // Left parameter table (Freq / Ampl / Offset / Phase / Duty)
    const lx = 26;
    const vx = 136;
    const rows: Array<[string, string, boolean]> = [
      ['Freq', formatRfFreqCompact(item.ch.freqHz), isAct],
      ['Ampl', `${item.ch.vpp.toFixed(3)} Vpp`, false],
      ['Offset', `${item.ch.offsetV >= 0 ? '+' : ''}${item.ch.offsetV.toFixed(3)} Vdc`, false],
      ['Phase', `${(item.ch.phaseDeg ?? 0).toFixed(1)}°`, false],
      ['Duty', `${(item.ch.dutyPct ?? 50).toFixed(1)} %`, false],
    ];

    rows.forEach(([lbl, val, hi], idx) => {
      const ry = item.y + 38 + idx * 38;
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 18px Consolas, monospace';
      ctx.fillText(lbl, lx, ry);

      if (hi) {
        ctx.fillStyle = item.accent;
        drawRoundedRect(ctx, vx - 8, ry - 24, 248, 32, 5);
        ctx.fill();
        ctx.fillStyle = '#090d16';
      } else {
        ctx.fillStyle = '#f1f5f9';
      }
      ctx.font = 'bold 23px Consolas, monospace';
      ctx.fillText(val, vx, ry);
    });

    // Right live waveform preview box
    const gx = 412;
    const gy = item.y + 20;
    const gw = mainW - gx - 18;
    const gh = 160;
    ctx.fillStyle = '#04080f';
    drawRoundedRect(ctx, gx, gy, gw, gh, 8);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle scope graticule
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh * 0.5);
    ctx.lineTo(gx + gw, gy + gh * 0.5);
    for (let c = 1; c < 4; c++) {
      ctx.moveTo(gx + (gw * c) / 4, gy);
      ctx.lineTo(gx + (gw * c) / 4, gy + gh);
    }
    ctx.stroke();

    // Live waveform path
    ctx.beginPath();
    const N = 160;
    const phaseShift = item.ch.enabled ? wavePhase * 0.28 : 0;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const x = gx + 8 + u * (gw - 16);
      const val = evalFuncGenSample(
        item.ch,
        u + phaseShift,
        item.id === fg.activeCh ? synthMode : 'cw',
        fg.modType,
        fg.modDepthPct,
        fg.burstCycles ?? 5,
        i
      );
      const y = gy + gh * 0.5 - val * (gh * 0.37);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = item.ch.enabled ? item.accent : 'rgba(148,163,184,0.45)';
    ctx.lineWidth = item.ch.enabled ? 3.2 : 2.0;
    ctx.stroke();

    // Channel status footer strip directly under waveform
    const sy = item.y + 194;
    ctx.fillStyle = '#0b1220';
    drawRoundedRect(ctx, gx, sy, gw, 32, 6);
    ctx.fill();

    // Waveform pill
    ctx.fillStyle = item.accent;
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.fillText(item.ch.waveform.toUpperCase(), gx + 10, sy + 22);

    // Output ON/OFF badge
    ctx.fillStyle = item.ch.enabled ? item.accent : '#334155';
    drawRoundedRect(ctx, gx + 108, sy + 4, 86, 24, 5);
    ctx.fill();
    ctx.fillStyle = item.ch.enabled ? '#090d16' : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(item.ch.enabled ? 'ON' : 'OFF', gx + 151, sy + 22);
    ctx.textAlign = 'left';

    // Load impedance badge (50Ω vs HighZ) + Polarity Invert + Lead lock
    const loadLbl = item.ch.load50Ohm ? '50Ω' : 'HighZ';
    ctx.fillStyle = item.ch.load50Ohm ? '#e2e8f0' : '#fbbf24';
    ctx.fillText(loadLbl, gx + 208, sy + 22);
    if (item.ch.inverted) {
      ctx.fillStyle = '#f87171';
      ctx.fillText('INV', gx + 278, sy + 22);
    }
    ctx.fillStyle = item.ch.target ? '#4ade80' : '#64748b';
    ctx.textAlign = 'right';
    ctx.fillText(item.ch.target ? `● ${item.ch.target.holeId}` : 'UNWIRED', gx + gw - 10, sy + 22);
    ctx.textAlign = 'left';
  }

  // Bottom bar summary (matches real DG1022Z bottom channel state strip)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, H - 74, mainW, 74);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(0, H - 74);
  ctx.lineTo(mainW, H - 74);
  ctx.stroke();

  const drawBottomCh = (y: number, label: string, ch: FuncGenChannelState, accent: string) => {
    ctx.fillStyle = accent;
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText(`${label}: ${ch.waveform.toUpperCase()}`, 20, y);
    ctx.fillStyle = ch.enabled ? '#22c55e' : '#475569';
    drawRoundedRect(ctx, 210, y - 19, 80, 24, 4);
    ctx.fill();
    ctx.fillStyle = ch.enabled ? '#041208' : '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.fillText(ch.enabled ? 'ON' : 'OFF', 250, y - 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(ch.load50Ohm ? 'Load: 50Ω' : 'Load: HighZ', 310, y);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`Phase ${(ch.phaseDeg ?? 0).toFixed(0)}°  •  Duty ${(ch.dutyPct ?? 50).toFixed(0)}%`, 460, y);
  };
  drawBottomCh(H - 44, 'CH1', fg.ch1, '#facc15');
  drawBottomCh(H - 14, 'CH2', fg.ch2, '#22d3ee');

  // Authentic Right-Side Contextual Softkey Menu Column (6 keys matching real DG1022Z photo!)
  const sx = mainW + 6;
  ctx.fillStyle = '#0c1322';
  ctx.fillRect(sx, 54, softW, H - 54);
  const actCh = fg.activeCh === 1 ? fg.ch1 : fg.ch2;
  const softItems: Array<[string, string, boolean]> = [
    ['Freq', formatRfFreqCompact(actCh.freqHz), true],
    ['Ampl', `${actCh.vpp.toFixed(2)} Vpp`, false],
    ['Offset', `${actCh.offsetV.toFixed(2)} V`, false],
    ['Duty', `${(actCh.dutyPct ?? 50).toFixed(0)}%`, false],
    ['Load', actCh.load50Ohm ? '50 Ω' : 'HighZ', !actCh.load50Ohm],
    ['Mode', synthMode.toUpperCase(), synthMode !== 'cw'],
  ];
  const cellH = Math.floor((H - 64) / softItems.length);
  softItems.forEach(([k, v, hi], idx) => {
    const cy = 58 + idx * cellH;
    ctx.fillStyle = hi ? '#1e3a5f' : '#162033';
    drawRoundedRect(ctx, sx + 4, cy, softW - 8, cellH - 6, 6);
    ctx.fill();
    ctx.strokeStyle = hi ? '#facc15' : '#334155';
    ctx.lineWidth = hi ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = hi ? '#fef08a' : '#e2e8f0';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(k, sx + softW * 0.5, cy + 28);
    ctx.fillStyle = hi ? '#38bdf8' : '#94a3b8';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.fillText(v, sx + softW * 0.5, cy + 54);
    ctx.textAlign = 'left';
  });
}

function waterfallColorRgb(norm01: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, norm01));
  if (t < 0.25) {
    const u = t / 0.25;
    return [4, Math.round(14 + u * 50), Math.round(36 + u * 150)];
  }
  if (t < 0.55) {
    const u = (t - 0.25) / 0.3;
    return [Math.round(u * 40), Math.round(64 + u * 185), Math.round(186 - u * 40)];
  }
  if (t < 0.82) {
    const u = (t - 0.55) / 0.27;
    return [Math.round(40 + u * 215), Math.round(249 - u * 20), Math.round(146 - u * 126)];
  }
  const u = (t - 0.82) / 0.18;
  return [255, Math.round(229 - u * 175), Math.round(20 + u * 20)];
}

/**
 * 2. RIGOL DSA815-TG Real-Time RF Spectrum Analyzer Screen Renderer (1280×800)
 * Authentic match to real RIGOL DSA815-TG photo:
 *  - Left Status icon strip (Peak / TRIG / SWP / PA / TG / Trace)
 *  - Top Ref Level, Atten, Marker 1 & ΔMarker bar
 *  - 10×8 Spectrum Graticule with Yellow Live Trace + Cyan Max-Hold Overlay + numbered Peak Markers (1..10)
 *  - Bottom switchable view: Authentic RIGOL Blue-Header PEAK TABLE (Peak 1..6) OR Live RGB Waterfall Spectrogram
 *  - Right-side contextual Softkey Menu matching the 7 physical bezel keys!
 */
export function renderSpectrumScreen(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  sa: SpectrumAnalyzerState,
  tel: SpectrumAnalyzerTelemetry | undefined,
  waterfallCanvas: HTMLCanvasElement,
  waterfallCtx: CanvasRenderingContext2D
): void {
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, W, H);

  if (!sa.power) {
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RIGOL DSA815-TG  •  STANDBY', W * 0.5, H * 0.5);
    ctx.textAlign = 'left';
    return;
  }

  const leftStripW = 78;
  const rightMenuW = 166;
  const topH = 44;
  const gx = leftStripW + 8;
  const gy = topH + 26;
  const gw = W - leftStripW - rightMenuW - 18;
  const gh = sa.waterfallEnabled ? 410 : 426;

  // Top Header Bar (RIGOL logo + Ref / Att / Marker1)
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, W, topH);
  ctx.fillStyle = '#eab308';
  drawRoundedRect(ctx, 8, 7, 102, 30, 4);
  ctx.fill();
  ctx.fillStyle = '#090d16';
  ctx.font = 'bold 21px Consolas, monospace';
  ctx.fillText('RIGOL', 22, 29);

  const mkrF = tel ? formatRfFreqCompact(tel.markerFreqHz) : formatRfFreqCompact(sa.centerFreqHz);
  const mkrDb = tel ? `${tel.markerDbm.toFixed(1)} dBm` : '-94.0 dBm';
  const refLvl = sa.refLevelDbm;
  const scaleDiv = sa.scaleDbPerDiv ?? 10;
  const dbSpan = scaleDiv * 8;
  const minDbm = refLvl - dbSpan;
  const attenDb = tel?.attenDb ?? sa.attenDb ?? 10;
  const preampOn = Boolean(tel?.preampOn ?? sa.preampEnabled);
  const traceMode = sa.traceMode ?? (sa.peakHold ? 'max-hold' : 'clear-write');

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 17px Consolas, monospace';
  ctx.fillText(`Ref ${refLvl.toFixed(1)} dBm`, 124, 28);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`Att ${attenDb} dB`, 298, 28);
  ctx.fillStyle = preampOn ? '#4ade80' : '#64748b';
  ctx.fillText(preampOn ? 'PA: ON' : 'PA: OFF', 420, 28);

  // Top-right Marker 1 readout
  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'right';
  ctx.fillText(`Marker1  ${mkrF}   ${mkrDb}`, W - rightMenuW - 14, 28);
  ctx.textAlign = 'left';

  // Left Authentic Vertical Status Strip (Peak / TRIG / SWP / PA / TG / TRACE / SRC)
  ctx.fillStyle = '#0b111c';
  ctx.fillRect(0, topH, leftStripW, H - topH);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(leftStripW, topH);
  ctx.lineTo(leftStripW, H);
  ctx.stroke();

  const statusPills: Array<[string, string, boolean, string]> = [
    ['PEAK', tel?.signalLocked ? 'LOCK' : 'IDLE', Boolean(tel?.signalLocked), '#4ade80'],
    ['TRIG', 'Free', true, '#eab308'],
    ['SWP', sa.zeroSpan ? 'ZERO' : 'CONT', true, '#38bdf8'],
    ['PA', preampOn ? 'ON' : 'OFF', preampOn, '#4ade80'],
    ['TG', sa.tgEnabled ? `${sa.tgLevelDbm}` : 'OFF', sa.tgEnabled, '#22d3ee'],
    ['TRC', traceMode === 'max-hold' ? 'MAXH' : traceMode === 'average' ? 'AVG' : traceMode === 'freeze' ? 'FRZ' : 'WRT', traceMode !== 'clear-write', '#facc15'],
    ['INP', tel?.sourceMode === 'wired' ? 'RF50' : sa.airSenseEnabled ? 'AIR' : 'IDLE', tel?.sourceMode !== 'idle', '#a855f7'],
  ];
  statusPills.forEach(([k, v, active, col], idx) => {
    const py = topH + 10 + idx * 82;
    ctx.fillStyle = active ? 'rgba(30,41,59,0.9)' : '#090e18';
    drawRoundedRect(ctx, 6, py, leftStripW - 12, 72, 6);
    ctx.fill();
    ctx.strokeStyle = active ? col : '#1e293b';
    ctx.lineWidth = active ? 1.8 : 1;
    ctx.stroke();
    ctx.fillStyle = active ? col : '#64748b';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(k, leftStripW * 0.5, py + 28);
    ctx.fillStyle = active ? '#f8fafc' : '#475569';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.fillText(v, leftStripW * 0.5, py + 54);
    ctx.textAlign = 'left';
  });

  // Main 10×8 Spectrum Graticule Box
  ctx.fillStyle = '#03060c';
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= 10; c++) {
    const x = gx + (gw * c) / 10;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, gy + gh);
    ctx.stroke();
  }
  for (let r = 0; r <= 8; r++) {
    const y = gy + (gh * r) / 8;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + gw, y);
    ctx.stroke();
    if (r < 8) {
      const dbLabel = Math.round(refLvl - r * scaleDiv);
      ctx.fillStyle = '#64748b';
      ctx.font = '13px Consolas, monospace';
      ctx.fillText(`${dbLabel}`, gx + 4, y + 14);
    }
  }
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(gx, gy, gw, gh);

  const bins = tel?.binsDbm ?? new Array<number>(96).fill(tel?.noiseFloorDbm ?? -94);
  const N = bins.length;

  const dbToY = (dbm: number) => {
    const norm = Math.max(0, Math.min(1, (dbm - minDbm) / dbSpan));
    return gy + gh - norm * gh;
  };

  // Optional Max-Hold Trace 2 overlay (crisp cyan!)
  if (tel?.maxHoldBinsDbm && tel.maxHoldBinsDbm.length === N) {
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const x = gx + (i / (N - 1)) * gw;
      const y = dbToY(tel.maxHoldBinsDbm[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // Primary Yellow Live Spectrum Trace (with subtle fill)
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    const x = gx + (i / (N - 1)) * gw;
    const y = dbToY(bins[i]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.lineTo(gx + gw, gy + gh);
  ctx.lineTo(gx, gy + gh);
  ctx.closePath();
  ctx.fillStyle = 'rgba(250, 204, 21, 0.11)';
  ctx.fill();

  // Numbered Peak Markers directly on spectrum peaks (authentic real RIGOL DSA815-TG photo!)
  const fStart = Math.max(0, sa.centerFreqHz - sa.spanHz * 0.5);
  const topPeaks = tel?.topPeaks ?? [];
  if (!sa.zeroSpan && sa.spanHz > 0) {
    topPeaks.slice(0, 8).forEach((pk, idx) => {
      const fx = Math.max(0, Math.min(1, (pk.freqHz - fStart) / sa.spanHz));
      const mx = gx + fx * gw;
      const my = dbToY(pk.dbm);
      const isSelected = idx === (tel?.activePeakRank ?? 0);
      ctx.fillStyle = isSelected ? '#38bdf8' : '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(mx, my - 2);
      ctx.lineTo(mx - 6, my - 13);
      ctx.lineTo(mx + 6, my - 13);
      ctx.closePath();
      ctx.fill();
      ctx.font = isSelected ? 'bold 16px Consolas, monospace' : 'bold 14px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${idx + 1}`, mx, my - 18);
      ctx.textAlign = 'left';
    });
  }

  // In-graph Large Crisp Marker Readout Box (upper-left inside graticule, exact real DSA815-TG!)
  ctx.fillStyle = 'rgba(5, 10, 20, 0.82)';
  drawRoundedRect(ctx, gx + 48, gy + 12, 290, tel?.deltaFreqHz != null ? 92 : 66, 6);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 15px Consolas, monospace';
  ctx.fillText(`Marker ${(tel?.activePeakRank ?? 0) + 1}`, gx + 58, gy + 32);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px Consolas, monospace';
  ctx.fillText(`${mkrF}   ${mkrDb}`, gx + 58, gy + 60);
  if (tel?.deltaFreqHz != null && tel?.deltaDb != null) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px Consolas, monospace';
    const dfSign = tel.deltaFreqHz >= 0 ? '+' : '-';
    const dbSign = tel.deltaDb >= 0 ? '+' : '';
    ctx.fillText(
      `ΔM: ${dfSign}${formatRfFreqCompact(Math.abs(tel.deltaFreqHz))}  ${dbSign}${tel.deltaDb.toFixed(1)} dB`,
      gx + 58,
      gy + 88
    );
  }

  // Parameter Footer Strip directly under Graticule (Center Freq / Span / RBW / VBW / SWT)
  const footY = gy + gh + 22;
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 16px Consolas, monospace';
  ctx.fillText(`Center ${formatRfFreqCompact(sa.centerFreqHz)}`, gx + 4, footY);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`RBW ${formatRfFreqCompact(tel?.rbwHz ?? sa.rbwHz)}`, gx + 280, footY);
  ctx.fillText(`VBW ${formatRfFreqCompact(tel?.vbwHz ?? sa.rbwHz)}`, gx + 470, footY);
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'right';
  ctx.fillText(
    sa.zeroSpan ? 'Span ZERO SPAN' : `Span ${formatRfFreqCompact(sa.spanHz)}`,
    gx + gw - 165,
    footY
  );
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`SWT ${(tel?.sweepTimeMs ?? 50).toFixed(1)} ms`, gx + gw - 4, footY);
  ctx.textAlign = 'left';

  // Lower Panel: Switchable between Authentic RIGOL Blue-Header PEAK TABLE & RGB WATERFALL SPECTROGRAM!
  const lowY = footY + 14;
  const lowH = H - lowY - 12;

  if (!sa.waterfallEnabled) {
    // Authentic RIGOL DSA815-TG Blue-Header Peak Table (matching real photo!)
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(gx, lowY, gw, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.fillText('Peak Table  (Top Detected Spectral Peaks)', gx + 12, lowY + 21);

    ctx.fillStyle = '#070d18';
    ctx.fillRect(gx, lowY + 30, gw, lowH - 30);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(gx, lowY, gw, lowH);

    // Column headers (2 columns x 5 rows = 10 peaks!)
    const colW = gw * 0.5;
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 15px Consolas, monospace';
    for (let col = 0; col < 2; col++) {
      const cx = gx + col * colW + 14;
      ctx.fillText('Peak', cx, lowY + 52);
      ctx.fillText('Frequency (X Axis)', cx + 70, lowY + 52);
      ctx.fillText('Amplitude', cx + 315, lowY + 52);
    }

    if (topPeaks.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '18px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('No peaks above noise floor — enable Air-Sense or wire RF IN 50Ω', gx + gw * 0.5, lowY + lowH * 0.62);
      ctx.textAlign = 'left';
    } else {
      topPeaks.slice(0, 10).forEach((pk, i) => {
        const col = i < 5 ? 0 : 1;
        const row = i % 5;
        const cx = gx + col * colW + 14;
        const ry = lowY + 82 + row * 33;
        const isAct = i === (tel?.activePeakRank ?? 0);
        if (isAct) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.fillRect(gx + col * colW + 4, ry - 20, colW - 8, 28);
        }
        ctx.fillStyle = isAct ? '#38bdf8' : '#e2e8f0';
        ctx.font = isAct ? 'bold 16px Consolas, monospace' : '16px Consolas, monospace';
        ctx.fillText(`${i + 1}`, cx + 10, ry);
        ctx.fillText(formatRfFreqCompact(pk.freqHz), cx + 70, ry);
        ctx.fillStyle = isAct ? '#facc15' : '#cbd5e1';
        ctx.fillText(`${pk.dbm.toFixed(1)} dBm`, cx + 315, ry);
      });
    }
  } else {
    // Live RGB Waterfall Spectrogram + Compact Top-3 Peak Strip Header
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(gx, lowY, gw, 28);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px Consolas, monospace';
    const pkSummary =
      topPeaks.length > 0
        ? topPeaks
            .slice(0, 3)
            .map((p, idx) => `P${idx + 1}: ${formatRfFreqCompact(p.freqHz)} (${p.dbm.toFixed(0)}dBm)`)
            .join('   |   ')
        : 'WATERFALL SPECTROGRAM  •  NO PEAKS DETECTED';
    ctx.fillText(pkSummary, gx + 10, lowY + 19);

    const wfY = lowY + 28;
    const wfH = Math.max(40, lowH - 28);
    const wfW = waterfallCanvas.width;
    const wfCh = waterfallCanvas.height;
    waterfallCtx.drawImage(waterfallCanvas, 0, 0, wfW, wfCh - 2, 0, 2, wfW, wfCh - 2);
    for (let i = 0; i < N; i++) {
      const norm = Math.max(0, Math.min(1, (bins[i] - minDbm) / dbSpan));
      const [r, g, b] = waterfallColorRgb(norm);
      waterfallCtx.fillStyle = `rgb(${r},${g},${b})`;
      const x0 = Math.floor((i / N) * wfW);
      const x1 = Math.ceil(((i + 1) / N) * wfW);
      waterfallCtx.fillRect(x0, 0, Math.max(1, x1 - x0), 2);
    }
    ctx.drawImage(waterfallCanvas, gx, wfY, gw, wfH);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(gx, lowY, gw, lowH);
  }

  // Authentic Right-Side 7-Row Contextual Softkey Column (aligned to the 7 physical bezel softkeys!)
  const rx = W - rightMenuW;
  ctx.fillStyle = '#0c1322';
  ctx.fillRect(rx, topH, rightMenuW, H - topH);
  ctx.strokeStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(rx, topH);
  ctx.lineTo(rx, H);
  ctx.stroke();

  const dsaSofts: Array<[string, string, boolean]> = [
    ['Center Freq', formatRfFreqCompact(sa.centerFreqHz), true],
    ['Span', sa.zeroSpan ? 'Zero Span' : formatRfFreqCompact(sa.spanHz), false],
    ['Ref / Scale', `${refLvl} / ${scaleDiv}dB`, false],
    ['RBW / PA', `${formatRfFreqCompact(tel?.rbwHz ?? sa.rbwHz)}`, preampOn],
    ['Trace Mode', traceMode.toUpperCase(), traceMode !== 'clear-write'],
    ['Track Gen', sa.tgEnabled ? `ON ${sa.tgLevelDbm}dBm` : 'OFF', sa.tgEnabled],
    ['Bottom View', sa.waterfallEnabled ? 'Waterfall' : 'Peak Table', !sa.waterfallEnabled],
  ];
  const rCellH = Math.floor((H - topH - 16) / dsaSofts.length);
  dsaSofts.forEach(([title, val, active], idx) => {
    const cy = topH + 8 + idx * rCellH;
    ctx.fillStyle = active ? '#1e3a5f' : '#141d2e';
    drawRoundedRect(ctx, rx + 6, cy, rightMenuW - 12, rCellH - 7, 6);
    ctx.fill();
    ctx.strokeStyle = active ? '#38bdf8' : '#2d3b52';
    ctx.lineWidth = active ? 1.8 : 1;
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, rx + rightMenuW * 0.5, cy + 32);
    ctx.fillStyle = active ? '#fde047' : '#f1f5f9';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.fillText(val, rx + rightMenuW * 0.5, cy + 64);
    ctx.textAlign = 'left';
  });
}

const BAND_SHORT_LABEL: Record<RfFieldMeterBandFilter, string> = {
  wideband: 'WB 6G',
  lf: 'LF <30M',
  ism433: '433 MHz',
  wifi24: '2.4 GHz',
};

/**
 * 3. CIRCUITLOFT SMP-6G 3-Axis Selective RF Field Analyzer Screen Renderer (512×640)
 * Wavecontrol SMP2 crisp dual-readout + X/Y/Z axis breakdown + Narda SRM-3006 live Peak-Frequency
 * selective spectrum chart + ICNIRP % safety gauge + 4 aligned bottom softkey tabs!
 */
export function renderRfFieldMeterScreen(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  rfm: RfFieldMeterState,
  tel: RfFieldMeterTelemetry | undefined
): void {
  ctx.fillStyle = '#0a0f18';
  ctx.fillRect(0, 0, W, H);

  if (!rfm.power) {
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 26px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SMP-6G  •  POWER OFF', W * 0.5, H * 0.5);
    ctx.textAlign = 'left';
    return;
  }

  const band: RfFieldMeterBandFilter = rfm.bandFilter ?? 'wideband';
  const axisMode = rfm.axisMode ?? 'xyz';
  const icnirpPct = tel?.icnirpPercent ?? 0;
  const alarmOn = Boolean(tel?.alarmTriggered);
  const eLive = tel?.eFieldVPerM ?? 0;
  const hLive = tel?.hFieldMaPerM ?? 0;
  const sLive = tel?.poyntingMwPerM2 ?? 0;
  const ePeak = Math.max(rfm.peakEVPerM, eLive);
  const hPeak = Math.max(rfm.peakHMaPerM, hLive);
  const sPeak = Math.max(rfm.peakSMwPerM2, sLive);

  // Format primary RMS & Peak values according to active Mode & Unit Preset
  const formatPrimary = (e: number, h: number, s: number): { val: string; unit: string } => {
    if (rfm.mode === 'h') {
      return { val: h >= 100 ? h.toFixed(1) : h.toFixed(2), unit: 'mA/m' };
    }
    if (rfm.unitPreset === 'uwcm2') {
      const uw = s * 0.1;
      return { val: uw >= 100 ? uw.toFixed(1) : uw.toFixed(2), unit: 'µW/cm²' };
    }
    if (rfm.unitPreset === 'dbuvm') {
      const dbuv = e > 1e-6 ? 20 * Math.log10(e * 1e6) : 0;
      return { val: dbuv.toFixed(1), unit: 'dBµV/m' };
    }
    if (rfm.unitPreset === 'dbm') {
      const dbm = s > 1e-9 ? Math.max(-90, 10 * Math.log10(s / 1000) + 12) : -90;
      return { val: dbm.toFixed(1), unit: 'dBm' };
    }
    return { val: e >= 100 ? e.toFixed(1) : e.toFixed(2), unit: 'V/m' };
  };

  const rmsDisp = formatPrimary(eLive, hLive, sLive);
  const pkDisp = formatPrimary(ePeak, hPeak, sPeak);

  // 1. Top Compact Status Strip (Band / Axis / Hold / ICNIRP % badge)
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, W, 44);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 16px Consolas, monospace';
  ctx.fillText(`${BAND_SHORT_LABEL[band]}  •  ${axisMode.toUpperCase()}`, 12, 28);

  if (rfm.frozen) {
    ctx.fillStyle = '#f59e0b';
    drawRoundedRect(ctx, 212, 8, 70, 26, 5);
    ctx.fill();
    ctx.fillStyle = '#090d16';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HOLD', 247, 26);
    ctx.textAlign = 'left';
  }

  // ICNIRP % Safety Badge (top-right)
  const icColor = alarmOn ? '#ef4444' : icnirpPct >= 20 ? '#f59e0b' : '#22c55e';
  ctx.fillStyle = alarmOn ? '#7f1d1d' : '#1e293b';
  drawRoundedRect(ctx, W - 180, 7, 168, 30, 6);
  ctx.fill();
  ctx.strokeStyle = icColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = icColor;
  ctx.font = 'bold 16px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`ICNIRP ${icnirpPct.toFixed(1)}%`, W - 96, 28);
  ctx.textAlign = 'left';

  // 2. Signature Wavecontrol SMP2 Clean Bright High-Contrast Dual Readout Panel (RMS + Peak + X/Y/Z!)
  const cardX = 10;
  const cardW = W - 20;
  ctx.fillStyle = '#f1f5f9';
  drawRoundedRect(ctx, cardX, 52, cardW, 252, 10);
  ctx.fill();

  // Subtle horizontal divider between RMS row and PEAK row
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 12, 174);
  ctx.lineTo(cardX + cardW - 12, 174);
  ctx.stroke();

  // --- Row A: LIVE RMS + Orthogonal X / Y / Z ---
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 62px Consolas, monospace';
  ctx.fillText(rmsDisp.val, cardX + 16, 124);
  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 21px Consolas, monospace';
  ctx.fillText('RMS', cardX + 242, 86);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 24px Consolas, monospace';
  ctx.fillText(rmsDisp.unit, cardX + 242, 118);

  // Right-aligned live X / Y / Z orthogonal axis breakdown (exact Wavecontrol SMP2 craft!)
  const axVals =
    rfm.mode === 'h'
      ? [tel?.hxMaPerM ?? 0, tel?.hyMaPerM ?? 0, tel?.hzMaPerM ?? 0]
      : [tel?.exVPerM ?? 0, tel?.eyVPerM ?? 0, tel?.ezVPerM ?? 0];
  const axCols = ['#dc2626', '#15803d', '#2563eb'];
  const axNames = ['X', 'Y', 'Z'];
  axNames.forEach((an, idx) => {
    const ay = 82 + idx * 24;
    const isSel = axisMode === an.toLowerCase();
    ctx.fillStyle = isSel ? axCols[idx] : '#475569';
    ctx.font = isSel ? 'bold 19px Consolas, monospace' : 'bold 17px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${an}:${axVals[idx].toFixed(2)}`, cardX + cardW - 14, ay);
    ctx.textAlign = 'left';
  });

  // Sub-telemetry line under RMS: H-field & Poynting S
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 16px Consolas, monospace';
  ctx.fillText(
    `H: ${hLive.toFixed(2)} mA/m   •   S: ${sLive.toFixed(2)} mW/m²`,
    cardX + 16,
    160
  );

  // --- Row B: PEAK / MAX + Dominant Peak Frequency ---
  ctx.fillStyle = '#b45309';
  ctx.font = 'bold 54px Consolas, monospace';
  ctx.fillText(pkDisp.val, cardX + 16, 240);
  ctx.fillStyle = '#ea580c';
  ctx.font = 'bold 20px Consolas, monospace';
  ctx.fillText(rfm.peakHold ? 'MAX HOLD' : 'PEAK', cardX + 232, 206);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 22px Consolas, monospace';
  ctx.fillText(pkDisp.unit, cardX + 232, 236);

  // Dominant Peak Frequency Pill inside right of Row B
  const domFreqStr = tel && tel.dominantFreqHz > 0 ? formatRfFreqCompact(tel.dominantFreqHz) : 'NO RF';
  ctx.fillStyle = tel?.signalLocked ? '#0f172a' : '#cbd5e1';
  drawRoundedRect(ctx, cardX + cardW - 158, 188, 146, 56, 7);
  ctx.fill();
  ctx.fillStyle = tel?.signalLocked ? '#38bdf8' : '#64748b';
  ctx.font = 'bold 13px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PEAK FREQ', cardX + cardW - 85, 208);
  ctx.fillStyle = tel?.signalLocked ? '#facc15' : '#475569';
  ctx.font = 'bold 19px Consolas, monospace';
  ctx.fillText(domFreqStr, cardX + cardW - 85, 234);
  ctx.textAlign = 'left';

  // ICNIRP Live Horizontal Exposure Bar inside bottom of card
  const barX = cardX + 16;
  const barY = 266;
  const barW = cardW - 32;
  ctx.fillStyle = '#cbd5e1';
  drawRoundedRect(ctx, barX, barY, barW, 14, 5);
  ctx.fill();
  const fillW = Math.min(barW, Math.max(0, (icnirpPct / 100) * barW));
  if (fillW > 0) {
    ctx.fillStyle = icColor;
    drawRoundedRect(ctx, barX, barY, fillW, 14, 5);
    ctx.fill();
  }
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 13px Consolas, monospace';
  ctx.fillText(
    `ICNIRP Lim: ${(tel?.icnirpLimitVPerM ?? 28).toFixed(0)} V/m   •   ${(tel?.eDbUvPerM ?? 0).toFixed(1)} dBµV/m   •   ${(tel?.powerDbm ?? -90).toFixed(1)} dBm`,
    barX,
    296
  );

  // 3. Lower Half: Narda SRM-3006 Style LIVE SELECTIVE PEAK-FREQUENCY SPECTRUM CHART + TOP PEAKS!
  const specY = 314;
  const specH = 186;
  ctx.fillStyle = '#060c16';
  drawRoundedRect(ctx, cardX, specY, cardW, specH, 8);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px Consolas, monospace';
  ctx.fillText('SELECTIVE RF SPECTRUM (PEAK FREQUENCIES)', cardX + 10, specY + 20);

  const miniBins = tel?.miniSpectrumDbm ?? new Array<number>(32).fill(-88);
  const plotX = cardX + 12;
  const plotY = specY + 28;
  const plotW = cardW - 24;
  const plotH = 112;

  // Grid lines inside spectrum plot
  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 1;
  for (let r = 0; r <= 3; r++) {
    const gyLine = plotY + (plotH * r) / 3;
    ctx.beginPath();
    ctx.moveTo(plotX, gyLine);
    ctx.lineTo(plotX + plotW, gyLine);
    ctx.stroke();
  }

  // Color-coded 32-bar selective frequency spectrum
  const barStep = plotW / miniBins.length;
  for (let i = 0; i < miniBins.length; i++) {
    const norm = Math.max(0.03, Math.min(1, (miniBins[i] + 90) / 100));
    const bh = norm * plotH;
    const bx = plotX + i * barStep + 1;
    const by = plotY + plotH - bh;
    ctx.fillStyle = norm > 0.72 ? '#ef4444' : norm > 0.45 ? '#f59e0b' : norm > 0.22 ? '#22c55e' : '#1e3a5f';
    ctx.fillRect(bx, by, Math.max(2, barStep - 2.5), bh);
  }

  // Frequency axis start / stop labels
  ctx.fillStyle = '#64748b';
  ctx.font = '13px Consolas, monospace';
  ctx.fillText(formatRfFreqCompact(tel?.miniSpectrumStartHz ?? 9_000), plotX, plotY + plotH + 16);
  ctx.textAlign = 'right';
  ctx.fillText(formatRfFreqCompact(tel?.miniSpectrumStopHz ?? 6e9), plotX + plotW, plotY + plotH + 16);
  ctx.textAlign = 'left';

  // Top-3 Detected Peak Frequencies Table Strip right underneath spectrum bars
  const pkList = tel?.peakFrequencies ?? [];
  const listY = specY + specH + 10;
  ctx.fillStyle = '#0f172a';
  drawRoundedRect(ctx, cardX, listY, cardW, 56, 7);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();
  if (pkList.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NO ACTIVE IN-BAND RF EMITTERS DETECTED', W * 0.5, listY + 34);
    ctx.textAlign = 'left';
  } else {
    pkList.slice(0, 2).forEach((pk, idx) => {
      const ly = listY + 22 + idx * 24;
      ctx.fillStyle = idx === 0 ? '#facc15' : '#38bdf8';
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.fillText(
        `#${idx + 1} ${formatRfFreqCompact(pk.freqHz)}  (${pk.designator})`,
        cardX + 12,
        ly
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${pk.eVPerM.toFixed(2)} V/m  |  ${pk.dbm.toFixed(0)} dBm`, cardX + cardW - 12, ly);
      ctx.textAlign = 'left';
    });
  }

  // 4. Bottom 4 Contextual Softkey Tabs aligned 1-to-1 above physical buttons (MODE / AXIS / BAND / UNIT)!
  const tabY = H - 56;
  const tabH = 48;
  const tabs: Array<[string, string, string]> = [
    ['MODE', rfm.mode.toUpperCase(), '#0284c7'],
    ['AXIS', axisMode.toUpperCase(), '#16a34a'],
    ['BAND', BAND_SHORT_LABEL[band].split(' ')[0], '#9333ea'],
    ['UNIT', rfm.unitPreset === 'si' ? 'V/m' : rfm.unitPreset === 'uwcm2' ? 'µW' : rfm.unitPreset === 'dbuvm' ? 'dBµV' : 'dBm', '#ea580c'],
  ];
  const tabW = (W - 28) / 4;
  tabs.forEach(([k, v, col], idx) => {
    const tx = 10 + idx * (tabW + 2.6);
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, tx, tabY, tabW, tabH, 6);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.fillRect(tx + 8, tabY + 3, tabW - 16, 4);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(k, tx + tabW * 0.5, tabY + 23);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.fillText(v, tx + tabW * 0.5, tabY + 42);
    ctx.textAlign = 'left';
  });
}
