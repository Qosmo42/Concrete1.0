import React, { useState } from 'react';
import { Check, Copy, ChevronDown, ChevronUp } from 'lucide-react';
import type { PromptBlock } from '../types';

interface PromptBlockCardProps {
  block: PromptBlock;
  index: number;
}

export const PromptBlockCard: React.FC<PromptBlockCardProps> = ({ block, index }) => {
  const [copied, setCopied] = useState(false);
  const [copiedNeg, setCopiedNeg] = useState(false);
  const [showNeg, setShowNeg] = useState(false);

  const handleCopy = async (text: string, isNegative = false) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    if (isNegative) {
      setCopiedNeg(true);
      setTimeout(() => setCopiedNeg(false), 1800);
    } else {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="border border-[#E4E5E9] bg-white rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#F4F5F7] border-b border-[#E4E5E9]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#555B66]">
            <span className="font-mono tabular-nums font-medium text-[#111318]">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#111318] truncate">{block.label}</span>
            {block.model && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline truncate">{block.model}</span>
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopy(block.prompt, false)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            copied
              ? 'bg-[#15803D] text-white'
              : 'bg-[#111318] text-white hover:bg-[#1D4ED8]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy prompt'}
        </button>
      </div>

      <div className="p-4 sm:p-5">
        <pre className="font-mono text-[13px] leading-relaxed text-[#1F242D] whitespace-pre-wrap break-words bg-transparent p-0 m-0">
          {block.prompt}
        </pre>

        {block.negativePrompt && block.negativePrompt.trim().length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E4E5E9]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowNeg((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#555B66] hover:text-[#111318] transition-colors cursor-pointer"
              >
                {showNeg ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                Negative prompt
              </button>
              {showNeg && (
                <button
                  type="button"
                  onClick={() => void handleCopy(block.negativePrompt || '', true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                >
                  {copiedNeg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedNeg ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
            {showNeg && (
              <p className="mt-2 font-mono text-xs leading-relaxed text-[#555B66] bg-[#FAFAFA] border border-[#E4E5E9] rounded-md p-3">
                {block.negativePrompt}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
