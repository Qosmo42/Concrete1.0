import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  Keyboard,
  Moon,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatFileSize, formatTime } from '../lib/formatters';
import { getStorageEstimate } from '../lib/storage';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useUIStore } from '../store/useUIStore';

const SHORTCUTS = [
  { keys: 'Space', action: 'Play / Pause' },
  { keys: '← / →', action: 'Seek backward / forward 5 seconds' },
  { keys: '↑ / ↓', action: 'Increase / decrease volume by 5%' },
  { keys: 'N', action: 'Next track' },
  { keys: 'P', action: 'Previous track' },
  { keys: '/', action: 'Focus library search input' },
];

export function SettingsView() {
  const tracks = useLibraryStore((s) => s.tracks);
  const playlists = useLibraryStore((s) => s.playlists);
  const exportLibraryBackup = useLibraryStore((s) => s.exportLibraryBackup);
  const importLibraryBackup = useLibraryStore((s) => s.importLibraryBackup);
  const clearLibrary = useLibraryStore((s) => s.clearLibrary);

  const sleepTimerEndsAt = usePlayerStore((s) => s.sleepTimerEndsAt);
  const sleepTimerMinutes = usePlayerStore((s) => s.sleepTimerMinutes);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const resetPlaybackOnClear = usePlayerStore((s) => s.resetPlaybackOnClear);
  const eqPreset = usePlayerStore((s) => s.eqPreset);
  const eqEnabled = usePlayerStore((s) => s.eqEnabled);

  const setEqualizerOpen = useUIStore((s) => s.setEqualizerOpen);

  const [storageInfo, setStorageInfo] = useState<{ usageBytes: number; quotaBytes: number } | null>(
    null
  );
  const [remainingText, setRemainingText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const audioBlobBytes = tracks.reduce((sum, t) => sum + (t.fileBlob?.size || 0), 0);

  useEffect(() => {
    getStorageEstimate().then(setStorageInfo);
  }, [tracks.length]);

  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setRemainingText('');
      return;
    }
    const tick = () => {
      const secs = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
      setRemainingText(formatTime(secs));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAt]);

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    await importLibraryBackup(text);
    e.target.value = '';
  };

  const handleConfirmClear = async () => {
    resetPlaybackOnClear();
    await clearLibrary();
    setConfirmClear(false);
  };

  return (
    <section className="flex-1 overflow-y-auto px-6 py-6">
      <div className="max-w-3xl space-y-8">
        <div className="border-b border-[var(--border-subtle)] pb-4">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Offline IndexedDB storage, sleep timer, equalizer, and library JSON backups.
          </p>
        </div>

        {/* Sleep Timer */}
        <div className="space-y-3 pb-6 border-b border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Moon size={18} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Sleep Timer
              </h2>
            </div>
            {remainingText && (
              <span className="font-mono text-sm tabular-nums text-[var(--accent)] font-medium">
                Stops in {remainingText}
              </span>
            )}
          </div>
          <p className="text-sm text-[var(--text-muted)]">
            Automatically pause playback after a set duration.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {[15, 30, 60].map((mins) => {
              const isSelected = sleepTimerEndsAt !== null && sleepTimerMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setSleepTimer(mins)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {mins} min
                </button>
              );
            })}
            <button
              type="button"
              disabled={!sleepTimerEndsAt}
              onClick={() => setSleepTimer(null)}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
            >
              Off
            </button>
          </div>
        </div>

        {/* Equalizer shortcut */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal size={18} className="text-[var(--accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Audio Equalizer
              </h2>
            </div>
            <p className="text-sm text-[var(--text-muted)]">
              Current profile: {eqEnabled ? eqPreset : 'Bypassed'} (5-band Web Audio API filter chain).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEqualizerOpen(true)}
            className="px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
          >
            Open Equalizer
          </button>
        </div>

        {/* Backup & Storage */}
        <div className="space-y-4 pb-6 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <HardDrive size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Library Backup & Local Storage
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-2">
            <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Stored Tracks</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {tracks.length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Playlists</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {playlists.length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Audio Blobs Size</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                {formatFileSize(audioBlobBytes)}
              </p>
              {storageInfo && storageInfo.quotaBytes > 0 && (
                <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  of {formatFileSize(storageInfo.quotaBytes)} quota
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            JSON backups save all playlists, favorite flags, recently played history, and imported
            lyrics. Re-import your audio files on a new device and import the JSON backup to
            automatically reconnect playlists by filename.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => exportLibraryBackup()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <Download size={15} />
              Export Library JSON
            </button>

            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
            >
              <Upload size={15} />
              Import Library JSON
            </button>

            {!confirmClear ? (
              <button
                type="button"
                disabled={tracks.length === 0 && playlists.length === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-subtle)] text-sm font-medium text-rose-500 hover:bg-rose-500/10 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap ml-auto"
              >
                <Trash2 size={15} />
                Clear All Data
              </button>
            ) : (
              <div className="flex items-center gap-2 ml-auto">
                <span className="text-xs text-rose-500 font-medium">Delete all tracks?</span>
                <button
                  type="button"
                  onClick={handleConfirmClear}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Keyboard Shortcuts */}
        <div className="space-y-3 pb-4">
          <div className="flex items-center gap-2.5">
            <Keyboard size={18} className="text-[var(--accent)]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Keyboard Shortcuts
            </h2>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
            {SHORTCUTS.map((item) => (
              <div
                key={item.keys}
                className="px-4 py-2.5 flex items-center justify-between text-sm"
              >
                <span className="text-[var(--text-secondary)]">{item.action}</span>
                <kbd className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
