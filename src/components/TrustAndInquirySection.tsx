"use client";

import React, { useState } from "react";
import { ArrowRight, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { CATEGORIES, SITE_CONFIG, TRUST_STANDARDS } from "@/data/site";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";
import { Reveal, StaggerGrid, StaggerItem } from "./MotionPrimitives";

export function TrustAndInquirySection() {
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("Laptops & Workstations");
  const [requirement, setRequirement] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = [
      name.trim() ? `Name / Organization: ${name.trim()}` : null,
      `Department: ${department}`,
      requirement.trim() ? `Requirement: ${requirement.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const url = buildGeneralWhatsAppUrl(department, lines);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <section className="bg-[var(--bg-canvas)] py-24 lg:py-32">
      <div className="mx-auto max-w-[1320px] px-6 lg:px-12">
        {/* 4-Column Architectural Trust Standards */}
        <Reveal>
          <div className="max-w-xl">
            <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
              Standards
            </p>
            <h2 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-[var(--ink-navy)] sm:text-4xl">
              Why Tech Tears
            </h2>
          </div>
        </Reveal>

        <StaggerGrid className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_STANDARDS.map((item, idx) => (
            <StaggerItem
              key={item.title}
              className="relative border border-[var(--border-hairline)] bg-white p-7 transition-colors duration-300 hover:border-[var(--accent-cobalt)]/50"
            >
              {/* Crisp Architectural Corner Tick */}
              <span className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-[var(--accent-cobalt)]" />
              <span className="font-display text-xs tracking-[0.16em] text-[var(--ink-muted)] tabular-nums">
                0{idx + 1}
              </span>
              <h3 className="mt-5 font-display text-xl font-medium text-[var(--ink-navy)]">
                {item.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--ink-slate)]">
                {item.caption}
              </p>
            </StaggerItem>
          ))}
        </StaggerGrid>

        {/* Direct WhatsApp Corporate Inquiry Band */}
        <Reveal delay={0.08}>
          <div
            id="contact"
            className="mt-24 border border-[var(--border-hairline)] bg-[var(--bg-ice)] p-8 sm:p-12 lg:mt-28 lg:p-16"
          >
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
              {/* Left Direct Contact */}
              <div className="lg:col-span-5">
                <p className="text-xs tracking-[0.18em] text-[var(--accent-cobalt)] uppercase">
                  Direct Inquiry
                </p>
                <h2 className="mt-3 font-display text-3xl font-medium leading-tight text-[var(--ink-navy)] sm:text-4xl">
                  Equip Your Team,
                  <br />
                  <span className="italic text-[var(--accent-cobalt)]">
                    Without Friction.
                  </span>
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[var(--ink-slate)]">
                  No complex checkouts. Send your hardware list straight to our sales
                  desk on WhatsApp for live stock confirmation and pricing.
                </p>

                <div className="mt-8 space-y-3 border-t border-[var(--border-hairline)] pt-6 text-sm text-[var(--ink-slate)]">
                  <p className="flex items-center gap-3">
                    <MapPin className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    <span>{SITE_CONFIG.address}</span>
                  </p>
                  <a
                    href={SITE_CONFIG.phoneHref}
                    className="flex items-center gap-3 transition-colors hover:text-[var(--ink-navy)] tabular-nums"
                  >
                    <Phone className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    <span>{SITE_CONFIG.phoneDisplay}</span>
                  </a>
                  <a
                    href={`mailto:${SITE_CONFIG.email}`}
                    className="flex items-center gap-3 transition-colors hover:text-[var(--ink-navy)]"
                  >
                    <Mail className="h-4 w-4 text-[var(--accent-cobalt)]" />
                    <span>{SITE_CONFIG.email}</span>
                  </a>
                </div>
              </div>

              {/* Right Minimal 3-Field WhatsApp Composer */}
              <form
                onSubmit={handleSubmit}
                className="flex flex-col justify-center space-y-5 lg:col-span-7"
              >
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="inquiry-name"
                      className="block text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase"
                    >
                      Name / Organization
                    </label>
                    <input
                      id="inquiry-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Kwame Mensah · Meridian Group"
                      className="mt-2 w-full border border-[var(--border-hairline)] bg-white px-4 py-3 text-sm text-[var(--ink-navy)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--accent-cobalt)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="inquiry-dept"
                      className="block text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase"
                    >
                      Hardware Category
                    </label>
                    <select
                      id="inquiry-dept"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="mt-2 w-full border border-[var(--border-hairline)] bg-white px-4 py-3 text-sm text-[var(--ink-navy)] focus:border-[var(--accent-cobalt)] focus:outline-none"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.label}>
                          {cat.label}
                        </option>
                      ))}
                      <option value="Bulk Corporate Procurement">
                        Bulk Corporate Procurement
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="inquiry-note"
                    className="block text-xs tracking-[0.14em] text-[var(--ink-muted)] uppercase"
                  >
                    What Do You Need?
                  </label>
                  <textarea
                    id="inquiry-note"
                    rows={3}
                    value={requirement}
                    onChange={(e) => setRequirement(e.target.value)}
                    placeholder="e.g., 5× HP EliteBook 840 G11 and 1× LaserJet Pro 4103fdw for Accra office..."
                    className="mt-2 w-full resize-none border border-[var(--border-hairline)] bg-white px-4 py-3 text-sm text-[var(--ink-navy)] placeholder:text-[var(--ink-muted)]/70 focus:border-[var(--accent-cobalt)] focus:outline-none"
                  />
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    className="group inline-flex items-center gap-2.5 rounded-full bg-[var(--ink-navy)] px-8 py-3.5 text-sm tracking-[0.03em] text-white transition-all duration-300 hover:bg-[var(--accent-cobalt)]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Continue on WhatsApp</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
