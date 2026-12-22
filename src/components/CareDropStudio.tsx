"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Link2, RotateCcw, Terminal, TrendingUp } from "lucide-react";
import { CAMPUS_LOCATIONS, GoalType } from "@/lib/catalog";
import {
  CareDropDTO,
  McpTraceDTO,
  OAuthStatusDTO,
  ParentUserDTO,
  StudentUserDTO,
} from "@/lib/types";
import StudentPhone from "./StudentPhone";
import ParentPhone from "./ParentPhone";
import { McpTraceDrawer, PnlLensDrawer } from "./SlideOverDrawers";

interface CareDropStudioProps {
  initialDrops: CareDropDTO[];
  initialStudent: StudentUserDTO;
  initialParent: ParentUserDTO;
  initialOAuth: OAuthStatusDTO;
  initialTraces: McpTraceDTO[];
  initialAuthMode?: "login" | "dashboard";
  oauthBanner?: { status: string; reason?: string } | null;
}

export default function CareDropStudio({
  initialDrops,
  initialStudent,
  initialParent,
  initialOAuth,
  initialTraces,
  oauthBanner,
}: CareDropStudioProps) {
  const [drops, setDrops] = useState<CareDropDTO[]>(initialDrops);
  const [student, setStudent] = useState<StudentUserDTO>(initialStudent);
  const [parent, setParent] = useState<ParentUserDTO>(initialParent);
  const [oauth] = useState<OAuthStatusDTO>(initialOAuth);
  const [mcpLogs, setMcpLogs] = useState<McpTraceDTO[]>(initialTraces);
  const [mcpCallCount, setMcpCallCount] = useState<number>(initialTraces.length);
  const [mcpOpen, setMcpOpen] = useState<boolean>(false);
  const [pnlOpen, setPnlOpen] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // Active builder drop (the student's DRAFT or SENT_TO_PARENT request, fallback to cd-exam-8250)
  const builderDrop = useMemo(
    () =>
      drops.find((d) => d.id === "cd-exam-8250") ||
      drops.find((d) => d.status === "DRAFT" || d.status === "SENT_TO_PARENT") ||
      drops[0],
    [drops]
  );

  // Active order for Next Order Step demo button
  const activeStepDrop = useMemo(
    () =>
      drops.find(
        (d) =>
          d.status === "SENT_TO_PARENT" ||
          d.status === "PAID" ||
          d.status === "SPLIT_DISPATCHED" ||
          d.status === "DISPATCHED" ||
          d.status === "AT_GATE"
      ) || builderDrop,
    [drops, builderDrop]
  );

  const isAuthFlowMode =
    !student.isStudentVerified || !parent.isPhoneVerified || !parent.linkedStudentId;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    if (oauthBanner?.status === "connected") {
      showToast("Swiggy OAuth 2.1 connected! Live MCP active.");
    } else if (oauthBanner?.status === "error") {
      showToast(`OAuth notice: ${oauthBanner.reason || "Using Sandbox Fallback"}`);
    }
  }, [oauthBanner, showToast]);

  const appendTraces = useCallback((newTraces: McpTraceDTO[]) => {
    if (!newTraces?.length) return;
    setMcpCallCount((c) => c + newTraces.length);
    setMcpLogs((prev) => [...newTraces.slice().reverse(), ...prev].slice(0, 12));
  }, []);

  const handleDropUpdated = useCallback((updated: CareDropDTO) => {
    setDrops((prev) => {
      const idx = prev.findIndex((d) => d.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const handleDropCreated = useCallback((created: CareDropDTO) => {
    setDrops((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
  }, []);

  // Poll SQLite every 3s so standalone /sponsor/[dropId] payments sync cleanly
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch("/api/drops", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok && Array.isArray(data.drops)) {
          setDrops(data.drops);
        }
      } catch {
        // Ignore transient poll error
      }
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  async function handleSwitchViewMode(mode: "login" | "order") {
    setBusy(true);
    try {
      const action = mode === "login" ? "demo_reset_auth" : "demo_login_all";
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (data.ok) {
        setStudent(data.student);
        setParent(data.parent);
        showToast(
          mode === "login"
            ? "Switched to Login & Family Linking flow"
            : "Signed in as Verified Student & Linked Parent"
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleNextOrderStep() {
    if (!activeStepDrop || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drops/${activeStepDrop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "advance_fulfillment" }),
      });
      const data = await res.json();
      if (data.ok && data.drop) {
        handleDropUpdated(data.drop);
        showToast(`${data.drop.id} → ${data.drop.status}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResetBuilder() {
    if (!builderDrop || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drops/${builderDrop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_demo" }),
      });
      const data = await res.json();
      if (data.ok && data.drop) {
        handleDropUpdated(data.drop);
        showToast("Care Box reset to DRAFT");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectGoal(goal: GoalType) {
    if (!builderDrop) return;
    const [dropRes, mcpRes] = await Promise.all([
      fetch(`/api/drops/${builderDrop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_goal", goalType: goal }),
      }),
      fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "orchestrateGoal",
          goal,
          addressId: oauth.selectedAddressId || CAMPUS_LOCATIONS[0].addressId,
        }),
      }),
    ]);

    const dropData = await dropRes.json();
    if (dropData.ok && dropData.drop) {
      handleDropUpdated(dropData.drop);
    }
    const mcpData = await mcpRes.json();
    if (mcpData.ok && mcpData.traces) {
      appendTraces(mcpData.traces);
    }
  }

  async function handleDiscoverTools() {
    setBusy(true);
    try {
      const res = await fetch("/api/mcp?action=listTools", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.traces) {
        appendTraces(data.traces);
        showToast("Discovered tools across Food, Instamart & Dineout MCP");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleProbeAddresses() {
    setBusy(true);
    try {
      const res = await fetch("/api/mcp?action=addresses&vertical=food", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.trace) {
        appendTraces([data.trace]);
        showToast(`Resolved addressId: ${data.trace.addressId}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectSwiggyOAuth() {
    try {
      const res = await fetch("/api/auth/swiggy?action=connect", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.authorizeUrl) {
        window.location.href = data.authorizeUrl;
        return;
      }
      showToast("Swiggy OAuth DCR unavailable — Sandbox Fallback active");
    } catch {
      showToast("Sandbox Fallback active");
    }
  }

  if (!builderDrop) return null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      {/* CLEAN TOP HEADER */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-swiggy-orange text-white font-display font-extrabold flex items-center justify-center text-sm shadow-sm">
              S
            </div>
            <div>
              <div className="font-display font-extrabold text-base text-swiggy-charcoal leading-none">
                Swiggy Care-Drop
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Two-Sided Student Nutrition &amp; Parent Care
              </div>
            </div>
          </div>

          {/* View Switcher */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => handleSwitchViewMode("login")}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                isAuthFlowMode
                  ? "bg-white text-swiggy-charcoal shadow-sm"
                  : "text-slate-600 hover:text-swiggy-charcoal"
              }`}
            >
              View: Login &amp; Family Linking
            </button>
            <button
              onClick={() => handleSwitchViewMode("order")}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                !isAuthFlowMode
                  ? "bg-swiggy-charcoal text-white shadow-sm"
                  : "text-slate-600 hover:text-swiggy-charcoal"
              }`}
            >
              View: Logged-In Order Flow
            </button>
          </div>

          {/* Header Tools & Demo Helpers */}
          <div className="flex items-center gap-2 flex-wrap">
            {!isAuthFlowMode && (
              <>
                <button
                  onClick={handleNextOrderStep}
                  disabled={busy || activeStepDrop?.status === "DELIVERED"}
                  className="px-3 py-1.5 rounded-xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white text-xs font-bold flex items-center gap-1 shadow-sm transition disabled:opacity-40"
                >
                  <span>Next Order Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleResetBuilder}
                  disabled={busy}
                  title="Reset active Care-Drop"
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-600 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              onClick={() => setMcpOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-swiggy-charcoal flex items-center gap-1.5 transition"
            >
              <Terminal className="w-3.5 h-3.5 text-swiggy-emerald" />
              <span>MCP Live Trace ({mcpCallCount})</span>
            </button>

            <button
              onClick={() => setPnlOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-swiggy-charcoal flex items-center gap-1.5 transition"
            >
              <TrendingUp className="w-3.5 h-3.5 text-swiggy-orange" />
              <span>Unit Economics P&amp;L</span>
            </button>

            <button
              onClick={handleConnectSwiggyOAuth}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition ${
                oauth.connected
                  ? "bg-swiggy-emeraldLight text-swiggy-emerald border-swiggy-emerald/30"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{oauth.connected ? "Live MCP Connected" : "Connect Swiggy OAuth"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* CENTERED DUAL MOBILE PHONE STAGE */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-start justify-center gap-10 lg:gap-14">
        {/* PHONE 1: STUDENT APP */}
        <section className="flex flex-col items-center">
          <div className="mb-3 flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-swiggy-charcoal text-white text-[11px] font-bold tracking-wider uppercase">
              1. STUDENT APP (AARAV)
            </span>
          </div>

          <StudentPhone
            student={student}
            parent={parent}
            drops={drops}
            builderDrop={builderDrop}
            onAuthUpdated={(s, p) => {
              setStudent(s);
              setParent(p);
            }}
            onDropUpdated={handleDropUpdated}
            onTracesLogged={appendTraces}
            onGoalSelected={handleSelectGoal}
            onToast={showToast}
          />
        </section>

        {/* PHONE 2: PARENT APP */}
        <section className="flex flex-col items-center">
          <div className="mb-3 flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-swiggy-emerald text-white text-[11px] font-bold tracking-wider uppercase">
              2. PARENT APP (MRS. SHARMA)
            </span>
          </div>

          <ParentPhone
            parent={parent}
            linkedStudent={parent.linkedStudentId ? student : null}
            drops={drops}
            onParentAuthChange={setParent}
            onDropUpdated={handleDropUpdated}
            onDropCreated={handleDropCreated}
            onTracesLogged={appendTraces}
            onToast={showToast}
          />
        </section>
      </main>

      {/* SLIDE-OVER DRAWERS */}
      <McpTraceDrawer
        open={mcpOpen}
        onClose={() => setMcpOpen(false)}
        oauth={oauth}
        mcpLogs={mcpLogs}
        onDiscoverTools={handleDiscoverTools}
        onProbeAddresses={handleProbeAddresses}
        busy={busy}
      />

      <PnlLensDrawer
        open={pnlOpen}
        onClose={() => setPnlOpen(false)}
        drop={builderDrop}
      />

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-swiggy-charcoal text-white px-4 py-2.5 rounded-full shadow-xl text-xs font-semibold flex items-center gap-2 animate-pop">
          <span className="w-2 h-2 rounded-full bg-swiggy-emerald" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
