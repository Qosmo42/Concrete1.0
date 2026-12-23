import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { onSavingChange, SavingState } from '../lib/api';

/**
 * Mid-page progress overlay shown while anything is being saved, submitted
 * or uploaded. It appears automatically for every write request (POST / PUT /
 * PATCH / DELETE) made through the shared `api` client — no per-page wiring
 * needed. A short delay prevents it from flashing on very fast requests.
 */
export function SavingOverlay() {
  const [state, setState] = useState<SavingState>({ count: 0, label: 'Saving...', progress: null });
  const [visible, setVisible] = useState(false);
  const active = state.count > 0;

  useEffect(() => onSavingChange(setState), []);

  useEffect(() => {
    if (active) {
      const t = setTimeout(() => setVisible(true), 250);
      return () => clearTimeout(t);
    }
    setVisible(false);
  }, [active]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/35 backdrop-blur-[2px] px-4"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 px-8 py-6 w-full max-w-[330px] flex flex-col items-center gap-4">
        <Loader2 className="w-9 h-9 text-[#0ea5e9] animate-spin" />

        <div className="text-center">
          <div className="text-sm font-bold text-slate-900">{state.label}</div>
          <div className="text-xs text-slate-500 mt-1">Please wait, this will only take a moment</div>
        </div>

        <div className="w-full h-2 rounded-full bg-[#ebf3fd] overflow-hidden">
          {state.progress !== null ? (
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#183b6d] to-[#0ea5e9] transition-all duration-300 ease-out"
              style={{ width: `${state.progress}%` }}
            />
          ) : (
            <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-[#183b6d] via-[#0ea5e9] to-[#0ea5e9] animate-indeterminate" />
          )}
        </div>

        {state.progress !== null && (
          <div className="text-xs font-bold text-[#1e437a] tabular-nums">{state.progress}%</div>
        )}
      </div>
    </div>
  );
}