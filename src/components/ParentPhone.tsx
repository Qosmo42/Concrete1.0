"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gift,
  Lock,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import {
  CatalogItem,
  computeDropEconomics,
  GOAL_CATALOG,
  GoalType,
} from "@/lib/catalog";
import { CareDropDTO, McpTraceDTO, ParentUserDTO, StudentUserDTO } from "@/lib/types";
import CareAiDrawer from "./CareAiDrawer";
import CatalogBrowserSheet from "./CatalogBrowserSheet";

interface ParentPhoneProps {
  parent: ParentUserDTO;
  linkedStudent: StudentUserDTO | null;
  drops: CareDropDTO[];
  onParentAuthChange: (parent: ParentUserDTO) => void;
  onDropUpdated: (drop: CareDropDTO) => void;
  onDropCreated: (drop: CareDropDTO) => void;
  onTracesLogged: (traces: McpTraceDTO[]) => void;
  onToast: (msg: string) => void;
  standaloneMode?: boolean;
}

export default function ParentPhone({
  parent,
  linkedStudent,
  drops,
  onParentAuthChange,
  onDropUpdated,
  onDropCreated,
  onTracesLogged,
  onToast,
  standaloneMode = false,
}: ParentPhoneProps) {
  const [activeTab, setActiveTab] = useState<"send" | "track">("send");
  const [phone, setPhone] = useState(parent.phone);
  const [authStep, setAuthStep] = useState<"phone" | "otp" | "family_code">("phone");
  const [otpInput, setOtpInput] = useState("");
  const [familyCodeInput, setFamilyCodeInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Surprise Direct Order Builder State
  const [surpriseGoal, setSurpriseGoal] = useState<GoalType>("exam_fuel");
  const [surpriseItems, setSurpriseItems] = useState<CatalogItem[]>(
    GOAL_CATALOG.exam_fuel.items
  );
  const [surpriseFiveDayPass, setSurpriseFiveDayPass] = useState(false);
  const [surpriseNote, setSurpriseNote] = useState(
    "Saw your exam timetable—eat well & don't stress! ❤️"
  );
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [expandedPastId, setExpandedPastId] = useState<string | null>(null);

  const isVerifiedAndLinked = Boolean(parent.isPhoneVerified && parent.linkedStudentId);

  const pendingRequest = useMemo(
    () => drops.find((d) => d.status === "SENT_TO_PARENT") || null,
    [drops]
  );

  const activeDeliveries = useMemo(
    () =>
      drops.filter(
        (d) =>
          d.status === "PAID" ||
          d.status === "SPLIT_DISPATCHED" ||
          d.status === "DISPATCHED" ||
          d.status === "AT_GATE"
      ),
    [drops]
  );

  const activePass = useMemo(
    () =>
      drops.find((d) => d.isFiveDayPass && d.passDaysTotal > 1 && d.status !== "DRAFT") ||
      null,
    [drops]
  );

  const sentAndPastDrops = useMemo(
    () => drops.filter((d) => d.status !== "DRAFT" && d.status !== "SENT_TO_PARENT"),
    [drops]
  );

  const pastDeliveredDrops = useMemo(
    () => drops.filter((d) => d.status === "DELIVERED"),
    [drops]
  );

  const monthlyTotal = useMemo(
    () => sentAndPastDrops.reduce((sum, d) => sum + d.totalAmount, 0),
    [sentAndPastDrops]
  );

  const surpriseEcon = useMemo(
    () =>
      computeDropEconomics(
        surpriseItems.map((i) => ({
          price: i.price,
          mrp: i.mrp,
          proteinGrams: i.proteinGrams,
          calories: i.calories,
          vertical: i.vertical,
          included: true,
        })),
        surpriseFiveDayPass
      ),
    [surpriseItems, surpriseFiveDayPass]
  );

  const aiContextDropId = pendingRequest?.id || drops[0]?.id || "cd-exam-8250";

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "parent_send_otp", phone }),
      });
      const data = await res.json();
      if (!data.ok) {
        setAuthError(data.error || "Invalid mobile number");
        return;
      }
      setAuthStep("otp");
      onToast("Parent Login OTP sent (Demo OTP: 1234)");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "parent_verify_otp", phone, otp: otpInput }),
      });
      const data = await res.json();
      if (!data.ok) {
        setAuthError(data.error || "Invalid OTP");
        return;
      }
      if (data.parent) onParentAuthChange(data.parent);
      setAuthStep("family_code");
      onToast("Phone verified! Enter Aarav's Family Code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkFamily(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "parent_link_family",
          familyCode: familyCodeInput,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setAuthError(data.error || "Family Code not found");
        return;
      }
      if (data.parent) onParentAuthChange(data.parent);
      setAuthStep("phone");
      onToast("Linked to Son: Aarav Sharma!");
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoFillDemo() {
    setPhone("+91 98204-55102");
    setOtpInput("1234");
    setFamilyCodeInput("FAM-8250");
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "parent_link_family", familyCode: "FAM-8250" }),
      });
      const data = await res.json();
      if (data.ok && data.parent) {
        onParentAuthChange(data.parent);
        setAuthStep("phone");
        onToast("Mrs. Sunita Sharma logged in & linked to Aarav Sharma!");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "parent_logout" }),
      });
      const data = await res.json();
      if (data.ok && data.parent) {
        onParentAuthChange(data.parent);
        setAuthStep("phone");
        setOtpInput("");
        setFamilyCodeInput("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleApprovePendingRequest() {
    if (!pendingRequest) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drops/${pendingRequest.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sponsor_upi",
          parentNote: surpriseNote,
          parentName: parent.fullName,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        onToast(data.error || "Payment failed");
        return;
      }
      onDropUpdated(data.drop);
      onTracesLogged([
        {
          id: `upi-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          endpoint: "sqlite://caredrop/payments",
          toolName: "caredrop.approve_student_request",
          addressId: "addr-nmims-block-c",
          latencyMs: 14,
          mode: "SANDBOX_FALLBACK",
          requestPayload: {
            dropId: data.drop.id,
            amountInr: data.drop.totalAmount,
            purposeLock: "FOOD_AND_GROCERIES_ONLY",
          },
          responsePayload: {
            status: data.drop.status,
            paymentRef: `#${data.drop.paymentRef}`,
          },
        },
      ]);
      setActiveTab("track");
      onToast(`Approved & Paid ₹${data.drop.totalAmount} via UPI!`);
    } finally {
      setBusy(false);
    }
  }

  async function handleOrderSurpriseDrop() {
    setBusy(true);
    try {
      const res = await fetch("/api/drops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: linkedStudent?.fullName || "Aarav Sharma",
          hostelGate: linkedStudent?.hostelGate || "Hostel Block C Main Gate",
          campusName: linkedStudent?.collegeName || "NMIMS Shirpur",
          goalType: surpriseGoal,
          initiatedBy: "PARENT_SURPRISE",
          isFiveDayPass: surpriseFiveDayPass,
          parentName: parent.fullName,
          parentNote: surpriseNote,
          items: surpriseItems.map((i) => ({
            vertical: i.vertical,
            title: i.title,
            subtitle: i.subtitle,
            restaurantOrStore: i.restaurantOrStore,
            price: i.price,
            mrp: i.mrp,
            proteinGrams: i.proteinGrams,
            calories: i.calories,
            isEatRight: i.isEatRight,
            icon: i.icon,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast(data.error || "Could not place surprise Care-Drop");
        return;
      }
      onDropCreated(data.drop);
      onTracesLogged([
        {
          id: `surprise-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          endpoint: "sqlite://caredrop/surprise-order",
          toolName: "caredrop.send_parent_surprise",
          addressId: "addr-nmims-block-c",
          latencyMs: 18,
          mode: "SANDBOX_FALLBACK",
          requestPayload: {
            initiatedBy: "PARENT_SURPRISE",
            itemCount: data.drop.items.length,
            fiveDayPass: data.drop.isFiveDayPass,
            amountInr: data.drop.totalAmount,
          },
          responsePayload: {
            dropId: data.drop.id,
            status: data.drop.status,
            paymentRef: `#${data.drop.paymentRef}`,
            gateOtp: "MASKED_FOR_STUDENT",
          },
        },
      ]);
      setActiveTab("track");
      onToast(`🎁 Surprise Care-Drop dispatched to ${linkedStudent?.fullName || "Aarav"}!`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-[380px] max-w-full h-[760px] bg-white rounded-[40px] shadow-phone overflow-hidden flex flex-col relative border border-gray-200">
      {/* Status Bar */}
      <div className="bg-swiggy-charcoal text-white px-6 pt-3 pb-2 flex items-center justify-between text-[11px] font-semibold shrink-0">
        <span>9:42 PM</span>
        <div className="w-20 h-4 bg-black rounded-full" />
        <span>WiFi • 99%</span>
      </div>

      {/* ================================================================= */}
      {/* PARENT LOGIN & FAMILY CODE LINKING                                */}
      {/* ================================================================= */}
      {!isVerifiedAndLinked ? (
        <div className="flex-1 flex flex-col justify-between p-6 bg-slate-50 overflow-y-auto phone-scroll">
          <div>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-swiggy-emerald text-white font-display font-extrabold flex items-center justify-center text-sm">
                  S
                </span>
                <span className="font-display font-bold text-sm text-swiggy-charcoal">
                  Swiggy Family Care
                </span>
              </div>
              <button
                onClick={handleAutoFillDemo}
                disabled={busy}
                className="text-[11px] font-semibold text-swiggy-emerald hover:text-[#158F61] underline underline-offset-2"
              >
                Auto-Fill Demo Login
              </button>
            </div>

            {authStep === "phone" && !parent.isPhoneVerified && (
              <form onSubmit={handleSendOtp} className="space-y-4 animate-pop">
                <div>
                  <h2 className="font-display font-extrabold text-xl text-swiggy-charcoal">
                    Parent Sign In
                  </h2>
                  <p className="text-xs text-swiggy-muted mt-1 leading-relaxed">
                    Verify your mobile number to approve or send nutrition boxes to your child.
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-swiggy-slate mb-1">
                    Parent Mobile Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-xs text-swiggy-charcoal focus:outline-none focus:border-swiggy-emerald"
                  />
                </div>
                {authError && (
                  <div className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm transition"
                >
                  Send Login OTP
                </button>
              </form>
            )}

            {authStep === "otp" && (
              <form onSubmit={handleVerifyOtp} className="space-y-4 animate-pop">
                <div>
                  <h2 className="font-display font-extrabold text-xl text-swiggy-charcoal">
                    Enter 4-Digit OTP
                  </h2>
                  <p className="text-xs text-swiggy-muted mt-1">
                    Sent to {phone} • Demo OTP: <span className="font-mono font-bold">1234</span>
                  </p>
                </div>
                <input
                  type="text"
                  maxLength={4}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="1234"
                  required
                  className="w-full text-center tracking-[0.6em] font-mono font-bold text-2xl py-3.5 rounded-2xl bg-white border border-gray-200 text-swiggy-charcoal focus:outline-none focus:border-swiggy-emerald"
                />
                {authError && (
                  <div className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm transition"
                >
                  Verify Mobile Number
                </button>
              </form>
            )}

            {(authStep === "family_code" || parent.isPhoneVerified) && (
              <form onSubmit={handleLinkFamily} className="space-y-4 animate-pop">
                <div className="w-11 h-11 rounded-2xl bg-swiggy-emeraldLight text-swiggy-emerald flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display font-extrabold text-lg text-swiggy-charcoal leading-snug">
                    Enter Your Child&apos;s 6-Digit Swiggy Family Code
                  </h2>
                  <p className="text-xs text-swiggy-muted mt-1">
                    Demo code:{" "}
                    <span className="font-mono font-bold text-swiggy-charcoal">FAM-8250</span>
                  </p>
                </div>
                <input
                  type="text"
                  value={familyCodeInput}
                  onChange={(e) => setFamilyCodeInput(e.target.value.toUpperCase())}
                  placeholder="FAM-8250"
                  required
                  className="w-full text-center tracking-widest font-mono font-bold text-xl py-3.5 rounded-2xl bg-white border border-gray-200 text-swiggy-charcoal focus:outline-none focus:border-swiggy-emerald uppercase"
                />
                {authError && (
                  <div className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm transition"
                >
                  Link Student Account
                </button>
              </form>
            )}
          </div>
          <div className="text-center text-[10px] text-gray-400 pt-4">
            100% Purpose-Locked • Zero Cash Leakage
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* LOGGED-IN PARENT VIEW WITH 2 CLEAN TABS                           */
        /* ================================================================= */
        <>
          {/* Account Header */}
          <div className="px-4 py-2.5 bg-white border-b border-gray-200 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-sm text-swiggy-charcoal truncate">
                    {parent.fullName}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-swiggy-emeraldLight text-swiggy-emerald text-[10px] font-bold shrink-0">
                    Verified Parent
                  </span>
                </div>
                <div className="text-[11px] text-swiggy-muted truncate">
                  Linked Child: {linkedStudent?.fullName || "Aarav Sharma"} (
                  {linkedStudent?.collegeName || "NMIMS Shirpur"})
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!standaloneMode && pendingRequest && (
                  <Link
                    href={`/sponsor/${pendingRequest.id}`}
                    target="_blank"
                    title="Open standalone checkout URL"
                    className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-[11px] font-semibold text-gray-600 flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Logout</span>
                </button>
              </div>
            </div>

            {/* 2-Tab Top Switcher */}
            <div className="grid grid-cols-2 gap-1.5 mt-2.5 bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab("send")}
                className={`py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  activeTab === "send"
                    ? "bg-white text-swiggy-charcoal shadow-sm"
                    : "text-swiggy-muted hover:text-swiggy-charcoal"
                }`}
              >
                <span>1. Send / Approve</span>
                {pendingRequest && (
                  <span className="w-2 h-2 rounded-full bg-swiggy-orange" />
                )}
              </button>
              <button
                onClick={() => setActiveTab("track")}
                className={`py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === "track"
                    ? "bg-white text-swiggy-charcoal shadow-sm"
                    : "text-swiggy-muted hover:text-swiggy-charcoal"
                }`}
              >
                2. Track &amp; History
              </button>
            </div>
          </div>

          {/* =============================================================== */}
          {/* TAB 1: SEND / APPROVE (SCENARIO A + SCENARIO B DIRECT ORDERING) */}
          {/* =============================================================== */}
          {activeTab === "send" && (
            <>
              <div className="flex-1 overflow-y-auto phone-scroll p-4 space-y-3.5 bg-slate-50/70">
                {/* Scenario A: Pending Student Request Banner */}
                {pendingRequest && (
                  <div className="bg-white rounded-2xl p-3.5 border-2 border-swiggy-orange shadow-sm space-y-2.5 animate-pop">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-full bg-swiggy-orangeLight text-swiggy-orangeDark text-[10px] font-extrabold uppercase">
                        Pending Request from Aarav
                      </span>
                      <span className="font-display font-extrabold text-sm text-swiggy-charcoal">
                        ₹{pendingRequest.totalAmount}
                      </span>
                    </div>
                    <div className="text-[11px] text-swiggy-muted space-y-1">
                      {pendingRequest.items.slice(0, 3).map((i) => (
                        <div key={i.id} className="truncate">
                          {i.icon} <span className="font-semibold text-swiggy-charcoal">{i.title}</span>{" "}
                          <span className="text-swiggy-emerald">({i.restaurantOrStore})</span> — ₹{i.price}
                        </div>
                      ))}
                      {pendingRequest.items.length > 3 && (
                        <div className="text-[10px] text-swiggy-orange font-semibold">
                          + {pendingRequest.items.length - 3} more verified items
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleApprovePendingRequest}
                        disabled={busy}
                        className="flex-1 py-2.5 rounded-xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-xs flex items-center justify-center gap-1.5 transition"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Approve &amp; Pay ₹{pendingRequest.totalAmount} via UPI</span>
                      </button>
                      <button
                        onClick={() => setAiOpen(true)}
                        title="Ask Care-AI about nutrition"
                        className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-swiggy-charcoal"
                      >
                        <Sparkles className="w-4 h-4 text-swiggy-emerald" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Scenario B: Parent Direct Surprise Order Builder */}
                <div className="bg-white rounded-2xl p-3.5 border border-gray-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-xl bg-swiggy-emeraldLight text-swiggy-emerald flex items-center justify-center shrink-0">
                        <Gift className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-display font-extrabold text-xs text-swiggy-charcoal">
                          Send a Surprise Care-Drop to Aarav
                        </div>
                        <div className="text-[10px] text-swiggy-muted">
                          100% Food-Locked • Hostel Block C Main Gate
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Preset Selector */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["exam_fuel", "recovery", "protein", "celebration"] as GoalType[]).map(
                      (key) => {
                        const g = GOAL_CATALOG[key];
                        const active = surpriseGoal === key;
                        return (
                          <button
                            key={key}
                            onClick={() => {
                              setSurpriseGoal(key);
                              setSurpriseItems(g.items);
                            }}
                            className={`px-2.5 py-2 rounded-xl text-left border transition ${
                              active
                                ? "bg-swiggy-emerald border-swiggy-emerald text-white"
                                : "bg-slate-50 border-gray-200 text-swiggy-charcoal hover:border-swiggy-emerald/50"
                            }`}
                          >
                            <div className="text-[11px] font-bold flex items-center justify-between">
                              <span>
                                {g.emoji} {g.label}
                              </span>
                              <span>{g.priceLabel}</span>
                            </div>
                          </button>
                        );
                      }
                    )}
                  </div>

                  {/* Items Summary + Restaurant Sources + Full Catalog Trigger */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-swiggy-muted whitespace-nowrap">
                        Box ({surpriseItems.length} Items)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setAiOpen(true)}
                          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2 py-1 rounded-full bg-swiggy-charcoal text-white text-[10px] font-semibold hover:bg-swiggy-slate transition"
                        >
                          <Sparkles className="w-2.5 h-2.5 text-swiggy-orange" />
                          <span>Ask Care-AI</span>
                        </button>
                        <button
                          onClick={() => setCatalogOpen(true)}
                          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-swiggy-emeraldLight text-swiggy-emerald text-[10px] font-bold hover:bg-swiggy-emerald hover:text-white transition"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Restaurants</span>
                        </button>
                      </div>
                    </div>

                    <div className="text-[10px] font-semibold text-swiggy-emerald bg-swiggy-emeraldLight/60 rounded-lg px-2.5 py-1 truncate">
                      🏪 {Array.from(new Set(surpriseItems.map((i) => i.restaurantOrStore))).join(" + ")}
                    </div>

                    <div className="divide-y divide-gray-100 max-h-[160px] overflow-y-auto phone-scroll pr-1">
                      {surpriseItems.map((item) => (
                        <div
                          key={item.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-start gap-1.5 min-w-0">
                            <span className="mt-0.5">{item.icon}</span>
                            <div className="min-w-0">
                              <div className="font-medium text-swiggy-charcoal truncate">
                                {item.title}
                              </div>
                              <div className="text-[9.5px] text-swiggy-muted truncate">
                                {item.restaurantOrStore} • {item.restaurantMeta}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-swiggy-charcoal">₹{item.price}</span>
                            {surpriseItems.length > 1 && (
                              <button
                                onClick={() =>
                                  setSurpriseItems((prev) =>
                                    prev.filter((x) => x.id !== item.id)
                                  )
                                }
                                className="text-gray-400 hover:text-red-500 text-[10px]"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 5-Day Exam Care Pass Toggle */}
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={surpriseFiveDayPass}
                        onChange={(e) => setSurpriseFiveDayPass(e.target.checked)}
                        className="w-4 h-4 accent-swiggy-orange rounded"
                      />
                      <div>
                        <div className="text-[11px] font-extrabold text-swiggy-charcoal">
                          Upgrade to 5-Day Exam Care Pass
                        </div>
                        <div className="text-[10px] text-swiggy-muted">
                          5 nightly drops • Saves 15% + ₹100 DineCash
                        </div>
                      </div>
                    </div>
                  </label>

                  {/* Encouragement Note */}
                  <div>
                    <label className="block text-[10px] font-bold text-swiggy-muted mb-1">
                      Encouragement Note for Aarav
                    </label>
                    <input
                      type="text"
                      value={surpriseNote}
                      onChange={(e) => setSurpriseNote(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-gray-200 text-xs text-swiggy-charcoal focus:outline-none focus:border-swiggy-emerald"
                    />
                  </div>
                </div>
              </div>

              {/* Sticky Direct Order & Pay CTA */}
              <div className="p-4 bg-white border-t border-gray-200 shrink-0">
                <div className="flex items-center justify-between text-[11px] text-swiggy-muted mb-2">
                  <span className="flex items-center gap-1 text-swiggy-emerald font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Zero Cash Leakage
                  </span>
                  <span>
                    {surpriseEcon.totalProtein}g Protein • {surpriseEcon.totalCalories} kcal
                  </span>
                </div>
                <button
                  onClick={handleOrderSurpriseDrop}
                  disabled={busy}
                  className="w-full py-3 px-4 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  <span>Order &amp; Pay ₹{surpriseEcon.finalTotal} via UPI</span>
                </button>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* TAB 2: TRACK & HISTORY                                          */}
          {/* =============================================================== */}
          {activeTab === "track" && (
            <div className="flex-1 overflow-y-auto phone-scroll p-4 space-y-4 bg-slate-50/70 animate-pop">
              {/* 1. Monthly Care Summary Strip */}
              <div className="bg-swiggy-charcoal text-white rounded-2xl px-4 py-3 flex items-center justify-between text-xs shadow-sm">
                <div>
                  <div className="text-[10px] text-gray-300 uppercase tracking-wider font-bold">
                    Monthly Care Summary
                  </div>
                  <div className="font-display font-extrabold text-sm mt-0.5">
                    {sentAndPastDrops.length} Care-Drops Sent • ₹
                    {monthlyTotal.toLocaleString("en-IN")} Total
                  </div>
                </div>
                <span className="px-2 py-1 rounded-lg bg-swiggy-emerald/20 text-[#4ADE80] text-[10px] font-bold">
                  Nutrition-Locked
                </span>
              </div>

              {/* 2. Live Delivery & Pass Monitor */}
              {activeDeliveries.map((active) => (
                <div
                  key={active.id}
                  className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-swiggy-charcoal">
                      Live Delivery • #{active.paymentRef || "SWG"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-swiggy-emeraldLight text-swiggy-emerald text-[10px] font-bold">
                      {active.initiatedBy === "PARENT_SURPRISE"
                        ? "🎁 Surprise Care-Drop"
                        : "Requested by Aarav"}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {active.fulfillmentSteps.map((step, idx) => {
                      const isCurrent =
                        !step.completed &&
                        (idx === 0 || active.fulfillmentSteps[idx - 1]?.completed);
                      return (
                        <div key={step.id} className="flex items-start gap-2.5">
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 ${
                              step.completed
                                ? "bg-swiggy-emerald text-white"
                                : isCurrent
                                ? "bg-swiggy-orange text-white"
                                : "bg-gray-100 text-gray-400"
                            }`}
                          >
                            {step.completed ? "✓" : isCurrent ? "●" : idx + 1}
                          </span>
                          <div className="text-[11px] flex-1">
                            <span
                              className={
                                step.completed || isCurrent
                                  ? "font-bold text-swiggy-charcoal"
                                  : "text-gray-400"
                              }
                            >
                              {step.label}
                            </span>
                            {step.timestamp && (
                              <span className="ml-2 font-mono text-[10px] text-swiggy-emerald">
                                {step.timestamp}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
                    <span className="text-swiggy-muted">Student Gate OTP (Masked)</span>
                    <span className="font-mono font-bold tracking-widest px-2.5 py-0.5 rounded bg-slate-100 text-gray-500">
                      ••••
                    </span>
                  </div>
                </div>
              ))}

              {/* Active 5-Day Exam Pass Monitor */}
              {activePass && (
                <div className="bg-white rounded-2xl p-3.5 border border-swiggy-emerald/40 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-bold text-swiggy-charcoal">
                      Aarav&apos;s 5-Day Exam Pass
                    </span>
                    <span className="font-bold text-swiggy-emerald">
                      {activePass.passDaysUsed}/{activePass.passDaysTotal} Days Redeemed
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-swiggy-emerald rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          (activePass.passDaysUsed / activePass.passDaysTotal) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 3. Itemized Past Orders Accordion */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-muted">
                  Past Orders ({pastDeliveredDrops.length})
                </div>
                {pastDeliveredDrops.map((past) => {
                  const open = expandedPastId === past.id;
                  const deliveredStep = past.fulfillmentSteps[past.fulfillmentSteps.length - 1];
                  return (
                    <div
                      key={past.id}
                      className="bg-white rounded-2xl border border-gray-200 overflow-hidden"
                    >
                      <button
                        onClick={() => setExpandedPastId(open ? null : past.id)}
                        className="w-full p-3.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-display font-bold text-xs text-swiggy-charcoal">
                              {GOAL_CATALOG[
                                (past.goalType as GoalType) in GOAL_CATALOG
                                  ? (past.goalType as GoalType)
                                  : "exam_fuel"
                              ].title}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-bold text-gray-600">
                              #{past.paymentRef || "SWG"}
                            </span>
                          </div>
                          <div className="text-[10px] text-swiggy-muted mt-0.5">
                            {past.initiatedBy === "PARENT_SURPRISE"
                              ? "🎁 Surprise Care-Drop"
                              : "Requested by Aarav"}{" "}
                            • {deliveredStep?.timestamp || "Delivered"}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-display font-extrabold text-xs text-swiggy-charcoal">
                            ₹{past.totalAmount}
                          </span>
                          {open ? (
                            <ChevronUp className="w-4 h-4 text-gray-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-gray-400" />
                          )}
                        </div>
                      </button>

                      {open && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-gray-100 bg-slate-50/70 space-y-2 text-[11px]">
                          {past.parentNote && (
                            <div className="text-swiggy-charcoal italic">
                              Note: &ldquo;{past.parentNote}&rdquo;
                            </div>
                          )}
                          <div className="space-y-1">
                            {past.items.map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between text-gray-700"
                              >
                                <span className="truncate pr-2">
                                  {item.icon} {item.title}
                                </span>
                                <span className="font-semibold shrink-0">₹{item.price}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <CareAiDrawer
            open={aiOpen}
            onClose={() => setAiOpen(false)}
            dropId={aiContextDropId}
            persona="parent"
            onDropUpdated={onDropUpdated}
            onTracesLogged={onTracesLogged}
          />

          <CatalogBrowserSheet
            open={catalogOpen}
            onClose={() => setCatalogOpen(false)}
            existingTitles={surpriseItems.map((i) => i.title)}
            onAddItem={async (item) => {
              setSurpriseItems((prev) =>
                prev.some((x) => x.title.toLowerCase() === item.title.toLowerCase())
                  ? prev
                  : [...prev, item]
              );
              onToast(`Added ${item.title} to Surprise Box`);
            }}
            onTracesLogged={onTracesLogged}
          />
        </>
      )}
    </div>
  );
}
