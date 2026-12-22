import React, { useState } from 'react';
import { Check, Eye, Plus, Trash2, X } from 'lucide-react';
import type { Cafe, CafeSettings, ReviewSuggestion } from '../../types/models';
import { dbHelpers, generateId, patchDocument } from '../../services/database';
import { GoogleReviewModal } from '../customer/GoogleReviewModal';

interface OwnerReviewsPanelProps {
  cafe: Cafe;
  settings: CafeSettings;
  suggestions: ReviewSuggestion[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerReviewsPanel: React.FC<OwnerReviewsPanelProps> = ({
  cafe,
  settings,
  suggestions,
  onToast,
}) => {
  const [reviewUrl, setReviewUrl] = useState(
    settings.googleReviewUrl || cafe.googleReviewUrl || ''
  );
  const [newText, setNewText] = useState('');
  const [newLang, setNewLang] = useState<'English' | 'Hindi'>('English');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const sorted = suggestions.slice().sort((a, b) => a.sortOrder - b.sortOrder);

  const handleSaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reviewUrl.trim();
    await patchDocument('cafes', cafe.id, { googleReviewUrl: cleaned });
    await patchDocument('cafeSettings', settings.id, { googleReviewUrl: cleaned });
    onToast('Cafe Google Review URL updated.');
  };

  const handleAddSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    const now = new Date().toISOString();
    const record: ReviewSuggestion = {
      id: generateId('rev'),
      cafeId: cafe.id,
      language: newLang,
      text: newText.trim(),
      approved: true,
      active: true,
      sortOrder: suggestions.length + 1,
      createdAt: now,
      updatedAt: now,
    };
    await dbHelpers.saveReview(record);
    setNewText('');
    onToast('Review suggestion added.');
  };

  const handleSaveEdit = async (rev: ReviewSuggestion) => {
    if (!editingText.trim()) return;
    await patchDocument('reviewSuggestions', rev.id, { text: editingText.trim() });
    setEditingId(null);
    onToast('Review suggestion updated.');
  };

  const toggleApproved = async (rev: ReviewSuggestion) => {
    await patchDocument('reviewSuggestions', rev.id, { approved: !rev.approved });
    onToast(rev.approved ? 'Suggestion marked rejected.' : 'Suggestion approved for customers.');
  };

  const toggleActive = async (rev: ReviewSuggestion) => {
    await patchDocument('reviewSuggestions', rev.id, { active: !rev.active });
    onToast(rev.active ? 'Suggestion deactivated.' : 'Suggestion activated.');
  };

  const approvedCount = sorted.filter((s) => s.approved && s.active).length;

  return (
    <div className="space-y-6">
      {/* Cafe Google Review URL Configuration */}
      <form
        onSubmit={handleSaveUrl}
        className="bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Cafe Google Review Link
            </h3>
            <p className="text-xs text-[#8B654B]">
              After copying a suggestion, customers are sent directly to this cafe’s Google review
              page.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] whitespace-nowrap cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            Preview Customer Popup ({Math.min(5, approvedCount)} active)
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            required
            value={reviewUrl}
            onChange={(e) => setReviewUrl(e.target.value)}
            placeholder="https://g.page/r/your-cafe-id/review"
            className="flex-1 rounded-lg border border-[#E8DFD3] px-3.5 py-2.5 text-sm font-mono"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] whitespace-nowrap cursor-pointer"
          >
            Save Google URL
          </button>
        </div>
      </form>

      {/* Suggestions Manager */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 space-y-3">
          {sorted.map((rev, idx) => (
            <div key={rev.id} className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#8B654B]">
                  0{idx + 1} · {rev.language} ·{' '}
                  <strong className={rev.approved ? 'text-[#2E6F4E]' : 'text-[#9B3426]'}>
                    {rev.approved ? 'Approved' : 'Rejected'}
                  </strong>{' '}
                  · {rev.active ? 'Active' : 'Inactive'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleApproved(rev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E8DFD3] font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    {rev.approved ? (
                      <>
                        <X className="w-3 h-3 text-[#9B3426]" />
                        Reject
                      </>
                    ) : (
                      <>
                        <Check className="w-3 h-3 text-[#2E6F4E]" />
                        Approve
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(rev)}
                    className="px-2.5 py-1 rounded-md border border-[#E8DFD3] font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    {rev.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(rev.id);
                      setEditingText(rev.text);
                    }}
                    className="px-2.5 py-1 rounded-md border border-[#E8DFD3] font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => dbHelpers.deleteReview(rev.id)}
                    aria-label="Delete review suggestion"
                    className="p-1 text-[#9B3426] hover:bg-[#FFF5F5] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingId === rev.id ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    className="w-full rounded-lg border border-[#4A2E1B] p-2.5 text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(rev)}
                      className="px-3 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Text
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#2C1E16] leading-relaxed">{rev.text}</p>
              )}
            </div>
          ))}
        </div>

        {/* Add New Suggestion */}
        <form
          onSubmit={handleAddSuggestion}
          className="xl:col-span-4 bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3.5 h-fit"
        >
          <h4 className="font-display text-lg font-semibold text-[#2C1E16]">
            Add Review Suggestion
          </h4>
          <p className="text-xs text-[#8B654B]">
            Only the first 5 approved & active suggestions appear to customers in the popup.
          </p>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">Language</label>
            <select
              value={newLang}
              onChange={(e) => setNewLang(e.target.value as 'English' | 'Hindi')}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm bg-white"
            >
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">
              Review Text *
            </label>
            <textarea
              rows={4}
              required
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Write a warm, authentic guest review suggestion..."
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Suggestion
          </button>
        </form>
      </div>

      {/* Live Preview of Exact Customer Review Popup */}
      <GoogleReviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        cafe={cafe}
        googleReviewUrl={reviewUrl}
        suggestions={suggestions}
        previewMode={true}
        onCopied={(msg) => onToast(`[Preview] ${msg}`)}
      />
    </div>
  );
};
