"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
} from "lucide-react";
import { CareDropDTO } from "@/lib/types";
import CareAiDrawer from "./CareAiDrawer";

interface ParentSponsorCheckoutProps {
  initialDrop: CareDropDTO;
}

export default function ParentSponsorCheckout({
  initialDrop,
}: ParentSponsorCheckoutProps) {
  const [drop, setDrop] = useState<CareDropDTO>(initialDrop);
  const [noteDraft, setNoteDraft] = useState<string>(initialDrop.parentNote);
  const [parentAiOpen, setParentAiOpen] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const activeItems = useMemo(
    () => drop.items.filter((i) => i.included !== false),
    [drop.items]
  );

  const isOrderActive =
    drop.status === "PAID" ||
    drop.status === "DISPATCHED" ||
    drop.status === "AT_GATE" ||
    drop.status === "DELIVERED";

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  }

  async function executeUpiPayment() {
    setBusy(true);
    try {
      const res = await fetch(`/api/drops/${drop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sponsor_upi",
          parentNote: noteDraft,
        }),
      });
      const data = await res.json();
      if (data.ok && data.drop) {
        setDrop(data.drop);
        notify(`₹${data.drop.totalAmount} Approved via UPI!`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-3 py-6">
      <div className="w-full max-w-[400px] mb-3 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-swiggy-charcoal text-white text-xs font-semibold hover:bg-swiggy-slate transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Studio</span>
        </Link>
        <span className="px-2.5 py-1 rounded-full bg-swiggy-emeraldLight text-swiggy-emerald text-[11px] font-bold">
          {drop.parentName} • {drop.id}
        </span>
      </div>

      <div className="w-full max-w-[400px] min-h-[700px] bg-white rounded-[36px] shadow-phone overflow-hidden flex flex-col relative border border-slate-200">
        <div className="bg-swiggy-charcoal text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <div className="font-display font-bold text-sm">Swiggy Care-Drop</div>
            <div className="text-[10px] text-gray-300 font-mono">/sponsor/{drop.id}</div>
          </div>
          <span className="text-[10px] font-bold text-[#4ADE80] bg-swiggy-emerald/20 px-2.5 py-1 rounded-full">
            Verified Family Link
          </span>
        </div>

        {!isOrderActive ? (
          <>
            <div className="flex-1 overflow-y-auto phone-scroll p-5 space-y-4 bg-slate-50/70">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-extrabold text-swiggy-charcoal">
                      {drop.studentName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {drop.campusName} • Verified Student ID
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-swiggy-emeraldLight text-swiggy-emerald text-[10px] font-bold">
                    FAM-8250
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
                  <MapPin className="w-3.5 h-3.5 text-swiggy-orange shrink-0" />
                  <span>{drop.hostelGate} GPS Locked</span>
                </div>
                <div className="bg-swiggy-emeraldLight/70 border border-swiggy-emerald/25 rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] font-bold text-swiggy-charcoal">
                  <ShieldCheck className="w-4 h-4 text-swiggy-emerald shrink-0" />
                  <span>100% Locked to Food &amp; Groceries (Zero Cash Leakage)</span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Care Box Receipt
                  </span>
                  <button
                    onClick={() => setParentAiOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-swiggy-emerald hover:underline"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Check Nutrition</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {activeItems.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{item.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-swiggy-charcoal truncate">
                            {item.title}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {item.proteinGrams}g protein • {item.calories} kcal
                          </div>
                        </div>
                      </div>
                      <span className="font-display font-bold text-xs text-swiggy-charcoal shrink-0">
                        ₹{item.price}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-swiggy-emerald font-semibold">Free Gate Delivery</span>
                  <span className="font-display font-extrabold text-sm text-swiggy-charcoal">
                    Total ₹{drop.totalAmount}
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-3.5 border border-slate-200">
                <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                  Optional Note for {drop.studentName.split(" ")[0]}
                </label>
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-swiggy-charcoal focus:outline-none focus:border-swiggy-emerald"
                />
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-100 shrink-0">
              <button
                onClick={executeUpiPayment}
                disabled={busy}
                className="w-full py-3.5 px-4 rounded-2xl bg-swiggy-emerald hover:bg-[#158F61] text-white font-display font-bold text-sm shadow-sm transition active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>Approve &amp; Pay ₹{drop.totalAmount} via UPI</span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col bg-slate-50/70">
            <div className="bg-swiggy-emerald text-white px-5 py-6 text-center shrink-0">
              <div className="w-12 h-12 rounded-full bg-white/20 mx-auto flex items-center justify-center mb-2">
                <Check className="w-7 h-7 text-white stroke-[3]" />
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wider opacity-90">
                {drop.status === "DELIVERED" ? "Delivered ✓" : "UPI Sponsorship Confirmed"}
              </div>
              <h2 className="font-display font-extrabold text-xl mt-0.5">
                ₹{drop.totalAmount} Paid • #{drop.paymentRef || "SWG9482"}
              </h2>
              <p className="text-xs opacity-95 mt-1">&ldquo;{drop.parentNote}&rdquo;</p>
            </div>

            <div className="flex-1 overflow-y-auto phone-scroll p-5 space-y-4">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Live Order Tracker
                </div>
                {drop.fulfillmentSteps.map((step, idx) => (
                  <div key={step.id} className="flex items-start gap-3">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5 ${
                        step.completed || drop.status === "DELIVERED"
                          ? "bg-swiggy-emerald text-white"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {step.completed || drop.status === "DELIVERED" ? "✓" : idx + 1}
                    </div>
                    <div className="flex-1">
                      <div className="text-xs font-bold text-swiggy-charcoal">{step.label}</div>
                      {step.timestamp && (
                        <div className="text-[10px] font-mono text-swiggy-emerald">
                          {step.timestamp}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {drop.status !== "DELIVERED" ? (
                <div className="bg-white rounded-2xl p-4 border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-swiggy-charcoal">Student Pickup OTP</div>
                    <div className="text-[11px] text-slate-500">
                      Masked for {drop.studentName.split(" ")[0]}&apos;s security
                    </div>
                  </div>
                  <span className="font-mono font-extrabold text-lg tracking-[0.25em] px-3 py-1 rounded-xl bg-slate-100 text-slate-600">
                    ••••
                  </span>
                </div>
              ) : (
                <div className="bg-swiggy-emeraldLight border border-swiggy-emerald/40 rounded-2xl p-4 text-center">
                  <div className="font-display font-extrabold text-sm text-swiggy-emerald">
                    ✓ Delivered to {drop.studentName.split(" ")[0]} at {drop.hostelGate}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-white border-t border-slate-100 shrink-0">
              <Link
                href="/"
                className="block w-full text-center py-2.5 rounded-xl bg-swiggy-charcoal text-white font-display font-bold text-xs hover:bg-swiggy-slate transition"
              >
                Open Synced Dual-Phone Studio →
              </Link>
            </div>
          </div>
        )}

        <CareAiDrawer
          open={parentAiOpen}
          onClose={() => setParentAiOpen(false)}
          dropId={drop.id}
          persona="parent"
          onDropUpdated={setDrop}
        />
      </div>

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-swiggy-charcoal text-white px-4 py-2.5 rounded-full shadow-2xl text-xs font-semibold">
          {toast}
        </div>
      )}
    </div>
  );
}
