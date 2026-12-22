import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Expense } from '../types/expense';
import { formatDisplayDate, formatPKR } from '../utils/hostel';

interface ConfirmDeleteModalProps {
  expense: Expense | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  expense,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!expense) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expense, onCancel]);

  if (!expense) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="delete-modal-title" className="text-base font-semibold text-slate-900">
              Delete this expense?
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              This will remove it from Daily, Weekly, and Monthly totals.
            </p>
          </div>
        </div>

        <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{expense.name}</p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">{formatDisplayDate(expense.date)}</p>
          </div>
          <p className="text-sm font-mono font-semibold tabular-nums text-red-700 shrink-0">
            {formatPKR(expense.amount)}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-10 px-4 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
};
