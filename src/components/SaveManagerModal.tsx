import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileWarning,
  HardDrive,
  Monitor,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatTime,
  validateAndParseBackup,
  type ParsedBackupResult,
  type SaveBackupPayload,
} from '../game/storage';
import { TRACKS } from '../game/tracks';
import type { GraphicsQuality, HudSnapshot } from '../game/types';
import { BrandMark } from './BrandMark';

interface SaveManagerModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onExportBackup: () => SaveBackupPayload;
  onImportBackup: (parsed: ParsedBackupResult) => void;
  onResetAllRecords: () => void;
}

export const SaveManagerModal: React.FC<SaveManagerModalProps> = ({
  hud,
  onClose,
  onSetGraphicsQuality,
  onExportBackup,
  onImportBackup,
  onResetAllRecords,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const handleExport = () => {
    try {
      const payload = onExportBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `apex-drop-3d-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ kind: 'success', message: 'Backup exported as JSON.' });
    } catch {
      setFeedback({ kind: 'error', message: 'Could not export backup in this browser.' });
    }
  };

  const processImportJson = (raw: string) => {
    const result = validateAndParseBackup(raw);
    if (result.ok === false) {
      setFeedback({ kind: 'error', message: result.error });
      return;
    }
    onImportBackup(result);
    setPasteText('');
    setShowPasteBox(false);
    setFeedback({
      kind: 'success',
      message: `Imported ${result.importedTrackCount} track record${result.importedTrackCount === 1 ? '' : 's'} and ${result.importedGhostCount} ghost replay${result.importedGhostCount === 1 ? '' : 's'}.`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5_000_000) {
      setFeedback({ kind: 'error', message: 'Backup file exceeds the 5 MB limit.' });
      return;
    }
    try {
      const text = await file.text();
      processImportJson(text);
    } catch {
      setFeedback({ kind: 'error', message: 'Unable to read the selected file.' });
    }
  };

  const handleConfirmReset = () => {
    onResetAllRecords();
    setConfirmingReset(false);
    setFeedback({ kind: 'success', message: 'All saved lap records and ghosts cleared.' });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#171A21]/40 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Records and Settings"
    >
      <div className="ceramic-card-solid my-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#171A21]/10 pb-4">
          <div className="flex items-center gap-3">
            <BrandMark variant="badge" size={38} className="h-9 w-9 shrink-0" />
            <div>
              <p className="text-[10px] font-bold tracking-[0.16em] text-[#5A6170] uppercase">
                Local Storage &amp; Preferences
              </p>
              <h2 className="font-display text-2xl font-extrabold leading-tight text-[#171A21]">
                Records &amp; Settings
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Records and Settings"
            className="ceramic-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#ECE5D6] text-[#171A21] hover:bg-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Graphics Quality Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#171A21]/10 bg-white/75 p-3.5">
          <div className="flex items-center gap-2.5">
            <Monitor className="h-4 w-4 text-[#1E4ED8]" aria-hidden="true" />
            <div>
              <div className="text-xs font-extrabold text-[#171A21]">Graphics Quality</div>
              <div className="text-[11px] text-[#5A6170]">
                Updates resolution, shadows, clouds, and particle count live.
              </div>
            </div>
          </div>
          <div className="ceramic-well inline-flex rounded-full p-0.5" role="group" aria-label="Graphics quality">
            {(['high', 'low'] as const).map((q) => {
              const active = hud.graphicsQuality === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSetGraphicsQuality(q)}
                  aria-pressed={active}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-extrabold uppercase transition-all ${
                    active ? 'bg-[#171A21] text-[#FAF6EE] shadow-sm' : 'text-[#5A6170] hover:text-[#171A21]'
                  }`}
                >
                  {q}
                </button>
              );
            })}
          </div>
        </div>

        {/* Per-track saved records table */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#5A6170] uppercase">
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            Saved Circuit Records
          </div>
          <div className="flex flex-col gap-2">
            {TRACKS.map((track) => {
              const rec = hud.trackRecords[track.id];
              const hasGhost = Boolean(rec && rec.ghostFrames.length > 2);
              return (
                <div
                  key={track.id}
                  className="ceramic-well flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-display text-xs font-extrabold text-[#171A21]">
                      {track.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-[#5A6170]">
                      <span>
                        Race:{' '}
                        <strong className="font-mono-tab text-[#171A21]">
                          {formatTime(rec?.bestRaceTime)}
                        </strong>
                      </span>
                      <span>
                        Lap:{' '}
                        <strong className="font-mono-tab text-[#171A21]">
                          {formatTime(rec?.bestLapTime)}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      hasGhost
                        ? 'bg-[#1C9B68]/15 text-[#146D4A]'
                        : 'bg-[#171A21]/8 text-[#5A6170]'
                    }`}
                  >
                    Ghost: {hasGhost ? 'Recorded' : 'None'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Inline feedback notice */}
        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
              feedback.kind === 'success'
                ? 'border-[#1C9B68]/30 bg-[#1C9B68]/12 text-[#116443]'
                : 'border-[#E6392E]/30 bg-[#E6392E]/10 text-[#9B1C14]'
            }`}
            role="status"
          >
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Export / Import actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="ceramic-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#171A21]"
          >
            <Download className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
            Export Backup (.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ceramic-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#171A21]"
          >
            <Upload className="h-3.5 w-3.5 text-[#1C9B68]" aria-hidden="true" />
            Import Backup (.json)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="cursor-pointer rounded-full px-2.5 py-1.5 text-[11px] font-bold text-[#5A6170] underline decoration-[#171A21]/25 underline-offset-2 hover:text-[#171A21]"
          >
            {showPasteBox ? 'Hide paste box' : 'Paste JSON'}
          </button>
        </div>

        {/* Optional paste JSON fallback */}
        {showPasteBox && (
          <div className="mt-3 rounded-2xl border border-[#171A21]/12 bg-white/90 p-3">
            <label htmlFor="backup-json-paste" className="text-[11px] font-bold text-[#5A6170]">
              Paste exported JSON backup
            </label>
            <textarea
              id="backup-json-paste"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={4}
              placeholder='{"version":1,"records":{...}}'
              className="mt-1.5 w-full rounded-xl border border-[#171A21]/15 bg-[#FAF6EE] p-2.5 font-mono-tab text-[11px] text-[#171A21] focus:border-[#1E4ED8] focus:outline-none"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="ceramic-btn cursor-pointer rounded-full bg-[#ECE5D6] px-3 py-1.5 text-xs font-bold text-[#171A21]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => processImportJson(pasteText)}
                className="enamel-cta cursor-pointer rounded-full px-4 py-1.5 text-xs font-bold"
              >
                Validate &amp; Import
              </button>
            </div>
          </div>
        )}

        {/* Two-step Reset Records confirmation (zero window.confirm popups) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#171A21]/10 pt-4">
          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="ceramic-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FAF6EE] px-4 py-2 text-xs font-bold text-[#E6392E] hover:bg-[#FEE8E7]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Reset All Records
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#9B1C14]">Clear all times &amp; ghosts?</span>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="enamel-cta cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-bold"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="ceramic-btn cursor-pointer rounded-full bg-[#ECE5D6] px-3.5 py-1.5 text-xs font-bold text-[#171A21]"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ceramic-btn cursor-pointer rounded-full bg-[#171A21] px-5 py-2 text-xs font-bold text-[#FAF6EE]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
