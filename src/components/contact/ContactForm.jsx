"use client";

import React, { useState } from "react";
import { ArrowRight, CheckCircle2, AlertCircle } from "lucide-react";

export function ContactForm({
  practiceAreas,
  initialPracticeSlug = "",
}) {
  const [loadedAt] = useState(() => Date.now());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [practiceAreaSlug, setPracticeAreaSlug] = useState(initialPracticeSlug);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState("idle");
  const [feedback, setFeedback] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus("submitting");
    setFeedback("");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          company,
          subject,
          practiceAreaSlug,
          message,
          website,
          formLoadedAt: loadedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus("error");
        setFeedback(data.error || "Unable to send your enquiry.");
        return;
      }

      setStatus("success");
      setFeedback(data.message);
      setName("");
      setEmail("");
      setPhone("");
      setCompany("");
      setSubject("");
      setMessage("");
    } catch {
      setStatus("error");
      setFeedback("Network error while sending your enquiry.");
    }
  }

  if (status === "success") {
    return (
      <div className="p-8 bg-[#F1FBFB] border border-[#00C2D1] space-y-4">
        <CheckCircle2 className="w-8 h-8 text-[#00337A]" />
        <h3 className="font-serif text-2xl text-[#001C48]">Enquiry Received</h3>
        <p className="text-sm sm:text-base text-[#384860] leading-relaxed">{feedback}</p>
        <button
          type="button"
          onClick={() => setStatus("idle")}
          className="px-5 py-2.5 bg-[#001C48] text-white text-sm font-semibold hover:bg-[#00337A] cursor-pointer"
        >
          Send Another Enquiry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {status === "error" && (
        <div className="flex items-start gap-2.5 p-4 bg-red-50 border border-red-200 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Honeypot field hidden from human visitors */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor="contact-name" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Full Name *
          </label>
          <input
            id="contact-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          />
        </div>

        <div>
          <label htmlFor="contact-email" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Email Address *
          </label>
          <input
            id="contact-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@organization.com"
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor="contact-phone" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Telephone
          </label>
          <input
            id="contact-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+234 ..."
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          />
        </div>

        <div>
          <label htmlFor="contact-company" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Company / Institution
          </label>
          <input
            id="contact-company"
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Optional"
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label htmlFor="contact-practice" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Practice Area
          </label>
          <select
            id="contact-practice"
            value={practiceAreaSlug}
            onChange={(e) => setPracticeAreaSlug(e.target.value)}
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          >
            <option value="">General Enquiry</option>
            {practiceAreas.map((pa) => (
              <option key={pa.id} value={pa.slug}>
                {pa.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="contact-subject" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
            Subject *
          </label>
          <input
            id="contact-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief matter summary"
            className="w-full h-11 px-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="contact-message" className="block text-xs font-semibold uppercase tracking-wider text-[#001C48] mb-2">
          Matter Overview *
        </label>
        <textarea
          id="contact-message"
          rows={5}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Please avoid sharing privileged confidential documents until a formal conflict check is completed."
          className="w-full p-4 bg-white border border-[#C9DAE6] text-sm text-[#001C48] focus:outline-none focus:ring-2 focus:ring-[#00C2D1]"
        />
      </div>

      <button
        type="submit"
        disabled={status === "submitting"}
        className="inline-flex items-center justify-center gap-3 px-7 py-3.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] disabled:opacity-60 transition-colors cursor-pointer"
      >
        <span>{status === "submitting" ? "Submitting Enquiry..." : "Submit Consultation Enquiry"}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );
}
