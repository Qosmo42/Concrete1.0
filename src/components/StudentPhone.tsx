"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Gift,
  KeyRound,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Clock,
  ArrowRight,
  CalendarCheck,
} from "lucide-react";
import {
  CatalogItem,
  GOAL_CATALOG,
  GoalType,
  normalizeGoalType,
} from "@/lib/catalog";
import { CareDropDTO, McpTraceDTO, ParentUserDTO, StudentUserDTO } from "@/lib/types";
import CareAiDrawer from "./CareAiDrawer";
import CatalogBrowserSheet from "./CatalogBrowserSheet";

interface StudentPhoneProps {
  student: StudentUserDTO;
  parent: ParentUserDTO;
  drops: CareDropDTO[];
  builderDrop: CareDropDTO;
  onAuthUpdated: (student: StudentUserDTO, parent: ParentUserDTO) => void;
  onDropUpdated: (drop: CareDropDTO) => void;
  onTracesLogged: (traces: McpTraceDTO[]) => void;
  onGoalSelected: (goal: GoalType) => Promise<void>;
  onToast: (msg: string) => void;
  forceLoginStep?: boolean;
}

export default function StudentPhone({
  student,
  parent,
  drops,
  builderDrop,
  onAuthUpdated,
  onDropUpdated,
  onTracesLogged,
  onGoalSelected,
  onToast,
  forceLoginStep = false,
}: StudentPhoneProps) {
  const [activeTab, setActiveTab] = useState<"request" | "track">("request");
  const [email, setEmail] = useState(student.collegeEmail);
  const [phone, setPhone] = useState(student.phone);
  const [otpStep, setOtpStep] = useState<"credentials" | "otp" | "code_ready">("credentials");
  const [otpInput, setOtpInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const isLoggedIn = student.isStudentVerified && !forceLoginStep && otpStep !== "code_ready";
  const isParentLinked = Boolean(parent.isPhoneVerified && parent.linkedStudentId === student.id);
  const goalKey = normalizeGoalType(builderDrop.goalType);
  const builderItems = builderDrop.items.filter((i) => i.included !== false);

  // Active incoming/live order (prioritize newest non-DRAFT, non-DELIVERED drop)
  const activeOrder = useMemo(
    () =>
      drops.find(
        (d) =>
          d.status === "PAID" ||
          d.status === "SPLIT_DISPATCHED" ||
          d.status === "DISPATCHED" ||
          d.status === "AT_GATE"
      ) || null,
    [drops]
  );

  // Active 5-Day Exam Pass
  const activePass = useMemo(
    () =>
      drops.find(
        (d) => d.isFiveDayPass && d.passDaysTotal > 1 && d.status !== "DRAFT"
      ) || null,
    [drops]
  );

  // Past delivered drops
  const pastDrops = useMemo(
    () => drops.filter((d) => d.status === "DELIVERED"),
    [drops]
  );

  const hasSurpriseOrder = Boolean(
    activeOrder && activeOrder.initiatedBy === "PARENT_SURPRISE"
  );

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "student_send_otp", collegeEmail: email, phone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "Could not send OTP");
        return;
      }
      setOtpStep("otp");
      onToast("Verification OTP sent (Demo OTP: 1234)");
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
        body: JSON.stringify({
          action: "student_verify_otp",
          collegeEmail: email,
          phone,
          otp: otpInput,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "Invalid OTP");
        return;
      }
      onAuthUpdated(data.student, data.parent);
      setOtpStep("code_ready");
      onToast("Student ID verified! Family code FAM-8250 ready.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoFillDemo() {
    setAuthError(null);
    setEmail("aarav.sharma@nmims.edu.in");
    setPhone("+91 98765-43210");
    setOtpInput("1234");
    setBusy(true);
    try {
      const res = await fetch("/api/family-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "student_verify_otp",
          collegeEmail: "aarav.sharma@nmims.edu.in",
          phone: "+91 98765-43210",
          otp: "1234",
        }),
      });
      const data = await res.json();
      if (data.ok) {
        onAuthUpdated(data.student, data.parent);
        setOtpStep("code_ready");
        onToast("Demo Student verified! Share FAM-8250 with Parent.");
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
        body: JSON.stringify({ action: "student_logout" }),
      });
      const data = await res.json();
      if (data.ok) {
        setOtpStep("credentials");
        setOtpInput("");
        onAuthUpdated(data.student, data.parent);
      }
    } finally {
      setBusy(false);
    }
  }

  function handleCopyFamilyCode() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(student.familyCode).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
    onToast(`Copied ${student.familyCode} to share with Parent!`);
  }

  async function patchDrop(dropId: string, payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/drops/${dropId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast(data.error || "Update failed");
        return null;
      }
      onDropUpdated(data.drop);
      return data.drop as CareDropDTO;
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCatalogItem(item: CatalogItem) {
    const updated = await patchDrop(builderDrop.id, {
      action: "add_item",
      item: {
        vertical: item.vertical,
        title: item.title,
        subtitle: item.subtitle,
        restaurantOrStore: item.restaurantOrStore,
        price: item.price,
        mrp: item.mrp,
        proteinGrams: item.proteinGrams,
        calories: item.calories,
        isEatRight: item.isEatRight,
        icon: item.icon,
      },
    });
    if (updated) {
      onToast(`Added ${item.title} (₹${item.price})`);
    }
  }

  return (
    <div className="w-[380px] max-w-full h-[760px] bg-white rounded-[40px] shadow-phone overflow-hidden flex flex-col relative border border-gray-200">
      {/* Status Bar */}
      <div className="bg-swiggy-charcoal text-white px-6 pt-3 pb-2 flex items-center justify-between text-[11px] font-semibold shrink-0">
        <span>9:41 PM</span>
        <div className="w-20 h-4 bg-black rounded-full" />
        <span>5G • 98%</span>
      </div>

      {/* ================================================================= */}
      {/* LOGIN & STUDENT VERIFICATION FLOW                                 */}
      {/* ================================================================= */}
      {!isLoggedIn ? (
        <div className="flex-1 flex flex-col justify-between p-6 bg-slate-50 overflow-y-auto phone-scroll">
          <div>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-swiggy-orange text-white font-display font-extrabold flex items-center justify-center text-sm">
                  S
                </span>
                <span className="font-display font-bold text-sm text-swiggy-charcoal">
                  Swiggy Student Rewards
                </span>
              </div>
              {otpStep !== "code_ready" && (
                <button
                  onClick={handleAutoFillDemo}
                  disabled={busy}
                  className="text-[11px] font-semibold text-swiggy-orange hover:text-swiggy-orangeDark underline underline-offset-2"
                >
                  Auto-Fill Demo Login
                </button>
              )}
            </div>

            {otpStep === "credentials" && (
              <form onSubmit={handleSendOtp} className="space-y-4 animate-pop">
                <div>
                  <h2 className="font-display font-extrabold text-xl text-swiggy-charcoal">
                    Verify Student ID
                  </h2>
                  <p className="text-xs text-swiggy-muted mt-1 leading-relaxed">
                    Sign in with your college email and Swiggy mobile to unlock Care-Drop.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-swiggy-slate mb-1">
                      College Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-xs text-swiggy-charcoal focus:outline-none focus:border-swiggy-orange"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-swiggy-slate mb-1">
                      Swiggy Phone Number
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-xs text-swiggy-charcoal focus:outline-none focus:border-swiggy-orange"
                    />
                  </div>
                </div>

                {authError && (
                  <div className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-2xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white font-display font-bold text-sm transition disabled:opacity-50"
                >
                  Send Verification OTP
                </button>
              </form>
            )}

            {otpStep === "otp" && (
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
                  className="w-full text-center tracking-[0.6em] font-mono font-bold text-2xl py-3.5 rounded-2xl bg-white border border-gray-200 text-swiggy-charcoal focus:outline-none focus:border-swiggy-orange"
                />

                {authError && (
                  <div className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm transition disabled:opacity-50"
                >
                  Verify &amp; Unlock Student Rewards
                </button>
                <button
                  type="button"
                  onClick={() => setOtpStep("credentials")}
                  className="w-full text-xs text-swiggy-muted hover:text-swiggy-charcoal font-medium"
                >
                  ← Change Email or Phone
                </button>
              </form>
            )}

            {otpStep === "code_ready" && (
              <div className="space-y-5 animate-pop">
                <div className="bg-swiggy-emeraldLight border border-swiggy-emerald/30 rounded-2xl p-4 flex items-center gap-3">
                  <ShieldCheck className="w-6 h-6 text-swiggy-emerald shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold text-swiggy-charcoal">
                      Verified Student Account
                    </div>
                    <div className="text-[11px] text-swiggy-emerald font-semibold">
                      {student.collegeName} • Student Rewards Active
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-5 border border-gray-200 text-center space-y-3 shadow-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-muted">
                    Your Permanent Family Link Code
                  </div>
                  <div className="font-mono font-extrabold text-3xl tracking-widest text-swiggy-charcoal bg-slate-100 py-3 rounded-xl">
                    {student.familyCode}
                  </div>
                  <button
                    onClick={handleCopyFamilyCode}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedCode ? "Code Copied!" : "Copy / Share Code with Parent"}</span>
                  </button>
                </div>

                <button
                  onClick={() => setOtpStep("credentials")}
                  className="w-full py-3 rounded-2xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <span>Continue to Care-Drop</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          <div className="text-center text-[10px] text-gray-400 pt-4">
            Swiggy Care-Drop • Purpose-Locked Campus Nutrition
          </div>
        </div>
      ) : (
        /* ================================================================= */
        /* LOGGED-IN STUDENT VIEW WITH 2 CLEAN TABS                          */
        /* ================================================================= */
        <>
          {/* Account Header */}
          <div className="px-4 py-2.5 bg-white border-b border-gray-200 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-sm text-swiggy-charcoal truncate">
                    {student.fullName}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-swiggy-emeraldLight text-swiggy-emerald text-[10px] font-bold shrink-0">
                    Verified Student
                  </span>
                </div>
                <div className="text-[11px] text-swiggy-muted truncate">
                  {isParentLinked
                    ? `Linked: ${parent.fullName} ✓`
                    : `Family Code: ${student.familyCode}`}
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 text-[11px] font-semibold text-gray-600 flex items-center gap-1 shrink-0"
              >
                <LogOut className="w-3 h-3" />
                <span>Logout</span>
              </button>
            </div>

            {/* 2-Tab Top Switcher */}
            <div className="grid grid-cols-2 gap-1.5 mt-2.5 bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab("request")}
                className={`py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === "request"
                    ? "bg-white text-swiggy-charcoal shadow-sm"
                    : "text-swiggy-muted hover:text-swiggy-charcoal"
                }`}
              >
                1. Request Care
              </button>
              <button
                onClick={() => setActiveTab("track")}
                className={`py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  activeTab === "track"
                    ? "bg-white text-swiggy-charcoal shadow-sm"
                    : "text-swiggy-muted hover:text-swiggy-charcoal"
                }`}
              >
                <span>2. Track &amp; Passes</span>
                {activeOrder && (
                  <span className="w-2 h-2 rounded-full bg-swiggy-emerald" />
                )}
              </button>
            </div>
          </div>

          {/* =============================================================== */}
          {/* TAB 1: REQUEST CARE (5-ITEM BOXES + 19-ITEM CATALOG BROWSER)    */}
          {/* =============================================================== */}
          {activeTab === "request" && (
            <>
              <div className="flex-1 overflow-y-auto phone-scroll p-4 space-y-3.5 bg-slate-50/70">
                {/* Incoming Parent Surprise Banner */}
                {hasSurpriseOrder && activeOrder && (
                  <button
                    onClick={() => setActiveTab("track")}
                    className="w-full text-left bg-gradient-to-r from-swiggy-emerald to-[#158F61] text-white rounded-2xl p-3.5 shadow-sm flex items-center justify-between gap-2 animate-pop"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Gift className="w-5 h-5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold">
                          🎁 Surprise Care-Drop from Mom!
                        </div>
                        <div className="text-[11px] opacity-90 truncate">
                          &ldquo;{activeOrder.parentNote}&rdquo; • OTP {activeOrder.gateOtp}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-1 rounded-lg bg-white/20 text-[10px] font-bold shrink-0">
                      Track →
                    </span>
                  </button>
                )}

                {builderDrop.status === "SENT_TO_PARENT" ? (
                  <div className="bg-white rounded-2xl p-6 border border-gray-200 text-center space-y-4 mt-4 animate-pop">
                    <div className="w-14 h-14 rounded-full bg-swiggy-orangeLight text-swiggy-orange flex items-center justify-center mx-auto">
                      <Clock className="w-7 h-7" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="font-display font-extrabold text-base text-swiggy-charcoal">
                        Waiting for Parent Approval
                      </h3>
                      <p className="text-xs text-swiggy-muted leading-relaxed">
                        Request sent to <strong>{parent.fullName}</strong> for ₹{builderDrop.totalAmount} ({builderItems.length} items).
                      </p>
                    </div>
                    <button
                      onClick={() => patchDrop(builderDrop.id, { action: "cancel_request" })}
                      disabled={busy}
                      className="text-xs font-bold text-swiggy-orange hover:text-swiggy-orangeDark underline underline-offset-4"
                    >
                      Cancel / Edit Request
                    </button>
                  </div>
                ) : (
                  <>
                    {/* 4 Preset Pills */}
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-muted mb-2">
                        Pick a 5-Item Care Box
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(["exam_fuel", "recovery", "protein", "celebration"] as GoalType[]).map(
                          (key) => {
                            const g = GOAL_CATALOG[key];
                            const active = goalKey === key;
                            return (
                              <button
                                key={key}
                                onClick={() => onGoalSelected(key)}
                                disabled={busy}
                                className={`px-2.5 py-2 rounded-xl text-left border transition-all ${
                                  active
                                    ? "bg-swiggy-orange border-swiggy-orange text-white shadow-sm"
                                    : "bg-white border-gray-200 text-swiggy-charcoal hover:border-swiggy-orange/50"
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
                    </div>

                    {/* Fulfillment Sources + AI & Restaurant Catalog Bar */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-swiggy-muted whitespace-nowrap">
                          Box Items ({builderItems.length})
                        </span>
                        <span className="text-[10px] font-semibold text-swiggy-emerald truncate">
                          🏪 {Array.from(new Set(builderItems.map((i) => i.restaurantOrStore))).join(" + ")}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setAiOpen(true)}
                          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-swiggy-charcoal text-white text-[11px] font-semibold hover:bg-swiggy-slate transition"
                        >
                          <Sparkles className="w-3 h-3 text-swiggy-orange shrink-0" />
                          <span>Ask Care-AI</span>
                        </button>
                        <button
                          onClick={() => setCatalogOpen(true)}
                          className="flex-1 whitespace-nowrap inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-full bg-swiggy-orangeLight text-swiggy-orangeDark border border-swiggy-orange/30 text-[11px] font-bold hover:bg-swiggy-orange hover:text-white transition"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>Restaurants &amp; Catalog (19)</span>
                        </button>
                      </div>
                    </div>

                    {/* 5-Item List */}
                    <div className="space-y-2">
                      {builderItems.map((item) => (
                        <div
                          key={item.id}
                          className="bg-white rounded-2xl p-3 border border-gray-200 flex items-start gap-2.5"
                        >
                          <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-base shrink-0">
                            {item.icon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-display font-bold text-xs text-swiggy-charcoal leading-snug truncate">
                                {item.title}
                              </div>
                              <span className="font-display font-extrabold text-xs text-swiggy-charcoal shrink-0">
                                ₹{item.price}
                              </span>
                            </div>
                            <div className="text-[10px] font-semibold text-swiggy-emerald mt-0.5 truncate">
                              {item.vertical === "FOOD"
                                ? "🍽️ "
                                : item.vertical === "INSTAMART"
                                ? "⚡ "
                                : "🎉 "}
                              {item.restaurantOrStore}
                            </div>
                            <div className="text-[10px] text-swiggy-muted truncate">
                              {item.subtitle}
                              {item.proteinGrams > 0 ? ` • ${item.proteinGrams}g protein` : ""}
                            </div>
                            <div className="flex items-center gap-3 mt-1.5 text-[10px] font-semibold">
                              <button
                                onClick={() =>
                                  patchDrop(builderDrop.id, { action: "swap_item", itemId: item.id })
                                }
                                disabled={busy}
                                className="text-swiggy-orange hover:text-swiggy-orangeDark"
                              >
                                Swap
                              </button>
                              <button
                                onClick={() =>
                                  patchDrop(builderDrop.id, {
                                    action: "remove_item",
                                    itemId: item.id,
                                  })
                                }
                                disabled={busy || builderItems.length <= 1}
                                className="text-gray-400 hover:text-red-500 disabled:opacity-40"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {builderDrop.status !== "SENT_TO_PARENT" && (
                <div className="p-4 bg-white border-t border-gray-200 shrink-0">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-swiggy-muted font-medium">
                      Gate: {builderDrop.hostelGate}
                    </span>
                    <span className="font-display font-extrabold text-base text-swiggy-charcoal">
                      ₹{builderDrop.totalAmount}
                    </span>
                  </div>
                  <button
                    onClick={async () => {
                      const updated = await patchDrop(builderDrop.id, {
                        action: "send_to_parent",
                      });
                      if (updated) onToast(`Request sent to ${parent.fullName}!`);
                    }}
                    disabled={busy}
                    className="w-full py-3 px-4 rounded-2xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white font-display font-bold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>Send Request to Mom ({parent.fullName}) →</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* =============================================================== */}
          {/* TAB 2: TRACK & PASSES                                           */}
          {/* =============================================================== */}
          {activeTab === "track" && (
            <div className="flex-1 overflow-y-auto phone-scroll p-4 space-y-4 bg-slate-50/70 animate-pop">
              {/* 1. Active Order Tracker */}
              {activeOrder ? (
                <div className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-swiggy-charcoal">
                      Active Order Tracker
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        activeOrder.initiatedBy === "PARENT_SURPRISE"
                          ? "bg-swiggy-emeraldLight text-swiggy-emerald"
                          : "bg-swiggy-orangeLight text-swiggy-orangeDark"
                      }`}
                    >
                      {activeOrder.initiatedBy === "PARENT_SURPRISE"
                        ? "🎁 Surprise from Mom"
                        : "Requested by You"}
                    </span>
                  </div>

                  {activeOrder.parentNote && (
                    <div className="bg-slate-50 rounded-xl p-2.5 text-[11px] text-swiggy-charcoal italic border border-gray-100">
                      &ldquo;{activeOrder.parentNote}&rdquo;
                    </div>
                  )}

                  {/* 4-Step Progress */}
                  <div className="space-y-2.5">
                    {activeOrder.fulfillmentSteps.map((step, idx) => {
                      const isCurrent =
                        !step.completed &&
                        (idx === 0 || activeOrder.fulfillmentSteps[idx - 1]?.completed);
                      return (
                        <div key={step.id} className="flex items-start gap-2.5">
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                              step.completed
                                ? "bg-swiggy-emerald text-white"
                                : isCurrent
                                ? "bg-swiggy-orange text-white"
                                : "bg-gray-100 text-gray-400"
                            }`}
                          >
                            {step.completed ? "✓" : isCurrent ? "●" : idx + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div
                              className={`text-xs font-bold leading-snug ${
                                step.completed || isCurrent
                                  ? "text-swiggy-charcoal"
                                  : "text-gray-400"
                              }`}
                            >
                              {step.label}
                            </div>
                            {step.timestamp && (
                              <div className="text-[10px] font-mono text-swiggy-emerald">
                                {step.timestamp}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Gate OTP & Collect CTA */}
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-swiggy-emerald" />
                      <span className="text-[11px] font-bold text-swiggy-muted">Gate OTP:</span>
                      <span className="font-mono font-extrabold text-lg tracking-widest text-swiggy-charcoal">
                        {activeOrder.gateOtp}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        const updated = await patchDrop(activeOrder.id, {
                          action: "verify_gate_otp",
                          otp: activeOrder.gateOtp,
                        });
                        if (updated) onToast("Gate OTP verified! Order delivered ✓");
                      }}
                      disabled={busy}
                      className="px-3 py-2 rounded-xl bg-swiggy-emerald hover:bg-[#158F61] text-white text-[11px] font-bold transition disabled:opacity-50"
                    >
                      Verify Gate OTP &amp; Collect
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-4 border border-gray-200 text-center text-xs text-swiggy-muted">
                  No active delivery right now. Request a box or claim tonight&apos;s pass drop below.
                </div>
              )}

              {/* 2. Active 5-Day Exam Pass Card */}
              {activePass && (
                <div className="bg-gradient-to-br from-swiggy-charcoal to-[#262B44] text-white rounded-2xl p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarCheck className="w-4 h-4 text-swiggy-orange" />
                      <span className="font-display font-bold text-xs">
                        5-Day Exam Care Pass
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-swiggy-emerald/25 text-[#4ADE80] text-[10px] font-bold">
                      Active
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                      <span>
                        Day {activePass.passDaysUsed} of {activePass.passDaysTotal} Claimed
                      </span>
                      <span className="text-[#4ADE80]">
                        {Math.max(0, activePass.passDaysTotal - activePass.passDaysUsed)} Daily Drops
                        Left
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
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

                  <button
                    onClick={async () => {
                      const updated = await patchDrop(activePass.id, {
                        action: "claim_pass_day",
                      });
                      if (updated) {
                        onToast(
                          `Claimed Day ${updated.passDaysUsed} of 5! Dispatching tonight's 9:30 PM drop.`
                        );
                      }
                    }}
                    disabled={busy || activePass.passDaysUsed >= activePass.passDaysTotal}
                    className="w-full py-2.5 rounded-xl bg-swiggy-orange hover:bg-swiggy-orangeDark text-white font-display font-bold text-xs transition disabled:opacity-50"
                  >
                    {activePass.passDaysUsed >= activePass.passDaysTotal
                      ? "All 5 Exam Drops Redeemed ✓"
                      : "Claim Tonight's 9:30 PM Drop"}
                  </button>
                </div>
              )}

              {/* 3. Past Care-Drops List */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-muted">
                  Past Care-Drops ({pastDrops.length})
                </div>
                {pastDrops.map((past) => (
                  <div
                    key={past.id}
                    className="bg-white rounded-2xl p-3.5 border border-gray-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-xs text-swiggy-charcoal">
                          {GOAL_CATALOG[normalizeGoalType(past.goalType)].title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                            past.initiatedBy === "PARENT_SURPRISE"
                              ? "bg-swiggy-emeraldLight text-swiggy-emerald"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {past.initiatedBy === "PARENT_SURPRISE"
                            ? "🎁 Surprise from Mom"
                            : "Requested by You"}
                        </span>
                      </div>
                      <div className="text-[10px] text-swiggy-muted mt-0.5">
                        {past.items.length} items • Ref #{past.paymentRef || "SWG"} • Delivered ✓
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-display font-extrabold text-xs text-swiggy-charcoal">
                        ₹{past.totalAmount}
                      </div>
                      <CheckCircle2 className="w-3.5 h-3.5 text-swiggy-emerald ml-auto mt-0.5" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <CareAiDrawer
            open={aiOpen}
            onClose={() => setAiOpen(false)}
            dropId={builderDrop.id}
            persona="student"
            onDropUpdated={onDropUpdated}
            onTracesLogged={onTracesLogged}
          />

          <CatalogBrowserSheet
            open={catalogOpen}
            onClose={() => setCatalogOpen(false)}
            existingTitles={builderItems.map((i) => i.title)}
            onAddItem={handleAddCatalogItem}
            onTracesLogged={onTracesLogged}
          />
        </>
      )}
    </div>
  );
}
