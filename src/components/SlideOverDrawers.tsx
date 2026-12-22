"use client";

import React, { useState } from "react";
import { RefreshCw, Terminal, TrendingUp, X } from "lucide-react";
import { computeDropEconomics } from "@/lib/catalog";
import { CareDropDTO, McpTraceDTO, OAuthStatusDTO } from "@/lib/types";

interface McpDrawerProps {
  open: boolean;
  onClose: () => void;
  oauth: OAuthStatusDTO;
  mcpLogs: McpTraceDTO[];
  onProbeAddresses: () => Promise<void>;
  onDiscoverTools: () => Promise<void>;
  busy: boolean;
}

export function McpTraceDrawer({
  open,
  onClose,
  oauth,
  mcpLogs,
  onProbeAddresses,
  onDiscoverTools,
  busy,
}: McpDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]">
      <div className="w-full max-w-[480px] h-full bg-swiggy-charcoal text-white shadow-2xl flex flex-col border-l border-white/10 animate-pop">
        {/* Header */}
        <div className="px-5 py-4 bg-white/5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-swiggy-emerald" />
            <div>
              <h2 className="font-display font-bold text-sm">Swiggy MCP Live Tool Trace</h2>
              <div className="text-[11px] text-gray-400">
                {oauth.connected ? "Connected: Live Swiggy MCP" : "Sandbox Fallback • Safety Lock Active"}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close MCP Trace"
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Endpoint Pills & Controls */}
        <div className="px-5 py-3 bg-black/25 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
            <span className="px-2 py-0.5 rounded bg-swiggy-orange/20 text-swiggy-orange border border-swiggy-orange/30">
              mcp.swiggy.com/food
            </span>
            <span className="px-2 py-0.5 rounded bg-swiggy-emerald/20 text-[#4ADE80] border border-swiggy-emerald/30">
              mcp.swiggy.com/im
            </span>
            <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
              mcp.swiggy.com/dineout
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onProbeAddresses}
              disabled={busy}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-mono text-gray-200 transition"
            >
              get_addresses
            </button>
            <button
              onClick={onDiscoverTools}
              disabled={busy}
              className="px-2.5 py-1 rounded-lg bg-swiggy-orange/20 hover:bg-swiggy-orange/30 text-[10px] font-mono text-swiggy-orange border border-swiggy-orange/30 transition flex items-center gap-1"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              listTools
            </button>
          </div>
        </div>

        <div className="px-5 py-2 bg-swiggy-emerald/10 border-b border-white/10 flex items-center justify-between text-[10px] text-[#4ADE80]">
          <span>🛡️ Read/Discovery Only (place_food_order blocked)</span>
          <span className="font-mono">{oauth.selectedAddressId}</span>
        </div>

        {/* Logs */}
        <div className="flex-1 overflow-y-auto phone-scroll p-5 space-y-3 font-mono text-[11px]">
          {mcpLogs.map((entry) => (
            <div
              key={entry.id}
              className="bg-black/40 rounded-2xl p-3.5 border border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between text-[10px] gap-2">
                <span className="text-swiggy-orange font-bold truncate">{entry.toolName}()</span>
                <span className="text-gray-400 shrink-0">
                  {entry.latencyMs}ms • {entry.timestamp}
                </span>
              </div>
              <div className="flex items-center justify-between text-[9px] text-gray-400">
                <span>{entry.endpoint}</span>
                <span>addressId: {entry.addressId}</span>
              </div>
              <div className="text-[10px] text-gray-300 bg-white/5 rounded-lg p-2 overflow-x-auto">
                <div className="text-gray-400 mb-0.5">// JSON-RPC Request</div>
                <pre className="leading-relaxed">
                  {JSON.stringify(entry.requestPayload, null, 2)}
                </pre>
              </div>
              <div className="text-[10px] text-[#4ADE80] bg-swiggy-emerald/10 rounded-lg p-2 overflow-x-auto">
                <div className="text-swiggy-emerald/80 mb-0.5">// Response ({entry.mode})</div>
                <pre className="leading-relaxed">
                  {JSON.stringify(entry.responsePayload, null, 2)}
                </pre>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface PnlDrawerProps {
  open: boolean;
  onClose: () => void;
  drop: CareDropDTO;
}

export function PnlLensDrawer({ open, onClose, drop }: PnlDrawerProps) {
  const [campuses, setCampuses] = useState(500);
  const [adoptionPct, setAdoptionPct] = useState(12);

  if (!open) return null;

  const activeItems = drop.items.filter((i) => i.included !== false);
  const econ = computeDropEconomics(activeItems, drop.isFiveDayPass);
  const burnPct = econ.finalTotal > 0 ? Math.round((econ.dineCashCost / econ.finalTotal) * 100) : 6;
  const activeStudents = campuses * 2500 * (adoptionPct / 100);
  const semesterOrders = activeStudents * 2;
  const semesterGmvCrores = (semesterOrders * Math.max(1, econ.finalTotal)) / 10_000_000;
  const parentLakhs = activeStudents / 100_000;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]">
      <div className="w-full max-w-[460px] h-full bg-white shadow-2xl flex flex-col border-l border-slate-200 animate-pop">
        <div className="px-5 py-4 bg-swiggy-charcoal text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="w-4 h-4 text-[#4ADE80]" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-swiggy-orange">
                Evaluator Business Lens
              </div>
              <h2 className="font-display font-bold text-sm">Unit Economics &amp; Campus Scale</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close P&L Drawer"
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto phone-scroll p-5 space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Baseline Student Cart
              </div>
              <div className="font-display font-extrabold text-xl text-slate-700 mt-1">₹175</div>
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Verticals:</span>
                  <span className="font-semibold">1.0 (Food)</span>
                </div>
                <div className="flex justify-between">
                  <span>Promo Burn:</span>
                  <span className="font-semibold text-red-600">~30% (-₹52)</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span>Net Margin:</span>
                  <span className="font-bold text-red-600">-₹14 / order</span>
                </div>
              </div>
            </div>

            <div className="bg-swiggy-emeraldLight/60 rounded-2xl p-3.5 border-2 border-swiggy-emerald/40">
              <div className="text-[10px] font-bold uppercase text-swiggy-emerald">
                Active Care-Drop Cart
              </div>
              <div className="font-display font-extrabold text-xl text-swiggy-charcoal mt-1">
                ₹{econ.finalTotal}
              </div>
              <div className="mt-2 space-y-1 text-[11px] text-slate-700">
                <div className="flex justify-between">
                  <span>Verticals:</span>
                  <span className="font-bold text-swiggy-emerald">
                    {econ.verticalCount}.0 ({econ.verticalNames})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>DineCash Burn:</span>
                  <span className="font-semibold text-swiggy-charcoal">
                    ~{burnPct}% (-₹{econ.dineCashCost})
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-swiggy-emerald/20">
                  <span>Net Margin:</span>
                  <span className="font-extrabold text-swiggy-emerald">
                    +₹{econ.netMargin} / order
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-swiggy-charcoal">
                National Campus Rollout Simulator
              </span>
              <span className="text-[10px] font-semibold text-slate-500">
                2,500 hostelers / campus
              </span>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-medium mb-1">
                <span>Residential Campuses</span>
                <span className="font-bold text-swiggy-charcoal">{campuses} Campuses</span>
              </div>
              <input
                type="range"
                min={50}
                max={1000}
                step={50}
                value={campuses}
                onChange={(e) => setCampuses(Number(e.target.value))}
                className="w-full accent-swiggy-orange cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-medium mb-1">
                <span>Student Adoption Rate</span>
                <span className="font-bold text-swiggy-charcoal">
                  {adoptionPct}% (2 drops/sem)
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={30}
                step={2}
                value={adoptionPct}
                onChange={(e) => setAdoptionPct(Number(e.target.value))}
                className="w-full accent-swiggy-emerald cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <div className="text-[10px] text-slate-500 font-medium">
                  Incremental Semester GMV
                </div>
                <div className="font-display font-extrabold text-base text-swiggy-orangeDark mt-0.5">
                  ₹{semesterGmvCrores.toFixed(2)} Cr
                </div>
              </div>
              <div className="bg-white rounded-xl p-3 border border-slate-200">
                <div className="text-[10px] text-slate-500 font-medium">
                  Zero-CAC Parent Sponsors
                </div>
                <div className="font-display font-extrabold text-base text-swiggy-emerald mt-0.5">
                  {parentLakhs.toFixed(2)} Lakh
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
