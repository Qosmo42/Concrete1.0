"use client";

import React, { useState } from "react";
import { Plus, Edit3, Trash2, X, CheckCircle2 } from "lucide-react";

export function PracticeAreasManager({ initialAreas }) {
  const [areas, setAreas] = useState(initialAreas);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [overview, setOverview] = useState("");
  const [servicesText, setServicesText] = useState("");
  const [expertise, setExpertise] = useState("");
  const [clientNeedsText, setClientNeedsText] = useState("");
  const [displayOrder, setDisplayOrder] = useState(0);
  const [isPublished, setIsPublished] = useState(true);

  function openNew() {
    setEditingId(null);
    setName("");
    setSummary("");
    setOverview("");
    setServicesText("");
    setExpertise("");
    setClientNeedsText("");
    setDisplayOrder(areas.length + 1);
    setIsPublished(true);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditingId(item.id);
    setName(item.name);
    setSummary(item.summary);
    setOverview(item.overview);
    setServicesText(item.services.join("\n"));
    setExpertise(item.expertise);
    setClientNeedsText(item.clientNeeds.join("\n"));
    setDisplayOrder(item.displayOrder);
    setIsPublished(item.isPublished);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    const payload = {
      name,
      summary,
      overview,
      services: servicesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      expertise,
      clientNeeds: clientNeedsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      displayOrder: Number(displayOrder) || 0,
      isPublished,
    };

    try {
      const url = editingId
        ? `/api/admin/practice-areas/${editingId}`
        : "/api/admin/practice-areas";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to save practice area.");
        return;
      }

      const pa = data.practiceArea;
      const mapped = {
        id: pa.id,
        name: pa.name,
        slug: pa.slug,
        summary: pa.summary,
        overview: pa.overview,
        services: JSON.parse(pa.services || "[]"),
        expertise: pa.expertise,
        clientNeeds: JSON.parse(pa.clientNeeds || "[]"),
        displayOrder: pa.displayOrder,
        isPublished: pa.isPublished,
      };

      setAreas((prev) =>
        editingId ? prev.map((x) => (x.id === editingId ? mapped : x)) : [...prev, mapped]
      );
      setFormOpen(false);
      setMessage("Practice area saved and navigation updated.");
    } catch {
      setError("Network error while saving practice area.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete practice area "${item.name}"?`)) return;
    try {
      const res = await fetch(`/api/admin/practice-areas/${item.id}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setAreas((prev) => prev.filter((a) => a.id !== item.id));
      setMessage("Practice area removed.");
    } catch {
      setError("Failed to delete practice area.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Legal Capabilities
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">Practice Areas</h1>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Practice Area</span>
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

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-[#D7E5EE] p-6 sm:p-8 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-2xl text-[#001C48]">
              {editingId ? "Edit Practice Area" : "Add Practice Area"}
            </h2>
            <button type="button" onClick={() => setFormOpen(false)}>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Practice Area Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Display Order
              </label>
              <input
                type="number"
                min={0}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value))}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Short Summary *
            </label>
            <textarea
              rows={2}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Detailed Overview *
            </label>
            <textarea
              rows={4}
              required
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Services Covered (one per line)
              </label>
              <textarea
                rows={4}
                value={servicesText}
                onChange={(e) => setServicesText(e.target.value)}
                className="w-full p-3 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Typical Client Needs (one per line)
              </label>
              <textarea
                rows={4}
                value={clientNeedsText}
                onChange={(e) => setClientNeedsText(e.target.value)}
                className="w-full p-3 border border-[#C9DAE6] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Relevant Legal Expertise
            </label>
            <textarea
              rows={3}
              value={expertise}
              onChange={(e) => setExpertise(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            <span>Published on public website &amp; navigation</span>
          </label>

          <div className="pt-4 border-t border-[#E5EEF4] flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-5 py-2.5 border border-[#D7E5EE] text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
            >
              {saving ? "Saving..." : "Save Practice Area"}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#D7E5EE] divide-y divide-[#EDF3F7]">
        {areas.map((item) => (
          <div
            key={item.id}
            className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#00C2D1]">
                  #{item.displayOrder}
                </span>
                <h3 className="font-serif text-lg text-[#001C48]">{item.name}</h3>
                <span
                  className={`px-2 py-0.5 text-[10px] font-semibold ${
                    item.isPublished
                      ? "bg-[#E2FBF8] text-[#005B55]"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.isPublished ? "Published" : "Hidden"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#55637A] line-clamp-1">{item.summary}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(item)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
