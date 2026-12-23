"use client";

import React, { useState } from "react";
import { Upload, Trash2, CheckCircle2, Save } from "lucide-react";

const SLOT_OPTIONS = [
  { value: "", label: "Library Asset (No Homepage Slot)" },
  { value: "hero", label: "Homepage Hero Background" },
  { value: "about", label: "About Us Split Photograph" },
  { value: "capabilities_bg", label: "Capabilities Section Background" },
  { value: "sectors", label: "Sectors Split Photograph" },
  { value: "people_banner", label: "Our People Diamond Portrait" },
  { value: "careers", label: "Careers / Culture Split Photograph" },
  { value: "offices_banner", label: "Offices / Consultation Diamond Portrait" },
];

export function MediaManager({ initialMedia }) {
  const [items, setItems] = useState(initialMedia);
  const [uploading, setUploading] = useState(false);
  const [altText, setAltText] = useState("");
  const [caption, setCaption] = useState("");
  const [slot, setSlot] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleUpload(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const fileInput = form.elements.namedItem("file");
    const file = fileInput?.files?.[0];
    if (!file) {
      setError("Please select an image file to upload.");
      return;
    }

    setUploading(true);
    setError("");
    setMessage("");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("altText", altText);
    formData.append("caption", caption);
    if (slot) formData.append("slot", slot);

    try {
      const res = await fetch("/api/admin/media", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed.");
        return;
      }

      const uploaded = data.media;
      setItems((prev) => [
        uploaded,
        ...prev.map((m) =>
          uploaded.slot && m.slot === uploaded.slot ? { ...m, slot: null } : m
        ),
      ]);
      form.reset();
      setAltText("");
      setCaption("");
      setSlot("");
      setMessage("Image uploaded successfully.");
    } catch {
      setError("Network error during upload.");
    } finally {
      setUploading(false);
    }
  }

  async function updateMedia(id, nextAlt, nextSlot) {
    setError("");
    setMessage("");
    try {
      const res = await fetch(`/api/admin/media/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ altText: nextAlt, slot: nextSlot }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Update failed.");
        return;
      }
      const updated = data.media;
      setItems((prev) =>
        prev.map((m) => {
          if (m.id === id) return updated;
          if (updated.slot && m.slot === updated.slot) return { ...m, slot: null };
          return m;
        })
      );
      setMessage("Image details & slot assignment updated.");
    } catch {
      setError("Failed to update image.");
    }
  }

  async function deleteMedia(id) {
    if (!window.confirm("Delete this image permanently?")) return;
    try {
      const res = await fetch(`/api/admin/media/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      setItems((prev) => prev.filter((m) => m.id !== id));
      setMessage("Image deleted.");
    } catch {
      setError("Failed to delete image.");
    }
  }

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b border-[#D7E5EE]">
        <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
          Image &amp; Media Storage
        </p>
        <h1 className="mt-1 font-serif text-3xl text-[#001C48]">Media Library</h1>
        <p className="mt-1 text-sm text-[#4B5B73]">
          Upload firm photographs, lawyer portraits, and article imagery. Assign homepage
          slots to update visual sections live.
        </p>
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

      {/* Upload Box */}
      <form
        onSubmit={handleUpload}
        className="bg-white border border-[#D7E5EE] p-6 space-y-4"
      >
        <h2 className="font-serif text-xl text-[#001C48]">Upload New Photograph</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Image File (JPEG, PNG, WebP, AVIF — max 5 MB) *
            </label>
            <input
              type="file"
              name="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              required
              className="w-full text-sm file:mr-4 file:py-2 file:px-4 file:border-0 file:bg-[#001C48] file:text-white file:text-xs file:font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Assign Website Placement (Optional)
            </label>
            <select
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
              className="w-full h-10 px-3 border border-[#C9DAE6] text-sm bg-white"
            >
              {SLOT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Alt Text (Accessibility &amp; SEO)
            </label>
            <input
              type="text"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="Descriptive description of the photograph"
              className="w-full h-10 px-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Caption (Optional)
            </label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full h-10 px-3 border border-[#C9DAE6] text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>{uploading ? "Uploading..." : "Upload Image"}</span>
        </button>
      </form>

      {/* Media Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map((item) => (
          <MediaCard
            key={item.id}
            item={item}
            onUpdate={updateMedia}
            onDelete={deleteMedia}
          />
        ))}
      </div>
    </div>
  );
}

function MediaCard({ item, onUpdate, onDelete }) {
  const [alt, setAlt] = useState(item.altText);
  const [slot, setSlot] = useState(item.slot || "");
  const [saving, setSaving] = useState(false);

  return (
    <div className="bg-white border border-[#D7E5EE] flex flex-col">
      <div className="relative aspect-[16/10] bg-[#001C48] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.url}
          alt={item.altText || item.filename}
          className="w-full h-full object-cover"
        />
        <span className="absolute top-2 left-2 px-2 py-0.5 bg-[#001C48]/85 text-[10px] uppercase tracking-wider text-[#9AF4EE]">
          {item.storageProvider}
        </span>
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[#001C48] truncate">{item.filename}</p>

          <input
            type="text"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            aria-label="Alt text"
            placeholder="Alt text"
            className="w-full h-9 px-2.5 border border-[#C9DAE6] text-xs"
          />

          <select
            value={slot}
            onChange={(e) => setSlot(e.target.value)}
            aria-label="Homepage slot"
            className="w-full h-9 px-2.5 border border-[#C9DAE6] text-xs bg-white"
          >
            {SLOT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="pt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onUpdate(item.id, alt, slot);
              setSaving(false);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save"}</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label="Delete image"
            className="p-2 border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
