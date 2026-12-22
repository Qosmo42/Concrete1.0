import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { validateBudgetInput } from '../utils/hostel';

interface BudgetModalProps {
  open: boolean;
  currentBudget: number;
  onSave: (nextBudget: number) => Promise<void> | void;
  onClose: () => void;
}

export const BudgetModal: React.FC<BudgetModalProps> = ({
  open,
  currentBudget,
  onSave,
  onClose,
}) => {
  const [value, setValue] = useState(String(currentBudget));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValue(String(currentBudget));
    setError('');
  }, [open, currentBudget]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateBudgetInput(value);
    if (!res.ok || res.data === undefined) {
      setError(res.errors.budget || 'Enter a valid budget.');
      return;
    }
    await onSave(res.data);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <h2 id="budget-modal-title" className="text-lg font-semibold text-slate-900">
            Edit Total Budget
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close budget dialog"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="total-budget-input" className="block text-sm font-medium text-slate-700 mb-1">
              Total Available Budget (Rs)
            </label>
            <input
              id="total-budget-input"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. 20000"
              className="w-full h-11 px-3 text-base font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              autoFocus
            />
            {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 px-5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              Save Budget
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
