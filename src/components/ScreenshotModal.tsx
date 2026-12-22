import { X } from 'lucide-react';
import type { ScreenshotPayload } from '../types';

interface ScreenshotModalProps {
  screenshot: ScreenshotPayload;
  onClose: () => void;
}

export function ScreenshotModal({ screenshot, onClose }: ScreenshotModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Latest Screenshot"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl hud-panel rounded-[2px] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-cyan-500/25">
          <div className="min-w-0">
            <h3 className="font-[var(--font-display)] text-xs font-semibold tracking-[0.16em] text-cyan-200 uppercase">
              Captured Display
            </h3>
            <p className="text-[11px] font-mono text-slate-400 truncate">{screenshot.note}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close screenshot preview"
            className="p-1.5 text-slate-300 hover:text-cyan-200 border border-cyan-500/30 rounded-[2px] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 bg-slate-950">
          <img
            src={screenshot.dataUrl}
            alt="Desktop screenshot captured by JARVIS"
            className="w-full h-auto max-h-[75vh] object-contain border border-cyan-500/20"
          />
        </div>
      </div>
    </div>
  );
}
