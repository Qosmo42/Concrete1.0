"use client";

import React, { useState } from "react";
import {
  Plus,
  Video as VideoIcon,
  Upload,
  Trash2,
  Edit3,
  Globe,
  FileEdit,
  Image as ImageIcon,
  CheckCircle2,
  X,
} from "lucide-react";
import { MediaPickerModal } from "./MediaPickerModal";

export function VideosManager({ initialVideos, defaultCategoryId }) {
  const [videos, setVideos] = useState(initialVideos);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [featuredImageId, setFeaturedImageId] = useState(null);
  const [featuredImageUrl, setFeaturedImageUrl] = useState(null);

  function openNew() {
    setEditingId(null);
    setTitle("");
    setExcerpt("");
    setVideoUrl("");
    setFeaturedImageId(null);
    setFeaturedImageUrl(null);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditingId(item.id);
    setTitle(item.title);
    setExcerpt(item.excerpt);
    setVideoUrl(item.videoUrl);
    setFeaturedImageId(item.featuredImageId);
    setFeaturedImageUrl(item.featuredImageUrl);
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  async function handleVideoFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    setError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/admin/videos", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Video upload failed.");
        return;
      }
      setVideoUrl(data.video.url);
      setMessage("Video file uploaded and ready to publish.");
    } catch {
      setError("Network error while uploading video.");
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSave(publishState) {
    if (!title.trim() || !videoUrl.trim()) {
      setError("Please enter a video title and upload a video file (or paste a video URL).");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    const cleanExcerpt =
      excerpt.trim() || `${title.trim()} — video briefing by Crescent & Co.`;

    const payload = {
      title: title.trim(),
      excerpt: cleanExcerpt.length >= 10 ? cleanExcerpt : `${cleanExcerpt} Legal briefing.`,
      content: `<p>${cleanExcerpt}</p>`,
      articleType: "VIDEO_INSIGHT",
      videoUrl: videoUrl.trim(),
      featuredImageId,
      categoryId: defaultCategoryId,
      isPublished: publishState,
      isFeatured: true,
    };

    try {
      const url = editingId ? `/api/admin/articles/${editingId}` : "/api/admin/articles";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to save video.");
        return;
      }

      const saved = data.article;
      const mapped = {
        id: saved.id,
        title: saved.title,
        slug: saved.slug,
        excerpt: saved.excerpt,
        content: saved.content,
        videoUrl: saved.videoUrl || "",
        featuredImageId: saved.featuredImageId,
        featuredImageUrl: saved.featuredImage?.url || null,
        categoryId: saved.categoryId,
        isPublished: saved.isPublished,
        publishedAt: saved.publishedAt,
      };

      setVideos((prev) =>
        editingId ? prev.map((v) => (v.id === editingId ? mapped : v)) : [mapped, ...prev]
      );
      setFormOpen(false);
      setMessage(
        publishState
          ? "Video published! It is now visible in the Insights Videos section on the homepage."
          : "Video saved as draft."
      );
    } catch {
      setError("Network error while saving video.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(item) {
    const res = await fetch(`/api/admin/articles/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublished: !item.isPublished }),
    });
    if (!res.ok) return;
    const { article } = await res.json();
    setVideos((prev) =>
      prev.map((v) => (v.id === item.id ? { ...v, isPublished: article.isPublished } : v))
    );
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    const res = await fetch(`/api/admin/articles/${item.id}`, { method: "DELETE" });
    if (!res.ok) return;
    setVideos((prev) => prev.filter((v) => v.id !== item.id));
    setMessage("Video removed.");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Homepage &amp; Media Briefings
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">
            Insight Videos
          </h1>
          <p className="mt-1 text-sm text-[#4B5B73]">
            Upload MP4/WebM videos or paste YouTube/Vimeo links to display in the
            homepage Insights Videos carousel.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Video</span>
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
        <div className="bg-white border border-[#D7E5EE] p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-2xl text-[#001C48]">
              {editingId ? "Edit Insight Video" : "Upload / Add Insight Video"}
            </h2>
            <button type="button" onClick={() => setFormOpen(false)}>
              <X className="w-5 h-5" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Video Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Protecting Business Brands Through Trademarks"
              className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
            />
          </div>

          {/* Video Upload or URL */}
          <div className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#001C48] text-[#9AF4EE] flex items-center justify-center">
                  <VideoIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#001C48]">
                    Video File (MP4 / WebM up to 50 MB) or External URL
                  </p>
                  <p className="text-xs text-[#55637A]">
                    Upload directly from your device or paste a YouTube/Vimeo link.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#9AF4EE] text-[#001C48] text-xs font-semibold hover:bg-[#7CEBE4] cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{uploadingVideo ? "Uploading..." : "Upload Video File"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="hidden"
                  disabled={uploadingVideo}
                  onChange={handleVideoFile}
                />
              </label>
            </div>

            <input
              type="text"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or /uploads/videos/..."
              className="w-full h-10 px-3 bg-white border border-[#C9DAE6] text-sm"
            />
          </div>

          {/* Video Thumbnail Image */}
          <div className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {featuredImageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={featuredImageUrl}
                  alt="Video thumbnail"
                  className="w-24 h-16 object-cover border border-[#D7E5EE]"
                />
              ) : (
                <div className="w-24 h-16 bg-[#001C48] text-[#9AF4EE] flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-[#001C48]">Video Thumbnail</p>
                <p className="text-xs text-[#55637A]">
                  Cover photograph displayed on the landing page video card
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMediaOpen(true)}
              className="px-4 py-2 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
            >
              Choose / Upload Thumbnail
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Short Summary (Optional)
            </label>
            <textarea
              rows={2}
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="Brief overview of what this video briefing covers..."
              className="w-full p-3 border border-[#C9DAE6] text-sm"
            />
          </div>

          <div className="pt-4 border-t border-[#E5EEF4] flex justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="px-5 py-2.5 border border-[#001C48] text-sm font-semibold text-[#001C48] cursor-pointer"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="px-6 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
            >
              {saving ? "Saving..." : "Publish to Landing Page"}
            </button>
          </div>
        </div>
      )}

      {/* Video List */}
      <div className="bg-white border border-[#D7E5EE] divide-y divide-[#EDF3F7]">
        {videos.length === 0 ? (
          <div className="p-8 text-sm text-[#4B5B73]">
            No insight videos uploaded yet. Click <strong>+ Add Video</strong> above to upload
            an MP4/WebM file or embed a YouTube/Vimeo briefing.
          </div>
        ) : (
          videos.map((v) => (
            <div
              key={v.id}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-16 bg-[#001C48] shrink-0 overflow-hidden flex items-center justify-center text-[#9AF4EE]">
                  {v.featuredImageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={v.featuredImageUrl}
                      alt={v.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <VideoIcon className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold ${
                      v.isPublished
                        ? "bg-[#E2FBF8] text-[#005B55]"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {v.isPublished ? "Live on Homepage" : "Draft"}
                  </span>
                  <h3 className="mt-1 font-serif text-lg text-[#001C48] truncate">
                    {v.title}
                  </h3>
                  <p className="text-xs text-[#55637A] truncate">{v.videoUrl}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => togglePublish(v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D7E5EE] text-xs font-semibold cursor-pointer"
                >
                  {v.isPublished ? (
                    <>
                      <FileEdit className="w-3.5 h-3.5" />
                      <span>Unpublish</span>
                    </>
                  ) : (
                    <>
                      <Globe className="w-3.5 h-3.5 text-[#00C2D1]" />
                      <span>Publish</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        selectedId={featuredImageId}
        onSelect={(m) => {
          setFeaturedImageId(m.id);
          setFeaturedImageUrl(m.url);
        }}
      />
    </div>
  );
}
