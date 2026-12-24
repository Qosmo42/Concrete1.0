import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Trash2,
  ShieldCheck,
  WifiOff,
  Check,
  AlertCircle,
  Users,
  Maximize2,
} from 'lucide-react';
import type { AppStorageData, LearningOrder, StoredCardState, UserSettings } from '../types';
import { formatArea, formatPopulation } from '../data/places';
import { sortPlacesByOrder } from '../lib/fsrsEngine';
import { exportProgressJson, parseImportedJson } from '../lib/storage';

interface SettingsViewProps {
  data: AppStorageData;
  cards: Record<string, StoredCardState>;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onImportData: (next: AppStorageData) => void;
  onResetAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  data,
  cards,
  onUpdateSettings,
  onImportData,
  onResetAll,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const { settings } = data;

  const nextUnseenPreview = useMemo(() => {
    const ordered = sortPlacesByOrder(settings.learningOrder);
    return ordered
      .filter((p) => !cards[p.id] || cards[p.id].totalReviews === 0)
      .slice(0, 4);
  }, [settings.learningOrder, cards]);

  const handleExport = () => {
    const json = exportProgressJson(data);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atlas-recall-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMsg({ type: 'ok', text: 'Backup exported as JSON.' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseImportedJson(String(reader.result ?? ''));
      if (result.ok) {
        onImportData(result.data);
        const reviewedCount = Object.values(result.data.cards).filter((c) => c.totalReviews > 0).length;
        setStatusMsg({
          type: 'ok',
          text: `Imported progress for ${reviewedCount} places successfully.`,
        });
      } else {
        setStatusMsg({ type: 'err', text: result.error });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleOrderSelect = (order: LearningOrder) => {
    onUpdateSettings({ learningOrder: order });
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-2xl space-y-5 px-3 py-4 sm:px-6 sm:py-6">
        {/* Privacy / Offline Banner */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              <span>100% Local, Private &amp; Offline-Ready</span>
              <WifiOff className="h-3.5 w-3.5 text-emerald-700" />
            </div>
            <p className="mt-0.5 text-xs text-emerald-900/80">
              No accounts, no login, and no ads. All progress and FSRS review history are saved directly in your browser’s local storage.
            </p>
          </div>
        </div>

        {/* Daily New Places Goal */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Daily new places goal</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Set to <strong>0</strong> to pause introducing new places and catch up on due reviews.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ dailyNewGoal: Math.max(0, settings.dailyNewGoal - 1) })}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                −
              </button>
              <input
                type="number"
                min={0}
                max={247}
                value={settings.dailyNewGoal}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onUpdateSettings({ dailyNewGoal: Math.max(0, Math.min(247, Math.floor(v))) });
                  }
                }}
                className="h-8 w-14 rounded-lg border border-slate-200 bg-white text-center text-sm font-bold text-slate-900 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onUpdateSettings({ dailyNewGoal: Math.min(247, settings.dailyNewGoal + 1) })}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                +
              </button>
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={30}
            value={Math.min(30, settings.dailyNewGoal)}
            onChange={(e) => onUpdateSettings({ dailyNewGoal: Number(e.target.value) })}
            className="mt-4 w-full accent-slate-900"
          />
          <div className="relative mt-1 h-4 text-[11px] text-slate-400">
            <span className="absolute left-0">0 (Pause)</span>
            <span className="absolute -translate-x-1/2" style={{ left: '16.67%' }}>
              5
            </span>
            <span className="absolute -translate-x-1/2" style={{ left: '50%' }}>
              15
            </span>
            <span className="absolute right-0">30+</span>
          </div>
        </section>

        {/* Learning Order */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Learning order</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Order in which unseen countries and territories are introduced (largest to smallest).
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleOrderSelect('population')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                settings.learningOrder === 'population'
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-white'
              }`}
            >
              <Users className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <div className="text-sm font-bold">By Population</div>
                <div className={`text-[11px] ${settings.learningOrder === 'population' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Starts with India, China, United States…
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleOrderSelect('area')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                settings.learningOrder === 'area'
                  ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-white'
              }`}
            >
              <Maximize2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <div className="text-sm font-bold">By Area</div>
                <div className={`text-[11px] ${settings.learningOrder === 'area' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Starts with Russia, Canada, United States…
                </div>
              </div>
            </button>
          </div>

          {nextUnseenPreview.length > 0 && (
            <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Up next: </span>
              {nextUnseenPreview.map((p, idx) => (
                <span key={p.id}>
                  {idx > 0 && ', '}
                  <strong>{p.name}</strong> (
                  {settings.learningOrder === 'population'
                    ? formatPopulation(p.population)
                    : formatArea(p.areaKm2)}
                  )
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Map & Quiz Preferences */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Display &amp; Quiz Preferences</h3>

          <label className="flex cursor-pointer items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-800">Clickable microstate dot markers</div>
              <div className="text-xs text-slate-500">
                Keep crisp clickable dots visible for tiny nations &amp; small island territories when zoomed out.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showMicrostateDots}
              onChange={(e) => onUpdateSettings({ showMicrostateDots: e.target.checked })}
              className="h-5 w-5 accent-slate-900"
            />
          </label>
        </section>

        {/* Backup & Data Management */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Backup &amp; Restore</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Export your progress and review history as JSON to move between devices or keep a backup.
          </p>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-95"
            >
              <Download className="h-4 w-4" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-95"
            >
              <Upload className="h-4 w-4" />
              <span>Import JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleFileChange}
            />

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 active:scale-95 sm:ml-auto"
              >
                <Trash2 className="h-4 w-4" />
                <span>Reset progress</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 sm:ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    setStatusMsg({ type: 'ok', text: 'All progress has been cleared.' });
                  }}
                  className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {statusMsg && (
            <div
              className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <Check className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-400">
            Total reviews logged: {data.reviewHistory.length.toLocaleString()} • Places tracked:{' '}
            {Object.values(data.cards).filter((c) => c.totalReviews > 0).length} / 247
          </div>
        </section>
      </div>
    </div>
  );
};
