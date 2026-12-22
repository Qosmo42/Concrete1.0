import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Category, Tag } from '../../types';
import { createClientId, FIELD_LIMITS, toSlug } from '../../utils/sanitize';

interface TaxonomyManagerProps {
  categories: Category[];
  tags: Tag[];
  isAdmin: boolean;
  onSaveCategory: (cat: Omit<Category, 'createdAt' | 'updatedAt'>, isNew: boolean) => Promise<void>;
  onDeleteCategory: (cat: Category) => void;
  onSaveTag: (tag: Omit<Tag, 'createdAt' | 'updatedAt'>, isNew: boolean) => Promise<void>;
  onDeleteTag: (tag: Tag) => void;
}

export const TaxonomyManager: React.FC<TaxonomyManagerProps> = ({
  categories,
  tags,
  isAdmin,
  onSaveCategory,
  onDeleteCategory,
  onSaveTag,
  onDeleteTag,
}) => {
  const [catId, setCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catOrder, setCatOrder] = useState(categories.length + 1);
  const [catBusy, setCatBusy] = useState(false);

  const [tagName, setTagName] = useState('');
  const [tagBusy, setTagBusy] = useState(false);

  const resetCatForm = () => {
    setCatId(null);
    setCatName('');
    setCatSlug('');
    setCatDesc('');
    setCatOrder(categories.length + 1);
  };

  const editCategory = (c: Category) => {
    setCatId(c.id);
    setCatName(c.name);
    setCatSlug(c.slug);
    setCatDesc(c.description);
    setCatOrder(c.order);
  };

  const handleCatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !isAdmin) return;
    setCatBusy(true);
    try {
      const slug = toSlug(catSlug || catName);
      await onSaveCategory(
        {
          id: catId || `cat-${slug}`.slice(0, 60) || createClientId('cat'),
          name: catName.trim(),
          slug,
          description: catDesc.trim(),
          order: Number(catOrder) || 1,
        },
        !catId
      );
      resetCatForm();
    } finally {
      setCatBusy(false);
    }
  };

  const handleTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tagName.trim()) return;
    setTagBusy(true);
    try {
      const slug = toSlug(tagName);
      await onSaveTag(
        {
          id: `tag-${slug}`.slice(0, 60) || createClientId('tag'),
          name: tagName.trim(),
          slug,
        },
        true
      );
      setTagName('');
    } finally {
      setTagBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Categories */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-white border border-[#E4E5E9] rounded-lg p-5">
          <h2 className="font-display text-lg font-bold text-[#111318]">Categories</h2>
          <p className="text-xs text-[#6B7280] mt-1">
            {isAdmin
              ? 'Create, reorder, or edit public blog categories.'
              : 'Editors can view categories. Administrators manage category structure.'}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-[#E4E5E9] text-xs text-[#6B7280]">
                  <th className="py-2.5 pr-3 font-medium">Order</th>
                  <th className="py-2.5 pr-3 font-medium">Name</th>
                  <th className="py-2.5 pr-3 font-medium">Slug</th>
                  {isAdmin && <th className="py-2.5 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2]">
                {categories.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAFAFA]">
                    <td className="py-3 pr-3 font-mono text-xs text-[#6B7280] tabular-nums">{c.order}</td>
                    <td className="py-3 pr-3 font-medium text-[#111318]">{c.name}</td>
                    <td className="py-3 pr-3 font-mono text-xs text-[#555B66]">{c.slug}</td>
                    {isAdmin && (
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => editCategory(c)}
                          aria-label={`Edit ${c.name}`}
                          className="p-1.5 text-[#555B66] hover:text-[#1D4ED8] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(c)}
                          aria-label={`Delete ${c.name}`}
                          className="p-1.5 text-[#555B66] hover:text-[#B91C1C] cursor-pointer ml-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {isAdmin && (
          <form onSubmit={handleCatSubmit} className="bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#111318]">
              {catId ? 'Edit Category' : 'Add New Category'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.categoryNameMax}
                value={catName}
                onChange={(e) => {
                  setCatName(e.target.value);
                  if (!catId) setCatSlug(toSlug(e.target.value));
                }}
                placeholder="Category name"
                className="sm:col-span-2 px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
              />
              <input
                type="number"
                min={0}
                max={1000}
                value={catOrder}
                onChange={(e) => setCatOrder(Number(e.target.value))}
                placeholder="Order"
                className="px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md tabular-nums"
              />
            </div>
            <input
              type="text"
              value={catSlug}
              onChange={(e) => setCatSlug(toSlug(e.target.value))}
              placeholder="url-slug"
              className="w-full px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md bg-[#FAFAFA]"
            />
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.categoryDescMax}
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Short description shown on the category page..."
              className="w-full px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={catBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {catId ? 'Update Category' : 'Add Category'}
              </button>
              {catId && (
                <button
                  type="button"
                  onClick={resetCatForm}
                  className="px-3 py-2 text-xs font-medium border border-[#D4D7DE] rounded-md cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* Tags */}
      <div className="lg:col-span-5 bg-white border border-[#E4E5E9] rounded-lg p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#111318]">Tags</h2>
          <p className="text-xs text-[#6B7280] mt-1">Short topic keywords attached to articles.</p>
        </div>

        <form onSubmit={handleTagSubmit} className="flex gap-2">
          <input
            type="text"
            required
            maxLength={FIELD_LIMITS.tagNameMax}
            value={tagName}
            onChange={(e) => setTagName(e.target.value)}
            placeholder="New tag name"
            className="flex-1 px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
          />
          <button
            type="submit"
            disabled={tagBusy}
            className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-50"
          >
            Add
          </button>
        </form>

        <ul className="divide-y divide-[#ECEEF2] border-t border-[#E4E5E9]">
          {tags.map((t) => (
            <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#111318] truncate">{t.name}</p>
                <p className="font-mono text-[11px] text-[#6B7280] truncate">{t.slug}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onDeleteTag(t)}
                  aria-label={`Delete tag ${t.name}`}
                  className="p-1.5 text-[#555B66] hover:text-[#B91C1C] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
