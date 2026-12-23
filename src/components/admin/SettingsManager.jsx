"use client";

import React, { useState } from "react";
import { Save, CheckCircle2 } from "lucide-react";

export function SettingsManager({ initialSettings }) {
  const [form, setForm] = useState(initialSettings);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to save settings.");
        return;
      }
      setMessage("Website settings saved and published across all pages.");
    } catch {
      setError("Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Configuration
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">
            Website Settings
          </h1>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving..." : "Save All Settings"}</span>
        </button>
      </div>

      {message && (
        <div className="p-3.5 bg-[#E2FBF8] border border-[#00C2D1] text-sm text-[#001C48] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#00337A]" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Firm Identity & Contact */}
      <div className="bg-white border border-[#D7E5EE] p-6 space-y-5">
        <h2 className="font-serif text-xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
          Firm Identity &amp; Contact Information
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field
            label="Firm Name"
            value={form.firmName}
            onChange={(v) => updateField("firmName", v)}
          />
          <Field
            label="Locations Bar (pipe-separated)"
            value={form.locationsLabel}
            onChange={(v) => updateField("locationsLabel", v)}
          />
          <Field
            label="Primary Email"
            value={form.primaryEmail}
            onChange={(v) => updateField("primaryEmail", v)}
          />
          <Field
            label="Primary Phone"
            value={form.primaryPhone}
            onChange={(v) => updateField("primaryPhone", v)}
          />
          <Field
            label="Primary Address"
            value={form.primaryAddress}
            onChange={(v) => updateField("primaryAddress", v)}
          />
          <Field
            label="Office Hours"
            value={form.officeHours}
            onChange={(v) => updateField("officeHours", v)}
          />
        </div>
        <TextAreaField
          label="Offices JSON (city, country, address, phone, email, hours, mapQuery)"
          rows={4}
          value={form.officesJson}
          onChange={(v) => updateField("officesJson", v)}
        />
        <TextAreaField
          label="Social Links JSON (linkedin, instagram, twitter, youtube)"
          rows={3}
          value={form.socialLinksJson}
          onChange={(v) => updateField("socialLinksJson", v)}
        />
      </div>

      {/* Homepage Hero & Sections */}
      <div className="bg-white border border-[#D7E5EE] p-6 space-y-5">
        <h2 className="font-serif text-xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
          Homepage Copy &amp; Footer Notice
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field
            label="Hero Headline"
            value={form.heroHeadline}
            onChange={(v) => updateField("heroHeadline", v)}
          />
          <Field
            label="Hero Italic Cyan Word"
            value={form.heroAccentWord}
            onChange={(v) => updateField("heroAccentWord", v)}
          />
          <Field
            label="Hero Subheadline"
            value={form.heroSubheadline}
            onChange={(v) => updateField("heroSubheadline", v)}
          />
          <Field
            label="Offices CTA Headline"
            value={form.officesCtaHeadline}
            onChange={(v) => updateField("officesCtaHeadline", v)}
          />
        </div>
        <TextAreaField
          label="Homepage Introductory Text"
          rows={2}
          value={form.heroIntro}
          onChange={(v) => updateField("heroIntro", v)}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field
            label="Careers Headline"
            value={form.careersHeadline}
            onChange={(v) => updateField("careersHeadline", v)}
          />
          <Field
            label="Offices CTA Summary"
            value={form.officesCtaSummary}
            onChange={(v) => updateField("officesCtaSummary", v)}
          />
        </div>
        <TextAreaField
          label="Careers Summary"
          rows={2}
          value={form.careersSummary}
          onChange={(v) => updateField("careersSummary", v)}
        />
        <TextAreaField
          label="Footer Legal Notice"
          rows={2}
          value={form.footerNotice}
          onChange={(v) => updateField("footerNotice", v)}
        />
      </div>

      {/* About Page Copy */}
      <div className="bg-white border border-[#D7E5EE] p-6 space-y-5">
        <h2 className="font-serif text-xl text-[#001C48] pb-3 border-b border-[#E5EEF4]">
          About the Firm Content
        </h2>
        <Field
          label="About Headline"
          value={form.aboutHeadline}
          onChange={(v) => updateField("aboutHeadline", v)}
        />
        <TextAreaField
          label="About Summary"
          rows={2}
          value={form.aboutSummary}
          onChange={(v) => updateField("aboutSummary", v)}
        />
        <TextAreaField
          label="Our Story"
          rows={3}
          value={form.aboutStory}
          onChange={(v) => updateField("aboutStory", v)}
        />
        <TextAreaField
          label="Our Philosophy"
          rows={3}
          value={form.aboutPhilosophy}
          onChange={(v) => updateField("aboutPhilosophy", v)}
        />
        <TextAreaField
          label="Our Mission"
          rows={2}
          value={form.aboutMission}
          onChange={(v) => updateField("aboutMission", v)}
        />
        <TextAreaField
          label="Our Approach"
          rows={3}
          value={form.aboutApproach}
          onChange={(v) => updateField("aboutApproach", v)}
        />
        <TextAreaField
          label="Our Commitment"
          rows={3}
          value={form.aboutCommitment}
          onChange={(v) => updateField("aboutCommitment", v)}
        />
        <TextAreaField
          label="Professional Standards"
          rows={3}
          value={form.aboutStandards}
          onChange={(v) => updateField("aboutStandards", v)}
        />
      </div>
    </form>
  );
}

function Field({ label, value, onChange }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-10 px-3 border border-[#C9DAE6] text-sm"
      />
    </div>
  );
}

function TextAreaField({ label, value, rows, onChange }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
        {label}
      </label>
      <textarea
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full p-3 border border-[#C9DAE6] text-sm font-mono"
      />
    </div>
  );
}
