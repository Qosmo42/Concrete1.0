"use client";

import React, { useEffect, useState } from "react";
import { Upload, X, Check } from "lucide-react";

export function MediaPickerModal({ open, onClose, onSelect, selectedId }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [altText, setAltText] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/admin/media")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.media)) setItems(data.media);
      })
      .catch(() => {
        if (!cancelled) setError("Unable to load media library.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("altText", altText || file.name.replace(/\.[^/.]+$/, ""));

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
      setItems((prev) => [data.media, ...prev]);
      setAltText("");
      onSelect(data.media);
      onClose();
    } catch {
      setError("Network error during upload.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#00102A]/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white border border-[#D7E5EE] shadow-2xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#001C48] text-white flex items-center justify-between">
          <h3 className="font-serif text-xl">Select or Upload Image</h3>
          <button type="button" onClick={onClose} aria-label="Close modal">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 border-b border-[#E5EEF4] bg-[#F7FAFC] space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="Optional descriptive alt text for new upload..."
              className="flex-1 h-10 px-3 bg-white border border-[#C9DAE6] text-sm"
            />
            <label className="inline-flex items-center justify-center gap-2 px-5 h-10 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{uploading ? "Uploading..." : "Upload New Image"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="hidden"
                disabled={uploading}
                onChange={handleUpload}
              />
            </label>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {loading ? (
            <p className="text-sm text-[#4B5B73]">Loading media library...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-[#4B5B73]">
              No uploaded images yet. Upload an image above.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {items.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={`group relative border text-left overflow-hidden cursor-pointer ${
                      isSelected ? "border-[#00C2D1] ring-2 ring-[#00C2D1]" : "border-[#D7E5EE]"
                    }`}
                  >
                    <div className="aspect-square bg-[#001C48]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url}
                        alt={item.altText || item.filename}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {isSelected && (
                      <span className="absolute top-2 right-2 w-6 h-6 bg-[#00C2D1] text-white flex items-center justify-center">
                        <Check className="w-4 h-4" />
                      </span>
                    )}
                    <div className="p-2 bg-white">
                      <p className="text-xs font-medium text-[#001C48] truncate">
                        {item.altText || item.filename}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
