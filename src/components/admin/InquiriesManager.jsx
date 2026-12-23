"use client";

import React, { useState } from "react";
import { Mail, Phone, Building2 } from "lucide-react";

export function InquiriesManager({ initialInquiries }) {
  const [inquiries, setInquiries] = useState(initialInquiries);

  async function updateStatus(id, status) {
    const res = await fetch("/api/admin/inquiries", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) return;
    setInquiries((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
  }

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-[#D7E5EE]">
        <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
          Client Intake
        </p>
        <h1 className="mt-1 font-serif text-3xl text-[#001C48]">
          Consultation Enquiries
        </h1>
      </div>

      {inquiries.length === 0 ? (
        <div className="bg-white border border-[#D7E5EE] p-8 text-sm text-[#4B5B73]">
          No consultation enquiries have been submitted yet.
        </div>
      ) : (
        <div className="space-y-4">
          {inquiries.map((inq) => (
            <div
              key={inq.id}
              className="bg-white border border-[#D7E5EE] p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-[11px] font-semibold ${
                        inq.status === "NEW"
                          ? "bg-[#9AF4EE] text-[#001C48]"
                          : inq.status === "REVIEWED"
                          ? "bg-blue-50 text-blue-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {inq.status}
                    </span>
                    <span className="text-xs text-[#738296]">
                      {new Date(inq.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="mt-2 font-serif text-xl text-[#001C48]">
                    {inq.subject}
                  </h2>
                  <p className="text-sm font-semibold text-[#00337A] mt-0.5">
                    {inq.name}
                  </p>
                </div>

                <select
                  aria-label="Enquiry status"
                  value={inq.status}
                  onChange={(e) => updateStatus(inq.id, e.target.value)}
                  className="h-9 px-3 border border-[#C9DAE6] text-xs font-semibold bg-white"
                >
                  <option value="NEW">New</option>
                  <option value="REVIEWED">Reviewed</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-5 text-xs text-[#4B5B73]">
                <a
                  href={`mailto:${inq.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-[#001C48]"
                >
                  <Mail className="w-3.5 h-3.5 text-[#00C2D1]" />
                  <span>{inq.email}</span>
                </a>
                {inq.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#00C2D1]" />
                    <span>{inq.phone}</span>
                  </span>
                )}
                {inq.company && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#00C2D1]" />
                    <span>{inq.company}</span>
                  </span>
                )}
              </div>

              <p className="text-sm text-[#2C3A4F] leading-relaxed bg-[#F7FAFC] p-4 border border-[#E5EEF4] whitespace-pre-line">
                {inq.message}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
