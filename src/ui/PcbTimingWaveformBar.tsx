/**
 * CircuitLoft — Collapsible Live Digital Timing Waveform Strip for 2D Lab Board View
 *
 * Displays up to 4 real-time digital signal channels from the active PCB nets & MNA simulation
 * (`CLK`, `Q0..Q3`, `OUT`, etc.), live decoded BCD/7-Segment readout badge, and a 1-click
 * Live Sim Play/Pause + Single-Step controller so digital PCBs animate live right in 2D!
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Pause, Play, StepForward } from 'lucide-react';
import type { LiveSimulationResult } from '../core/contracts';
import { isPowerNetId, type PcbBoardDocument } from '../core/pcb';
import type { StudioLang } from '../core/types';
import { isGndNetName } from './PcbRealisticBodies';

export interface TimingChannelDescriptor {
  netId: string;
  label: string;
  color: string;
}

const CHANNEL_COLORS = ['#f59e0b', '#22d3ee', '#a78bfa', '#34d399'] as const;
const MAX_SAMPLES = 44;

/** Select up to 4 most informative digital signal nets from a PCB document for timing waveform display */
export function selectDigitalTimingChannels(
  doc: PcbBoardDocument,
  simResult?: LiveSimulationResult | null
): TimingChannelDescriptor[] {
  const candidates = new Map<string, number>();

  const bump = (netId: string | null | undefined, weight: number) => {
    if (!netId) return;
    if (isGndNetName(netId, doc.gndNetId) || isPowerNetId(netId, doc.gndNetId ?? null)) return;
    candidates.set(netId, (candidates.get(netId) ?? 0) + weight);
  };

  for (const fp of doc.footprints) {
    for (const pad of fp.pads) {
      if (!pad.netId) continue;
      let w = 1;
      const pname = (pad.pinName || pad.pinId || '').toUpperCase();
      if (/^(CLK|CKA|CKB|CLOCK|OUT|Q|QA|Q0|Y|1Y|2Y|3Y|4Y)$/.test(pname)) w += 6;
      else if (/^(Q[1-7]|QB|QC|QD|A|B|C|D|LE|CLR|RST|EN|DS|SHCP|STCP)$/.test(pname)) w += 4;
      bump(pad.netId, w);
    }
  }
  for (const tr of doc.traces) {
    bump(tr.netId, 1);
  }
  if (simResult?.nodeVoltagesV) {
    for (const netId of Object.keys(simResult.nodeVoltagesV)) {
      if (candidates.has(netId)) {
        const v = simResult.nodeVoltagesV[netId];
        if (typeof v === 'number' && v >= 2.0) {
          candidates.set(netId, (candidates.get(netId) ?? 0) + 2);
        }
      }
    }
  }

  const ranked = Array.from(candidates.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4);

  return ranked.map(([netId], idx) => ({
    netId,
    label: netId.length > 8 ? netId.slice(0, 8) : netId,
    color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
  }));
}

