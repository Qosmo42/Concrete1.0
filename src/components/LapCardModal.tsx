import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import {
  buildLapCardDataFromHud,
  disposeLapCardCanvas,
  downloadBlob,
  exportLapCardPng,
  loadDriverTag,
  renderLapCard,
  sanitizeDriverTag,
  saveDriverTag,
  type LapCardFormat,
} from '../brand/lapCard';
import type { HudSnapshot } from '../game/types';

interface LapCardModalProps {
  hud: HudSnapshot;
  onClose: () => void;
}

function canCopyImageToClipboard(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  );
}

export const LapCardModal: React.FC<LapCardModalProps> = ({ hud, onClose }) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [format, setFormat] = useState<LapCardFormat>('card');
  const [driverTag, setDriverTag] = useState<string>(() => loadDriverTag());
  const [busyAction, setBusyAction] = useState<'download' | 'copy' | 'share' | null>(null);
  const [copied, setCopied] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const supportsCopy = useMemo(() => canCopyImageToClipboard(), []);

  const cardData = useMemo(
    () => buildLapCardDataFromHud(hud, driverTag),
    [hud, driverTag]
  );

  // Detect Web Share file support safely
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') {
      setCanShareFiles(false);
      return;
    }
    try {
      const probe = new File([new Uint8Array([137, 80, 78, 71])], 'probe.png', {
        type: 'image/png',
      });
      setCanShareFiles(Boolean(navigator.canShare({ files: [probe] })));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  // Re-render live preview pixel-identically whenever format/tag/stats update
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    void renderLapCard(canvas, cardData, format).catch(() => {
      if (!cancelled) {
        setFeedback({ kind: 'error', message: 'Preview could not be rendered in this browser.' });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cardData, format]);

  // Clean up shared export canvas when modal closes
  useEffect(() => {
    return () => {
      disposeLapCardCanvas();
    };
  }, []);

  // Escape closes modal cleanly (ignoring repeat events)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleTagChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = sanitizeDriverTag(e.target.value);
    setDriverTag(cleaned);
    saveDriverTag(cleaned);
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setFeedback(null);
    try {
      const { blob, filename } = await exportLapCardPng(cardData, format);
      downloadBlob(blob, filename);
      setFeedback({ kind: 'success', message: `Saved ${filename}` });
    } catch {
      setFeedback({ kind: 'error', message: 'Could not export PNG. Try again.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async () => {
    if (!supportsCopy) return;
    setBusyAction('copy');
    setFeedback(null);
    try {
      const { blob } = await exportLapCardPng(cardData, format);
      const item = new ClipboardItem({ 'image/png': blob });
      await navigator.clipboard.write([item]);
      setCopied(true);
      setFeedback({ kind: 'success', message: 'Copied!' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ kind: 'error', message: 'Clipboard copy was blocked by your browser.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    if (!canShareFiles || typeof navigator.share !== 'function') return;
    setBusyAction('share');
    setFeedback(null);
    try {
      const { blob, filename } = await exportLapCardPng(cardData, format);
      const file = new File([blob], filename, { type: 'image/png' });
      await navigator.share({
        title: `APEX DROP 3D — ${cardData.trackName}`,
        text: `Check out my ${cardData.mode === 'time-trial' ? 'Time Trial lap' : 'Grand Prix result'} on ${cardData.trackName}!`,
        files: [file],
      });
    } catch (err) {
      // Ignore user dismissing the native share sheet
      const name = err instanceof Error ? err.name : '';
      if (name !== 'AbortError') {
        setFeedback({ kind: 'error', message: 'Could not open native share sheet.' });
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#171A21]/48 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] backdrop-blur-[3px] sm:p-5"
      style={{ touchAction: 'pan-y' }}
      role="dialog"
      aria-modal="true"
      aria-label="Share Lap Poster Card"
      onClick={onClose}
    >
      <div
        className="ceramic-card-solid my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl overflow-y-auto rounded-3xl p-4 sm:p-6"
        style={{ touchAction: 'pan-y' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#171A21]/10 pb-3.5">
          <div>
            <p className="text-[10px] font-bold tracking-[0.16em] text-[#5A6170] uppercase">
              Collector Poster Export · Pure Canvas 2D
            </p>
            <h2 className="font-display mt-0.5 text-2xl font-extrabold leading-tight text-[#171A21]">
              Share Lap Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card modal"
            className="ceramic-btn flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#ECE5D6] text-[#171A21] hover:bg-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Poster Preview */}
        <div className="mt-4 flex justify-center rounded-2xl border border-[#171A21]/12 bg-[#ECE5D6]/75 p-2.5 sm:p-4">
          <canvas
            ref={previewCanvasRef}
            data-testid="lap-card-preview-canvas"
            className={
              format === 'story'
                ? 'block h-auto max-h-[46dvh] w-auto max-w-full rounded-xl shadow-md'
                : 'block h-auto w-full max-w-2xl rounded-xl shadow-md'
            }
          />
        </div>

        {/* Controls: Aspect Format Switch + Driver Tag Input */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-[0.14em] text-[#5A6170] uppercase">
              Poster Format
            </div>
            <div
              className="ceramic-well inline-flex rounded-full p-0.5"
              role="group"
              aria-label="Poster aspect format"
            >
              <button
                type="button"
                aria-pressed={format === 'card'}
                onClick={() => setFormat('card')}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 font-mono-tab text-[11px] font-bold transition-all ${
                  format === 'card'
                    ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm'
                    : 'text-[#5A6170] hover:text-[#171A21]'
                }`}
              >
                CARD 1200×630
              </button>
              <button
                type="button"
                aria-pressed={format === 'story'}
                onClick={() => setFormat('story')}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 font-mono-tab text-[11px] font-bold transition-all ${
                  format === 'story'
                    ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm'
                    : 'text-[#5A6170] hover:text-[#171A21]'
                }`}
              >
                STORY 1080×1920
              </button>
            </div>
          </div>

          <div className="min-w-[180px] flex-1 sm:max-w-[220px]">
            <label
              htmlFor="lap-card-driver-tag"
              className="mb-1 block text-[10px] font-bold tracking-[0.14em] text-[#5A6170] uppercase"
            >
              Driver Tag (Optional)
            </label>
            <input
              id="lap-card-driver-tag"
              type="text"
              value={driverTag}
              onChange={handleTagChange}
              onKeyDown={(e) => e.stopPropagation()}
              onKeyUp={(e) => e.stopPropagation()}
              maxLength={12}
              autoComplete="off"
              spellCheck={false}
              placeholder="CALLSIGN"
              className="w-full rounded-xl border border-[#171A21]/18 bg-white px-3 py-2 font-mono-tab text-xs font-bold tracking-wider text-[#171A21] uppercase placeholder:text-[#5A6170]/50 focus:border-[#1E4ED8] focus:outline-none"
            />
          </div>
        </div>

        {/* Inline Feedback Notice */}
        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-xl border px-3 py-2 text-xs font-bold ${
              feedback.kind === 'success'
                ? 'border-[#1C9B68]/30 bg-[#1C9B68]/12 text-[#116443]'
                : 'border-[#E6392E]/30 bg-[#E6392E]/10 text-[#9B1C14]'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {/* Export Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#171A21]/10 pt-4">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownload()}
            className="enamel-cta inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 font-display text-sm font-extrabold tracking-wide uppercase disabled:opacity-60 sm:flex-initial"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {busyAction === 'download' ? 'Exporting…' : 'DOWNLOAD PNG'}
          </button>

          {supportsCopy && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleCopy()}
              className="ceramic-btn inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-xs font-bold text-[#171A21] disabled:opacity-60"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#1C9B68]" aria-hidden="true" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
                  COPY IMAGE
                </>
              )}
            </button>
          )}

          {canShareFiles && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleShare()}
              className="ceramic-btn inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#171A21] px-4 py-2.5 text-xs font-bold text-[#FAF6EE] disabled:opacity-60"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              SHARE
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
