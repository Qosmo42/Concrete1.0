"use client";

import React, { useState } from "react";
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  X,
  Image as ImageIcon,
  Video as VideoIcon,
  Upload,
  Globe,
  FileEdit,
} from "lucide-react";
import { RichTextEditor } from "./RichTextEditor";
import { MediaPickerModal } from "./MediaPickerModal";

export function ArticlesManager({
  initialArticles,
  categories,
  lawyers,
  practiceAreas,
}) {
  const [articles, setArticles] = useState(initialArticles);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Form state
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("<p></p>");
  const [articleType, setArticleType] = useState("ARTICLE");
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "");
  const [authorId, setAuthorId] = useState("");
  const [practiceAreaId, setPracticeAreaId] = useState("");
  const [featuredImageId, setFeaturedImageId] = useState(null);
  const [featuredImageUrl, setFeaturedImageUrl] = useState(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");

  function openNew() {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setExcerpt("");
    setContent("<p></p>");
    setArticleType("ARTICLE");
    setCategoryId(categories[0]?.id || "");
    setAuthorId("");
    setPracticeAreaId("");
    setFeaturedImageId(null);
    setFeaturedImageUrl(null);
    setVideoUrl("");
    setIsPublished(false);
    setIsFeatured(false);
    setSeoTitle("");
    setSeoDescription("");
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  function openEdit(item) {
    setEditingId(item.id);
    setTitle(item.title);
    setSlug(item.slug);
    setExcerpt(item.excerpt);
    setContent(item.content);
    setArticleType(item.articleType);
    setCategoryId(item.categoryId);
    setAuthorId(item.authorId || "");
    setPracticeAreaId(item.practiceAreaId || "");
    setFeaturedImageId(item.featuredImageId);
    setFeaturedImageUrl(item.featuredImageUrl);
    setVideoUrl(item.videoUrl || "");
    setIsPublished(item.isPublished);
    setIsFeatured(item.isFeatured);
    setSeoTitle(item.seoTitle || "");
    setSeoDescription(item.seoDescription || "");
    setError("");
    setMessage("");
    setFormOpen(true);
  }

  async function handleVideoUpload(e) {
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
      setArticleType("VIDEO_INSIGHT");
      setMessage("Video uploaded and attached to this publication.");
    } catch {
      setError("Network error while uploading video.");
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleSave(publishState) {
    setSaving(true);
    setError("");
    setMessage("");

    const payload = {
      title,
      slug: slug.trim() || undefined,
      excerpt,
      content,
      articleType,
      categoryId,
      authorId: authorId || null,
      practiceAreaId: practiceAreaId || null,
      featuredImageId: featuredImageId || null,
      videoUrl: videoUrl.trim() || null,
      isPublished: publishState,
      isFeatured,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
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
        setError(data.error || "Unable to save article.");
        return;
      }

      const saved = data.article;
      const mapped = {
        id: saved.id,
        title: saved.title,
        slug: saved.slug,
        excerpt: saved.excerpt,
        content: saved.content,
        articleType: saved.articleType,
        featuredImageId: saved.featuredImageId,
        featuredImageUrl: saved.featuredImage?.url || null,
        videoUrl: saved.videoUrl,
        categoryId: saved.categoryId,
        categoryName: saved.category?.name || "",
        authorId: saved.authorId,
        practiceAreaId: saved.practiceAreaId,
        isPublished: saved.isPublished,
        isFeatured: saved.isFeatured,
        publishedAt: saved.publishedAt,
        seoTitle: saved.seoTitle,
        seoDescription: saved.seoDescription,
      };

      setArticles((prev) =>
        editingId ? prev.map((a) => (a.id === editingId ? mapped : a)) : [mapped, ...prev]
      );
      setFormOpen(false);
      setMessage(
        publishState ? "Article published to live website." : "Article saved as draft."
      );
    } catch {
      setError("Network error while saving article.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(item) {
    try {
      const res = await fetch(`/api/admin/articles/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      if (!res.ok) return;
      const { article } = await res.json();
      setArticles((prev) =>
        prev.map((a) =>
          a.id === item.id
            ? { ...a, isPublished: article.isPublished, publishedAt: article.publishedAt }
            : a
        )
      );
      setMessage(
        article.isPublished ? `"${item.title}" is now published.` : `"${item.title}" unpublished.`
      );
    } catch {
      setError("Failed to toggle publication status.");
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.title}" permanently?`)) return;
    try {
      const res = await fetch(`/api/admin/articles/${item.id}`, { method: "DELETE" });
      if (!res.ok) return;
      setArticles((prev) => prev.filter((a) => a.id !== item.id));
      setMessage("Article deleted.");
    } catch {
      setError("Failed to delete article.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#D7E5EE]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#00C2D1] font-semibold">
            Editorial Management
          </p>
          <h1 className="mt-1 font-serif text-3xl text-[#001C48]">
            Articles, Legal Updates &amp; News
          </h1>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Publication</span>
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

      {/* Editor Drawer / Panel */}
      {formOpen && (
        <div className="bg-white border border-[#D7E5EE] p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-[#E5EEF4]">
            <h2 className="font-serif text-2xl text-[#001C48]">
              {editingId ? "Edit Publication" : "Create New Publication"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 text-[#55637A] hover:text-[#001C48] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
                placeholder="Article or announcement headline"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Custom Slug (optional)
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm"
                placeholder="auto-generated-from-title"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Category *
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Publication Type
              </label>
              <select
                value={articleType}
                onChange={(e) => setArticleType(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm bg-white"
              >
                <option value="ARTICLE">Legal Article</option>
                <option value="LEGAL_UPDATE">Legal Update / Regulatory</option>
                <option value="FIRM_NEWS">Firm News / Announcement</option>
                <option value="CASE_COMMENTARY">Case Commentary</option>
                <option value="VIDEO_INSIGHT">Video Insight</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Author (Optional)
              </label>
              <select
                value={authorId}
                onChange={(e) => setAuthorId(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm bg-white"
              >
                <option value="">Crescent &amp; Co. Editorial</option>
                {lawyers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                Related Practice Area (Optional)
              </label>
              <select
                value={practiceAreaId}
                onChange={(e) => setPracticeAreaId(e.target.value)}
                className="w-full h-11 px-3.5 border border-[#C9DAE6] text-sm bg-white"
              >
                <option value="">None</option>
                {practiceAreas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Short Description / Excerpt *
            </label>
            <textarea
              rows={2}
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              className="w-full p-3 border border-[#C9DAE6] text-sm"
              placeholder="Concise summary displayed on cards and search results..."
            />
          </div>

          {/* Featured Image Selector */}
          <div className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {featuredImageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={featuredImageUrl}
                  alt="Featured preview"
                  className="w-20 h-14 object-cover border border-[#D7E5EE]"
                />
              ) : (
                <div className="w-20 h-14 bg-[#001C48] text-[#9AF4EE] flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-[#001C48]">Featured Image / Video Thumbnail</p>
                <p className="text-xs text-[#55637A]">
                  {featuredImageUrl ? "Custom image attached" : "No custom image selected"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMediaOpen(true)}
                className="px-4 py-2 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
              >
                Choose / Upload Image
              </button>
              {featuredImageId && (
                <button
                  type="button"
                  onClick={() => {
                    setFeaturedImageId(null);
                    setFeaturedImageUrl(null);
                  }}
                  className="px-3 py-2 border border-[#D7E5EE] text-xs cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Insight Video Upload / URL Section */}
          <div className="p-4 bg-[#F7FAFC] border border-[#D7E5EE] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#00337A] text-[#9AF4EE] flex items-center justify-center shrink-0">
                  <VideoIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#001C48]">
                    Insight Video (Optional — Upload MP4/WebM or Paste YouTube/Vimeo URL)
                  </p>
                  <p className="text-xs text-[#55637A]">
                    Attaching a video displays it with a play button in the Insight Videos carousel.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#9AF4EE] text-[#001C48] text-xs font-semibold hover:bg-[#7CEBE4] cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingVideo ? "Uploading Video..." : "Upload Video (MP4/WebM)"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="hidden"
                  disabled={uploadingVideo}
                  onChange={handleVideoUpload}
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or /uploads/videos/..."
                className="flex-1 h-10 px-3 bg-white border border-[#C9DAE6] text-sm"
              />
              {videoUrl && (
                <button
                  type="button"
                  onClick={() => setVideoUrl("")}
                  className="px-3 h-10 border border-[#D7E5EE] bg-white text-xs cursor-pointer"
                >
                  Remove Video
                </button>
              )}
            </div>
          </div>

          {/* Rich Text Editor */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
              Full Article Body *
            </label>
            <RichTextEditor value={content} onChange={setContent} />
          </div>

          {/* SEO & Options */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[#E5EEF4]">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                SEO Title (Optional)
              </label>
              <input
                type="text"
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                className="w-full h-10 px-3 border border-[#C9DAE6] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider mb-1.5">
                SEO Description (Optional)
              </label>
              <input
                type="text"
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                className="w-full h-10 px-3 border border-[#C9DAE6] text-sm"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#001C48]">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
            />
            <span>Feature on homepage highlights</span>
          </label>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-[#E5EEF4] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#00C2D1] text-sm font-semibold text-[#001C48] cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>Preview Before Publishing</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="px-5 py-2.5 border border-[#001C48] text-sm font-semibold text-[#001C48] hover:bg-[#F7FAFC] cursor-pointer"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-6 py-2.5 bg-[#9AF4EE] text-[#001C48] text-sm font-semibold hover:bg-[#7CEBE4] cursor-pointer"
              >
                {saving
                  ? "Saving..."
                  : isPublished
                  ? "Update Published Article"
                  : "Publish Article"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Articles Table */}
      <div className="bg-white border border-[#D7E5EE] overflow-hidden">
        <div className="divide-y divide-[#EDF3F7]">
          {articles.length === 0 ? (
            <p className="p-8 text-sm text-[#4B5B73]">
              No articles yet. Click &ldquo;New Publication&rdquo; above to create one.
            </p>
          ) : (
            articles.map((item) => (
              <div
                key={item.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAFCFE]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.isPublished
                          ? "bg-[#E2FBF8] text-[#005B55]"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {item.isPublished ? "Published" : "Draft"}
                    </span>
                    <span className="text-xs text-[#00C2D1] font-semibold uppercase tracking-wider">
                      {item.categoryName}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-serif text-lg text-[#001C48]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#55637A] line-clamp-1">
                    {item.excerpt}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePublish(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D7E5EE] text-xs font-semibold hover:border-[#00C2D1] cursor-pointer"
                  >
                    {item.isPublished ? (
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
                    onClick={() => openEdit(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#001C48] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Media Picker */}
      <MediaPickerModal
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        selectedId={featuredImageId}
        onSelect={(m) => {
          setFeaturedImageId(m.id);
          setFeaturedImageUrl(m.url);
        }}
      />

      {/* Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#00102A]/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] bg-white overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#001C48] text-white flex items-center justify-between sticky top-0">
              <span className="text-xs uppercase tracking-widest text-[#9AF4EE]">
                Editorial Preview
              </span>
              <button type="button" onClick={() => setPreviewOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-8">
              <h2 className="font-serif text-3xl text-[#001C48]">{title || "Untitled"}</h2>
              <p className="mt-3 text-base text-[#4B5B73]">{excerpt}</p>
              {featuredImageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={featuredImageUrl}
                  alt={title}
                  className="mt-6 w-full max-h-72 object-cover"
                />
              )}
              <div
                className="mt-8 crescent-prose"
                dangerouslySetInnerHTML={{ __html: content }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
