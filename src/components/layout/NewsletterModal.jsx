"use client";

import React, { useEffect, useState } from "react";
import { X, CheckCircle2, AlertCircle } from "lucide-react";

export function NewsletterModal({
  open,
  onClose,
  practiceAreaNames,
  locationsLabel,
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [focusArea, setFocusArea] = useState("");
  const [status, setStatus] = useState("idle");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus("submitting");
    setFeedback("");

    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, email, focusArea }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus("error");
        setFeedback(data.error || "Subscription could not be saved.");
        return;
      }
      setStatus("success");
      setFeedback(data.message || "Subscribed successfully.");
      setFirstName("");
      setLastName("");
      setEmail("");
      setFocusArea("");
    } catch {
      setStatus("error");
      setFeedback("Network error. Please try again.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#00102A]/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="newsletter-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white shadow-2xl overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top White Logo Header matching reference modal */}
        <div className="relative px-6 pt-7 pb-6 text-center bg-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mailing list modal"
            className="absolute top-3 right-3 p-2 text-[#001C48]/70 hover:text-[#001C48] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C2D1]"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="inline-flex flex-col items-center">
            <span className="font-serif text-2xl tracking-[0.24em] uppercase text-[#001C48] font-medium">
              Crescent <span className="italic font-normal tracking-normal">&amp;</span> Co.
            </span>
            {locationsLabel ? (
              <span className="mt-1 text-[10px] tracking-[0.24em] uppercase text-[#001C48]/70 font-semibold">
                {locationsLabel}
              </span>
            ) : null}
          </div>
        </div>

        {/* Deep Navy Form Body */}
        <div className="bg-[#001C48] px-6 sm:px-8 py-8 text-white">
          <h2 id="newsletter-modal-title" className="text-2xl font-bold text-center">
            Join our mailing list
          </h2>
          <p className="mt-2 text-sm text-white/80 text-center">
            Receive in-depth and up-to-date expert legal information
          </p>
          <div className="my-5 h-px bg-white/20" />

          {status === "success" ? (
            <div className="bg-[#00337A] border border-[#00C2D1]/50 p-5 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-[#9AF4EE] mx-auto" />
              <p className="text-sm text-white">{feedback}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 inline-flex items-center justify-center px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] transition-colors"
              >
                Return to site
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {status === "error" && (
                <div className="flex items-start gap-2 bg-red-950/70 border border-red-400/50 p-3 text-xs text-red-100">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                  <span>{feedback}</span>
                </div>
              )}

              <div>
                <span className="block text-xs font-semibold mb-1.5">Name</span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="First Name"
                      aria-label="First Name"
                      className="w-full px-3 py-2.5 bg-white text-[#001C48] text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                    />
                    <span className="mt-1 block text-[11px] text-white/75">First Name</span>
                  </div>
                  <div>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Last Name"
                      aria-label="Last Name"
                      className="w-full px-3 py-2.5 bg-white text-[#001C48] text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                    />
                    <span className="mt-1 block text-[11px] text-white/75">Last Name</span>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="newsletter-email" className="block text-xs font-semibold mb-1.5">
                  Email
                </label>
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3 py-2.5 bg-white text-[#001C48] text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                />
                <span className="mt-1 block text-[11px] text-white/75">example@example.com</span>
              </div>

              <div>
                <label htmlFor="newsletter-focus" className="block text-xs font-semibold mb-1.5">
                  Focus Areas
                </label>
                <select
                  id="newsletter-focus"
                  value={focusArea}
                  onChange={(e) => setFocusArea(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white text-[#001C48] text-sm focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
                >
                  <option value="">Please Select</option>
                  <option value="All Updates">All Legal Updates</option>
                  {practiceAreaNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={status === "submitting"}
                className="w-full py-3 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {status === "submitting" ? "Subscribing..." : "Subscribe to Updates"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
