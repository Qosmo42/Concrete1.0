import React, { useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { EDITORIAL_IMAGES } from '../../data/seedData';
import type { Category, Post, PostStatus, PromptBlock, ResourceLink, Tag } from '../../types';
import {
  createClientId,
  estimateReadTime,
  FIELD_LIMITS,
  isSafeUrl,
  toSlug,
} from '../../utils/sanitize';
import { RichTextEditor } from './RichTextEditor';

interface PostEditorFormProps {
  initialPost: Post | null;
  categories: Category[];
  tags: Tag[];
  isAdmin: boolean;
  defaultAuthorName: string;
  actorUid: string;
  onSave: (post: Omit<Post, 'createdAt' | 'updatedAt'>, isNew: boolean) => Promise<void>;
  onCancel: () => void;
}

const IMAGE_PRESETS = [
  { label: 'Cinema Lens', url: EDITORIAL_IMAGES.aiVideoHero },
  { label: 'Studio Camera', url: EDITORIAL_IMAGES.aiPhoto },
  { label: 'Design Flat-Lay', url: EDITORIAL_IMAGES.templates },
  { label: 'Creator Desk', url: EDITORIAL_IMAGES.aiTools },
  { label: 'Phone Rig', url: EDITORIAL_IMAGES.techTips },
  { label: 'Audio & Dial', url: EDITORIAL_IMAGES.creatorGear },
];

export const PostEditorForm: React.FC<PostEditorFormProps> = ({
  initialPost,
  categories,
  tags,
  isAdmin,
  defaultAuthorName,
  actorUid,
  onSave,
  onCancel,
}) => {
  const isNew = !initialPost;
  const fallbackCat = categories[0];

  const [title, setTitle] = useState(initialPost?.title || '');
  const [slug, setSlug] = useState(initialPost?.slug || '');
  const [slugTouched, setSlugTouched] = useState(Boolean(initialPost));
  const [excerpt, setExcerpt] = useState(initialPost?.excerpt || '');
  const [contentHtml, setContentHtml] = useState(
    initialPost?.contentHtml || '<p>Start writing your guide here.</p>'
  );
  const [categoryId, setCategoryId] = useState(initialPost?.categoryId || fallbackCat?.id || '');
  const [selectedTags, setSelectedTags] = useState<string[]>(initialPost?.tags || []);
  const [customTag, setCustomTag] = useState('');
  const [featuredImage, setFeaturedImage] = useState(initialPost?.featuredImage || '');
  const [featuredVideoUrl, setFeaturedVideoUrl] = useState(initialPost?.featuredVideoUrl || '');
  const [authorName, setAuthorName] = useState(initialPost?.authorName || defaultAuthorName);
  const [status, setStatus] = useState<PostStatus>(initialPost?.status || 'draft');
  const [publishedAt, setPublishedAt] = useState(
    initialPost?.publishedAt || new Date().toISOString().slice(0, 10)
  );
  const [scheduledFor, setScheduledFor] = useState(initialPost?.scheduledFor || '');
  const [isFeatured, setIsFeatured] = useState(initialPost?.isFeatured || false);
  const [showInRecent, setShowInRecent] = useState(initialPost?.showInRecent ?? true);
  const [views, setViews] = useState(initialPost?.views || 0);
  const [seoTitle, setSeoTitle] = useState(initialPost?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(initialPost?.seoDescription || '');
  const [promptBlocks, setPromptBlocks] = useState<PromptBlock[]>(initialPost?.promptBlocks || []);
  const [resources, setResources] = useState<ResourceLink[]>(initialPost?.resources || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched) {
      setSlug(toSlug(val));
    }
  };

  const toggleTag = (tagSlug: string) => {
    if (selectedTags.includes(tagSlug)) {
      setSelectedTags(selectedTags.filter((t) => t !== tagSlug));
    } else if (selectedTags.length < FIELD_LIMITS.tagsMax) {
      setSelectedTags([...selectedTags, tagSlug]);
    }
  };

  const addCustomTag = () => {
    const t = toSlug(customTag);
    if (!t || selectedTags.includes(t) || selectedTags.length >= FIELD_LIMITS.tagsMax) return;
    setSelectedTags([...selectedTags, t]);
    setCustomTag('');
  };

  const addPromptBlock = () => {
    if (promptBlocks.length >= FIELD_LIMITS.promptBlocksMax) return;
    setPromptBlocks([
      ...promptBlocks,
      {
        id: createClientId('pb'),
        label: `Prompt ${promptBlocks.length + 1}`,
        model: 'Universal',
        prompt: '',
        negativePrompt: '',
      },
    ]);
  };

  const updatePromptBlock = (id: string, patch: Partial<PromptBlock>) => {
    setPromptBlocks(promptBlocks.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removePromptBlock = (id: string) => {
    setPromptBlocks(promptBlocks.filter((p) => p.id !== id));
  };

  const addResource = () => {
    if (resources.length >= FIELD_LIMITS.resourcesMax) return;
    setResources([
      ...resources,
      {
        id: createClientId('res'),
        label: '',
        url: '',
        fileType: 'PDF',
        sizeLabel: '1 MB',
      },
    ]);
  };

  const updateResource = (id: string, patch: Partial<ResourceLink>) => {
    setResources(resources.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeResource = (id: string) => {
    setResources(resources.filter((r) => r.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent, overrideStatus?: PostStatus) => {
    e.preventDefault();
    setError('');

    const finalStatus = overrideStatus || status;
    const cat = categories.find((c) => c.id === categoryId) || fallbackCat;
    if (!cat) {
      setError('Please create at least one category before saving a post.');
      return;
    }
    if (title.trim().length < FIELD_LIMITS.titleMin) {
      setError(`Title must be at least ${FIELD_LIMITS.titleMin} characters.`);
      return;
    }
    const cleanSlug = toSlug(slug || title);
    if (cleanSlug.length < FIELD_LIMITS.slugMin) {
      setError('Please enter a valid URL slug.');
      return;
    }
    if (excerpt.trim().length < FIELD_LIMITS.excerptMin) {
      setError(`Excerpt must be at least ${FIELD_LIMITS.excerptMin} characters.`);
      return;
    }
    if (featuredImage.trim() && !isSafeUrl(featuredImage)) {
      setError('Featured image must be a valid https://, http://, or / path.');
      return;
    }
    if (featuredVideoUrl.trim() && !isSafeUrl(featuredVideoUrl)) {
      setError('Video URL must be a valid https:// or http:// link.');
      return;
    }
    if (finalStatus === 'scheduled' && !scheduledFor) {
      setError('Please select a scheduled date and time.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          id: initialPost?.id || createClientId('post'),
          slug: cleanSlug,
          title: title.trim(),
          excerpt: excerpt.trim(),
          contentHtml,
          categoryId: cat.id,
          categorySlug: cat.slug,
          categoryName: cat.name,
          tags: selectedTags,
          featuredImage: featuredImage.trim(),
          featuredVideoUrl: featuredVideoUrl.trim(),
          authorName: authorName.trim() || defaultAuthorName,
          authorUid: initialPost?.authorUid || actorUid,
          status: finalStatus,
          isFeatured,
          showInRecent,
          views: Number(views) || 0,
          readTimeMinutes: estimateReadTime(contentHtml),
          seoTitle: seoTitle.trim(),
          seoDescription: seoDescription.trim(),
          promptBlocks: promptBlocks.filter((p) => p.prompt.trim().length > 0),
          resources: resources.filter((r) => r.label.trim().length > 0 && r.url.trim().length > 0),
          publishedAt: publishedAt || new Date().toISOString().slice(0, 10),
          scheduledFor: finalStatus === 'scheduled' ? scheduledFor : '',
        },
        isNew
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save post.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E4E5E9]">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#555B66] hover:text-[#111318] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Posts
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e, 'draft')}
            className="px-4 py-2 text-xs font-medium border border-[#D4D7DE] bg-white text-[#111318] rounded-md hover:bg-[#F2F3F5] cursor-pointer disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e, 'published')}
            className="px-4 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-md hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Publish Now'}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#242830] cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : isNew ? 'Save Post' : 'Update Post'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 text-sm text-[#7F1D1D] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-4">
            <div>
              <label htmlFor="post-title" className="block text-xs font-semibold text-[#111318] mb-1.5">
                Post Title
              </label>
              <input
                id="post-title"
                type="text"
                required
                maxLength={FIELD_LIMITS.titleMax}
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g., 10 Cinematic Lighting Prompts for AI Portraits"
                className="w-full px-3.5 py-2.5 text-base font-medium border border-[#D4D7DE] rounded-md text-[#111318] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="post-slug" className="block text-xs font-semibold text-[#111318] mb-1.5">
                URL Slug
              </label>
              <input
                id="post-slug"
                type="text"
                required
                maxLength={FIELD_LIMITS.slugMax}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(toSlug(e.target.value));
                }}
                placeholder="cinematic-lighting-prompts"
                className="w-full px-3.5 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md bg-[#FAFAFA] text-[#111318] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="post-excerpt" className="block text-xs font-semibold text-[#111318] mb-1.5">
                Short Excerpt
              </label>
              <textarea
                id="post-excerpt"
                required
                rows={2}
                maxLength={FIELD_LIMITS.excerptMax}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="A concise 1–2 sentence summary shown on article cards and search results."
                className="w-full px-3.5 py-2 text-sm border border-[#D4D7DE] rounded-md text-[#111318] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111318] mb-1.5">
                Article Content
              </label>
              <RichTextEditor
                value={contentHtml}
                onChange={setContentHtml}
                onRequestPromptBlock={addPromptBlock}
              />
            </div>
          </div>

          {/* Prompt Blocks Builder */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Copyable AI Prompt Blocks
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Displayed below the article with one-click copy buttons (up to {FIELD_LIMITS.promptBlocksMax}).
                </p>
              </div>
              <button
                type="button"
                onClick={addPromptBlock}
                disabled={promptBlocks.length >= FIELD_LIMITS.promptBlocksMax}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Prompt
              </button>
            </div>

            {promptBlocks.length === 0 ? (
              <p className="mt-4 text-xs text-[#6B7280]">No prompt blocks added yet.</p>
            ) : (
              <div className="mt-4 space-y-4">
                {promptBlocks.map((pb, idx) => (
                  <div key={pb.id} className="p-4 border border-[#E4E5E9] bg-[#FAFAFA] rounded-md space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#111318]">
                        Prompt #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removePromptBlock(pb.id)}
                        className="text-xs text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={pb.label}
                        onChange={(e) => updatePromptBlock(pb.id, { label: e.target.value })}
                        placeholder="Prompt label (e.g., Slow Dolly-In)"
                        className="px-3 py-2 text-xs border border-[#D4D7DE] rounded bg-white"
                      />
                      <input
                        type="text"
                        value={pb.model}
                        onChange={(e) => updatePromptBlock(pb.id, { model: e.target.value })}
                        placeholder="Model / Type (e.g., Text-to-Video)"
                        className="px-3 py-2 text-xs border border-[#D4D7DE] rounded bg-white"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={pb.prompt}
                      onChange={(e) => updatePromptBlock(pb.id, { prompt: e.target.value })}
                      placeholder="Full copyable prompt text..."
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={pb.negativePrompt || ''}
                      onChange={(e) => updatePromptBlock(pb.id, { negativePrompt: e.target.value })}
                      placeholder="Optional negative prompt..."
                      className="w-full px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded bg-white"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resources Builder */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Downloadable Resources &amp; Links
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Attach cheat sheets, templates, LUT packs, or external tools.
                </p>
              </div>
              <button
                type="button"
                onClick={addResource}
                disabled={resources.length >= FIELD_LIMITS.resourcesMax}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Resource
              </button>
            </div>

            {resources.length === 0 ? (
              <p className="mt-4 text-xs text-[#6B7280]">No resources attached yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {resources.map((res) => (
                  <div
                    key={res.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 border border-[#E4E5E9] bg-[#FAFAFA] rounded-md"
                  >
                    <input
                      type="text"
                      value={res.label}
                      onChange={(e) => updateResource(res.id, { label: e.target.value })}
                      placeholder="Resource title"
                      className="sm:col-span-4 px-2.5 py-1.5 text-xs border border-[#D4D7DE] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={res.url}
                      onChange={(e) => updateResource(res.id, { url: e.target.value })}
                      placeholder="https://... or /path"
                      className="sm:col-span-4 px-2.5 py-1.5 text-xs border border-[#D4D7DE] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={res.fileType}
                      onChange={(e) => updateResource(res.id, { fileType: e.target.value })}
                      placeholder="Type"
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[#D4D7DE] rounded bg-white"
                    />
                    <div className="sm:col-span-2 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={res.sizeLabel}
                        onChange={(e) => updateResource(res.id, { sizeLabel: e.target.value })}
                        placeholder="Size"
                        className="w-full px-2 py-1.5 text-xs border border-[#D4D7DE] rounded bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => removeResource(res.id)}
                        aria-label="Remove resource"
                        className="text-[#B91C1C] p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sidebar Controls */}
        <div className="lg:col-span-4 space-y-5">
          {/* Publishing Settings */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#111318]">Publishing</h3>

            <div>
              <label htmlFor="post-status" className="block text-xs font-medium text-[#555B66] mb-1">
                Status
              </label>
              <select
                id="post-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as PostStatus)}
                className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md bg-white"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="scheduled">Scheduled</option>
                <option value="unpublished">Unpublished</option>
              </select>
            </div>

            {status === 'scheduled' && (
              <div>
                <label htmlFor="post-schedule" className="block text-xs font-medium text-[#555B66] mb-1">
                  Schedule Date &amp; Time
                </label>
                <input
                  id="post-schedule"
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
                />
              </div>
            )}

            <div>
              <label htmlFor="post-date" className="block text-xs font-medium text-[#555B66] mb-1">
                Display Date
              </label>
              <input
                id="post-date"
                type="date"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
              />
            </div>

            <div>
              <label htmlFor="post-author" className="block text-xs font-medium text-[#555B66] mb-1">
                Author Name
              </label>
              <input
                id="post-author"
                type="text"
                maxLength={100}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
              />
            </div>

            {isAdmin && (
              <div className="pt-3 border-t border-[#ECEEF2] space-y-2.5">
                <label className="flex items-center gap-2.5 text-xs font-medium text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="rounded border-[#D4D7DE]"
                  />
                  Show as Featured on Homepage
                </label>
                <label className="flex items-center gap-2.5 text-xs font-medium text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showInRecent}
                    onChange={(e) => setShowInRecent(e.target.checked)}
                    className="rounded border-[#D4D7DE]"
                  />
                  Show in Homepage Recent Feed
                </label>
                <div>
                  <label htmlFor="post-views" className="block text-xs text-[#555B66] mb-1">
                    Popularity / View Count
                  </label>
                  <input
                    id="post-views"
                    type="number"
                    min={0}
                    value={views}
                    onChange={(e) => setViews(Number(e.target.value))}
                    className="w-full px-3 py-1.5 font-mono text-xs border border-[#D4D7DE] rounded-md bg-white tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Category & Tags */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#111318]">Category &amp; Tags</h3>

            <div>
              <label htmlFor="post-category" className="block text-xs font-medium text-[#555B66] mb-1">
                Category
              </label>
              <select
                id="post-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D4D7DE] rounded-md bg-white"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="text-xs font-medium text-[#555B66] mb-2">
                Tags ({selectedTags.length}/{FIELD_LIMITS.tagsMax})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag) => {
                  const active = selectedTags.includes(tag.slug);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.slug)}
                      className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111318] text-white border-[#111318]'
                          : 'bg-[#FAFAFA] text-[#434955] border-[#D4D7DE] hover:border-[#111318]'
                      }`}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-1.5">
                <input
                  type="text"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomTag();
                    }
                  }}
                  placeholder="Add custom tag"
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[#D4D7DE] rounded-md"
                />
                <button
                  type="button"
                  onClick={addCustomTag}
                  className="px-3 py-1.5 text-xs font-medium border border-[#D4D7DE] rounded-md bg-[#F2F3F5] hover:bg-[#E4E5E9] cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Media */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[#111318]">Featured Media</h3>

            <div>
              <label htmlFor="post-image" className="block text-xs font-medium text-[#555B66] mb-1">
                Featured Image URL
              </label>
              <input
                id="post-image"
                type="text"
                value={featuredImage}
                onChange={(e) => setFeaturedImage(e.target.value)}
                placeholder="/src/assets/images/... or https://..."
                className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {IMAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setFeaturedImage(preset.url)}
                    className="px-2 py-1 text-[11px] border border-[#E4E5E9] rounded bg-[#FAFAFA] hover:border-[#1D4ED8] text-[#434955] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="post-video" className="block text-xs font-medium text-[#555B66] mb-1">
                Featured Video Embed (Optional YouTube/Vimeo)
              </label>
              <input
                id="post-video"
                type="url"
                value={featuredVideoUrl}
                onChange={(e) => setFeaturedVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
              />
            </div>
          </div>

          {/* SEO */}
          <div className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#111318]">SEO Metadata</h3>
            <input
              type="text"
              maxLength={FIELD_LIMITS.seoTitleMax}
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              placeholder="Custom SEO title (optional)"
              className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.seoDescMax}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
              placeholder="Custom meta description (120–160 chars)"
              className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
          </div>
        </div>
      </div>
    </form>
  );
};
