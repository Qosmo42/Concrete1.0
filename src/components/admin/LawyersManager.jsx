"use client";

import React, { useState } from "react";
import { Plus, Edit3, Trash2, Eye, EyeOff, X, Image as ImageIcon, CheckCircle2 } from "lucide-react";
import { MediaPickerModal } from "./MediaPickerModal";

export function LawyersManager({ initialLawyers, practiceAreas }) {
  const [lawyers, setLawyers] = useState(initialLawyers);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [bio, setBio] = useState("");
  const [qualificationsText, setQualificationsText] = useState("");
  const [membershipsText, setMembershipsText] = useState("");
  const [experience, setExperience] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [photoId, setPhotoId] = useState(null);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [selectedPracticeIds, setSelectedPracticeIds] = useState([]);
  const [isPublished, setIsPublished] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [displayOrder, setDisplayOrder] = useState(0);

  function openNew() {
    setEditingId(null);
    setFullName("");
    setDesignation("");
    setBio("");
    setQualificationsText("");
    setMembershipsText("");
    setExperience("");
    setEmail("");
    setPhone("");
    setLocation("");
    setPhotoId(null);
    setPhotoUrl(null);
    setSelectedPracticeIds([]);
    setIsPublished(true);
    setIsFeatured(false);
    setDisplayOrder(lawyers.length + 1);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditingId(item.id);
    setFullName(item.fullName);
    setDesignation(item.designation);
    setBio(item.bio);
    setQualificationsText(item.qualifications.join("\n"));
    setMembershipsText(item.memberships.join("\n"));
    setExperience(item.experience);
    setEmail(item.email || "");
    setPhone(item.phone || "");
    setLocation(item.location || "");
    setPhotoId(item.photoId);
    setPhotoUrl(item.photoUrl);
    setSelectedPracticeIds(item.practiceAreaIds);
    setIsPublished(item.isPublished);
    setIsFeatured(item.isFeatured);
    setDisplayOrder(item.displayOrder);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function togglePracticeId(id) {
    setSelectedPracticeIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    const payload = {
      fullName,
      designation,
      bio,
      qualifications: qualificationsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      memberships: membershipsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      experience,
      email: email.trim() || null,
      phone: phone.trim() || null,
      location: location.trim() || null,
      photoId,
      practiceAreaIds: selectedPracticeIds,
      isPublished,
      isFeatured,
      displayOrder: Number(displayOrder) || 0,
    };

    try {
      const url = editingId ? `/api/admin/lawyers/${editingId}` : "/api/admin/lawyers";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to save lawyer profile.");
        return;
      }

      const l = data.lawyer;
      const mapped = {
        id: l.id,
        fullName: l.fullName,
        slug: l.slug,
        designation: l.designation,
        bio: l.bio,
        qualifications: JSON.parse(l.qualifications || "[]"),
        memberships: JSON.parse(l.memberships || "[]"),
        experience: l.experience,
        email: l.email,
        phone: l.phone,
        location: l.location,
        photoId: l.photoId,
        photoUrl: l.photo?.url || null,
        practiceAreaIds: (l.practiceAreas || []).map((pa) => pa.practiceAreaId),
        isPublished: l.isPublished,
        isFeatured: l.isFeatured,
        displayOrder: l.displayOrder,
      };

      setLawyers((prev) =>
        editingId ? prev.map((x) => (x.id === editingId ? mapped : x)) : [...prev, mapped]
      );
      setFormOpen(false);
      setMessage("Lawyer profile saved and public directory updated.");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleVisibility(item) {
    try {
      const res = await fetch(`/api/admin/lawyers/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      if (!res.ok) return;
      const { lawyer } = await res.json();
      setLawyers((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, isPublished: lawyer.isPublished } : l))
      );
      setMessage(
        lawyer.isPublished
          ? `${item.fullName} is now visible on Our People.`
          : `${item.fullName} hidden from public directory.`
      );
    } catch {
      setError("Failed to toggle visibility.");
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Remove ${item.fullName} from the directory?`)) return;
    try {
      const res = await fetch(`/api/admin/lawyers/${item.id}`, { method: "DELETE" });
      if (!res.ok) return;
      setLawyers((prev) => prev.filter((l) => l.id !== item.id));
      setMessage("Lawyer profile removed.");
    } catch {
      setError("Failed to delete lawyer.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Team Directory
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">Our People</h1>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Lawyer</span>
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
          onSubmit={handleSubmit}
          className="bg-white border border-[#D7E5EE] p-6 sm:p-8 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-2xl text-[#001C48]">
              {editingId ? "Edit Lawyer Profile" : "Add New Lawyer"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 text-[#55637A] hover:text-[#001C48]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Photo Picker */}
          <div className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {photoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={photoUrl}
                  alt={fullName || "Portrait"}
                  className="w-16 h-16 object-cover object-top border border-[#D7E5EE]"
                />
              ) : (
                <div className="w-16 h-16 bg-[#001C48] text-[#9AF4EE] flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-[#001C48]">Profile Photograph</p>
                <p className="text-xs text-[#55637A]">
                  Upload or choose a high-resolution headshot
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMediaOpen(true)}
                className="px-4 py-2 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
              >
                Upload / Select Photo
              </button>
              {photoId && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoId(null);
                    setPhotoUrl(null);
                  }}
                  className="px-3 py-2 border border-[#D7E5EE] text-xs cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Position / Designation *
              </label>
              <input
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g., Managing Partner, Senior Associate"
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Office Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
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
            <label className="block text-xs font-semibold uppercase tracking-wider mb-2">
              Practice Areas
            </label>
            <div className="flex flex-wrap gap-2">
              {practiceAreas.map((pa) => {
                const active = selectedPracticeIds.includes(pa.id);
                return (
                  <button
                    key={pa.id}
                    type="button"
                    onClick={() => togglePracticeId(pa.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                      active
                        ? "bg-[#001C48] text-[#9AF4EE] border-[#001C48]"
                        : "bg-white text-[#001C48] border-[#C9DAE6]"
                    }`}
                  >
                    {pa.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Professional Biography *
            </label>
            <textarea
              rows={4}
              required
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Qualifications (one per line)
              </label>
              <textarea
                rows={3}
                value={qualificationsText}
                onChange={(e) => setQualificationsText(e.target.value)}
                placeholder="LL.B (Hons)&#10;B.L, Nigerian Law School"
                className="w-full p-3 border border-[#C9DAE6] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Professional Memberships (one per line)
              </label>
              <textarea
                rows={3}
                value={membershipsText}
                onChange={(e) => setMembershipsText(e.target.value)}
                placeholder="Nigerian Bar Association&#10;Chartered Institute of Arbitrators"
                className="w-full p-3 border border-[#C9DAE6] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Relevant Experience
            </label>
            <textarea
              rows={3}
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-6 pt-2">
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
              <span>Visible on public Our People page</span>
            </label>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />
              <span>Featured on homepage</span>
            </label>
          </div>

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
              {saving ? "Saving..." : "Save Lawyer Profile"}
            </button>
          </div>
        </form>
      )}

      {/* Lawyers List */}
      <div className="bg-white border border-[#D7E5EE] divide-y divide-[#EDF3F7]">
        {lawyers.length === 0 ? (
          <p className="p-8 text-sm text-[#4B5B73]">
            No lawyers added yet. Click &ldquo;Add Lawyer&rdquo; above to add team members.
          </p>
        ) : (
          lawyers.map((item) => (
            <div
              key={item.id}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-[#001C48] shrink-0 overflow-hidden flex items-center justify-center text-[#9AF4EE] font-serif">
                  {item.photoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={item.photoUrl}
                      alt={item.fullName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    item.fullName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-serif text-lg text-[#001C48]">{item.fullName}</h3>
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
                  <p className="text-xs text-[#55637A]">{item.designation}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleVisibility(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D7E5EE] text-xs font-semibold cursor-pointer"
                >
                  {item.isPublished ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-[#00C2D1]" />
                      <span>Show</span>
                    </>
                  )}
                </button>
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
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        selectedId={photoId}
        onSelect={(m) => {
          setPhotoId(m.id);
          setPhotoUrl(m.url);
        }}
      />
    </div>
  );
}