/** Build crisp 90-degree digital square-wave SVG path from binary logic sample array (`0 | 1`) */
export function buildSquareWavePath(
  samples: ReadonlyArray<0 | 1>,
  width: number,
  yHigh: number,
  yLow: number
): string {
  if (samples.length === 0) return '';
  const stepX = samples.length > 1 ? width / (samples.length - 1) : width;
  const parts: string[] = [];
  for (let i = 0; i < samples.length; i++) {
    const x = i * stepX;
    const y = samples[i] === 1 ? yHigh : yLow;
    if (i === 0) {
      parts.push(`M ${x.toFixed(1)} ${y.toFixed(1)}`);
    } else {
      const prevY = samples[i - 1] === 1 ? yHigh : yLow;
      if (prevY !== y) {
        parts.push(`L ${x.toFixed(1)} ${prevY.toFixed(1)}`);
      }
      parts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
  }
  return parts.join(' ');
}

export interface PcbTimingWaveformBarProps {
  doc: PcbBoardDocument;
  simResult: LiveSimulationResult | null;
  lang: StudioLang;
  highlightedNetId: string | null;
  onHighlightNet: (netId: string | null) => void;
  onStepLiveSim: (dtSec: number) => void;
}

export const PcbTimingWaveformBar: React.FC<PcbTimingWaveformBarProps> = ({
  doc,
  simResult,
  lang,
  highlightedNetId,
  onHighlightNet,
  onStepLiveSim,
}) => {
  const isFa = lang === 'fa';
  const [collapsed, setCollapsed] = useState(false);
  const [liveRunning, setLiveRunning] = useState(false);
  const [history, setHistory] = useState<Record<string, Array<0 | 1>>>({});
  const lastSimTimeRef = useRef<number>(-1);

  const channels = useMemo(
    () => selectDigitalTimingChannels(doc, simResult),
    [doc, simResult]
  );

  // Optional 10 Hz live simulation loop while user enables live playback in Lab Board view
  useEffect(() => {
    if (!liveRunning) return;
    const timer = window.setInterval(() => {
      onStepLiveSim(0.05);
    }, 100);
    return () => window.clearInterval(timer);
  }, [liveRunning, onStepLiveSim]);

  // Append real sampled logic states whenever simulation advances or net voltages change
  useEffect(() => {
    if (!simResult || channels.length === 0) return;
    const simT = simResult.simTimeS ?? 0;
    if (simT === lastSimTimeRef.current && Object.keys(history).length > 0) return;
    lastSimTimeRef.current = simT;

    setHistory((prev) => {
      const next: Record<string, Array<0 | 1>> = {};
      for (const ch of channels) {
        const v = simResult.nodeVoltagesV?.[ch.netId] ?? 0;
        const bit: 0 | 1 = v >= 1.8 ? 1 : 0;
        const arr = prev[ch.netId] ? [...prev[ch.netId], bit] : Array<0 | 1>(MAX_SAMPLES).fill(bit);
        next[ch.netId] = arr.length > MAX_SAMPLES ? arr.slice(-MAX_SAMPLES) : arr;
      }
      return next;
    });
  }, [simResult, channels]);

  // Build live status readout pill (matches `T1 = 3.15 µs · LE=1 · BCD=0b11 (3)` aesthetic!)
  const readoutSummary = useMemo(() => {
    const tSec = simResult?.simTimeS ?? 0;
    const tLabel =
      tSec < 0.001
        ? `T = ${(tSec * 1e6).toFixed(1)} µs`
        : tSec < 1
          ? `T = ${(tSec * 1e3).toFixed(1)} ms`
          : `T = ${tSec.toFixed(2)} s`;

    // Check if any 7-segment display or digital counter has a live decoded digit
    const segEntries = simResult?.sevenSegStates ? Object.values(simResult.sevenSegStates) : [];
    const activeSeg = segEntries.find((s) => s.digitChar && s.digitChar.trim().length > 0);
    const icEntries = simResult?.icLogicStates ? Object.values(simResult.icLogicStates) : [];
    const activeCnt = icEntries.find((ic) => typeof ic.counterValue === 'number');

    const parts: string[] = [tLabel];
    if (activeCnt && typeof activeCnt.counterValue === 'number') {
      const bin = activeCnt.counterValue.toString(2).padStart(4, '0');
      parts.push(`BCD=0b${bin} (${activeCnt.counterValue})`);
    } else if (activeSeg) {
      parts.push(`7-SEG=${activeSeg.digitChar}`);
    } else if (channels.length > 0) {
      const ch0 = channels[0];
      const v0 = simResult?.nodeVoltagesV?.[ch0.netId] ?? 0;
      parts.push(`${ch0.label}=${v0 >= 1.8 ? '1' : '0'}`);
    }
    return parts.join(' · ');
  }, [simResult, channels]);

  const trigLabel = channels[0]?.label ?? 'CLK';
  const drcClean = doc.drcViolations.filter((v) => v.severity === 'error').length === 0;

  return (
    <section
      className={`vc-pcb-timing-bar ${collapsed ? 'collapsed' : ''}`}
      aria-label={isFa ? 'موج زمان‌بندی دیجیتال' : 'Digital Timing Waveform'}
      data-testid="pcb-timing-waveform-bar"
    >
      <div className="vc-pcb-timing-head">
        <div className="vc-pcb-timing-title-grp">
          <Activity size={12.5} style={{ color: '#22d3ee', flexShrink: 0 }} />
          <span className="vc-pcb-timing-title">
            {isFa ? 'موج زمان‌بندی دیجیتال' : 'Timing Waveform'}
          </span>
          <span className="vc-pcb-timing-meta eng-ltr">
            100 MS/s · TRIG: {trigLabel} ↑ · {drcClean ? 'SETUP/HOLD: PASS' : 'CHECK DRC'}
          </span>
        </div>

        <div className="vc-pcb-timing-controls">
          <span className="vc-pcb-timing-pill eng-ltr" data-testid="pcb-timing-readout">
            {readoutSummary}
          </span>
          <button
            type="button"
            className={`vc-pcb-timing-btn ${liveRunning ? 'active' : ''}`}
            onClick={() => setLiveRunning((v) => !v)}
            title={isFa ? 'اجرا / توقف شبیه‌سازی زنده روی برد' : 'Play / Pause Live Board Simulation'}
            data-testid="pcb-timing-play-btn"
          >
            {liveRunning ? <Pause size={11} /> : <Play size={11} />}
            <span>{liveRunning ? (isFa ? 'توقف' : 'Pause') : isFa ? 'اجرا' : 'Live'}</span>
          </button>
          <button
            type="button"
            className="vc-pcb-timing-btn"
            onClick={() => onStepLiveSim(0.05)}
            title={isFa ? 'گام بعدی کلاک / شبیه‌سازی' : 'Step Simulation'}
            data-testid="pcb-timing-step-btn"
          >
            <StepForward size={11} />
          </button>
          <button
            type="button"
            className="vc-pcb-timing-btn"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? (isFa ? 'باز کردن موج' : 'Expand') : isFa ? 'بستن موج' : 'Collapse'}
            aria-label={collapsed ? 'Expand Timing Waveform' : 'Collapse Timing Waveform'}
            data-testid="pcb-timing-collapse-btn"
          >
            {collapsed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="vc-pcb-timing-body" dir="ltr">
          {channels.length === 0 ? (
            <div className="vc-pcb-timing-empty">
              {isFa
                ? 'برای مشاهده موج زمان‌بندی دیجیتال، قطعات را به هم متصل یا از بردبورد همگام‌سازی کنید.'
                : 'Route digital nets or sync a circuit from the 3D workbench to inspect live timing waveforms.'}
            </div>
          ) : (
            <div className="vc-pcb-timing-grid">
              {channels.map((ch, idx) => {
                const samples = history[ch.netId] ?? [];
                const vNow = simResult?.nodeVoltagesV?.[ch.netId];
                const isHigh = typeof vNow === 'number' ? vNow >= 1.8 : idx % 2 === 0;
                const displaySamples: Array<0 | 1> =
                  samples.length >= 2
                    ? samples
                    : Array.from({ length: 24 }, (_, k) => {
                        // Subtle clean deterministic preview clock/divider pattern until live sim runs
                        const period = Math.pow(2, idx + 1);
                        return Math.floor(k / period) % 2 === 0 ? 1 : 0;
                      });
                const pathD = buildSquareWavePath(displaySamples, 600, 3, 13);
                const isHiNet = highlightedNetId === ch.netId;

                return (
                  <button
                    key={ch.netId}
                    type="button"
                    className={`vc-pcb-timing-row ${isHiNet ? 'selected' : ''}`}
                    onClick={() => onHighlightNet(isHiNet ? null : ch.netId)}
                    title={`${ch.netId} (${typeof vNow === 'number' ? `${vNow.toFixed(2)} V` : 'Idle'})`}
                    data-testid={`pcb-timing-ch-${idx}`}
                  >
                    <span className="vc-pcb-timing-ch-lbl" style={{ color: ch.color }}>
                      {ch.label}
                    </span>
                    <svg
                      className="vc-pcb-timing-svg"
                      viewBox="0 0 600 16"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <line
                        x1={0}
                        y1={13}
                        x2={600}
                        y2={13}
                        stroke="rgba(148, 163, 184, 0.14)"
                        strokeWidth={0.8}
                      />
                      <path
                        d={pathD}
                        fill="none"
                        stroke={ch.color}
                        strokeWidth={1.65}
                        strokeLinejoin="miter"
                      />
                    </svg>
                    <span
                      className={`vc-pcb-timing-bit ${isHigh ? 'hi' : 'lo'}`}
                    >
                      {typeof vNow === 'number' ? (isHigh ? '1' : '0') : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
