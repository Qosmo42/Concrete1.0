import React, { useState } from 'react';
import { Copy, Check, ExternalLink, Star, X } from 'lucide-react';
import type { Cafe, ReviewSuggestion } from '../../types/models';
import { copyToClipboardSafe } from '../../lib/formatters';

interface GoogleReviewModalProps {
  open: boolean;
  onClose: () => void;
  cafe: Cafe;
  googleReviewUrl: string;
  suggestions: ReviewSuggestion[];
  onCopied: (message: string, reviewUrl: string) => void;
  previewMode?: boolean;
}

export const GoogleReviewModal: React.FC<GoogleReviewModalProps> = ({
  open,
  onClose,
  cafe,
  googleReviewUrl,
  suggestions,
  onCopied,
  previewMode = false,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  // Strictly show only owner-approved & active suggestions (exact 5 cap)
  const visibleSuggestions = suggestions
    .filter((s) => s.approved && s.active)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 5);

  const targetUrl =
    googleReviewUrl?.trim() ||
    cafe.googleReviewUrl?.trim() ||
    `https://www.google.com/search?q=${encodeURIComponent(`${cafe.name} review`)}`;

  const handleCopyOnly = async (item: ReviewSuggestion) => {
    const ok = await copyToClipboardSafe(item.text);
    setCopiedId(item.id);
    if (ok) {
      onCopied(
        previewMode
          ? 'Review copied (preview mode).'
          : 'Review copied! Tap "Open Google & Paste →" to submit your review.',
        targetUrl
      );
    } else {
      onCopied(
        'Please copy the selected review text and paste it on Google.',
        targetUrl
      );
    }
    setTimeout(() => setCopiedId(null), 6000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F140E]/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-review-title"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col bg-[#FAF6F0] rounded-t-2xl sm:rounded-2xl border border-[#E8DFD3] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 bg-white border-b border-[#E8DFD3]">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#2E6F4E] mb-1">
              <Star className="w-3.5 h-3.5 fill-[#2E6F4E]" />
              <span>Share your experience{previewMode ? ' · Customer Preview' : ''}</span>
            </div>
            <h2
              id="google-review-title"
              className="text-xl font-semibold text-[#2C1E16] leading-tight"
            >
              Review {cafe.name} on Google
            </h2>
            <p className="text-xs text-[#6B472E] mt-1">
              Pick a suggestion to copy it, then paste and submit manually on Google.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review modal"
            className="p-2 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Review Cards */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {visibleSuggestions.length === 0 ? (
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-6 text-center">
              <p className="text-sm font-medium text-[#2C1E16]">
                No approved review suggestions yet.
              </p>
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 mt-4 px-4 py-2.5 rounded-lg bg-[#2E6F4E] text-white text-sm font-medium hover:bg-[#23593D] transition-colors"
              >
                Open Google Review Page
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          ) : (
            visibleSuggestions.map((item, idx) => {
              const isCopied = copiedId === item.id;
              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#E8DFD3] rounded-xl p-4 transition-colors hover:border-[#CBBBA8]"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#8B654B] mb-2">
                    <span>
                      0{idx + 1} · {item.language}
                    </span>
                    {isCopied && (
                      <span className="text-[#2E6F4E] font-medium">
                        Copied to clipboard
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#2C1E16] leading-relaxed mb-3.5">
                    {item.text}
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleCopyOnly(item)}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isCopied
                          ? 'bg-[#2E6F4E] text-white'
                          : 'bg-[#4A2E1B] text-[#FAF6F0] hover:bg-[#2C1E16]'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Review Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Review
                        </>
                      )}
                    </button>
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        isCopied
                          ? 'px-3 py-2 rounded-lg bg-[#F3F9F5] border border-[#2E6F4E] text-[#23593D] hover:bg-[#E8F3EC]'
                          : 'text-[#6B472E] hover:text-[#2C1E16]'
                      }`}
                    >
                      {isCopied ? 'Open Google & Paste' : 'Google Page'}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#E8DFD3] flex items-center justify-between gap-3 text-xs text-[#6B472E]">
          <span>You always submit your own review directly on Google.</span>
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#2E6F4E] hover:underline whitespace-nowrap shrink-0"
          >
            Write your own →
          </a>
        </div>
      </div>
    </div>
  );
};
